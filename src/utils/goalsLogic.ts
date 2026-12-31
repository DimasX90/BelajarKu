import type { GoalDurationUnit, GoalNote, HabitGoalItem, HabitItem } from '../types/planner';
import {
  addDaysToDateKey,
  getHabitDailyProgress,
  getLocalDateKey,
  isHabitScheduledOnDate,
} from './plannerLogic';

const MONTH_SHORT_ID = [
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

export type GoalStatus = 'completed' | 'upcoming' | 'overdue' | 'on_track' | 'behind';

export interface GoalHabitBreakdownItem {
  habit: HabitItem;
  completedCount: number;
  targetCount: number;
  percent: number;
  doneToday: boolean;
}

export interface GoalProgressSummary {
  linkedHabits: HabitItem[];
  habitBreakdown: GoalHabitBreakdownItem[];
  completedCheckIns: number;
  targetCheckIns: number;
  autoTargetCheckIns: number;
  habitPercent: number;
  milestonesDone: number;
  milestonesTotal: number;
  milestonePercent: number;
  percent: number;
  totalDays: number;
  daysElapsed: number;
  daysRemaining: number;
  timePercent: number;
  isCompleted: boolean;
  status: GoalStatus;
  statusLabel: string;
}

export function generateGoalId(): string {
  const rand = Math.random().toString(36).slice(2, 7);
  return `goal-${Date.now().toString(36)}-${rand}`;
}

export function createGoalNote(text: string): GoalNote {
  const rand = Math.random().toString(36).slice(2, 7);
  return {
    id: `gnote-${Date.now().toString(36)}-${rand}`,
    text: text.trim(),
    createdAt: new Date().toISOString(),
  };
}

export function convertGoalMilestoneToNote(
  goal: HabitGoalItem,
  milestoneId: string
): HabitGoalItem {
  const milestones = goal.milestones || [];
  const target = milestones.find((m) => m.id === milestoneId);
  if (!target) return goal;
  const remainingMilestones = milestones.filter((m) => m.id !== milestoneId);
  const existingNotes = goal.notes || [];
  const noteText = target.title.trim();
  return {
    ...goal,
    milestones: remainingMilestones.length > 0 ? remainingMilestones : undefined,
    notes: noteText ? [...existingNotes, createGoalNote(noteText)] : existingNotes.length > 0 ? existingNotes : undefined,
  };
}

function parseDateKey(dateKey: string): Date {
  const [y, m, d] = dateKey.split('-').map(Number);
  return new Date(y || 2026, (m || 1) - 1, d || 1, 12, 0, 0);
}

export function computeGoalTargetDate(
  startDate: string,
  durationValue: number,
  durationUnit: GoalDurationUnit
): string {
  const safeVal = Math.max(1, Math.round(durationValue || 1));
  if (durationUnit === 'weeks') {
    // 1 week = 7 calendar days inclusive -> + (safeVal * 7 - 1) days
    return addDaysToDateKey(startDate, safeVal * 7 - 1);
  }

  const start = parseDateKey(startDate);
  const startDay = start.getDate();
  const targetYear = start.getFullYear() + Math.floor((start.getMonth() + safeVal) / 12);
  const targetMonth = (start.getMonth() + safeVal) % 12;
  const maxDayInMonth = new Date(targetYear, targetMonth + 1, 0).getDate();
  const clampedDay = Math.min(startDay, maxDayInMonth);
  const end = new Date(targetYear, targetMonth, clampedDay, 12, 0, 0);
  end.setDate(end.getDate() - 1);
  return getLocalDateKey(end);
}

export function countDaysBetweenInclusive(startDate: string, endDate: string): number {
  const start = parseDateKey(startDate);
  const end = parseDateKey(endDate);
  const diffMs = end.getTime() - start.getTime();
  const days = Math.round(diffMs / 86_400_000) + 1;
  return Math.max(1, days);
}

export function formatGoalDurationLabel(
  durationValue: number,
  durationUnit: GoalDurationUnit
): string {
  const safeVal = Math.max(1, Math.round(durationValue || 1));
  return durationUnit === 'weeks' ? `${safeVal} minggu` : `${safeVal} bulan`;
}

export function formatGoalDateIndo(dateKey: string): string {
  if (!dateKey) return '-';
  const [y, m, d] = dateKey.split('-').map(Number);
  if (!y || !m || !d) return dateKey;
  return `${d} ${MONTH_SHORT_ID[m - 1] || ''} ${y}`;
}

export function countScheduledCheckInsInRange(
  habit: HabitItem,
  startDate: string,
  endDate: string
): number {
  if (endDate < startDate) return 0;
  const maxDays = Math.min(730, countDaysBetweenInclusive(startDate, endDate));
  let count = 0;
  for (let i = 0; i < maxDays; i++) {
    const key = addDaysToDateKey(startDate, i);
    if (isHabitScheduledOnDate(habit.frequency, key, habit.scheduledDays)) {
      count++;
    }
  }
  return count;
}

function countCompletedCheckInsInRange(
  habit: HabitItem,
  startDate: string,
  endDate: string
): number {
  if (endDate < startDate) return 0;
  const doneSet = new Set<string>();
  for (const dateKey of habit.completedDates) {
    if (dateKey >= startDate && dateKey <= endDate) {
      doneSet.add(dateKey);
    }
  }
  if (habit.targetType === 'count' && habit.dailyProgress) {
    for (const dateKey of Object.keys(habit.dailyProgress)) {
      if (dateKey >= startDate && dateKey <= endDate && !doneSet.has(dateKey)) {
        if (getHabitDailyProgress(habit, dateKey).isDone) {
          doneSet.add(dateKey);
        }
      }
    }
  }
  return doneSet.size;
}

export function calculateGoalProgress(
  goal: HabitGoalItem,
  habits: HabitItem[],
  todayKey: string = getLocalDateKey()
): GoalProgressSummary {
  const habitById = new Map(habits.map((h) => [h.id, h]));
  const linkedHabits = goal.linkedHabitIds
    .map((id) => habitById.get(id))
    .filter((h): h is HabitItem => Boolean(h));

  const totalDays = countDaysBetweenInclusive(goal.startDate, goal.targetDate);
  let daysElapsed = 0;
  if (todayKey >= goal.targetDate) {
    daysElapsed = totalDays;
  } else if (todayKey >= goal.startDate) {
    daysElapsed = countDaysBetweenInclusive(goal.startDate, todayKey);
  }
  const daysRemaining =
    todayKey > goal.targetDate
      ? 0
      : todayKey < goal.startDate
      ? totalDays
      : Math.max(0, countDaysBetweenInclusive(todayKey, goal.targetDate));
  const timePercent = Math.max(0, Math.min(100, Math.round((daysElapsed / totalDays) * 100)));

  const habitBreakdown: GoalHabitBreakdownItem[] = linkedHabits.map((habit) => {
    const targetCount = Math.max(
      1,
      countScheduledCheckInsInRange(habit, goal.startDate, goal.targetDate)
    );
    const completedCount = countCompletedCheckInsInRange(habit, goal.startDate, goal.targetDate);
    const percent = Math.max(0, Math.min(100, Math.round((completedCount / targetCount) * 100)));
    const doneToday = getHabitDailyProgress(habit, todayKey).isDone;
    return {
      habit,
      completedCount,
      targetCount,
      percent,
      doneToday,
    };
  });

  const completedCheckIns = habitBreakdown.reduce((sum, item) => sum + item.completedCount, 0);
  const autoTargetCheckIns = habitBreakdown.reduce((sum, item) => sum + item.targetCount, 0);
  const targetCheckIns =
    goal.targetCheckIns && goal.targetCheckIns > 0
      ? goal.targetCheckIns
      : autoTargetCheckIns;

  const habitPercent =
    targetCheckIns > 0
      ? Math.max(0, Math.min(100, Math.round((completedCheckIns / targetCheckIns) * 100)))
      : 0;

  const milestones = goal.milestones || [];
  const milestonesTotal = milestones.length;
  const milestonesDone = milestones.filter((m) => m.completed).length;
  const milestonePercent =
    milestonesTotal > 0
      ? Math.max(0, Math.min(100, Math.round((milestonesDone / milestonesTotal) * 100)))
      : 0;

  let rawPercent = 0;
  if (linkedHabits.length > 0 && milestonesTotal > 0) {
    rawPercent = Math.round(habitPercent * 0.75 + milestonePercent * 0.25);
  } else if (linkedHabits.length > 0) {
    rawPercent = habitPercent;
  } else if (milestonesTotal > 0) {
    rawPercent = milestonePercent;
  }

  const isCompleted =
    Boolean(goal.manualCompleted) ||
    ((linkedHabits.length > 0 || milestonesTotal > 0) && rawPercent >= 100);
  const percent = isCompleted ? 100 : rawPercent;

  let status: GoalStatus = 'on_track';
  let statusLabel = 'Sesuai Jalur';
  if (isCompleted) {
    status = 'completed';
    statusLabel = 'Tercapai';
  } else if (todayKey < goal.startDate) {
    status = 'upcoming';
    statusLabel = 'Mendatang';
  } else if (todayKey > goal.targetDate) {
    status = 'overdue';
    statusLabel = 'Lewat Target';
  } else if (linkedHabits.length === 0 && milestonesTotal === 0) {
    status = 'on_track';
    statusLabel = 'Aktif';
  } else if (timePercent > 20 && percent + 15 < timePercent) {
    status = 'behind';
    statusLabel = 'Perlu Dorongan';
  }

  return {
    linkedHabits,
    habitBreakdown,
    completedCheckIns,
    targetCheckIns,
    autoTargetCheckIns,
    habitPercent,
    milestonesDone,
    milestonesTotal,
    milestonePercent,
    percent,
    totalDays,
    daysElapsed,
    daysRemaining,
    timePercent,
    isCompleted,
    status,
    statusLabel,
  };
}
