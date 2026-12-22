import type { NoteItem, NoteMediaItem, NoteTemplateId, ProfileId, TaskCategory } from '../types/planner';

export interface NoteDraftRecord {
  draftKey: string;
  noteId: string | null;
  title: string;
  category: TaskCategory;
  templateId: NoteTemplateId;
  content: string;
  tagsInput: string;
  attachments: NoteMediaItem[];
  savedAt: string;
  baseUpdatedAt: string | null;
}

export const NEW_NOTE_DRAFT_KEY = '__new__';

export interface StorageLike {
  getItem: (key: string) => string | null;
  setItem: (key: string, value: string) => void;
  removeItem: (key: string) => void;
}

function getDefaultStorage(): StorageLike | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage;
    }
  } catch {
    return null;
  }
  return null;
}

export function getNoteDraftsKey(profile: ProfileId): string {
  return `belajarku_note_drafts_${profile}`;
}

export function getNoteDraftKey(noteId: string | null): string {
  return noteId && noteId.trim() ? noteId.trim() : NEW_NOTE_DRAFT_KEY;
}

export function loadAllNoteDrafts(
  profile: ProfileId,
  storage: StorageLike | null = getDefaultStorage()
): Record<string, NoteDraftRecord> {
  if (!storage) return {};
  try {
    const raw = storage.getItem(getNoteDraftsKey(profile));
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const out: Record<string, NoteDraftRecord> = {};
    for (const [key, value] of Object.entries(parsed as Record<string, unknown>)) {
      if (!value || typeof value !== 'object') continue;
      const rec = value as Partial<NoteDraftRecord>;
      if (typeof rec.savedAt !== 'string') continue;
      out[key] = {
        draftKey: typeof rec.draftKey === 'string' ? rec.draftKey : key,
        noteId: typeof rec.noteId === 'string' ? rec.noteId : null,
        title: typeof rec.title === 'string' ? rec.title : '',
        category: (typeof rec.category === 'string' ? rec.category : 'Umum') as TaskCategory,
        templateId: (typeof rec.templateId === 'string' ? rec.templateId : 'bab') as NoteTemplateId,
        content: typeof rec.content === 'string' ? rec.content : '',
        tagsInput: typeof rec.tagsInput === 'string' ? rec.tagsInput : '',
        attachments: Array.isArray(rec.attachments) ? rec.attachments : [],
        savedAt: rec.savedAt,
        baseUpdatedAt: typeof rec.baseUpdatedAt === 'string' ? rec.baseUpdatedAt : null,
      };
    }
    return out;
  } catch {
    return {};
  }
}

export function getNoteDraft(
  profile: ProfileId,
  noteId: string | null,
  storage: StorageLike | null = getDefaultStorage()
): NoteDraftRecord | null {
  const all = loadAllNoteDrafts(profile, storage);
  return all[getNoteDraftKey(noteId)] || null;
}

export function saveNoteDraft(
  profile: ProfileId,
  draft: NoteDraftRecord,
  storage: StorageLike | null = getDefaultStorage()
): boolean {
  if (!storage) return false;
  try {
    const all = loadAllNoteDrafts(profile, storage);
    const key = getNoteDraftKey(draft.noteId);
    all[key] = {
      ...draft,
      draftKey: key,
    };
    storage.setItem(getNoteDraftsKey(profile), JSON.stringify(all));
    return true;
  } catch {
    return false;
  }
}

export function deleteNoteDraft(
  profile: ProfileId,
  noteId: string | null,
  storage: StorageLike | null = getDefaultStorage()
): void {
  if (!storage) return;
  try {
    const all = loadAllNoteDrafts(profile, storage);
    const key = getNoteDraftKey(noteId);
    if (!(key in all)) return;
    delete all[key];
    if (Object.keys(all).length === 0) {
      storage.removeItem(getNoteDraftsKey(profile));
    } else {
      storage.setItem(getNoteDraftsKey(profile), JSON.stringify(all));
    }
  } catch {
    // ignore storage errors
  }
}

export function isDraftMeaningfullyDifferentFromNote(
  draft: NoteDraftRecord,
  note: NoteItem | null
): boolean {
  if (!note) {
    return Boolean(
      draft.title.trim() ||
        draft.content.trim() ||
        draft.tagsInput.trim() ||
        draft.attachments.length > 0
    );
  }
  const savedAttachmentIds = (note.attachments || []).map((a) => a.id).join(',');
  const draftAttachmentIds = draft.attachments.map((a) => a.id).join(',');
  return (
    draft.title.trim() !== note.title.trim() ||
    draft.content.trim() !== note.content.trim() ||
    draft.category !== note.category ||
    draft.templateId !== note.templateId ||
    draft.tagsInput.trim() !== note.tags.join(', ').trim() ||
    draftAttachmentIds !== savedAttachmentIds
  );
}

export function formatDraftTimeLabel(isoString: string, now: Date = new Date()): string {
  try {
    const d = new Date(isoString);
    if (Number.isNaN(d.getTime())) return '';
    const isSameDay =
      d.getFullYear() === now.getFullYear() &&
      d.getMonth() === now.getMonth() &&
      d.getDate() === now.getDate();
    const timePart = new Intl.DateTimeFormat('id-ID', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).format(d);
    if (isSameDay) return `pukul ${timePart}`;
    const datePart = new Intl.DateTimeFormat('id-ID', {
      day: 'numeric',
      month: 'short',
    }).format(d);
    return `${datePart}, ${timePart}`;
  } catch {
    return '';
  }
}
