import test from 'node:test';
import assert from 'node:assert/strict';
import {
  deleteNoteDraft,
  formatDraftTimeLabel,
  getNoteDraft,
  getNoteDraftsKey,
  isDraftMeaningfullyDifferentFromNote,
  loadAllNoteDrafts,
  NEW_NOTE_DRAFT_KEY,
  saveNoteDraft,
  type NoteDraftRecord,
  type StorageLike,
} from './noteDraftStorage';
import type { NoteItem } from '../types/planner';

function createMemoryStorage(): StorageLike {
  const map = new Map<string, string>();
  return {
    getItem: (key) => (map.has(key) ? map.get(key)! : null),
    setItem: (key, value) => {
      map.set(key, value);
    },
    removeItem: (key) => {
      map.delete(key);
    },
  };
}

test('draft storage isolates keys per profile and never collides with saved notes key', () => {
  const storage = createMemoryStorage();
  assert.equal(getNoteDraftsKey('pelajar'), 'belajarku_note_drafts_pelajar');
  assert.equal(getNoteDraftsKey('tamu'), 'belajarku_note_drafts_tamu');

  const draft: NoteDraftRecord = {
    draftKey: NEW_NOTE_DRAFT_KEY,
    noteId: null,
    title: 'Draf Fisika',
    category: 'IPA / Sains',
    templateId: 'pelajaran',
    content: 'Isi sementara yang belum disimpan',
    tagsInput: 'fisika, penting',
    attachments: [],
    savedAt: '2026-12-21T10:15:00.000Z',
    baseUpdatedAt: null,
  };

  assert.equal(saveNoteDraft('pelajar', draft, storage), true);
  assert.equal(getNoteDraft('tamu', null, storage), null);
  assert.equal(getNoteDraft('pelajar', null, storage)?.title, 'Draf Fisika');
});

test('deleting one draft preserves others and removes key when empty', () => {
  const storage = createMemoryStorage();
  saveNoteDraft(
    'pelajar',
    {
      draftKey: 'n1',
      noteId: 'n1',
      title: 'Catatan 1',
      category: 'Umum',
      templateId: 'kosong',
      content: 'Edit 1',
      tagsInput: '',
      attachments: [],
      savedAt: '2026-12-21T10:15:00.000Z',
      baseUpdatedAt: null,
    },
    storage
  );
  saveNoteDraft(
    'pelajar',
    {
      draftKey: 'n2',
      noteId: 'n2',
      title: 'Catatan 2',
      category: 'Bahasa',
      templateId: 'bab',
      content: 'Edit 2',
      tagsInput: '',
      attachments: [],
      savedAt: '2026-12-21T10:16:00.000Z',
      baseUpdatedAt: null,
    },
    storage
  );

  deleteNoteDraft('pelajar', 'n1', storage);
  assert.equal(getNoteDraft('pelajar', 'n1', storage), null);
  assert.equal(getNoteDraft('pelajar', 'n2', storage)?.title, 'Catatan 2');

  deleteNoteDraft('pelajar', 'n2', storage);
  assert.deepEqual(loadAllNoteDrafts('pelajar', storage), {});
  assert.equal(storage.getItem(getNoteDraftsKey('pelajar')), null);
});

test('isDraftMeaningfullyDifferentFromNote detects real edits cleanly', () => {
  const saved: NoteItem = {
    id: 'n1',
    title: 'Bab 1',
    category: 'Umum',
    templateId: 'bab',
    content: 'Isi lama',
    tags: ['a', 'b'],
    attachments: [],
    order: 0,
    createdAt: '2026-12-20T00:00:00.000Z',
    updatedAt: '2026-12-20T00:00:00.000Z',
  };

  const identical: NoteDraftRecord = {
    draftKey: 'n1',
    noteId: 'n1',
    title: 'Bab 1',
    category: 'Umum',
    templateId: 'bab',
    content: 'Isi lama',
    tagsInput: 'a, b',
    attachments: [],
    savedAt: '2026-12-21T10:00:00.000Z',
    baseUpdatedAt: saved.updatedAt,
  };
  assert.equal(isDraftMeaningfullyDifferentFromNote(identical, saved), false);
  assert.equal(isDraftMeaningfullyDifferentFromNote({ ...identical, content: 'Isi baru' }, saved), true);

  const emptyNew: NoteDraftRecord = {
    ...identical,
    draftKey: NEW_NOTE_DRAFT_KEY,
    noteId: null,
    title: '',
    content: '   ',
    tagsInput: '',
    attachments: [],
  };
  assert.equal(isDraftMeaningfullyDifferentFromNote(emptyNew, null), false);
  assert.equal(isDraftMeaningfullyDifferentFromNote({ ...emptyNew, content: 'Halo' }, null), true);
});

test('formatDraftTimeLabel formats same-day and earlier-day timestamps', () => {
  const now = new Date('2026-12-21T14:30:00');
  const sameDay = new Date('2026-12-21T09:05:00').toISOString();
  const prevDay = new Date('2026-12-20T18:45:00').toISOString();

  assert.match(formatDraftTimeLabel(sameDay, now), /^pukul /);
  assert.match(formatDraftTimeLabel(prevDay, now), /Des/);
});
