import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Check,
  CheckCircle2,
  ExternalLink,
  FilePlus2,
  FileText,
  Layers,
  Loader2,
  RefreshCw,
  X,
} from 'lucide-react';
import type { GoogleDocFileSummary, NoteItem } from '../types/planner';
import {
  formatIndonesianShortDate,
  normalizeNoteCategory,
  normalizeNoteOrders,
  parseGoogleDocId,
} from '../utils/notesLogic';
import {
  GoogleApiDisabledError,
  GoogleApiFriendlyError,
  GoogleWorkspaceAuthError,
  syncNotesToGoogleDoc,
  type SyncNotesResult,
} from '../utils/googleDocsClient';
import { GoogleSignInButton } from './GoogleSignInButton';

export type DocsSyncScope = 'single' | 'selected' | 'all';
export type DocsSyncMode = 'new' | 'append' | 'replace';

interface GoogleDocsSyncModalProps {
  isOpen: boolean;
  notes: NoteItem[];
  initialScope: DocsSyncScope;
  initialSingleNoteId?: string | null;
  initialSelectedIds: string[];
  accessToken: string | null;
  userEmail?: string | null;
  isSigningIn: boolean;
  authError?: string | null;
  docsList: GoogleDocFileSummary[];
  isLoadingDocs: boolean;
  onSignIn: () => Promise<void>;
  onAuthExpired: (msg: string) => void;
  onRefreshDocs: () => Promise<void>;
  onClose: () => void;
  onSyncComplete: (result: SyncNotesResult, syncedNoteIds: string[]) => void;
}

export const GoogleDocsSyncModal: React.FC<GoogleDocsSyncModalProps> = ({
  isOpen,
  notes,
  initialScope,
  initialSingleNoteId,
  initialSelectedIds,
  accessToken,
  userEmail,
  isSigningIn,
  authError,
  docsList,
  isLoadingDocs,
  onSignIn,
  onAuthExpired,
  onRefreshDocs,
  onClose,
  onSyncComplete,
}) => {
  const orderedNotes = useMemo(() => normalizeNoteOrders(notes), [notes]);

  const [scope, setScope] = useState<DocsSyncScope>(initialScope);
  const [singleId, setSingleId] = useState<string>('');
  const [selectedOrderIds, setSelectedOrderIds] = useState<string[]>([]);
  const [mode, setMode] = useState<DocsSyncMode>('new');
  const [documentTitle, setDocumentTitle] = useState('Draf Buku & Kumpulan Materi BelajarKu');
  const [targetDocId, setTargetDocId] = useState('');
  const [manualDocInput, setManualDocInput] = useState('');

  const [includeTableOfContents, setIncludeTableOfContents] = useState(true);
  const [includeChapterNumbers, setIncludeChapterNumbers] = useState(true);
  const [includeMetadata, setIncludeMetadata] = useState(true);
  const [insertPageBreaks, setInsertPageBreaks] = useState(true);

  const [step, setStep] = useState<'configure' | 'confirm' | 'success'>('configure');
  const [isSyncing, setIsSyncing] = useState(false);
  const [syncError, setSyncError] = useState('');
  const [syncErrorDetail, setSyncErrorDetail] = useState('');
  const [syncDisabledLink, setSyncDisabledLink] = useState<{ label: string; url: string } | null>(null);
  const [syncResult, setSyncResult] = useState<SyncNotesResult | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setStep('configure');
    setSyncError('');
    setSyncErrorDetail('');
    setSyncDisabledLink(null);
    setSyncResult(null);
    setScope(initialScope);

    const fallbackSingle = initialSingleNoteId || orderedNotes[0]?.id || '';
    setSingleId(fallbackSingle);

    if (initialSelectedIds.length > 0) {
      const validIds = orderedNotes
        .filter((n) => initialSelectedIds.includes(n.id))
        .map((n) => n.id);
      setSelectedOrderIds(validIds);
    } else if (initialScope === 'single' && fallbackSingle) {
      setSelectedOrderIds([fallbackSingle]);
    } else {
      setSelectedOrderIds(orderedNotes.map((n) => n.id));
    }

    if (initialScope === 'single' && fallbackSingle) {
      const target = orderedNotes.find((n) => n.id === fallbackSingle);
      setDocumentTitle(target ? target.title : 'Catatan BelajarKu');
      if (target?.syncedDocId) {
        setTargetDocId(target.syncedDocId);
      }
    } else {
      setDocumentTitle('Draf Buku & Kumpulan Materi BelajarKu');
    }

    setMode('new');
    setManualDocInput('');
  }, [isOpen, initialScope, initialSingleNoteId, initialSelectedIds, orderedNotes]);

  useEffect(() => {
    if (!isOpen) return;
    if (!targetDocId && docsList.length > 0) {
      setTargetDocId(docsList[0].id);
    }
  }, [isOpen, docsList, targetDocId]);

  if (!isOpen) return null;

  const activeNotes: NoteItem[] = (() => {
    if (scope === 'single') {
      const match = orderedNotes.find((n) => n.id === singleId);
      return match ? [match] : [];
    }
    if (scope === 'all') {
      return orderedNotes;
    }
    return selectedOrderIds
      .map((id) => orderedNotes.find((n) => n.id === id))
      .filter((n): n is NoteItem => Boolean(n));
  })();

  const resolvedManualId = parseGoogleDocId(manualDocInput);
  const effectiveTargetDocId = resolvedManualId || targetDocId;
  const effectiveTargetDocMeta = docsList.find((d) => d.id === effectiveTargetDocId);
  const effectiveTargetLabel =
    effectiveTargetDocMeta?.name ||
    (resolvedManualId ? `Dokumen ID: ${resolvedManualId.slice(0, 12)}…` : 'Dokumen Terpilih');

  const toggleNoteSelection = (id: string) => {
    setSelectedOrderIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const moveSelectedNote = (id: string, dir: 'up' | 'down') => {
    setSelectedOrderIds((prev) => {
      const idx = prev.indexOf(id);
      if (idx === -1) return prev;
      const targetIdx = dir === 'up' ? idx - 1 : idx + 1;
      if (targetIdx < 0 || targetIdx >= prev.length) return prev;
      const next = [...prev];
      const [moved] = next.splice(idx, 1);
      next.splice(targetIdx, 0, moved);
      return next;
    });
  };

  const validateBeforeProceed = (): string | null => {
    if (!accessToken) return 'Hubungkan akun Google Anda terlebih dahulu.';
    if (activeNotes.length === 0) return 'Pilih minimal satu catatan untuk disinkronkan.';
    if (mode === 'new' && !documentTitle.trim()) {
      return 'Masukkan judul dokumen Google Docs baru.';
    }
    if ((mode === 'append' || mode === 'replace') && !effectiveTargetDocId) {
      return 'Pilih dokumen Google Docs tujuan atau tempel URL/ID dokumen yang valid.';
    }
    if (manualDocInput.trim() && !resolvedManualId) {
      return 'URL atau ID Google Docs tidak valid.';
    }
    return null;
  };

  const executeSync = async () => {
    if (!accessToken) return;
    setIsSyncing(true);
    setSyncError('');
    setSyncErrorDetail('');
    setSyncDisabledLink(null);
    try {
      const result = await syncNotesToGoogleDoc(
        accessToken,
        activeNotes,
        {
          documentTitle: documentTitle.trim() || effectiveTargetLabel,
          includeTableOfContents: includeTableOfContents && activeNotes.length > 1,
          includeChapterNumbers,
          includeMetadata,
          insertPageBreaks,
          mode,
        },
        mode === 'new' ? undefined : effectiveTargetDocId
      );
      setSyncResult(result);
      setStep('success');
      onSyncComplete(
        result,
        activeNotes.map((n) => n.id)
      );
    } catch (err) {
      if (err instanceof GoogleWorkspaceAuthError) {
        onAuthExpired(err.message);
        setStep('configure');
        return;
      }
      if (err instanceof GoogleApiDisabledError) {
        setSyncError(err.message);
        setSyncErrorDetail(err.rawMessage);
        setSyncDisabledLink({
          label:
            err.serviceName === 'drive'
              ? 'Aktifkan Google Drive API'
              : 'Aktifkan Google Docs API',
          url: err.enableUrl,
        });
        setStep('configure');
        return;
      }
      if (err instanceof GoogleApiFriendlyError) {
        setSyncError(err.message);
        setSyncErrorDetail(err.rawMessage);
        setStep('configure');
        return;
      }
      setSyncError('Terjadi kendala saat menyinkronkan ke Google Docs. Silakan coba lagi.');
      setSyncErrorDetail(err instanceof Error ? err.message : '');
      setStep('configure');
    } finally {
      setIsSyncing(false);
    }
  };

  const handlePrimaryAction = () => {
    const err = validateBeforeProceed();
    if (err) {
      setSyncError(err);
      return;
    }
    setSyncError('');
    // Mandatory explicit confirmation dialog before modifying/overwriting an existing Google Doc
    if (mode === 'append' || mode === 'replace') {
      setStep('confirm');
      return;
    }
    void executeSync();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 backdrop-blur-[2px] p-3 sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-labelledby="gdocs-sync-title"
    >
      <div className="w-full max-w-2xl max-h-[92vh] flex flex-col rounded-2xl border border-[#E5E7EB] dark:border-[#2E3035] bg-white dark:bg-[#1E1F22] shadow-xl overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-[#F0F1F4] dark:border-[#2E3035] shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-[#4285F4]/12 text-[#4285F4] flex items-center justify-center shrink-0">
              <FileText className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2
                id="gdocs-sync-title"
                className="text-base font-semibold text-[#1F2329] dark:text-[#F3F4F6] truncate"
              >
                Sinkronkan ke Google Docs
              </h2>
              {userEmail && (
                <p className="text-[11px] text-[#6B7280] dark:text-[#9CA3AF] truncate">
                  Terhubung sebagai {userEmail}
                </p>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup dialog Google Docs"
            className="p-2 rounded-xl text-[#6B7280] dark:text-[#9CA3AF] hover:bg-[#F5F6F8] dark:hover:bg-[#2A2C31] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {!accessToken ? (
            <div className="py-8 px-4 text-center space-y-4">
              <div className="w-12 h-12 rounded-2xl bg-[#4285F4]/12 text-[#4285F4] flex items-center justify-center mx-auto">
                <FileText className="w-6 h-6" />
              </div>
              <div className="space-y-1.5 max-w-md mx-auto">
                <h3 className="text-base font-semibold text-[#1F2329] dark:text-[#F3F4F6]">
                  Hubungkan Akun Google Anda
                </h3>
                <p className="text-sm text-[#6B7280] dark:text-[#9CA3AF] leading-relaxed">
                  Dengan menghubungkan akun Google, BelajarKu dapat membuat dan memperbarui
                  dokumen Google Docs dari catatan Anda—dengan izin Anda—serta menyusun
                  beberapa catatan sekaligus menjadi draf buku atau materi.
                </p>
              </div>
              {authError && (
                <div className="max-w-md mx-auto rounded-xl border border-amber-300 dark:border-amber-700/60 bg-amber-50 dark:bg-amber-950/30 px-3.5 py-2.5 text-xs text-amber-800 dark:text-amber-200">
                  {authError}
                </div>
              )}
              <div className="pt-1 flex justify-center">
                <GoogleSignInButton onClick={onSignIn} loading={isSigningIn} />
              </div>
            </div>
          ) : step === 'success' && syncResult ? (
            <div className="py-8 px-4 text-center space-y-4">
              <div className="w-12 h-12 rounded-2xl bg-emerald-100 dark:bg-emerald-950/50 text-emerald-600 dark:text-emerald-400 flex items-center justify-center mx-auto">
                <CheckCircle2 className="w-6 h-6" />
              </div>
              <div className="space-y-1">
                <h3 className="text-base font-semibold text-[#1F2329] dark:text-[#F3F4F6]">
                  Berhasil Disinkronkan ke Google Docs
                </h3>
                <p className="text-sm text-[#6B7280] dark:text-[#9CA3AF]">
                  {syncResult.noteCount} catatan telah{' '}
                  {syncResult.mode === 'new'
                    ? 'disusun menjadi dokumen baru'
                    : syncResult.mode === 'append'
                      ? 'ditambahkan ke akhir dokumen'
                      : 'memperbarui seluruh isi dokumen'}{' '}
                  <strong className="text-[#1F2329] dark:text-[#F3F4F6]">
                    “{syncResult.title}”
                  </strong>
                  .
                </p>
              </div>
              <div className="flex flex-wrap items-center justify-center gap-2.5 pt-2">
                <a
                  href={syncResult.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#4285F4] text-white text-sm font-semibold hover:bg-[#3367D6] transition-colors"
                >
                  <ExternalLink className="w-4 h-4" />
                  <span>Buka di Google Docs</span>
                </a>
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2.5 rounded-xl border border-[#E5E7EB] dark:border-[#34363C] text-sm font-medium text-[#374151] dark:text-[#D1D5DB] hover:bg-[#F5F6F8] dark:hover:bg-[#26282C] cursor-pointer"
                >
                  Selesai
                </button>
              </div>
            </div>
          ) : step === 'confirm' ? (
            <div className="space-y-4">
              <div className="rounded-2xl border border-amber-300 dark:border-amber-700/60 bg-amber-50 dark:bg-amber-950/30 p-4 flex items-start gap-3">
                <AlertTriangle className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <h3 className="text-sm font-semibold text-[#1F2329] dark:text-[#F3F4F6]">
                    {mode === 'replace'
                      ? 'Ganti seluruh isi dokumen Google Docs?'
                      : 'Tambahkan catatan ke dokumen Google Docs yang ada?'}
                  </h3>
                  <p className="text-xs text-[#4B5563] dark:text-[#D1D5DB] leading-relaxed">
                    Dokumen tujuan:{' '}
                    <strong className="text-[#1F2329] dark:text-white">
                      {effectiveTargetLabel}
                    </strong>
                    .{' '}
                    {mode === 'replace'
                      ? `Seluruh isi lama dokumen tersebut akan diganti dengan ${activeNotes.length} catatan sesuai urutan berikut.`
                      : `${activeNotes.length} catatan berikut akan ditambahkan di bagian akhir dokumen.`}
                  </p>
                </div>
              </div>

              <div className="rounded-xl border border-[#E5E7EB] dark:border-[#34363C] bg-[#FAFAFB] dark:bg-[#18191A] p-3.5 space-y-2">
                <p className="text-xs font-medium text-[#6B7280] dark:text-[#9CA3AF]">
                  Catatan yang akan disinkronkan ({activeNotes.length}):
                </p>
                <ol className="list-decimal pl-5 space-y-1 text-sm text-[#1F2329] dark:text-[#F3F4F6] max-h-48 overflow-y-auto">
                  {activeNotes.map((note) => (
                    <li key={note.id}>
                      <span className="font-medium break-words">{note.title}</span>{' '}
                      <span className="text-xs text-[#6B7280] dark:text-[#9CA3AF]">
                        ({normalizeNoteCategory(note.category)})
                      </span>
                    </li>
                  ))}
                </ol>
              </div>
            </div>
          ) : (
            <>
              {/* Scope Selection */}
              <div className="space-y-2">
                <p className="text-xs font-semibold text-[#374151] dark:text-[#D1D5DB]">
                  1. Pilih Catatan yang Ingin Disatukan
                </p>
                <div className="grid grid-cols-3 gap-2 p-1 rounded-xl bg-[#F5F6F8] dark:bg-[#24262B]">
                  {(
                    [
                      { id: 'single', label: 'Satu Catatan' },
                      { id: 'selected', label: 'Beberapa Pilihan' },
                      { id: 'all', label: `Semua (${orderedNotes.length})` },
                    ] as { id: DocsSyncScope; label: string }[]
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => {
                        setScope(opt.id);
                        setSyncError('');
                        if (opt.id === 'selected' && selectedOrderIds.length === 0) {
                          setSelectedOrderIds(orderedNotes.map((n) => n.id));
                        }
                      }}
                      className={`py-2 px-2 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                        scope === opt.id
                          ? 'bg-white dark:bg-[#1E1F22] text-[#DE4C3A] shadow-xs'
                          : 'text-[#6B7280] dark:text-[#9CA3AF]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>

                {scope === 'single' && (
                  <select
                    value={singleId}
                    onChange={(e) => setSingleId(e.target.value)}
                    className="w-full px-3 py-2.5 rounded-xl border border-[#E5E7EB] dark:border-[#34363C] bg-white dark:bg-[#18191A] text-sm text-[#1F2329] dark:text-[#F3F4F6] focus:outline-none focus:border-[#DE4C3A]"
                  >
                    {orderedNotes.map((note) => (
                      <option key={note.id} value={note.id}>
                        {note.title} — {note.category}
                      </option>
                    ))}
                  </select>
                )}

                {scope === 'selected' && (
                  <div className="rounded-xl border border-[#E5E7EB] dark:border-[#34363C] divide-y divide-[#F0F1F4] dark:divide-[#2A2C31] max-h-52 overflow-y-auto bg-white dark:bg-[#18191A]">
                    {/* Selected first in chosen order, then unselected */}
                    {[
                      ...selectedOrderIds
                        .map((id) => orderedNotes.find((n) => n.id === id))
                        .filter((n): n is NoteItem => Boolean(n)),
                      ...orderedNotes.filter((n) => !selectedOrderIds.includes(n.id)),
                    ].map((note) => {
                      const isChecked = selectedOrderIds.includes(note.id);
                      const pos = selectedOrderIds.indexOf(note.id);
                      return (
                        <div
                          key={note.id}
                          className="flex items-center justify-between gap-2 px-3 py-2"
                        >
                          <button
                            type="button"
                            onClick={() => toggleNoteSelection(note.id)}
                            className="flex items-center gap-2.5 min-w-0 flex-1 text-left cursor-pointer"
                          >
                            <span
                              className={`w-4 h-4 rounded flex items-center justify-center border shrink-0 ${
                                isChecked
                                  ? 'bg-[#DE4C3A] border-[#DE4C3A] text-white'
                                  : 'border-[#D1D5DB] dark:border-[#4B5563]'
                              }`}
                            >
                              {isChecked && <Check className="w-3 h-3" />}
                            </span>
                            <span className="text-xs font-medium text-[#1F2329] dark:text-[#F3F4F6] truncate">
                              {isChecked && includeChapterNumbers ? `${pos + 1}. ` : ''}
                              {note.title}
                            </span>
                          </button>
                          {isChecked && (
                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                onClick={() => moveSelectedNote(note.id, 'up')}
                                disabled={pos === 0}
                                aria-label={`Naikkan ${note.title}`}
                                className="p-1 rounded-lg text-[#6B7280] hover:bg-[#F5F6F8] dark:hover:bg-[#2A2C31] disabled:opacity-30 cursor-pointer"
                              >
                                <ArrowUp className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => moveSelectedNote(note.id, 'down')}
                                disabled={pos === selectedOrderIds.length - 1}
                                aria-label={`Turunkan ${note.title}`}
                                className="p-1 rounded-lg text-[#6B7280] hover:bg-[#F5F6F8] dark:hover:bg-[#2A2C31] disabled:opacity-30 cursor-pointer"
                              >
                                <ArrowDown className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}

                {scope === 'all' && (
                  <div className="rounded-xl border border-[#E5E7EB] dark:border-[#34363C] bg-[#FAFAFB] dark:bg-[#18191A] p-3">
                    <p className="text-xs text-[#6B7280] dark:text-[#9CA3AF] mb-1.5">
                      Seluruh {orderedNotes.length} catatan akan digabung sesuai urutan manual
                      berikut:
                    </p>
                    <ol className="list-decimal pl-5 space-y-0.5 text-xs text-[#1F2329] dark:text-[#F3F4F6] max-h-32 overflow-y-auto">
                      {orderedNotes.map((n) => (
                        <li key={n.id} className="truncate">
                          {n.title}
                        </li>
                      ))}
                    </ol>
                  </div>
                )}
              </div>

              {/* Destination Mode */}
              <div className="space-y-2">
                <p className="text-xs font-semibold text-[#374151] dark:text-[#D1D5DB]">
                  2. Tujuan Dokumen Google Docs
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  {(
                    [
                      {
                        id: 'new',
                        title: 'Buat Dokumen Baru',
                        desc: 'Cocok untuk draf buku baru',
                        icon: <FilePlus2 className="w-4 h-4" />,
                      },
                      {
                        id: 'append',
                        title: 'Tambahkan ke Akhir',
                        desc: 'Sisipkan ke dokumen lama',
                        icon: <Layers className="w-4 h-4" />,
                      },
                      {
                        id: 'replace',
                        title: 'Ganti Isi Dokumen',
                        desc: 'Sinkron ulang urutan penuh',
                        icon: <RefreshCw className="w-4 h-4" />,
                      },
                    ] as {
                      id: DocsSyncMode;
                      title: string;
                      desc: string;
                      icon: React.ReactNode;
                    }[]
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => {
                        setMode(opt.id);
                        setSyncError('');
                      }}
                      className={`text-left p-3 rounded-xl border transition-colors cursor-pointer ${
                        mode === opt.id
                          ? 'border-[#DE4C3A] bg-[#DE4C3A]/6 text-[#DE4C3A]'
                          : 'border-[#E5E7EB] dark:border-[#34363C] text-[#374151] dark:text-[#D1D5DB] hover:bg-[#F5F6F8] dark:hover:bg-[#26282C]'
                      }`}
                    >
                      <div className="flex items-center gap-2 mb-1">
                        {opt.icon}
                        <span className="text-xs font-semibold">{opt.title}</span>
                      </div>
                      <p className="text-[11px] text-[#6B7280] dark:text-[#9CA3AF]">{opt.desc}</p>
                    </button>
                  ))}
                </div>

                {mode === 'new' ? (
                  <div className="pt-1 space-y-1">
                    <label
                      htmlFor="gdocs-new-title"
                      className="block text-xs font-medium text-[#374151] dark:text-[#D1D5DB]"
                    >
                      Judul Dokumen Google Docs
                    </label>
                    <input
                      id="gdocs-new-title"
                      type="text"
                      value={documentTitle}
                      onChange={(e) => setDocumentTitle(e.target.value)}
                      placeholder="Contoh: Buku Materi Semester Ganjil"
                      className="w-full px-3.5 py-2.5 rounded-xl border border-[#E5E7EB] dark:border-[#34363C] bg-white dark:bg-[#18191A] text-sm text-[#1F2329] dark:text-[#F3F4F6] focus:outline-none focus:border-[#DE4C3A]"
                    />
                  </div>
                ) : (
                  <div className="pt-1 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <label className="text-xs font-medium text-[#374151] dark:text-[#D1D5DB]">
                        Pilih Dokumen BelajarKu
                      </label>
                      <button
                        type="button"
                        onClick={() => void onRefreshDocs()}
                        disabled={isLoadingDocs}
                        className="inline-flex items-center gap-1 text-[11px] font-medium text-[#4285F4] hover:underline disabled:opacity-50 cursor-pointer"
                      >
                        <RefreshCw className={`w-3 h-3 ${isLoadingDocs ? 'animate-spin' : ''}`} />
                        <span>Muat ulang</span>
                      </button>
                    </div>

                    {isLoadingDocs ? (
                      <div className="flex items-center gap-2 text-xs text-[#6B7280] py-2">
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        <span>Mengambil daftar dokumen dari Google Drive...</span>
                      </div>
                    ) : docsList.length > 0 ? (
                      <select
                        value={targetDocId}
                        onChange={(e) => {
                          setTargetDocId(e.target.value);
                          setManualDocInput('');
                        }}
                        className="w-full px-3 py-2.5 rounded-xl border border-[#E5E7EB] dark:border-[#34363C] bg-white dark:bg-[#18191A] text-sm text-[#1F2329] dark:text-[#F3F4F6] focus:outline-none focus:border-[#DE4C3A]"
                      >
                        {docsList.map((doc) => (
                          <option key={doc.id} value={doc.id}>
                            {doc.name}
                            {doc.modifiedTime
                              ? ` (${formatIndonesianShortDate(doc.modifiedTime)})`
                              : ''}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <p className="text-xs text-[#6B7280] dark:text-[#9CA3AF] rounded-xl border border-dashed border-[#D1D5DB] dark:border-[#34363C] px-3 py-2.5">
                        Belum ada dokumen Google Docs yang dibuat melalui BelajarKu. Anda dapat
                        memilih “Buat Dokumen Baru” atau menempel URL dokumen di bawah.
                      </p>
                    )}

                    <div className="space-y-1">
                      <label
                        htmlFor="gdocs-manual-url"
                        className="block text-[11px] text-[#6B7280] dark:text-[#9CA3AF]"
                      >
                        Atau tempel URL / ID Google Docs lain (opsional)
                      </label>
                      <input
                        id="gdocs-manual-url"
                        type="text"
                        value={manualDocInput}
                        onChange={(e) => setManualDocInput(e.target.value)}
                        placeholder="https://docs.google.com/document/d/..."
                        className="w-full px-3 py-2 rounded-xl border border-[#E5E7EB] dark:border-[#34363C] bg-white dark:bg-[#18191A] text-xs text-[#1F2329] dark:text-[#F3F4F6] focus:outline-none focus:border-[#DE4C3A]"
                      />
                    </div>
                  </div>
                )}
              </div>

              {/* Book formatting options */}
              <div className="space-y-2">
                <p className="text-xs font-semibold text-[#374151] dark:text-[#D1D5DB]">
                  3. Struktur Materi / Buku
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {[
                    {
                      label: 'Tambahkan Daftar Isi otomatis',
                      checked: includeTableOfContents,
                      toggle: () => setIncludeTableOfContents((v) => !v),
                      disabled: activeNotes.length <= 1,
                    },
                    {
                      label: 'Beri nomor Bab 1, Bab 2, dst.',
                      checked: includeChapterNumbers,
                      toggle: () => setIncludeChapterNumbers((v) => !v),
                      disabled: false,
                    },
                    {
                      label: 'Sertakan kategori, tag & tanggal',
                      checked: includeMetadata,
                      toggle: () => setIncludeMetadata((v) => !v),
                      disabled: false,
                    },
                    {
                      label: 'Pisahkan halaman antar bab',
                      checked: insertPageBreaks,
                      toggle: () => setInsertPageBreaks((v) => !v),
                      disabled: false,
                    },
                  ].map((item) => (
                    <label
                      key={item.label}
                      className={`flex items-center gap-2.5 px-3 py-2 rounded-xl border border-[#E5E7EB] dark:border-[#34363C] text-xs cursor-pointer ${
                        item.disabled ? 'opacity-50' : ''
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={item.checked && !item.disabled}
                        disabled={item.disabled}
                        onChange={item.toggle}
                        className="accent-[#DE4C3A] w-3.5 h-3.5"
                      />
                      <span className="text-[#374151] dark:text-[#D1D5DB]">{item.label}</span>
                    </label>
                  ))}
                </div>
              </div>

              {syncError && (
                <div className="rounded-xl border border-[#DE4C3A]/35 bg-[#FFF5F3] dark:bg-[#2F1D1B] p-3.5 text-xs text-[#B91C1C] dark:text-[#FCA5A5] space-y-2.5 min-w-0 overflow-hidden">
                  <p className="leading-relaxed break-words [overflow-wrap:anywhere]">
                    {syncError}
                  </p>
                  {syncDisabledLink && (
                    <a
                      href={syncDisabledLink.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#DE4C3A] text-white font-semibold hover:bg-[#C93F2E] transition-colors max-w-full"
                    >
                      <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                      <span className="truncate">{syncDisabledLink.label}</span>
                    </a>
                  )}
                  {syncErrorDetail && (
                    <details className="pt-1 border-t border-[#DE4C3A]/20">
                      <summary className="cursor-pointer font-medium select-none">
                        Detail teknis
                      </summary>
                      <p className="mt-1.5 text-[11px] font-mono leading-relaxed break-words [overflow-wrap:anywhere] opacity-90">
                        {syncErrorDetail}
                      </p>
                    </details>
                  )}
                </div>
              )}
            </>
          )}
        </div>

        {/* Footer */}
        {accessToken && step !== 'success' && (
          <div className="flex items-center justify-between gap-3 px-5 py-3.5 border-t border-[#F0F1F4] dark:border-[#2E3035] bg-[#FAFAFB] dark:bg-[#1B1C1F] shrink-0">
            <span className="text-xs text-[#6B7280] dark:text-[#9CA3AF]">
              {activeNotes.length} catatan dipilih
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => (step === 'confirm' ? setStep('configure') : onClose())}
                disabled={isSyncing}
                className="px-4 py-2 rounded-xl border border-[#E5E7EB] dark:border-[#34363C] text-sm font-medium text-[#4B5563] dark:text-[#D1D5DB] hover:bg-white dark:hover:bg-[#26282C] cursor-pointer disabled:opacity-50"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={step === 'confirm' ? () => void executeSync() : handlePrimaryAction}
                disabled={isSyncing || activeNotes.length === 0}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#DE4C3A] text-white text-sm font-semibold hover:bg-[#C93F2E] transition-colors cursor-pointer disabled:opacity-50"
              >
                {isSyncing && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>
                  {step === 'confirm'
                    ? 'Konfirmasi & Sinkronkan'
                    : mode === 'new'
                      ? 'Buat Google Docs'
                      : 'Lanjutkan Sinkronisasi'}
                </span>
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
