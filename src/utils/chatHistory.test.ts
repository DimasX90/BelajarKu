import test from 'node:test';
import assert from 'node:assert/strict';
import type { ChatMessage, ChatSession } from '../types/planner';
import {
  deleteChatSession,
  deriveChatTitle,
  formatChatTimestamp,
  upsertChatSession,
} from './chatHistory';

test('deriveChatTitle extracts clean title from first user message and truncates long text', () => {
  assert.equal(deriveChatTitle([]), 'Obrolan Baru');

  const shortMsgs: ChatMessage[] = [
    { id: '1', role: 'user', text: 'Apa itu fotosintesis?' },
  ];
  assert.equal(deriveChatTitle(shortMsgs), 'Apa itu fotosintesis?');

  const longMsgs: ChatMessage[] = [
    {
      id: '2',
      role: 'user',
      text: 'Tolong jelaskan secara lengkap perbedaan antara mitosis dan meiosis pada pembelahan sel',
    },
  ];
  const title = deriveChatTitle(longMsgs);
  assert.equal(title.endsWith('...'), true);
  assert.equal(title.length <= 45, true);
});

test('upsertChatSession saves non-empty sessions newest-first, removes empty ones, and deleteChatSession removes target', () => {
  const m1: ChatMessage[] = [{ id: '1', role: 'user', text: 'Soal Integral' }];
  const m2: ChatMessage[] = [{ id: '2', role: 'user', text: 'Hukum Newton' }];

  let list: ChatSession[] = [];
  list = upsertChatSession(list, 's1', m1, '2026-12-10T10:00:00.000Z');
  list = upsertChatSession(list, 's2', m2, '2026-12-11T10:00:00.000Z');
  assert.equal(list.length, 2);
  assert.equal(list[0].id, 's2');
  assert.equal(list[0].title, 'Hukum Newton');

  // Updating s1 moves it to top
  const m1Updated: ChatMessage[] = [...m1, { id: '3', role: 'assistant', text: 'Penjelasan...' }];
  list = upsertChatSession(list, 's1', m1Updated, '2026-12-12T08:00:00.000Z');
  assert.equal(list[0].id, 's1');
  assert.equal(list[0].messages.length, 2);

  // Empty messages removes session
  const withoutEmpty = upsertChatSession(list, 's2', []);
  assert.equal(withoutEmpty.length, 1);
  assert.equal(withoutEmpty[0].id, 's1');

  // Explicit delete removes session
  const afterDelete = deleteChatSession(list, 's1');
  assert.equal(afterDelete.length, 1);
  assert.equal(afterDelete[0].id, 's2');
});

test('formatChatTimestamp formats today, yesterday, and older dates in Indonesian', () => {
  const now = new Date(2026, 11, 12, 15, 0, 0);
  const todayIso = new Date(2026, 11, 12, 9, 5, 0).toISOString();
  const yesterdayIso = new Date(2026, 11, 11, 19, 20, 0).toISOString();
  const olderIso = new Date(2026, 11, 8, 8, 0, 0).toISOString();

  assert.equal(formatChatTimestamp(todayIso, now), 'Hari Ini, 09.05');
  assert.equal(formatChatTimestamp(yesterdayIso, now), 'Kemarin, 19.20');
  assert.equal(formatChatTimestamp(olderIso, now), '8 Des, 08.00');
});
