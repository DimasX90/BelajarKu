import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildBelajarKuProgressSummary,
  buildLocalBelajarKuInsightReply,
  buildStudyAssistantSystemInstruction,
} from './appContextForAI.ts';
import type { HabitGoalItem, HabitItem, HabitRiskLogEntry, TaskItem } from '../types/planner.ts';

const sampleHabits: HabitItem[] = [
  {
    id: 'h1',
    name: 'Belajar Matematika',
    category: 'Matematika',
    icon: 'book',
    color: 'sky',
    frequency: 'Harian',
    reminderTime: 'Malam',
    targetType: 'checkbox',
    linkedToPomodoro: true,
    completedDates: ['2026-12-28', '2026-12-29', '2026-12-30'],
  },
];

const sampleGoals: HabitGoalItem[] = [
  {
    id: 'g1',
    title: 'Lulus Ujian Matematika',
    category: 'Matematika',
    color: 'emerald',
    durationValue: 2,
    durationUnit: 'weeks',
    startDate: '2026-12-21',
    targetDate: '2027-01-03',
    linkedHabitIds: ['h1'],
    milestones: [
      { id: 'm1', title: 'Selesai Bab Aljabar', completed: true },
      { id: 'm2', title: 'Latihan 50 Soal', completed: false },
    ],
    createdAt: '2026-12-21T08:00:00.000Z',
  },
];

const sampleRiskLogs: HabitRiskLogEntry[] = [
  {
    id: 'r2',
    habitId: 'h1',
    habitName: 'Belajar Matematika',
    goalId: 'g1',
    goalTitle: 'Lulus Ujian Matematika',
    label: 'Minggu 2',
    date: '2026-12-30T10:00:00.000Z',
    periodDays: 7,
    k: 1,
    n: 7,
    useLaplace: true,
    m: 7,
    impactD: 6,
    pBase: 0.14,
    pLaplace: 0.22,
    pUsed: 0.22,
    pRepeat: 0.82,
    riskScore: 4.9,
    category: 'Rendah',
    fmeaS: 6,
    fmeaO: 3,
    fmeaD: 4,
    rpn: 72,
    actionPriority: 'L',
    behaviorLens: 'build',
    foggM: 8,
    foggA: 7,
    foggP: 6,
    foggScore: 34,
    habitDays: 10,
    automaticityPct: 36.5,
    failureReason: 'Notifikasi HP',
    successReason: 'Timer Pomodoro',
  },
  {
    id: 'r1',
    habitId: 'h1',
    habitName: 'Belajar Matematika',
    goalId: 'g1',
    goalTitle: 'Lulus Ujian Matematika',
    label: 'Minggu 1',
    date: '2026-12-23T10:00:00.000Z',
    periodDays: 7,
    k: 3,
    n: 7,
    useLaplace: true,
    m: 7,
    impactD: 6,
    pBase: 0.42,
    pLaplace: 0.44,
    pUsed: 0.44,
    pRepeat: 0.98,
    riskScore: 5.9,
    category: 'Sedang',
    fmeaS: 6,
    fmeaO: 6,
    fmeaD: 5,
    rpn: 180,
    actionPriority: 'M',
  },
];

const sampleTasks: TaskItem[] = [
  {
    id: 't1',
    title: 'Latihan Integral',
    category: 'Matematika',
    priority: 'High',
    durationMinutes: 40,
    dueDateTime: '2026-12-30T20:00',
    completed: false,
    createdAt: '2026-12-29T08:00:00.000Z',
  },
];

test('buildBelajarKuProgressSummary includes tasks, habits, goals, and risk trends', () => {
  const summary = buildBelajarKuProgressSummary({
    profile: 'pelajar',
    tasks: sampleTasks,
    focusBlocks: [],
    habits: sampleHabits,
    goals: sampleGoals,
    riskLogs: sampleRiskLogs,
    notes: [],
    pomodoro: {
      completedSessions: 2,
      isRunning: false,
      phase: 'focus',
      secondsLeft: 1500,
      targetLabel: 'Latihan Integral',
    },
    todayKey: '2026-12-30',
    now: new Date('2026-12-30T12:00:00'),
  });

  assert.match(summary, /Profil aktif: Pelajar/);
  assert.match(summary, /Latihan Integral/);
  assert.match(summary, /Belajar Matematika/);
  assert.match(summary, /Lulus Ujian Matematika/);
  assert.match(summary, /RPN=72/);
  assert.match(summary, /membaik ↓108 dari 180/);
  assert.match(summary, /Mode=Bangun Kebiasaan/);
  assert.match(summary, /B=34/);
  assert.match(summary, /Sesi selesai hari ini: 2/);
});

test('buildBelajarKuProgressSummary handles empty state safely without throwing', () => {
  const summary = buildBelajarKuProgressSummary({
    profile: 'tamu',
    tasks: [],
    focusBlocks: [],
    habits: [],
    goals: [],
    riskLogs: [],
    notes: [],
    todayKey: '2026-12-30',
  });

  assert.match(summary, /Profil aktif: Tamu/);
  assert.match(summary, /Belum ada tugas aktif/);
  assert.match(summary, /Belum ada kebiasaan tersimpan/);
  assert.match(summary, /Belum ada tujuan tersimpan/);
  assert.match(summary, /Belum ada snapshot evaluasi risiko tersimpan/);
});

test('buildStudyAssistantSystemInstruction reflects privacy toggle and feature guide', () => {
  const withData = buildStudyAssistantSystemInstruction(true, '[Tujuan] Total: 1');
  assert.match(withData, /BelajarKu/);
  assert.match(withData, /Model Perilaku Fogg/);
  assert.match(withData, /\[Tujuan\] Total: 1/);

  const withoutData = buildStudyAssistantSystemInstruction(false, '[Tujuan] Total: 1');
  assert.match(withoutData, /BelajarKu/);
  assert.doesNotMatch(withoutData, /\[Tujuan\] Total: 1/);
  assert.match(withoutData, /Baca data BelajarKu/);
});

test('buildLocalBelajarKuInsightReply answers app progress questions in offline mode', () => {
  const reply = buildLocalBelajarKuInsightReply(
    'Bagaimana perkembangan saya di menu tujuan risiko?',
    true,
    {
      profile: 'pelajar',
      tasks: sampleTasks,
      focusBlocks: [],
      habits: sampleHabits,
      goals: sampleGoals,
      riskLogs: sampleRiskLogs,
      notes: [],
      todayKey: '2026-12-30',
    }
  );
  assert.ok(reply);
  assert.match(reply, /Lulus Ujian Matematika/);
  assert.match(reply, /RPN=72/);
});
