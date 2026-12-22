import type { NoteMediaItem, NoteMediaKind } from '../types/planner';

const DB_NAME = 'belajarku_note_media_db';
const DB_VERSION = 1;
const STORE_NAME = 'media_blobs';

export const MAX_IMAGE_FILE_BYTES = 12 * 1024 * 1024; // 12 MB
export const MAX_VIDEO_FILE_BYTES = 60 * 1024 * 1024; // 60 MB

// In-memory fallback if IndexedDB is unavailable in restricted browser contexts
const memoryBlobs = new Map<string, Blob>();

function openMediaDB(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    try {
      const request = indexedDB.open(DB_NAME, DB_VERSION);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME);
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export function generateNoteMediaId(kind: NoteMediaKind): string {
  const rand = Math.random().toString(36).slice(2, 7);
  return `media-${kind}-${Date.now().toString(36)}-${rand}`;
}

export async function saveNoteMediaBlob(id: string, blob: Blob): Promise<void> {
  memoryBlobs.set(id, blob);
  const db = await openMediaDB();
  if (!db) return;
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).put(blob, id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error('Gagal menyimpan media ke penyimpanan lokal.'));
    tx.onabort = () => reject(tx.error || new Error('Penyimpanan media dibatalkan.'));
  });
}

export async function getNoteMediaBlob(id: string): Promise<Blob | null> {
  const cached = memoryBlobs.get(id);
  if (cached) return cached;
  const db = await openMediaDB();
  if (!db) return null;
  return new Promise<Blob | null>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(id);
      req.onsuccess = () => {
        const res = req.result;
        if (res instanceof Blob) {
          memoryBlobs.set(id, res);
          resolve(res);
        } else {
          resolve(null);
        }
      };
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function deleteNoteMediaBlob(id: string): Promise<void> {
  memoryBlobs.delete(id);
  const db = await openMediaDB();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function deleteNoteMediaBlobs(ids: string[]): Promise<void> {
  await Promise.all(ids.map((id) => deleteNoteMediaBlob(id)));
}

export function formatMediaFileSize(bytes?: number): string {
  if (!bytes || bytes <= 0) return '';
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${Math.round(kb)} KB`;
  const mb = kb / 1024;
  return `${mb.toFixed(1)} MB`;
}

export function validateLocalMediaFile(
  file: Pick<File, 'type' | 'size' | 'name'>,
  expectedKind?: NoteMediaKind
): { kind: NoteMediaKind; error?: undefined } | { error: string; kind?: undefined } {
  const mime = (file.type || '').toLowerCase();
  const lowerName = (file.name || '').toLowerCase();

  const isImage =
    mime.startsWith('image/') ||
    /\.(png|jpe?g|gif|webp|avif|bmp|svg)$/.test(lowerName);
  const isVideo =
    mime.startsWith('video/') ||
    /\.(mp4|webm|ogg|mov|m4v|3gp)$/.test(lowerName);

  if (expectedKind === 'image' && !isImage) {
    return { error: 'Format file bukan gambar. Pilih file JPG, PNG, WebP, atau GIF.' };
  }
  if (expectedKind === 'video' && !isVideo) {
    return { error: 'Format file bukan video. Pilih file MP4, WebM, MOV, atau OGG.' };
  }
  if (!isImage && !isVideo) {
    return { error: 'Hanya file gambar atau video yang dapat ditambahkan ke catatan.' };
  }

  const resolvedKind: NoteMediaKind = expectedKind || (isVideo ? 'video' : 'image');
  const maxBytes = resolvedKind === 'video' ? MAX_VIDEO_FILE_BYTES : MAX_IMAGE_FILE_BYTES;
  if (file.size > maxBytes) {
    const maxMb = Math.round(maxBytes / (1024 * 1024));
    return {
      error: `Ukuran ${resolvedKind === 'video' ? 'video' : 'gambar'} melebihi batas ${maxMb} MB.`,
    };
  }
  return { kind: resolvedKind };
}

export function extractYouTubeVideoId(url: URL): string | null {
  const host = url.hostname.replace(/^www\./i, '').toLowerCase();
  if (host === 'youtu.be') {
    const id = url.pathname.split('/').filter(Boolean)[0] || '';
    return /^[a-zA-Z0-9_-]{11}$/.test(id) ? id : null;
  }
  if (host === 'youtube.com' || host === 'm.youtube.com' || host === 'youtube-nocookie.com') {
    const vParam = url.searchParams.get('v') || '';
    if (/^[a-zA-Z0-9_-]{11}$/.test(vParam)) return vParam;

    const parts = url.pathname.split('/').filter(Boolean);
    if (parts.length >= 2 && ['embed', 'shorts', 'live'].includes(parts[0])) {
      return /^[a-zA-Z0-9_-]{11}$/.test(parts[1]) ? parts[1] : null;
    }
  }
  return null;
}

export function parseExternalMediaUrl(
  rawUrl: string,
  preferredKind?: NoteMediaKind
):
  | {
      kind: NoteMediaKind;
      source: 'url' | 'youtube';
      url: string;
      defaultName: string;
    }
  | { error: string } {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return { error: 'Masukkan tautan gambar, video, atau YouTube terlebih dahulu.' };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { error: 'Format tautan tidak valid. Pastikan diawali https:// atau http://.' };
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return { error: 'Hanya tautan http:// atau https:// yang diizinkan.' };
  }

  const ytId = extractYouTubeVideoId(parsed);
  if (ytId) {
    return {
      kind: 'video',
      source: 'youtube',
      url: `https://www.youtube.com/embed/${ytId}`,
      defaultName: 'Video YouTube',
    };
  }

  const lowerPath = parsed.pathname.toLowerCase();
  const isDirectVideo = /\.(mp4|webm|ogg|mov|m4v)$/.test(lowerPath);
  const isDirectImage = /\.(png|jpe?g|gif|webp|avif|bmp|svg)$/.test(lowerPath);

  const kind: NoteMediaKind = isDirectVideo
    ? 'video'
    : isDirectImage
      ? 'image'
      : preferredKind || 'image';

  const lastSegment = decodeURIComponent(
    parsed.pathname.split('/').filter(Boolean).pop() || ''
  ).trim();
  const defaultName =
    lastSegment || (kind === 'video' ? 'Video dari tautan' : 'Gambar dari tautan');

  return {
    kind,
    source: 'url',
    url: parsed.toString(),
    defaultName,
  };
}

export function summarizeNoteMedia(attachments?: NoteMediaItem[]): string {
  if (!attachments || attachments.length === 0) return '';
  const images = attachments.filter((a) => a.kind === 'image').length;
  const videos = attachments.filter((a) => a.kind === 'video').length;
  const parts: string[] = [];
  if (images > 0) parts.push(`${images} gambar`);
  if (videos > 0) parts.push(`${videos} video`);
  return parts.join(', ');
}
