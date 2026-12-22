import React, { useCallback, useEffect, useMemo, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  ArrowDown,
  ArrowUp,
  BookOpen,
  Check,
  ExternalLink,
  FileText,
  GripVertical,
  History,
  Image as ImageIcon,
  Loader2,
  LogOut,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Trash2,
} from 'lucide-react';
import type {
  GoogleDocFileSummary,
  NoteItem,
  NoteMediaItem,
  NoteSortMode,
  NoteTemplateId,
  ProfileId,
  TaskCategory,
} from '../types/planner';
import {
  deleteNoteDraft,
  formatDraftTimeLabel,
  isDraftMeaningfullyDifferentFromNote,
  loadAllNoteDrafts,
  NEW_NOTE_DRAFT_KEY,
  type NoteDraftRecord,
} from '../utils/noteDraftStorage';
import { summarizeNoteMedia } from '../utils/noteMediaStorage';
import {
  formatIndonesianShortDate,
  getNoteTemplate,
  NOTE_CATEGORIES,
  normalizeNoteCategory,
  sortNotes,
  stripMarkdownPreview,
} from '../utils/notesLogic';
import {
  clearWorkspaceToken,
  describeGoogleAuthError,
  initGoogleAuth,
  signInWithGoogleWorkspace,
  signInWithGoogleWorkspaceRedirect,
  signOutGoogleWorkspace,
  type GoogleAuthErrorInfo,
} from '../utils/googleAuth';
import {
  getGoogleDocUrl,
  GoogleApiDisabledError,
  GoogleApiFriendlyError,
  GoogleWorkspaceAuthError,
  listAppGoogleDocs,
  type SyncNotesResult,
} from '../utils/googleDocsClient';
import { GoogleSignInButton } from './GoogleSignInButton';
import { NoteEditorView } from './NoteEditorView';
import { GoogleDocsSyncModal, type DocsSyncScope } from './GoogleDocsSyncModal';

const CATEGORY_OPTIONS: ('Semua' | TaskCategory)[] = ['Semua', ...NOTE_CATEGORIES];

const SORT_LABELS: Record<NoteSortMode, string> = {
  manual: 'Urutan Manual (Bab)',
  updated_desc: 'Terbaru Diperbarui',
  title_asc: 'Judul A–Z',
  category: 'Kategori',
};

interface NotesViewProps {
  profile: ProfileId;
  notes: NoteItem[];
  localSyncedDocs: GoogleDocFileSummary[];
  onCreateNote: (payload: {
    title: string;
    category: TaskCategory;
    templateId: NoteTemplateId;
    content: string;
    tags: string[];
    attachments?: NoteMediaItem[];
  }) => NoteItem | void;
  onUpdateNote: (
    noteId: string,
    payload: {
      title: string;
      category: TaskCategory;
      templateId: NoteTemplateId;
      content: string;
      tags: string[];
      attachments?: NoteMediaItem[];
    }
  ) => NoteItem | void;
  onDeleteNote: (noteId: string) => void;
  onMoveNote: (noteId: string, direction: 'up' | 'down') => void;
  onReorderNotes: (draggedId: string, targetId: string) => void;
  onStampSyncedNotes: (noteIds: string[], docId: string, docTitle: string) => void;
  onNotify: (title: string, message: string, variant?: 'success' | 'info' | 'warning') => void;
}

export const NotesView: React.FC<NotesViewProps> = ({
  profile,
  notes,
  localSyncedDocs,
  onCreateNote,
  onUpdateNote,
  onDeleteNote,
  onMoveNote,
  onReorderNotes,
  onStampSyncedNotes,
  onNotify,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<'Semua' | TaskCategory>('Semua');
  const [sortMode, setSortMode] = useState<NoteSortMode>('manual');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [draggedId, setDraggedId] = useState<string | null>(null);
  const [dragOverId, setDragOverId] = useState<string | null>(null);

  // Full-page note reader/editor
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingNote, setEditingNote] = useState<NoteItem | null>(null);
  const [editorTemplateId, setEditorTemplateId] = useState<NoteTemplateId>('bab');
  const [editorInitialMode, setEditorInitialMode] = useState<'read' | 'write'>('read');
  const [editorInitialDraft, setEditorInitialDraft] = useState<NoteDraftRecord | null>(null);
  const [editorSessionKey, setEditorSessionKey] = useState(0);
  const [draftsMap, setDraftsMap] = useState<Record<string, NoteDraftRecord>>(() =>
    loadAllNoteDrafts(profile)
  );

  // Delete confirmation modal
  const [deleteTarget, setDeleteTarget] = useState<NoteItem | null>(null);

  // Google Workspace Auth & Drive docs state
  const [googleUser, setGoogleUser] = useState<User | null>(null);
  const [accessToken, setAccessToken] = useState<string | null>(null);
  const [isCheckingAuth, setIsCheckingAuth] = useState(true);
  const [isSigningIn, setIsSigningIn] = useState(false);
  const [authError, setAuthError] = useState<GoogleAuthErrorInfo | null>(null);
  const [docsList, setDocsList] = useState<GoogleDocFileSummary[]>([]);
  const [isLoadingDocs, setIsLoadingDocs] = useState(false);
  const [docsError, setDocsError] = useState<{
    message: string;
    rawDetail?: string;
  } | null>(null);
  const [disabledApiNotice, setDisabledApiNotice] = useState<{
    serviceName: 'drive' | 'docs';
    enableUrl: string;
    message: string;
    rawDetail?: string;
  } | null>(null);

  // Google Docs sync modal
  const [syncModalOpen, setSyncModalOpen] = useState(false);
  const [syncScope, setSyncScope] = useState<DocsSyncScope>('all');
  const [syncSingleNoteId, setSyncSingleNoteId] = useState<string | null>(null);

  // Merge live Drive docs with locally recorded BelajarKu synced docs (deduped by id)
  const mergedDocsList = useMemo(() => {
    const map = new Map<string, GoogleDocFileSummary>();
    for (const doc of docsList) {
      map.set(doc.id, doc);
    }
    for (const doc of localSyncedDocs) {
      if (!map.has(doc.id)) {
        map.set(doc.id, doc);
      }
    }
    return Array.from(map.values()).sort((a, b) =>
      (b.modifiedTime || '').localeCompare(a.modifiedTime || '')
    );
  }, [docsList, localSyncedDocs]);

  const fetchDocs = useCallback(async (token: string) => {
    setIsLoadingDocs(true);
    setDocsError(null);
    setDisabledApiNotice(null);
    try {
      const files = await listAppGoogleDocs(token);
      setDocsList(files);
    } catch (err) {
      if (err instanceof GoogleWorkspaceAuthError) {
        clearWorkspaceToken();
        setAccessToken(null);
        setAuthError({
          message: err.message,
          rawDetail: 'HTTP 401: Access token expired or revoked',
          isPopupBlocked: false,
        });
        setDocsList([]);
      } else if (err instanceof GoogleApiDisabledError) {
        setDisabledApiNotice({
          serviceName: err.serviceName,
          enableUrl: err.enableUrl,
          message: err.message,
          rawDetail: err.rawMessage,
        });
      } else if (err instanceof GoogleApiFriendlyError) {
        setDocsError({
          message: err.message,
          rawDetail: err.rawMessage,
        });
      } else {
        setDocsError({
          message: 'Tidak dapat memuat daftar dokumen Google Docs saat ini. Silakan coba lagi.',
          rawDetail: err instanceof Error ? err.message : undefined,
        });
      }
    } finally {
      setIsLoadingDocs(false);
    }
  }, []);

  useEffect(() => {
    const unsubscribe = initGoogleAuth(
      (signedInUser, token) => {
        setGoogleUser(signedInUser);
        setAccessToken(token);
        setAuthError(null);
        setIsCheckingAuth(false);
        void fetchDocs(token);
      },
      () => {
        setGoogleUser(null);
        setAccessToken(null);
        setDocsList([]);
        setIsCheckingAuth(false);
      },
      (errInfo) => {
        setAuthError(errInfo);
        setIsCheckingAuth(false);
      }
    );
    return unsubscribe;
  }, [fetchDocs]);

  const handleGoogleSignIn = async () => {
    setIsSigningIn(true);
    setAuthError(null);
    try {
      const res = await signInWithGoogleWorkspace();
      if (res) {
        setGoogleUser(res.user);
        setAccessToken(res.accessToken);
        onNotify(
          'Google Docs Terhubung',
          `Berhasil masuk sebagai ${res.user.email || 'akun Google'}.`,
          'success'
        );
        await fetchDocs(res.accessToken);
      }
    } catch (err) {
      setAuthError(describeGoogleAuthError(err));
    } finally {
      setIsSigningIn(false);
    }
  };

  const handleGoogleSignInRedirect = async () => {
    setIsSigningIn(true);
    setAuthError(null);
    try {
      await signInWithGoogleWorkspaceRedirect();
    } catch (err) {
      setAuthError(describeGoogleAuthError(err));
      setIsSigningIn(false);
    }
  };

  const handleGoogleSignOut = async () => {
    await signOutGoogleWorkspace();
    setGoogleUser(null);
    setAccessToken(null);
    setDocsList([]);
    onNotify('Akun Google Dilepas', 'Koneksi Google Docs telah diputus.', 'info');
  };

  const filteredNotes = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const matched = notes.filter((n) => {
      const cat = normalizeNoteCategory(n.category);
      if (categoryFilter !== 'Semua' && cat !== categoryFilter) return false;
      if (!q) return true;
      return (
        n.title.toLowerCase().includes(q) ||
        n.content.toLowerCase().includes(q) ||
        cat.toLowerCase().includes(q) ||
        n.tags.some((t) => t.toLowerCase().includes(q))
      );
    });
    return sortNotes(matched, sortMode);
  }, [notes, searchQuery, categoryFilter, sortMode]);

  const activeSelectedIds = selectedIds.filter((id) => notes.some((n) => n.id === id));

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const openSyncModal = (scope: DocsSyncScope, singleId?: string) => {
    setSyncScope(scope);
    setSyncSingleNoteId(singleId || null);
    setSyncModalOpen(true);
  };

  const refreshDrafts = useCallback(() => {
    setDraftsMap(loadAllNoteDrafts(profile));
  }, [profile]);

  useEffect(() => {
    refreshDrafts();
  }, [refreshDrafts, editorOpen, notes.length]);

  const unfinishedNewDraft = useMemo(() => {
    const raw = draftsMap[NEW_NOTE_DRAFT_KEY];
    if (!raw) return null;
    return isDraftMeaningfullyDifferentFromNote(raw, null) ? raw : null;
  }, [draftsMap]);

  const handleOpenNewNote = (tplId: NoteTemplateId = 'bab') => {
    setEditingNote(null);
    setEditorTemplateId(tplId);
    setEditorInitialMode('read');
    setEditorInitialDraft(null);
    setEditorSessionKey((k) => k + 1);
    setEditorOpen(true);
  };

  const handleResumeNewDraft = (draft: NoteDraftRecord) => {
    setEditingNote(null);
    setEditorTemplateId(draft.templateId);
    setEditorInitialMode('read');
    setEditorInitialDraft(draft);
    setEditorSessionKey((k) => k + 1);
    setEditorOpen(true);
  };

  const handleDiscardNewDraft = () => {
    deleteNoteDraft(profile, null);
    refreshDrafts();
  };

  const handleOpenExistingNote = (note: NoteItem, mode: 'read' | 'write') => {
    setEditingNote(note);
    setEditorInitialMode(mode);
    setEditorInitialDraft(null);
    setEditorSessionKey((k) => k + 1);
    setEditorOpen(true);
  };

  const handleSyncComplete = (result: SyncNotesResult, syncedIds: string[]) => {
    onStampSyncedNotes(syncedIds, result.documentId, result.title);
    onNotify(
      'Sinkronisasi Google Docs Berhasil',
      `${result.noteCount} catatan tersimpan di "${result.title}".`,
      'success'
    );
    if (accessToken && !disabledApiNotice) {
      void fetchDocs(accessToken);
    }
  };

  const canReorder = sortMode === 'manual' && !searchQuery.trim() && categoryFilter === 'Semua';

  if (editorOpen) {
    return (
      <NoteEditorView
        key={editorSessionKey}
        profile={profile}
        editingNote={editingNote}
        initialTemplateId={editorTemplateId}
        initialMode={editorInitialMode}
        initialDraft={editorInitialDraft}
        totalNotesCount={notes.length}
        onCancel={() => {
          setEditorOpen(false);
          setEditingNote(null);
          setEditorInitialDraft(null);
          refreshDrafts();
        }}
        onSave={(payload) => {
          const saved = editingNote
            ? onUpdateNote(editingNote.id, payload)
            : onCreateNote(payload);
          if (saved) {
            setEditingNote(saved);
          }
          setEditorInitialDraft(null);
          refreshDrafts();
          return saved;
        }}
      />
    );
  }

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-[#1F2329] dark:text-[#F3F4F6]">
            Catatan & Referensi Buku
          </h1>
          <p className="text-sm text-[#6B7280] dark:text-[#9CA3AF] mt-0.5">
            {notes.length} catatan tersimpan · Atur urutan bab dan gabungkan ke Google Docs.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() =>
              openSyncModal(activeSelectedIds.length > 0 ? 'selected' : 'all')
            }
            disabled={notes.length === 0}
            className="inline-flex items-center gap-2 px-3.5 py-2.5 rounded-xl border border-[#E5E7EB] dark:border-[#34363C] bg-white dark:bg-[#1E1F22] text-xs sm:text-sm font-medium text-[#1F2329] dark:text-[#F3F4F6] hover:bg-[#F5F6F8] dark:hover:bg-[#26282C] transition-colors cursor-pointer disabled:opacity-50"
          >
            <FileText className="w-4 h-4 text-[#4285F4]" />
            <span>
              {activeSelectedIds.length > 0
                ? `Gabungkan (${activeSelectedIds.length}) ke Docs`
                : 'Sinkron Google Docs'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => handleOpenNewNote('bab')}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#DE4C3A] text-white text-xs sm:text-sm font-semibold hover:bg-[#C93F2E] transition-colors cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Catatan Baru</span>
          </button>
        </div>
      </div>

      {/* Google Docs Connection & Synced Books Panel */}
      <section className="rounded-2xl border border-[#E5E7EB] dark:border-[#2E3035] bg-white dark:bg-[#1E1F22] p-4 sm:p-5 space-y-3">
        {isCheckingAuth ? (
          <div className="flex items-center gap-2 text-sm text-[#6B7280] dark:text-[#9CA3AF]">
            <Loader2 className="w-4 h-4 animate-spin" />
            <span>Memeriksa status koneksi Google Docs...</span>
          </div>
        ) : !accessToken ? (
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-[#4285F4]/12 text-[#4285F4] flex items-center justify-center shrink-0">
                <FileText className="w-5 h-5" />
              </div>
              <div className="space-y-0.5">
                <h2 className="text-sm font-semibold text-[#1F2329] dark:text-[#F3F4F6]">
                  Hubungkan Google Docs untuk Menyusun Buku
                </h2>
                <p className="text-xs text-[#6B7280] dark:text-[#9CA3AF] leading-relaxed">
                  Masuk dengan Google agar dapat menggabungkan satu, beberapa, atau semua catatan
                  menjadi dokumen materi rapi di Google Docs dan Google Drive Anda.
                </p>
                {authError && (
                  <div className="mt-2 rounded-xl border border-[#DE4C3A]/30 bg-[#FFF5F3] dark:bg-[#2F1D1B] p-3 text-xs text-[#991B1B] dark:text-[#FCA5A5] space-y-2 min-w-0 overflow-hidden">
                    <p className="leading-relaxed break-words [overflow-wrap:anywhere]">
                      {authError.message}
                    </p>
                    {authError.isPopupBlocked && (
                      <button
                        type="button"
                        onClick={() => void handleGoogleSignInRedirect()}
                        disabled={isSigningIn}
                        className="inline-flex items-center justify-center px-3 py-1.5 rounded-lg border border-[#DE4C3A]/45 bg-white dark:bg-[#1E1F22] text-[#DE4C3A] text-xs font-semibold hover:bg-[#DE4C3A]/8 cursor-pointer disabled:opacity-50"
                      >
                        Coba Tanpa Pop-up
                      </button>
                    )}
                    {authError.unauthorizedDomain && (
                      <div className="flex flex-wrap items-center gap-2 pt-0.5">
                        <button
                          type="button"
                          onClick={() => {
                            if (navigator.clipboard && authError.unauthorizedDomain) {
                              void navigator.clipboard
                                .writeText(authError.unauthorizedDomain)
                                .then(() =>
                                  onNotify(
                                    'Domain Disalin',
                                    `"${authError.unauthorizedDomain}" siap ditempel di Authorized domains Firebase.`,
                                    'success'
                                  )
                                )
                                .catch(() => {});
                            }
                          }}
                          className="inline-flex items-center justify-center px-3 py-1.5 rounded-lg border border-[#DE4C3A]/45 bg-white dark:bg-[#1E1F22] text-[#DE4C3A] text-xs font-semibold hover:bg-[#DE4C3A]/8 cursor-pointer"
                        >
                          Salin Domain
                        </button>
                        {authError.firebaseSettingsUrl && (
                          <a
                            href={authError.firebaseSettingsUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#DE4C3A] text-white text-xs font-semibold hover:bg-[#C93F2E] transition-colors"
                          >
                            <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                            <span>Buka Pengaturan Firebase</span>
                          </a>
                        )}
                      </div>
                    )}
                    {authError.rawDetail && (
                      <details className="pt-1 border-t border-[#DE4C3A]/20">
                        <summary className="cursor-pointer font-medium select-none">
                          Detail teknis
                        </summary>
                        <p className="mt-1 text-[11px] font-mono whitespace-pre-wrap break-words [overflow-wrap:anywhere]">
                          {authError.rawDetail}
                        </p>
                      </details>
                    )}
                  </div>
                )}
              </div>
            </div>
            <div className="shrink-0">
              <GoogleSignInButton onClick={handleGoogleSignIn} loading={isSigningIn} />
            </div>
          </div>
        ) : (
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0 flex-1">
                <div className="w-8 h-8 rounded-xl bg-[#4285F4]/12 text-[#4285F4] flex items-center justify-center shrink-0">
                  <FileText className="w-4 h-4" />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-xs sm:text-sm font-semibold text-[#1F2329] dark:text-[#F3F4F6] truncate">
                    Google Docs Terhubung
                  </p>
                  <p className="text-[11px] text-[#6B7280] dark:text-[#9CA3AF] truncate">
                    {googleUser?.email || 'Akun Google aktif'}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => void fetchDocs(accessToken)}
                  disabled={isLoadingDocs}
                  title="Segarkan daftar dokumen"
                  aria-label="Segarkan daftar dokumen Google Docs"
                  className="inline-flex items-center gap-1 px-2 sm:px-2.5 py-1.5 rounded-lg border border-[#E5E7EB] dark:border-[#34363C] text-xs font-medium text-[#4B5563] dark:text-[#D1D5DB] hover:bg-[#F5F6F8] dark:hover:bg-[#26282C] cursor-pointer disabled:opacity-50 min-h-[34px]"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${isLoadingDocs ? 'animate-spin' : ''}`} />
                  <span className="hidden sm:inline">Segarkan</span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleGoogleSignOut()}
                  title="Putuskan koneksi Google Docs"
                  aria-label="Putuskan koneksi Google Docs"
                  className="inline-flex items-center gap-1 px-2 sm:px-2.5 py-1.5 rounded-lg border border-[#E5E7EB] dark:border-[#34363C] text-xs font-medium text-[#6B7280] dark:text-[#9CA3AF] hover:text-[#DE4C3A] hover:border-[#DE4C3A]/40 cursor-pointer min-h-[34px]"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Putuskan</span>
                </button>
              </div>
            </div>

            {disabledApiNotice && (
              <div className="rounded-xl border border-amber-300 dark:border-amber-700/50 bg-amber-50 dark:bg-amber-950/30 p-3.5 text-xs text-amber-900 dark:text-amber-100 space-y-2.5 min-w-0 overflow-hidden">
                <p className="leading-relaxed break-words [overflow-wrap:anywhere]">
                  {disabledApiNotice.message}
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  <a
                    href={disabledApiNotice.enableUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-600 text-white font-semibold hover:bg-amber-700 transition-colors max-w-full"
                  >
                    <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">
                      Aktifkan{' '}
                      {disabledApiNotice.serviceName === 'drive'
                        ? 'Google Drive API'
                        : 'Google Docs API'}
                    </span>
                  </a>
                  <button
                    type="button"
                    onClick={() => void fetchDocs(accessToken)}
                    className="px-2.5 py-1.5 rounded-lg border border-amber-400/60 dark:border-amber-600/60 font-medium hover:bg-amber-100/70 dark:hover:bg-amber-900/40 cursor-pointer"
                  >
                    Coba Lagi
                  </button>
                </div>
                {disabledApiNotice.rawDetail && (
                  <details className="pt-1 border-t border-amber-300/60 dark:border-amber-700/40">
                    <summary className="cursor-pointer font-medium text-amber-800 dark:text-amber-200 select-none">
                      Detail teknis
                    </summary>
                    <p className="mt-1.5 text-[11px] font-mono leading-relaxed text-amber-900/85 dark:text-amber-100/85 break-words [overflow-wrap:anywhere]">
                      {disabledApiNotice.rawDetail}
                    </p>
                  </details>
                )}
              </div>
            )}

            {isLoadingDocs ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                {[0, 1].map((i) => (
                  <div
                    key={i}
                    className="h-12 rounded-xl bg-[#F5F6F8] dark:bg-[#26282C] animate-pulse"
                  />
                ))}
              </div>
            ) : docsError ? (
              <div className="rounded-xl border border-amber-300 dark:border-amber-700/50 bg-amber-50 dark:bg-amber-950/30 p-3 text-xs text-amber-800 dark:text-amber-200 space-y-2 min-w-0 overflow-hidden">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <span className="flex-1 min-w-0 break-words [overflow-wrap:anywhere] leading-relaxed">
                    {docsError.message}
                  </span>
                  <button
                    type="button"
                    onClick={() => void fetchDocs(accessToken)}
                    className="font-semibold underline cursor-pointer shrink-0"
                  >
                    Coba lagi
                  </button>
                </div>
                {docsError.rawDetail && (
                  <details className="pt-1 border-t border-amber-300/60 dark:border-amber-700/40">
                    <summary className="cursor-pointer font-medium select-none">
                      Detail teknis
                    </summary>
                    <p className="mt-1 text-[11px] font-mono break-words [overflow-wrap:anywhere]">
                      {docsError.rawDetail}
                    </p>
                  </details>
                )}
              </div>
            ) : mergedDocsList.length > 0 ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                {mergedDocsList.slice(0, 6).map((doc) => (
                  <a
                    key={doc.id}
                    href={doc.webViewLink || getGoogleDocUrl(doc.id)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl border border-[#E5E7EB] dark:border-[#34363C] hover:border-[#4285F4]/60 bg-[#FAFAFB] dark:bg-[#18191A] transition-colors min-w-0"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-[#1F2329] dark:text-[#F3F4F6] truncate">
                        {doc.name}
                      </p>
                      {doc.modifiedTime && (
                        <p className="text-[11px] text-[#6B7280] dark:text-[#9CA3AF]">
                          Diubah {formatIndonesianShortDate(doc.modifiedTime)}
                        </p>
                      )}
                    </div>
                    <ExternalLink className="w-3.5 h-3.5 text-[#4285F4] shrink-0" />
                  </a>
                ))}
              </div>
            ) : !disabledApiNotice ? (
              <p className="text-xs text-[#6B7280] dark:text-[#9CA3AF] break-words">
                Belum ada dokumen Google Docs yang dibuat dari BelajarKu. Klik{' '}
                <strong>Sinkron Google Docs</strong> untuk membuat dokumen materi pertama Anda.
              </p>
            ) : null}
          </div>
        )}
      </section>

      {/* Filter, Search, Sort & Selection Controls */}
      <div className="flex flex-col md:flex-row md:items-center gap-2.5">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-[#9CA3AF] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Cari judul, isi catatan, atau tag..."
            className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-[#E5E7EB] dark:border-[#2E3035] bg-white dark:bg-[#1E1F22] text-sm text-[#1F2329] dark:text-[#F3F4F6] placeholder:text-[#9CA3AF] focus:outline-none focus:border-[#DE4C3A]"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Filter kategori catatan"
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value as 'Semua' | TaskCategory)}
            className="px-3 py-2.5 rounded-xl border border-[#E5E7EB] dark:border-[#2E3035] bg-white dark:bg-[#1E1F22] text-xs font-medium text-[#374151] dark:text-[#D1D5DB] focus:outline-none focus:border-[#DE4C3A]"
          >
            {CATEGORY_OPTIONS.map((cat) => (
              <option key={cat} value={cat}>
                {cat === 'Semua' ? 'Semua Kategori' : cat}
              </option>
            ))}
          </select>

          <select
            aria-label="Urutkan catatan"
            value={sortMode}
            onChange={(e) => setSortMode(e.target.value as NoteSortMode)}
            className="px-3 py-2.5 rounded-xl border border-[#E5E7EB] dark:border-[#2E3035] bg-white dark:bg-[#1E1F22] text-xs font-medium text-[#374151] dark:text-[#D1D5DB] focus:outline-none focus:border-[#DE4C3A]"
          >
            {(Object.keys(SORT_LABELS) as NoteSortMode[]).map((mode) => (
              <option key={mode} value={mode}>
                {SORT_LABELS[mode]}
              </option>
            ))}
          </select>

          {activeSelectedIds.length > 0 && (
            <button
              type="button"
              onClick={() => setSelectedIds([])}
              className="px-3 py-2.5 rounded-xl border border-[#E5E7EB] dark:border-[#34363C] text-xs font-medium text-[#6B7280] dark:text-[#9CA3AF] hover:bg-[#F5F6F8] dark:hover:bg-[#26282C] cursor-pointer"
            >
              Batal pilih ({activeSelectedIds.length})
            </button>
          )}
        </div>
      </div>

      {!canReorder && sortMode !== 'manual' && notes.length > 1 && (
        <p className="text-xs text-[#6B7280] dark:text-[#9CA3AF] break-words">
          Ubah pilihan urut ke <strong>Urutan Manual (Bab)</strong> tanpa filter untuk menggeser
          dan mengubah urutan catatan.
        </p>
      )}

      {/* Clear legend distinguishing Bab, Kategori, and Tag */}
      {notes.length > 0 && (
        <div className="rounded-xl border border-[#E5E7EB] dark:border-[#2E3035] bg-[#FAFAFB] dark:bg-[#1B1C1F] px-3.5 py-2.5 text-[11px] text-[#6B7280] dark:text-[#9CA3AF] flex flex-wrap gap-x-4 gap-y-1 leading-relaxed">
          <span>
            <strong className="text-[#DE4C3A]">Bab</strong> = urutan materi di buku
          </span>
          <span>
            <strong className="text-[#374151] dark:text-[#D1D5DB]">Kategori</strong> = mata pelajaran utama
          </span>
          <span>
            <strong className="text-[#374151] dark:text-[#D1D5DB]">#Tag</strong> = kata kunci pencarian
          </span>
        </div>
      )}

      {/* Unfinished New Note Draft Recovery Strip */}
      {unfinishedNewDraft && (
        <div className="rounded-2xl border border-amber-300 dark:border-amber-700/50 bg-amber-50 dark:bg-amber-950/30 p-3.5 sm:p-4 flex flex-wrap items-center justify-between gap-3 text-xs text-amber-900 dark:text-amber-100">
          <div className="flex items-start gap-2.5 min-w-0 flex-1">
            <History className="w-4 h-4 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
            <div className="space-y-0.5 min-w-0">
              <p className="font-semibold">
                Draf catatan baru belum disimpan ({formatDraftTimeLabel(unfinishedNewDraft.savedAt)})
              </p>
              <p className="text-amber-800/90 dark:text-amber-200/90 truncate">
                {unfinishedNewDraft.title.trim()
                  ? unfinishedNewDraft.title.trim()
                  : stripMarkdownPreview(unfinishedNewDraft.content, 90)}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleDiscardNewDraft}
              className="px-3 py-1.5 rounded-xl border border-amber-400/60 dark:border-amber-600/60 font-medium hover:bg-amber-100/70 dark:hover:bg-amber-900/40 cursor-pointer"
            >
              Hapus Draf
            </button>
            <button
              type="button"
              onClick={() => handleResumeNewDraft(unfinishedNewDraft)}
              className="px-3.5 py-1.5 rounded-xl bg-amber-600 text-white font-semibold hover:bg-amber-700 cursor-pointer"
            >
              Lanjutkan Draf
            </button>
          </div>
        </div>
      )}

      {/* Notes List */}
      {filteredNotes.length === 0 ? (
        <div className="rounded-2xl border border-[#E5E7EB] dark:border-[#2E3035] bg-white dark:bg-[#1E1F22] p-10 text-center space-y-3">
          <div className="w-12 h-12 rounded-2xl bg-[#DE4C3A]/10 text-[#DE4C3A] flex items-center justify-center mx-auto">
            <BookOpen className="w-6 h-6" />
          </div>
          <div className="space-y-1">
            <h3 className="text-sm font-semibold text-[#1F2329] dark:text-[#F3F4F6]">
              {notes.length === 0 ? 'Belum ada catatan tersimpan' : 'Catatan tidak ditemukan'}
            </h3>
            <p className="text-xs text-[#6B7280] dark:text-[#9CA3AF]">
              {notes.length === 0
                ? 'Ketuk tombol Catatan Baru di atas, lalu pilih template yang Anda inginkan untuk mulai menulis.'
                : 'Coba ubah kata kunci pencarian atau filter kategori.'}
            </p>
          </div>
          {notes.length === 0 && (
            <button
              type="button"
              onClick={() => handleOpenNewNote('bab')}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#DE4C3A] text-white text-xs font-semibold hover:bg-[#C93F2E] cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Buat Catatan Pertama</span>
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-2.5">
          {filteredNotes.map((note, idx) => {
            const isSelected = activeSelectedIds.includes(note.id);
            const isDragTarget = dragOverId === note.id && draggedId !== note.id;
            const tpl = getNoteTemplate(note.templateId);
            return (
              <article
                key={note.id}
                draggable={canReorder}
                onDragStart={() => setDraggedId(note.id)}
                onDragOver={(e) => {
                  if (!canReorder) return;
                  e.preventDefault();
                  setDragOverId(note.id);
                }}
                onDragLeave={() => setDragOverId(null)}
                onDrop={(e) => {
                  if (!canReorder || !draggedId) return;
                  e.preventDefault();
                  onReorderNotes(draggedId, note.id);
                  setDraggedId(null);
                  setDragOverId(null);
                }}
                onDragEnd={() => {
                  setDraggedId(null);
                  setDragOverId(null);
                }}
                className={`rounded-2xl border bg-white dark:bg-[#1E1F22] p-4 transition-all ${
                  isDragTarget
                    ? 'border-[#DE4C3A] ring-2 ring-[#DE4C3A]/20'
                    : isSelected
                      ? 'border-[#DE4C3A]/70'
                      : 'border-[#E5E7EB] dark:border-[#2E3035]'
                }`}
              >
                <div className="flex items-start gap-3">
                  {/* Selection checkbox + drag handle */}
                  <div className="flex flex-col items-center gap-2 pt-0.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => toggleSelect(note.id)}
                      aria-label={`Pilih catatan ${note.title}`}
                      className={`w-5 h-5 rounded-md border flex items-center justify-center transition-colors cursor-pointer ${
                        isSelected
                          ? 'bg-[#DE4C3A] border-[#DE4C3A] text-white'
                          : 'border-[#D1D5DB] dark:border-[#4B5563] hover:border-[#DE4C3A]'
                      }`}
                    >
                      {isSelected && <Check className="w-3.5 h-3.5" />}
                    </button>
                    {canReorder && (
                      <span
                        title="Seret untuk mengubah urutan"
                        className="hidden sm:flex text-[#9CA3AF] hover:text-[#4B5563] dark:hover:text-[#D1D5DB] cursor-grab active:cursor-grabbing"
                      >
                        <GripVertical className="w-4 h-4" />
                      </span>
                    )}
                  </div>

                  {/* Content summary — tap to open in comfortable read mode */}
                  <div
                    className="flex-1 min-w-0 cursor-pointer"
                    onClick={() => handleOpenExistingNote(note, 'read')}
                  >
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 mb-1">
                      <span className="text-[11px] font-semibold text-[#DE4C3A] tabular-nums">
                        Bab {canReorder ? idx + 1 : note.order + 1}
                      </span>
                      <span className="text-[#D1D5DB] dark:text-[#4B5563]">·</span>
                      <span className="text-[11px] font-medium text-[#374151] dark:text-[#D1D5DB]">
                        Kategori: {normalizeNoteCategory(note.category)}
                      </span>
                      <span className="text-[#D1D5DB] dark:text-[#4B5563]">·</span>
                      <span className="text-[11px] text-[#6B7280] dark:text-[#9CA3AF]">
                        {tpl.shortLabel}
                      </span>
                      {note.updatedAt && (
                        <>
                          <span className="text-[#D1D5DB] dark:text-[#4B5563]">·</span>
                          <span className="text-[11px] text-[#9CA3AF]">
                            {formatIndonesianShortDate(note.updatedAt)}
                          </span>
                        </>
                      )}
                      {note.syncedDocTitle && (
                        <span className="text-[11px] text-[#4285F4] font-medium break-words">
                          · Docs: {note.syncedDocTitle}
                        </span>
                      )}
                      {note.attachments && note.attachments.length > 0 && (
                        <span className="inline-flex items-center gap-1 text-[11px] text-[#DE4C3A] font-medium">
                          <span>·</span>
                          <ImageIcon className="w-3 h-3 shrink-0" />
                          <span>{summarizeNoteMedia(note.attachments)}</span>
                        </span>
                      )}
                      {(() => {
                        const d = draftsMap[note.id];
                        return d && isDraftMeaningfullyDifferentFromNote(d, note) ? (
                          <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-600 dark:text-amber-400">
                            <span>·</span>
                            <History className="w-3 h-3 shrink-0" />
                            <span>Ada draf</span>
                          </span>
                        ) : null;
                      })()}
                    </div>

                    <h3 className="text-sm sm:text-[15px] font-semibold text-[#1F2329] dark:text-[#F3F4F6] break-words">
                      {note.title}
                    </h3>

                    <p className="text-xs text-[#6B7280] dark:text-[#9CA3AF] mt-1 leading-relaxed line-clamp-2 break-words">
                      {stripMarkdownPreview(note.content)}
                    </p>

                    {note.tags.length > 0 && (
                      <div className="flex flex-wrap items-center gap-1.5 mt-2">
                        <span className="text-[10px] font-medium text-[#9CA3AF] uppercase tracking-wide">
                          Tag:
                        </span>
                        {note.tags.slice(0, 4).map((tag) => (
                          <span
                            key={tag}
                            className="text-[11px] text-[#6B7280] dark:text-[#9CA3AF] bg-[#F5F6F8] dark:bg-[#26282C] px-2 py-0.5 rounded-md break-all"
                          >
                            #{tag}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Desktop inline actions */}
                  <div className="hidden sm:flex items-center gap-1 shrink-0">
                    {canReorder && (
                      <div className="flex items-center gap-0.5">
                        <button
                          type="button"
                          onClick={() => onMoveNote(note.id, 'up')}
                          disabled={idx === 0}
                          title="Geser ke atas"
                          aria-label={`Geser ${note.title} ke atas`}
                          className="p-1.5 rounded-lg text-[#6B7280] hover:bg-[#F5F6F8] dark:hover:bg-[#26282C] disabled:opacity-30 cursor-pointer"
                        >
                          <ArrowUp className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onMoveNote(note.id, 'down')}
                          disabled={idx === filteredNotes.length - 1}
                          title="Geser ke bawah"
                          aria-label={`Geser ${note.title} ke bawah`}
                          className="p-1.5 rounded-lg text-[#6B7280] hover:bg-[#F5F6F8] dark:hover:bg-[#26282C] disabled:opacity-30 cursor-pointer"
                        >
                          <ArrowDown className="w-4 h-4" />
                        </button>
                      </div>
                    )}
                    <button
                      type="button"
                      onClick={() => openSyncModal('single', note.id)}
                      title="Kirim ke Google Docs"
                      aria-label={`Kirim ${note.title} ke Google Docs`}
                      className="p-1.5 rounded-lg text-[#4285F4] hover:bg-[#4285F4]/10 cursor-pointer"
                    >
                      <FileText className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleOpenExistingNote(note, 'write')}
                      title="Edit catatan"
                      aria-label={`Edit ${note.title}`}
                      className="p-1.5 rounded-lg text-[#6B7280] hover:bg-[#F5F6F8] dark:hover:bg-[#26282C] cursor-pointer"
                    >
                      <Pencil className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(note)}
                      title="Hapus catatan"
                      aria-label={`Hapus ${note.title}`}
                      className="p-1.5 rounded-lg text-[#6B7280] hover:text-[#DE4C3A] hover:bg-[#DE4C3A]/10 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                {/* Mobile bottom action bar — prevents squishing note titles on narrow screens */}
                <div className="sm:hidden mt-3 pt-2.5 border-t border-[#F0F1F4] dark:border-[#2A2C31] flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1">
                    {canReorder && (
                      <>
                        <button
                          type="button"
                          onClick={() => onMoveNote(note.id, 'up')}
                          disabled={idx === 0}
                          aria-label={`Geser ${note.title} ke atas`}
                          className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg border border-[#E5E7EB] dark:border-[#34363C] text-[11px] font-medium text-[#4B5563] dark:text-[#D1D5DB] disabled:opacity-30 cursor-pointer"
                        >
                          <ArrowUp className="w-3.5 h-3.5" />
                          <span>Naik</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => onMoveNote(note.id, 'down')}
                          disabled={idx === filteredNotes.length - 1}
                          aria-label={`Geser ${note.title} ke bawah`}
                          className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg border border-[#E5E7EB] dark:border-[#34363C] text-[11px] font-medium text-[#4B5563] dark:text-[#D1D5DB] disabled:opacity-30 cursor-pointer"
                        >
                          <ArrowDown className="w-3.5 h-3.5" />
                          <span>Turun</span>
                        </button>
                      </>
                    )}
                  </div>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => openSyncModal('single', note.id)}
                      aria-label={`Kirim ${note.title} ke Google Docs`}
                      className="p-2 rounded-lg text-[#4285F4] hover:bg-[#4285F4]/10 cursor-pointer"
                    >
                      <FileText className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleOpenExistingNote(note, 'write')}
                      aria-label={`Edit ${note.title}`}
                      className="p-2 rounded-lg text-[#6B7280] hover:bg-[#F5F6F8] dark:hover:bg-[#26282C] cursor-pointer"
                    >
                      <Pencil className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(note)}
                      aria-label={`Hapus ${note.title}`}
                      className="p-2 rounded-lg text-[#6B7280] hover:text-[#DE4C3A] hover:bg-[#DE4C3A]/10 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Google Docs Sync Modal */}
      <GoogleDocsSyncModal
        isOpen={syncModalOpen}
        notes={notes}
        initialScope={syncScope}
        initialSingleNoteId={syncSingleNoteId}
        initialSelectedIds={activeSelectedIds}
        accessToken={accessToken}
        userEmail={googleUser?.email}
        isSigningIn={isSigningIn}
        authError={authError?.message ?? null}
        docsList={mergedDocsList}
        isLoadingDocs={isLoadingDocs}
        onSignIn={handleGoogleSignIn}
        onAuthExpired={(msg) => {
          clearWorkspaceToken();
          setAccessToken(null);
          setAuthError({
            message: msg,
            rawDetail: 'HTTP 401: Access token expired or revoked',
            isPopupBlocked: false,
          });
        }}
        onRefreshDocs={() => (accessToken ? fetchDocs(accessToken) : Promise.resolve())}
        onClose={() => setSyncModalOpen(false)}
        onSyncComplete={handleSyncComplete}
      />

      {/* Delete Confirmation Modal */}
      {deleteTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 backdrop-blur-[2px] p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-note-title"
        >
          <div className="w-full max-w-sm rounded-2xl border border-[#E5E7EB] dark:border-[#2E3035] bg-white dark:bg-[#1E1F22] p-5 space-y-4 shadow-xl">
            <div className="space-y-1.5">
              <h3
                id="delete-note-title"
                className="text-base font-semibold text-[#1F2329] dark:text-[#F3F4F6]"
              >
                Hapus catatan ini?
              </h3>
              <p className="text-xs text-[#6B7280] dark:text-[#9CA3AF] leading-relaxed">
                Catatan <strong className="text-[#1F2329] dark:text-white">“{deleteTarget.title}”</strong>{' '}
                akan dihapus dari BelajarKu. Dokumen yang sudah tersinkron di Google Docs tidak
                ikut terhapus.
              </p>
            </div>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="px-3.5 py-2 rounded-xl border border-[#E5E7EB] dark:border-[#34363C] text-xs font-medium text-[#4B5563] dark:text-[#D1D5DB] hover:bg-[#F5F6F8] dark:hover:bg-[#26282C] cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={() => {
                  onDeleteNote(deleteTarget.id);
                  setSelectedIds((prev) => prev.filter((id) => id !== deleteTarget.id));
                  setDeleteTarget(null);
                }}
                className="px-3.5 py-2 rounded-xl bg-[#DE4C3A] text-white text-xs font-semibold hover:bg-[#C93F2E] cursor-pointer"
              >
                Hapus Catatan
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
