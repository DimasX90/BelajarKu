import test from 'node:test';
import assert from 'node:assert/strict';
import type { NoteItem } from '../types/planner';
import {
  buildGoogleDocsRequests,
  moveNoteByDirection,
  normalizeNoteOrders,
  parseGoogleDocId,
  reorderNoteByIds,
  sortNotes,
} from './notesLogic';

function makeNote(id: string, title: string, order: number, updatedAt: string, category: NoteItem['category'] = 'Umum'): NoteItem {
  return {
    id,
    title,
    category,
    templateId: 'bab',
    content: '## Subjudul\nIni **tebal** dan *miring*.\n- Poin pertama',
    tags: ['bab'],
    order,
    createdAt: updatedAt,
    updatedAt,
  };
}

test('sortNotes and reorderNoteByIds manage custom order accurately', () => {
  const list = [
    makeNote('n1', 'Bab Pertama', 0, '2026-12-10T10:00:00.000Z', 'Umum'),
    makeNote('n2', 'Aljabar Dasar', 1, '2026-12-12T10:00:00.000Z', 'Matematika'),
    makeNote('n3', 'Zat dan Energi', 2, '2026-12-11T10:00:00.000Z', 'IPA / Sains'),
  ];

  assert.deepEqual(
    sortNotes(list, 'title_asc').map((n) => n.id),
    ['n2', 'n1', 'n3']
  );
  assert.deepEqual(
    sortNotes(list, 'updated_desc').map((n) => n.id),
    ['n2', 'n3', 'n1']
  );

  const movedUp = moveNoteByDirection(list, 'n3', 'up');
  assert.deepEqual(
    movedUp.map((n) => n.id),
    ['n1', 'n3', 'n2']
  );
  assert.deepEqual(
    movedUp.map((n) => n.order),
    [0, 1, 2]
  );

  const dragged = reorderNoteByIds(list, 'n3', 'n1');
  assert.deepEqual(
    dragged.map((n) => n.id),
    ['n3', 'n1', 'n2']
  );
  assert.deepEqual(
    normalizeNoteOrders(dragged).map((n) => n.order),
    [0, 1, 2]
  );
});

test('parseGoogleDocId extracts ID from URLs and raw document IDs', () => {
  const docId = '1aBcDeFgHiJkLmNoPqRsTuVwXyZ0123456789';
  assert.equal(
    parseGoogleDocId(`https://docs.google.com/document/d/${docId}/edit?usp=sharing`),
    docId
  );
  assert.equal(parseGoogleDocId(docId), docId);
  assert.equal(parseGoogleDocId('invalid-short'), null);
});

test('buildGoogleDocsRequests computes valid UTF-16 ranges and replaces cleanly', () => {
  const notes = [
    makeNote('n1', 'Pendahuluan', 0, '2026-12-18T10:00:00.000Z'),
    makeNote('n2', 'Pembahasan', 1, '2026-12-18T11:00:00.000Z'),
  ];

  const reqs = buildGoogleDocsRequests(
    notes,
    {
      documentTitle: 'Buku Catatan Belajar',
      includeTableOfContents: true,
      includeChapterNumbers: true,
      includeMetadata: true,
      insertPageBreaks: false,
      mode: 'replace',
    },
    50
  );

  assert.deepEqual(reqs[0].deleteContentRange, {
    range: { startIndex: 1, endIndex: 49 },
  });

  const insertReqs = reqs.filter((r) => r.insertText);
  const fullLength = insertReqs.reduce((acc, r) => acc + (r.insertText?.text.length ?? 0), 0);
  const maxEndIndex = 1 + fullLength;

  const styledReqs = reqs.filter((r) => r.updateParagraphStyle || r.updateTextStyle);
  assert.ok(styledReqs.length > 0);
  for (const r of styledReqs) {
    const range = r.updateParagraphStyle?.range || r.updateTextStyle?.range;
    assert.ok(range);
    assert.ok(range.startIndex >= 1);
    assert.ok(range.endIndex > range.startIndex);
    assert.ok(range.endIndex <= maxEndIndex);
  }

  const combinedText = insertReqs.map((r) => r.insertText?.text ?? '').join('');
  assert.ok(combinedText.includes('Daftar Isi'));
  assert.ok(combinedText.includes('Bab 1: Pendahuluan'));
  assert.ok(combinedText.includes('Bab 2: Pembahasan'));
  assert.ok(!combinedText.includes('**tebal**'));

  // Verify page breaks are emitted strictly after styles in descending index order
  const breakReqs = buildGoogleDocsRequests(
    notes,
    {
      documentTitle: 'Buku Catatan Belajar',
      includeTableOfContents: true,
      includeChapterNumbers: true,
      includeMetadata: false,
      insertPageBreaks: true,
      mode: 'new',
    },
    2
  );
  const pbIndices = breakReqs
    .filter((r) => r.insertPageBreak)
    .map((r) => r.insertPageBreak!.location.index);
  assert.equal(pbIndices.length, 2);
  assert.ok(pbIndices[0] > pbIndices[1]);
});
