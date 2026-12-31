import assert from 'node:assert/strict';
import test from 'node:test';
import type { HabitGoalItem, HabitItem } from '../types/planner';
import {
  calculateGoalProgress,
  computeGoalTargetDate,
  convertGoalMilestoneToNote,
  countDaysBetweenInclusive,
  countScheduledCheckInsInRange,
  createGoalNote,
  formatGoalDateIndo,
  formatGoalDurationLabel,
} from './goalsLogic';

const baseHabit: HabitItem = {
  id: 'h-read',
  name: 'Membaca Buku',
  category: 'Belajar',
  icon: 'book',
  color: 'amber',
  frequency: 'Harian',
  reminderTime: 'Pagi',
  targetType: 'duration',
  targetMinutes: 20,
  linkedToPomodoro: true,
  completedDates: ['2026-12-01', '2026-12-02', '2026-12-03', '2026-12-05'],
};

const weekdayHabit: HabitItem = {
  id: 'h-drill',
  name: 'Latihan Soal',
  category: 'Akademik',
  icon: 'brain',
  color: 'rose',
  frequency: 'Hari Kerja',
  reminderTime: 'Siang',
  targetType: 'checkbox',
  linkedToPomodoro: false,
  completedDates: ['2026-12-01', '2026-12-02'],
};

test('computeGoalTargetDate handles weekly and monthly durations accurately including month-end clamping', () => {
  assert.equal(computeGoalTargetDate('2026-12-01', 2, 'weeks'), '2026-12-14');
  assert.equal(countDaysBetweenInclusive('2026-12-01', '2026-12-14'), 14);
  assert.equal(computeGoalTargetDate('2026-12-01', 1, 'months'), '2026-12-31');
  assert.equal(computeGoalTargetDate('2026-01-31', 1, 'months'), '2026-02-27');
  assert.equal(formatGoalDurationLabel(3, 'months'), '3 bulan');
  assert.equal(formatGoalDurationLabel(4, 'weeks'), '4 minggu');
  assert.equal(formatGoalDateIndo('2026-12-21'), '21 Des 2026');
});

test('countScheduledCheckInsInRange respects daily and weekday frequencies', () => {
  // 2026-12-01 (Tue) .. 2026-12-07 (Mon) = 7 days, 5 weekdays
  assert.equal(countScheduledCheckInsInRange(baseHabit, '2026-12-01', '2026-12-07'), 7);
  assert.equal(countScheduledCheckInsInRange(weekdayHabit, '2026-12-01', '2026-12-07'), 5);
});

test('calculateGoalProgress aggregates linked habits, milestones, override target, and status cleanly', () => {
  const goal: HabitGoalItem = {
    id: 'g-1',
    title: 'Rutin Belajar 2 Minggu',
    category: 'Belajar',
    color: 'emerald',
    durationValue: 2,
    durationUnit: 'weeks',
    startDate: '2026-12-01',
    targetDate: '2026-12-14',
    linkedHabitIds: ['h-read', 'h-drill'],
    milestones: [
      { id: 'm1', title: 'Selesaikan Bab 1', completed: true },
      { id: 'm2', title: 'Selesaikan Bab 2', completed: false },
    ],
    createdAt: '2026-12-01T00:00:00.000Z',
  };

  const progress = calculateGoalProgress(goal, [baseHabit, weekdayHabit], '2026-12-05');
  assert.equal(progress.totalDays, 14);
  assert.equal(progress.daysElapsed, 5);
  assert.equal(progress.daysRemaining, 10);
  assert.equal(progress.completedCheckIns, 6);
  // 14 daily + 10 weekdays in Dec 1..14
  assert.equal(progress.targetCheckIns, 24);
  assert.equal(progress.habitPercent, 25);
  assert.equal(progress.milestonesDone, 1);
  assert.equal(progress.milestonesTotal, 2);
  assert.equal(progress.milestonePercent, 50);
  assert.equal(progress.percent, Math.round(25 * 0.75 + 50 * 0.25));
  assert.equal(progress.status, 'on_track');

  // Manual completion overrides status & percent
  const manualDone = calculateGoalProgress({ ...goal, manualCompleted: true }, [baseHabit], '2026-12-05');
  assert.equal(manualDone.isCompleted, true);
  assert.equal(manualDone.percent, 100);
  assert.equal(manualDone.status, 'completed');

  // Custom override targetCheckIns
  const overridden = calculateGoalProgress(
    { ...goal, linkedHabitIds: ['h-read'], targetCheckIns: 4, milestones: [] },
    [baseHabit],
    '2026-12-05'
  );
  assert.equal(overridden.targetCheckIns, 4);
  assert.equal(overridden.percent, 100);
  assert.equal(overridden.isCompleted, true);

  // Overdue & behind detection
  const overdue = calculateGoalProgress(
    { ...goal, linkedHabitIds: ['h-read'], milestones: [] },
    [baseHabit],
    '2026-12-20'
  );
  assert.equal(overdue.status, 'overdue');
  assert.equal(overdue.daysRemaining, 0);
});

test('non-milestone goal notes never affect progress percentage and convert cleanly from milestones', () => {
  const goalWithMilestone: HabitGoalItem = {
    id: 'g-note-1',
    title: 'Fokus di Sekolah',
    category: 'Belajar',
    color: 'rose',
    durationValue: 4,
    durationUnit: 'weeks',
    startDate: '2026-12-01',
    targetDate: '2026-12-28',
    linkedHabitIds: [],
    milestones: [
      {
        id: 'ms-reminder',
        title: 'Laksanakan tugas yang direncanakan agar fokus meningkat saat di sekolah',
        completed: false,
      },
    ],
    createdAt: '2026-12-01T00:00:00.000Z',
  };

  // Converting milestone moves text to notes and clears milestone count
  const converted = convertGoalMilestoneToNote(goalWithMilestone, 'ms-reminder');
  assert.equal(converted.milestones, undefined);
  assert.equal(converted.notes?.length, 1);
  assert.equal(
    converted.notes?.[0].text,
    'Laksanakan tugas yang direncanakan agar fokus meningkat saat di sekolah'
  );

  // Adding extra notes still never alters percent, status, or milestonesTotal
  const withMoreNotes: HabitGoalItem = {
    ...converted,
    notes: [...(converted.notes || []), createGoalNote('Tidur cukup sebelum ujian')],
  };
  const prog = calculateGoalProgress(withMoreNotes, [], '2026-12-05');
  assert.equal(prog.milestonesTotal, 0);
  assert.equal(prog.milestonesDone, 0);
  assert.equal(prog.percent, 0);
  assert.equal(prog.status, 'on_track');
  assert.equal(prog.statusLabel, 'Aktif');
});
