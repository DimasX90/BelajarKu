import type { ChatMessage, ChatSession } from '../types/planner';
import { addDaysToDateKey, getLocalDateKey } from './plannerLogic';

const MAX_CHAT_SESSIONS = 30;

export function deriveChatTitle(messages: ChatMessage[]): string {
  const firstUser = messages.find(
    (m) => m.role === 'user' && (m.text.trim().length > 0 || (m.attachments && m.attachments.length > 0))
  );
  if (!firstUser) return 'Obrolan Baru';
  const rawLabel =
    firstUser.text.trim().length > 0
      ? firstUser.text
      : `Analisa ${firstUser.attachments?.[0]?.name || 'File'}`;
  const normalized = rawLabel.replace(/\s+/g, ' ').trim();
  if (normalized.length <= 42) return normalized;
  return `${normalized.slice(0, 42).trim()}...`;
}

export function upsertChatSession(
  sessions: ChatSession[],
  sessionId: string,
  messages: ChatMessage[],
  updatedAt: string = new Date().toISOString()
): ChatSession[] {
  const others = sessions.filter((s) => s.id !== sessionId);
  if (messages.length === 0) {
    return others;
  }

  const nextSession: ChatSession = {
    id: sessionId,
    title: deriveChatTitle(messages),
    messages,
    updatedAt,
  };

  return [nextSession, ...others].slice(0, MAX_CHAT_SESSIONS);
}

export function deleteChatSession(sessions: ChatSession[], sessionId: string): ChatSession[] {
  return sessions.filter((s) => s.id !== sessionId);
}

export function formatChatTimestamp(isoString: string, now: Date = new Date()): string {
  const dt = new Date(isoString);
  if (Number.isNaN(dt.getTime())) return '';

  const dateKey = getLocalDateKey(dt);
  const todayKey = getLocalDateKey(now);
  const yesterdayKey = addDaysToDateKey(todayKey, -1);

  const hh = String(dt.getHours()).padStart(2, '0');
  const mm = String(dt.getMinutes()).padStart(2, '0');
  const timePart = `${hh}.${mm}`;

  if (dateKey === todayKey) return `Hari Ini, ${timePart}`;
  if (dateKey === yesterdayKey) return `Kemarin, ${timePart}`;

  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
  return `${dt.getDate()} ${months[dt.getMonth()]}, ${timePart}`;
}
