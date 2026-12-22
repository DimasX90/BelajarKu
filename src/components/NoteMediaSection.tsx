import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Image as ImageIcon,
  Link2,
  Loader2,
  Maximize2,
  Plus,
  Trash2,
  Upload,
  Video,
  X,
} from 'lucide-react';
import type { NoteMediaItem, NoteMediaKind } from '../types/planner';
import {
  formatMediaFileSize,
  generateNoteMediaId,
  getNoteMediaBlob,
  parseExternalMediaUrl,
  saveNoteMediaBlob,
  validateLocalMediaFile,
} from '../utils/noteMediaStorage';

function useResolvedMediaUrl(item: NoteMediaItem): {
  src: string | null;
  loading: boolean;
  missing: boolean;
} {
  const [src, setSrc] = useState<string | null>(item.source === 'local' ? null : item.url || null);
  const [loading, setLoading] = useState(item.source === 'local');
  const [missing, setMissing] = useState(false);

  useEffect(() => {
    if (item.source !== 'local') {
      setSrc(item.url || null);
      setLoading(false);
      setMissing(!item.url);
      return;
    }

    let cancelled = false;
    let objectUrl: string | null = null;
    setLoading(true);
    setMissing(false);

    void getNoteMediaBlob(item.id).then((blob) => {
      if (cancelled) return;
      if (!blob) {
        setSrc(null);
        setMissing(true);
        setLoading(false);
        return;
      }
      objectUrl = URL.createObjectURL(blob);
      setSrc(objectUrl);
      setLoading(false);
    });

    return () => {
      cancelled = true;
      if (objectUrl) {
        URL.revokeObjectURL(objectUrl);
      }
    };
  }, [item.id, item.source, item.url]);

  return { src, loading, missing };
}

interface MediaCardProps {
  item: NoteMediaItem;
  compact?: boolean;
  onRemove?: (id: string) => void;
  onPreviewImage?: (src: string, item: NoteMediaItem) => void;
}

const NoteMediaCard: React.FC<MediaCardProps> = ({
  item,
  compact = false,
  onRemove,
  onPreviewImage,
}) => {
  const { src, loading, missing } = useResolvedMediaUrl(item);
  const [loadError, setLoadError] = useState(false);

  const sourceLabel =
    item.source === 'youtube'
      ? 'YouTube'
      : item.source === 'url'
        ? 'Tautan luar'
        : formatMediaFileSize(item.size) || 'Lokal';

  return (
    <figure className="rounded-xl border border-[#E5E7EB] dark:border-[#2E3035] bg-white dark:bg-[#1E1F22] overflow-hidden flex flex-col">
      <div
        className={`relative w-full bg-[#F3F4F6] dark:bg-[#121316] flex items-center justify-center overflow-hidden ${
          compact ? 'aspect-video max-h-36' : 'aspect-video max-h-72'
        }`}
      >
        {loading ? (
          <div className="flex items-center gap-2 text-xs text-[#6B7280] dark:text-[#9CA3AF]">
            <Loader2 className="w-4 h-4 animate-spin" />
            <span>Memuat media...</span>
          </div>
        ) : missing || loadError || !src ? (
          <div className="px-3 text-center space-y-1">
            {item.kind === 'video' ? (
              <Video className="w-5 h-5 mx-auto text-[#9CA3AF]" />
            ) : (
              <ImageIcon className="w-5 h-5 mx-auto text-[#9CA3AF]" />
            )}
            <p className="text-[11px] text-[#6B7280] dark:text-[#9CA3AF]">
              {missing
                ? 'File lokal tidak ditemukan di perangkat ini.'
                : 'Gagal memuat media dari tautan.'}
            </p>
          </div>
        ) : item.kind === 'image' ? (
          <>
            <img
              src={src}
              alt={item.name}
              loading="lazy"
              onError={() => setLoadError(true)}
              onClick={() => onPreviewImage?.(src, item)}
              className="w-full h-full object-cover cursor-zoom-in transition-transform duration-200 hover:scale-[1.02]"
            />
            {onPreviewImage && !compact && (
              <button
                type="button"
                onClick={() => onPreviewImage(src, item)}
                aria-label={`Perbesar gambar ${item.name}`}
                className="absolute bottom-2 right-2 p-1.5 rounded-lg bg-black/55 text-white hover:bg-black/75 transition-colors cursor-pointer"
              >
                <Maximize2 className="w-3.5 h-3.5" />
              </button>
            )}
          </>
        ) : item.source === 'youtube' ? (
          <iframe
            src={src}
            title={item.name}
            loading="lazy"
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
            allowFullScreen
            className="w-full h-full border-0"
          />
        ) : (
          <video
            src={src}
            controls
            playsInline
            preload="metadata"
            onError={() => setLoadError(true)}
            className="w-full h-full object-contain bg-black"
          />
        )}
      </div>

      <figcaption className="px-3 py-2 flex items-center justify-between gap-2 border-t border-[#F0F1F4] dark:border-[#2A2C31]">
        <div className="min-w-0 flex-1">
          <p className="text-xs font-medium text-[#1F2329] dark:text-[#F3F4F6] truncate">
            {item.name}
          </p>
          <p className="text-[10px] text-[#6B7280] dark:text-[#9CA3AF] flex items-center gap-1">
            {item.kind === 'video' ? (
              <Video className="w-3 h-3 shrink-0" />
            ) : (
              <ImageIcon className="w-3 h-3 shrink-0" />
            )}
            <span>
              {item.kind === 'video' ? 'Video' : 'Gambar'} · {sourceLabel}
            </span>
          </p>
        </div>

        {onRemove && (
          <button
            type="button"
            onClick={() => onRemove(item.id)}
            aria-label={`Hapus ${item.name}`}
            title="Hapus lampiran"
            className="p-1.5 rounded-lg text-[#6B7280] hover:text-[#DE4C3A] hover:bg-[#DE4C3A]/10 transition-colors cursor-pointer shrink-0"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        )}
      </figcaption>
    </figure>
  );
};

interface NoteMediaGalleryProps {
  attachments: NoteMediaItem[];
  compact?: boolean;
  onRemove?: (id: string) => void;
  onOpenAddModal?: () => void;
}

export const NoteMediaGallery: React.FC<NoteMediaGalleryProps> = ({
  attachments,
  compact = false,
  onRemove,
  onOpenAddModal,
}) => {
  const [lightbox, setLightbox] = useState<{ src: string; item: NoteMediaItem } | null>(null);

  useEffect(() => {
    if (!lightbox) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setLightbox(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [lightbox]);

  if (attachments.length === 0 && !onOpenAddModal) return null;

  return (
    <div className="space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs font-semibold text-[#374151] dark:text-[#D1D5DB] flex items-center gap-1.5">
          <ImageIcon className="w-3.5 h-3.5 text-[#DE4C3A] shrink-0" />
          <span>Lampiran Gambar &amp; Video ({attachments.length})</span>
        </p>
        {onOpenAddModal && (
          <button
            type="button"
            onClick={onOpenAddModal}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#DE4C3A]/35 bg-[#DE4C3A]/8 text-[#DE4C3A] text-[11px] font-semibold hover:bg-[#DE4C3A]/15 transition-colors cursor-pointer shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Tambah</span>
          </button>
        )}
      </div>

      {attachments.length > 0 ? (
        <div
          className={`grid gap-3 ${
            compact ? 'grid-cols-2 sm:grid-cols-3' : 'grid-cols-1 sm:grid-cols-2'
          }`}
        >
          {attachments.map((item) => (
            <NoteMediaCard
              key={item.id}
              item={item}
              compact={compact}
              onRemove={onRemove}
              onPreviewImage={(src, target) => setLightbox({ src, item: target })}
            />
          ))}
        </div>
      ) : onOpenAddModal ? (
        <button
          type="button"
          onClick={onOpenAddModal}
          className="w-full py-4 px-3 rounded-xl border border-dashed border-[#D1D5DB] dark:border-[#34363C] bg-white/60 dark:bg-[#1E1F22]/60 text-xs text-[#6B7280] dark:text-[#9CA3AF] hover:border-[#DE4C3A]/60 hover:text-[#DE4C3A] transition-colors flex items-center justify-center gap-2 cursor-pointer"
        >
          <ImageIcon className="w-4 h-4 shrink-0" />
          <span>Tambah gambar, video lokal, atau tautan YouTube ke catatan ini</span>
        </button>
      ) : null}

      {lightbox &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-label={`Pratinjau ${lightbox.item.name}`}
            onClick={() => setLightbox(null)}
            className="fixed inset-0 z-[90] bg-black/85 backdrop-blur-xs p-4 flex flex-col items-center justify-center gap-3"
          >
            <button
              type="button"
              onClick={() => setLightbox(null)}
              aria-label="Tutup pratinjau gambar"
              className="absolute top-4 right-4 p-2 rounded-xl bg-white/15 text-white hover:bg-white/25 cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
            <img
              src={lightbox.src}
              alt={lightbox.item.name}
              onClick={(e) => e.stopPropagation()}
              className="max-w-full max-h-[82vh] rounded-xl object-contain shadow-2xl"
            />
            <p className="text-xs sm:text-sm text-white/90 text-center max-w-lg truncate">
              {lightbox.item.name}
            </p>
          </div>,
          document.body
        )}
    </div>
  );
};

interface AddNoteMediaModalProps {
  isOpen: boolean;
  onClose: () => void;
  onAddMediaItems: (items: NoteMediaItem[], localIds: string[]) => void;
}

export const AddNoteMediaModal: React.FC<AddNoteMediaModalProps> = ({
  isOpen,
  onClose,
  onAddMediaItems,
}) => {
  const [tab, setTab] = useState<'upload' | 'link'>('upload');
  const [urlInput, setUrlInput] = useState('');
  const [captionInput, setCaptionInput] = useState('');
  const [preferredKind, setPreferredKind] = useState<NoteMediaKind>('image');
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState('');

  const imageInputRef = useRef<HTMLInputElement>(null);
  const videoInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!isOpen) return;
    setError('');
    setUrlInput('');
    setCaptionInput('');
    setPreferredKind('image');
    setTab('upload');
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handleFilesSelected = async (fileList: FileList | null, expectedKind: NoteMediaKind) => {
    if (!fileList || fileList.length === 0) return;
    setError('');
    setIsSaving(true);

    const addedItems: NoteMediaItem[] = [];
    const addedLocalIds: string[] = [];
    const errors: string[] = [];

    try {
      for (const file of Array.from(fileList)) {
        const validation = validateLocalMediaFile(file, expectedKind);
        if (validation.error || !validation.kind) {
          errors.push(`${file.name}: ${validation.error}`);
          continue;
        }
        const mediaId = generateNoteMediaId(validation.kind);
        try {
          await saveNoteMediaBlob(mediaId, file);
          addedLocalIds.push(mediaId);
          addedItems.push({
            id: mediaId,
            kind: validation.kind,
            source: 'local',
            name: file.name || (validation.kind === 'video' ? 'Video' : 'Gambar'),
            mimeType: file.type || undefined,
            size: file.size,
            createdAt: new Date().toISOString(),
          });
        } catch {
          errors.push(`${file.name}: Gagal menyimpan ke penyimpanan lokal perangkat.`);
        }
      }

      if (addedItems.length > 0) {
        onAddMediaItems(addedItems, addedLocalIds);
        if (errors.length === 0) {
          onClose();
          return;
        }
      }
      if (errors.length > 0) {
        setError(errors[0]);
      }
    } finally {
      setIsSaving(false);
      if (imageInputRef.current) imageInputRef.current.value = '';
      if (videoInputRef.current) videoInputRef.current.value = '';
    }
  };

  const handleAddLink = (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const parsed = parseExternalMediaUrl(urlInput, preferredKind);
    if ('error' in parsed) {
      setError(parsed.error);
      return;
    }

    const item: NoteMediaItem = {
      id: generateNoteMediaId(parsed.kind),
      kind: parsed.kind,
      source: parsed.source,
      name: captionInput.trim() || parsed.defaultName,
      url: parsed.url,
      createdAt: new Date().toISOString(),
    };
    onAddMediaItems([item], []);
    onClose();
  };

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="add-note-media-title"
      onClick={onClose}
      className="fixed inset-0 z-[85] bg-black/50 backdrop-blur-xs p-3 sm:p-4 flex items-center justify-center"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md rounded-2xl border border-[#E5E7EB] dark:border-[#2E3035] bg-white dark:bg-[#1E1F22] shadow-xl overflow-hidden"
      >
        <div className="px-5 py-4 border-b border-[#E5E7EB] dark:border-[#2E3035] flex items-center justify-between gap-3">
          <h2
            id="add-note-media-title"
            className="text-base font-semibold text-[#1F2329] dark:text-[#F3F4F6]"
          >
            Tambah Gambar atau Video
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup dialog tambah media"
            className="p-2 rounded-lg text-[#6B7280] hover:bg-[#F5F6F8] dark:hover:bg-[#2C2E33] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          {/* Source Tabs */}
          <div className="grid grid-cols-2 p-1 rounded-xl bg-[#EAECEF] dark:bg-[#24262B]">
            <button
              type="button"
              onClick={() => {
                setTab('upload');
                setError('');
              }}
              className={`inline-flex items-center justify-center gap-1.5 py-2 rounded-lg text-xs font-medium transition-colors cursor-pointer min-h-[36px] ${
                tab === 'upload'
                  ? 'bg-white dark:bg-[#1E1F22] text-[#1F2329] dark:text-[#F3F4F6] shadow-xs'
                  : 'text-[#6B7280] dark:text-[#9CA3AF]'
              }`}
            >
              <Upload className="w-3.5 h-3.5" />
              <span>Unggah File</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setTab('link');
                setError('');
              }}
              className={`inline-flex items-center justify-center gap-1.5 py-2 rounded-lg text-xs font-medium transition-colors cursor-pointer min-h-[36px] ${
                tab === 'link'
                  ? 'bg-white dark:bg-[#1E1F22] text-[#1F2329] dark:text-[#F3F4F6] shadow-xs'
                  : 'text-[#6B7280] dark:text-[#9CA3AF]'
              }`}
            >
              <Link2 className="w-3.5 h-3.5" />
              <span>Tautan / YouTube</span>
            </button>
          </div>

          {error && (
            <div
              role="alert"
              className="px-3 py-2.5 rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/40 text-xs font-medium text-red-700 dark:text-red-300"
            >
              {error}
            </div>
          )}

          {tab === 'upload' ? (
            <div className="space-y-3">
              <input
                ref={imageInputRef}
                type="file"
                accept="image/*"
                multiple
                onChange={(e) => void handleFilesSelected(e.target.files, 'image')}
                className="hidden"
              />
              <input
                ref={videoInputRef}
                type="file"
                accept="video/*"
                onChange={(e) => void handleFilesSelected(e.target.files, 'video')}
                className="hidden"
              />

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <button
                  type="button"
                  disabled={isSaving}
                  onClick={() => imageInputRef.current?.click()}
                  className="p-4 rounded-xl border border-[#E5E7EB] dark:border-[#34363C] bg-[#FAFAFB] dark:bg-[#24262B] hover:border-[#DE4C3A] hover:bg-[#FFF5F3] dark:hover:bg-[#2F1D1B] transition-colors flex flex-col items-center justify-center gap-2 cursor-pointer disabled:opacity-50 min-h-[116px]"
                >
                  <div className="w-10 h-10 rounded-xl bg-[#DE4C3A]/12 text-[#DE4C3A] flex items-center justify-center">
                    {isSaving ? (
                      <Loader2 className="w-5 h-5 animate-spin" />
                    ) : (
                      <ImageIcon className="w-5 h-5" />
                    )}
                  </div>
                  <div className="text-center">
                    <p className="text-xs font-semibold text-[#1F2329] dark:text-[#F3F4F6]">
                      Pilih Gambar
                    </p>
                    <p className="text-[11px] text-[#6B7280] dark:text-[#9CA3AF]">
                      JPG, PNG, WebP · maks 12 MB
                    </p>
                  </div>
                </button>

                <button
                  type="button"
                  disabled={isSaving}
                  onClick={() => videoInputRef.current?.click()}
                  className="p-4 rounded-xl border border-[#E5E7EB] dark:border-[#34363C] bg-[#FAFAFB] dark:bg-[#24262B] hover:border-emerald-500 hover:bg-emerald-50/70 dark:hover:bg-emerald-950/30 transition-colors flex flex-col items-center justify-center gap-2 cursor-pointer disabled:opacity-50 min-h-[116px]"
                >
                  <div className="w-10 h-10 rounded-xl bg-emerald-500/12 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
                    {isSaving ? (
                      <Loader2 className="w-5 h-5 animate-spin" />
                    ) : (
                      <Video className="w-5 h-5" />
                    )}
                  </div>
                  <div className="text-center">
                    <p className="text-xs font-semibold text-[#1F2329] dark:text-[#F3F4F6]">
                      Pilih Video
                    </p>
                    <p className="text-[11px] text-[#6B7280] dark:text-[#9CA3AF]">
                      MP4, WebM, MOV · maks 60 MB
                    </p>
                  </div>
                </button>
              </div>

              <p className="text-[11px] text-[#6B7280] dark:text-[#9CA3AF] leading-relaxed text-center">
                File gambar dan video disimpan secara lokal di perangkat Anda sehingga tetap bisa
                dibuka saat offline.
              </p>
            </div>
          ) : (
            <form onSubmit={handleAddLink} className="space-y-3.5">
              <div className="space-y-1">
                <label
                  htmlFor="note-media-url-input"
                  className="block text-xs font-medium text-[#374151] dark:text-[#D1D5DB]"
                >
                  Tautan Gambar, Video, atau YouTube
                </label>
                <input
                  id="note-media-url-input"
                  type="url"
                  value={urlInput}
                  onChange={(e) => setUrlInput(e.target.value)}
                  placeholder="https://youtu.be/... atau https://.../diagram.png"
                  className="w-full px-3 py-2.5 rounded-xl border border-[#E5E7EB] dark:border-[#34363C] bg-[#FAFBFC] dark:bg-[#24262B] text-sm text-[#1F2329] dark:text-[#F3F4F6] placeholder:text-[#9CA3AF] focus:outline-none focus:border-[#DE4C3A]"
                />
              </div>

              <div className="space-y-1">
                <span className="block text-xs font-medium text-[#374151] dark:text-[#D1D5DB]">
                  Jenis Tautan (otomatis untuk YouTube &amp; .mp4/.png)
                </span>
                <div className="grid grid-cols-2 gap-2">
                  {(['image', 'video'] as const).map((k) => (
                    <button
                      key={k}
                      type="button"
                      onClick={() => setPreferredKind(k)}
                      className={`inline-flex items-center justify-center gap-1.5 py-2 rounded-xl border text-xs font-medium transition-colors cursor-pointer min-h-[38px] ${
                        preferredKind === k
                          ? 'border-[#DE4C3A] bg-[#DE4C3A]/10 text-[#DE4C3A]'
                          : 'border-[#E5E7EB] dark:border-[#34363C] text-[#4B5563] dark:text-[#D1D5DB]'
                      }`}
                    >
                      {k === 'image' ? (
                        <ImageIcon className="w-3.5 h-3.5" />
                      ) : (
                        <Video className="w-3.5 h-3.5" />
                      )}
                      <span>{k === 'image' ? 'Gambar' : 'Video'}</span>
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-1">
                <label
                  htmlFor="note-media-caption-input"
                  className="block text-xs font-medium text-[#374151] dark:text-[#D1D5DB]"
                >
                  Keterangan / Judul (Opsional)
                </label>
                <input
                  id="note-media-caption-input"
                  type="text"
                  value={captionInput}
                  onChange={(e) => setCaptionInput(e.target.value)}
                  placeholder="Contoh: Diagram Hukum Newton II"
                  className="w-full px-3 py-2 rounded-xl border border-[#E5E7EB] dark:border-[#34363C] bg-[#FAFBFC] dark:bg-[#24262B] text-xs text-[#1F2329] dark:text-[#F3F4F6] placeholder:text-[#9CA3AF] focus:outline-none focus:border-[#DE4C3A]"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-3.5 py-2 rounded-xl border border-[#E5E7EB] dark:border-[#34363C] text-xs font-medium text-[#4B5563] dark:text-[#D1D5DB] hover:bg-[#F5F6F8] dark:hover:bg-[#26282C] cursor-pointer min-h-[38px]"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-[#DE4C3A] text-white text-xs font-semibold hover:bg-[#C93F2E] cursor-pointer min-h-[38px]"
                >
                  Tambahkan
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
};
