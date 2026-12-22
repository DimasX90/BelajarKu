import type { ProfileId, TaskFocusBlock, TaskItem } from '../types/planner';
import { addDaysToDateKey, getLocalDateKey } from './plannerLogic';

export type FocusBlockStatus = 'completed' | 'active' | 'upcoming' | 'missed';
export type FocusBlockFilter = 'today' | 'upcoming' | 'all' | 'completed';

const MONTH_NAMES_ID = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'Mei',
  'Jun',
  'Jul',
  'Agu',
  'Sep',
  'Okt',
  'Nov',
  'Des',
];

export function getFocusBlocksKey(profile: ProfileId): string {
  return `belajarku_focus_blocks_${profile}`;
}

export function timeStringToMinutes(timeStr: string): number | null {
  if (!/^\d{1,2}:\d{2}$/.test(timeStr.trim())) return null;
  const [hh, mm] = timeStr.trim().split(':').map(Number);
  if (!Number.isFinite(hh) || !Number.isFinite(mm)) return null;
  if (hh < 0 || hh > 23 || mm < 0 || mm > 59) return null;
  return hh * 60 + mm;
}

export function minutesToTimeString(totalMinutes: number): string {
  const clamped = Math.max(0, Math.min(23 * 60 + 59, Math.round(totalMinutes)));
  const hh = Math.floor(clamped / 60);
  const mm = clamped % 60;
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}

export function addMinutesToTime(timeStr: string, deltaMinutes: number): string {
  const start = timeStringToMinutes(timeStr);
  if (start === null) return timeStr;
  return minutesToTimeString(start + deltaMinutes);
}

export function calculateBlockDurationMinutes(startTime: string, endTime: string): number {
  const start = timeStringToMinutes(startTime);
  const end = timeStringToMinutes(endTime);
  if (start === null || end === null || end <= start) return 0;
  return end - start;
}

export function formatBlockDurationLabel(minutes: number): string {
  const safe = Math.max(0, Math.round(minutes));
  if (safe === 0) return '0 mnt';
  const hrs = Math.floor(safe / 60);
  const mins = safe % 60;
  if (hrs > 0 && mins > 0) return `${hrs} jam ${mins} mnt`;
  if (hrs > 0) return `${hrs} jam`;
  return `${mins} mnt`;
}

export function formatBlockTimeRange(startTime: string, endTime: string): string {
  return `${startTime.slice(0, 5)} – ${endTime.slice(0, 5)}`;
}

export function formatBlockDateLabel(dateKey: string, referenceDate: Date = new Date()): string {
  const todayKey = getLocalDateKey(referenceDate);
  const tomorrowKey = addDaysToDateKey(todayKey, 1);
  if (dateKey === todayKey) return 'Hari Ini';
  if (dateKey === tomorrowKey) return 'Besok';
  const [y, m, d] = dateKey.split('-').map(Number);
  if (y && m && d && MONTH_NAMES_ID[m - 1]) {
    return `${d} ${MONTH_NAMES_ID[m - 1]}`;
  }
  return dateKey;
}

export function getBlockBoundsMs(block: Pick<TaskFocusBlock, 'date' | 'startTime' | 'endTime'>): {
  startMs: number;
  endMs: number;
} | null {
  const [y, m, d] = block.date.split('-').map(Number);
  const startMin = timeStringToMinutes(block.startTime);
  const endMin = timeStringToMinutes(block.endTime);
  if (!y || !m || !d || startMin === null || endMin === null || endMin <= startMin) {
    return null;
  }
  const startDate = new Date(y, m - 1, d, Math.floor(startMin / 60), startMin % 60, 0, 0);
  const endDate = new Date(y, m - 1, d, Math.floor(endMin / 60), endMin % 60, 0, 0);
  return { startMs: startDate.getTime(), endMs: endDate.getTime() };
}

export function getFocusBlockStatus(
  block: TaskFocusBlock,
  now: Date = new Date()
): FocusBlockStatus {
  if (block.completed) return 'completed';
  const bounds = getBlockBoundsMs(block);
  if (!bounds) return 'upcoming';
  const nowMs = now.getTime();
  if (nowMs >= bounds.startMs && nowMs < bounds.endMs) return 'active';
  if (nowMs < bounds.startMs) return 'upcoming';
  return 'missed';
}

export function getFocusBlockElapsedPercent(
  block: TaskFocusBlock,
  now: Date = new Date()
): number {
  const bounds = getBlockBoundsMs(block);
  if (!bounds) return 0;
  const total = bounds.endMs - bounds.startMs;
  if (total <= 0) return 0;
  const elapsed = now.getTime() - bounds.startMs;
  return Math.max(0, Math.min(100, Math.round((elapsed / total) * 100)));
}

export function getFocusBlockTimingLabel(
  block: TaskFocusBlock,
  now: Date = new Date()
): string {
  const status = getFocusBlockStatus(block, now);
  if (status === 'completed') return 'Selesai';
  const bounds = getBlockBoundsMs(block);
  if (!bounds) return 'Terjadwal';
  const nowMs = now.getTime();

  if (status === 'active') {
    const remainingMins = Math.max(1, Math.ceil((bounds.endMs - nowMs) / 60_000));
    return `Sisa ${formatBlockDurationLabel(remainingMins)}`;
  }
  if (status === 'upcoming') {
    const diffMins = Math.ceil((bounds.startMs - nowMs) / 60_000);
    if (diffMins <= 60) return `Mulai ${Math.max(1, diffMins)} mnt lagi`;
    if (diffMins < 24 * 60) {
      const hrs = Math.floor(diffMins / 60);
      const mins = diffMins % 60;
      return mins > 0 ? `Mulai ${hrs} jam ${mins} mnt lagi` : `Mulai ${hrs} jam lagi`;
    }
    return formatBlockDateLabel(block.date, now);
  }
  return 'Waktu selesai';
}

export function detectOverlappingBlocks(
  blocks: TaskFocusBlock[],
  candidate: { id?: string; date: string; startTime: string; endTime: string }
): TaskFocusBlock[] {
  const candStart = timeStringToMinutes(candidate.startTime);
  const candEnd = timeStringToMinutes(candidate.endTime);
  if (candStart === null || candEnd === null || candEnd <= candStart) return [];

  return blocks.filter((b) => {
    if (b.completed) return false;
    if (candidate.id && b.id === candidate.id) return false;
    if (b.date !== candidate.date) return false;
    const bStart = timeStringToMinutes(b.startTime);
    const bEnd = timeStringToMinutes(b.endTime);
    if (bStart === null || bEnd === null || bEnd <= bStart) return false;
    return candStart < bEnd && candEnd > bStart;
  });
}

export function getFocusBlockTaskProgress(
  block: TaskFocusBlock,
  allTasks: TaskItem[]
): {
  linkedTasks: TaskItem[];
  totalTasks: number;
  completedTasks: number;
  percent: number;
  totalTaskMinutes: number;
} {
  const taskMap = new Map(allTasks.map((t) => [t.id, t]));
  const linkedTasks = block.linkedTaskIds
    .map((id) => taskMap.get(id))
    .filter((t): t is TaskItem => Boolean(t));
  const totalTasks = linkedTasks.length;
  const completedTasks = linkedTasks.filter((t) => t.completed).length;
  const percent = totalTasks > 0 ? Math.round((completedTasks / totalTasks) * 100) : 0;
  const totalTaskMinutes = linkedTasks.reduce((sum, t) => sum + (t.durationMinutes || 0), 0);
  return { linkedTasks, totalTasks, completedTasks, percent, totalTaskMinutes };
}

export function sortFocusBlocks(
  blocks: TaskFocusBlock[],
  now: Date = new Date()
): TaskFocusBlock[] {
  const statusRank: Record<FocusBlockStatus, number> = {
    active: 0,
    upcoming: 1,
    missed: 2,
    completed: 3,
  };
  return [...blocks].sort((a, b) => {
    const rankDiff = statusRank[getFocusBlockStatus(a, now)] - statusRank[getFocusBlockStatus(b, now)];
    if (rankDiff !== 0) return rankDiff;
    const dateDiff = a.date.localeCompare(b.date);
    if (dateDiff !== 0) return dateDiff;
    return a.startTime.localeCompare(b.startTime);
  });
}

export function filterFocusBlocks(
  blocks: TaskFocusBlock[],
  filter: FocusBlockFilter,
  now: Date = new Date()
): TaskFocusBlock[] {
  const todayKey = getLocalDateKey(now);
  return sortFocusBlocks(
    blocks.filter((block) => {
      const status = getFocusBlockStatus(block, now);
      switch (filter) {
        case 'today':
          return block.date === todayKey || status === 'active';
        case 'upcoming':
          return !block.completed && (block.date > todayKey || status === 'upcoming' || status === 'active');
        case 'completed':
          return block.completed;
        case 'all':
        default:
          return true;
      }
    }),
    now
  );
}

export function getSuggestedDefaultBlockTimes(now: Date = new Date()): {
  date: string;
  startTime: string;
  endTime: string;
} {
  const nowMinutes = now.getHours() * 60 + now.getMinutes();
  // Round up to next 30-minute boundary
  const roundedStart = Math.ceil((nowMinutes + 5) / 30) * 30;
  if (roundedStart >= 23 * 60) {
    const tomorrow = addDaysToDateKey(getLocalDateKey(now), 1);
    return { date: tomorrow, startTime: '08:00', endTime: '09:00' };
  }
  const endMin = Math.min(23 * 60 + 55, roundedStart + 60);
  return {
    date: getLocalDateKey(now),
    startTime: minutesToTimeString(roundedStart),
    endTime: minutesToTimeString(endMin),
  };
}

export function getTaskActiveFocusBlockLabel(
  taskId: string,
  blocks: TaskFocusBlock[],
  now: Date = new Date()
): string | null {
  const matching = sortFocusBlocks(
    blocks.filter((b) => !b.completed && b.linkedTaskIds.includes(taskId)),
    now
  );
  if (matching.length === 0) return null;
  const best = matching[0];
  const dateLabel = formatBlockDateLabel(best.date, now);
  const range = formatBlockTimeRange(best.startTime, best.endTime);
  return dateLabel === 'Hari Ini' ? `Fokus ${range}` : `Fokus ${dateLabel} ${range}`;
}
