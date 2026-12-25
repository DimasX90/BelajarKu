import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyTemporaryRiskBoost,
  calculateMitigationSimulation,
  calculateRiskMetrics,
  computeFormulaLinkMetrics,
  computeGoalPeriodCounts,
  computeGoalRiskSummary,
  computeHabitPeriodCounts,
  computeHabitRiskSummary,
  formatBoostDurationID,
  formatRemainingCountdownID,
  getHabitRiskLogsKey,
  getNextTreeStageTarget,
  getRiskCategory,
  getTempRiskBoostKey,
  getTemporaryRiskBoostStatus,
  getTopReasons,
  recalculateRiskLogEntry,
  shouldAutoEnableLaplace,
} from './habitRiskLogic';
import type { HabitItem, HabitRiskLogEntry } from '../types/planner';

test('getHabitRiskLogsKey isolates per profile and auto-Laplace activates for n < 10', () => {
  assert.equal(getHabitRiskLogsKey('pelajar'), 'belajarku_habit_risk_logs_pelajar');
  assert.equal(getHabitRiskLogsKey('tamu'), 'belajarku_habit_risk_logs_tamu');
  assert.equal(shouldAutoEnableLaplace(0), true);
  assert.equal(shouldAutoEnableLaplace(9), true);
  assert.equal(shouldAutoEnableLaplace(10), false);
  assert.equal(shouldAutoEnableLaplace(30), false);
});

test('calculateRiskMetrics computes p_dasar, p_laplace, P_ulang, R, and categories accurately', () => {
  const withoutLaplace = calculateRiskMetrics({
    k: 2,
    n: 10,
    useLaplace: false,
    m: 7,
    impactD: 8,
  });
  assert.equal(withoutLaplace.pBase, 0.2);
  assert.equal(Number(withoutLaplace.pLaplace.toFixed(4)), 0.25);
  assert.equal(withoutLaplace.pUsed, 0.2);
  // 1 - 0.8^7 = 0.7902848 -> * 8 = 6.322 -> Tinggi
  assert.equal(withoutLaplace.riskScore, 6.32);
  assert.equal(withoutLaplace.category, 'Tinggi');

  const withLaplaceZeroMissed = calculateRiskMetrics({
    k: 0,
    n: 5,
    useLaplace: true,
    m: 1,
    impactD: 6,
  });
  assert.equal(withLaplaceZeroMissed.pBase, 0);
  assert.equal(Number(withLaplaceZeroMissed.pLaplace.toFixed(4)), 0.1429);
  assert.equal(withLaplaceZeroMissed.category, 'Rendah');

  assert.equal(getRiskCategory(2.99), 'Rendah');
  assert.equal(getRiskCategory(3), 'Sedang');
  assert.equal(getRiskCategory(5.99), 'Sedang');
  assert.equal(getRiskCategory(6), 'Tinggi');
});

test('calculateMitigationSimulation locks trial slider when m = 1 and reduces risk cleanly when m > 1', () => {
  const dailySim = calculateMitigationSimulation({
    pUsed: 0.4,
    m: 1,
    impactD: 8,
    vulnReductionPct: 50,
    trialReductionPct: 80,
  });
  assert.equal(dailySim.isTrialSliderLocked, true);
  assert.equal(dailySim.newM, 1);
  assert.equal(dailySim.newP, 0.2);
  assert.equal(dailySim.newRiskScore, 1.6);

  const weeklySim = calculateMitigationSimulation({
    pUsed: 0.25,
    m: 7,
    impactD: 8,
    vulnReductionPct: 40,
    trialReductionPct: 30,
  });
  assert.equal(weeklySim.isTrialSliderLocked, false);
  assert.equal(weeklySim.newM, 5);
  assert.ok(weeklySim.newRiskScore < weeklySim.baseRiskScore);
  assert.ok(weeklySim.riskDelta < 0);
});

test('computeHabitPeriodCounts counts scheduled vs missed dates fairly for incomplete today', () => {
  const refDate = new Date(2026, 11, 24, 9, 0); // 2026-12-24
  const habit: HabitItem = {
    id: 'h1',
    name: 'Membaca',
    category: 'Belajar',
    icon: 'book',
    color: 'emerald',
    frequency: 'Harian',
    reminderTime: 'Pagi',
    targetType: 'checkbox',
    linkedToPomodoro: false,
    completedDates: ['2026-12-23', '2026-12-22', '2026-12-20'],
  };

  const excludeIncomplete = computeHabitPeriodCounts(habit, 7, refDate, false);
  assert.equal(excludeIncomplete.todayPendingExcluded, true);
  assert.equal(excludeIncomplete.scheduledCount, 6);
  assert.equal(excludeIncomplete.completedCount, 3);
  assert.equal(excludeIncomplete.missedCount, 3);

  const includeIncomplete = computeHabitPeriodCounts(habit, 7, refDate, true);
  assert.equal(includeIncomplete.todayPendingExcluded, false);
  assert.equal(includeIncomplete.scheduledCount, 7);
  assert.equal(includeIncomplete.missedCount, 4);
});

test('recalculateRiskLogEntry and getTopReasons update scores and rank frequent reasons', () => {
  const base: HabitRiskLogEntry = {
    id: 'log-1',
    habitId: 'h1',
    habitName: 'Membaca',
    date: '2026-12-24T06:00:00.000Z',
    periodDays: 7,
    k: 3,
    n: 6,
    useLaplace: true,
    m: 7,
    impactD: 8,
    pBase: 0.5,
    pLaplace: 0.5,
    pUsed: 0.5,
    pRepeat: 0.9922,
    riskScore: 7.94,
    category: 'Tinggi',
    failureReason: 'lelah, terlalu malam',
    successReason: 'pagi hari',
  };

  const updated = recalculateRiskLogEntry(base, { k: 0, n: 10, useLaplace: false, impactD: 5 });
  assert.equal(updated.riskScore, 0);
  assert.equal(updated.category, 'Rendah');

  const topFail = getTopReasons([
    base,
    { ...base, id: 'log-2', failureReason: 'Lelah, lupa' },
  ], 'failureReason');
  assert.equal(topFail[0].label.toLowerCase(), 'lelah');
  assert.equal(topFail[0].count, 2);
});

test('computeGoalPeriodCounts and computeGoalRiskSummary aggregate linked habits accurately', () => {
  const refDate = new Date(2026, 11, 24, 9, 0);
  const h1: HabitItem = {
    id: 'h1',
    name: 'Membaca',
    category: 'Belajar',
    icon: 'book',
    color: 'emerald',
    frequency: 'Harian',
    reminderTime: 'Pagi',
    targetType: 'checkbox',
    linkedToPomodoro: false,
    completedDates: ['2026-12-23', '2026-12-22', '2026-12-21', '2026-12-20'],
  };
  const h2: HabitItem = {
    id: 'h2',
    name: 'Latihan Soal',
    category: 'Belajar',
    icon: 'pen',
    color: 'sky',
    frequency: 'Harian',
    reminderTime: 'Malam',
    targetType: 'checkbox',
    linkedToPomodoro: false,
    completedDates: ['2026-12-23', '2026-12-21'],
  };
  const goal = {
    id: 'g1',
    title: 'Lulus Ujian',
    category: 'Akademik',
    color: 'emerald' as const,
    durationValue: 4,
    durationUnit: 'weeks' as const,
    startDate: '2026-12-18',
    targetDate: '2027-01-14',
    linkedHabitIds: ['h1', 'h2'],
    createdAt: '2026-12-18T00:00:00.000Z',
  };

  const counts = computeGoalPeriodCounts(goal, [h1, h2], 7, refDate, false);
  assert.equal(counts.linkedHabitCount, 2);
  assert.equal(counts.scheduledCount, 12);
  assert.equal(counts.completedCount, 6);
  assert.equal(counts.missedCount, 6);

  const summary = computeGoalRiskSummary(goal, [h1, h2], 7, refDate, 7, 7);
  assert.ok(summary !== null);
  assert.equal(summary.useLaplace, false);
  assert.equal(summary.linkedHabitCount, 2);
  assert.equal(summary.pBase, 0.5);

  const emptyGoal = { ...goal, id: 'g-empty', linkedHabitIds: [] };
  assert.equal(computeGoalRiskSummary(emptyGoal, [h1, h2], 7, refDate), null);
});

test('computeHabitRiskSummary, computeFormulaLinkMetrics, and getNextTreeStageTarget connect habit formulas accurately', () => {
  const refDate = new Date(2026, 11, 24, 9, 0);
  const habit: HabitItem = {
    id: 'h-link',
    name: 'Sholat Tepat Waktu',
    category: 'Ibadah',
    icon: 'moon',
    color: 'emerald',
    frequency: 'Harian',
    reminderTime: 'Pagi',
    targetType: 'checkbox',
    linkedToPomodoro: false,
    completedDates: ['2026-12-23', '2026-12-22', '2026-12-21'],
  };

  const summary = computeHabitRiskSummary(habit, 7, refDate, 7, 7);
  assert.ok(summary !== null);
  assert.equal(summary.currentStreak, 3);
  assert.equal(summary.consistencyPeriodPct, 50);
  assert.ok(summary.treeStage.includes('Tanaman'));
  assert.equal(Number((summary.streakSurvival + summary.pRepeat).toFixed(4)), 1);

  const link = computeFormulaLinkMetrics({ pBase: 0.25, pUsed: 0.2, m: 3 });
  assert.equal(link.periodConsistency, 0.75);
  assert.equal(link.singleSuccessProb, 0.8);
  assert.equal(Number(link.streakSurvivalProb.toFixed(4)), 0.512);
  assert.equal(Number(link.streakBreakProb.toFixed(4)), 0.488);

  assert.equal(getNextTreeStageTarget(0)?.daysNeeded, 1);
  assert.equal(getNextTreeStageTarget(2)?.daysNeeded, 1);
  assert.equal(getNextTreeStageTarget(3)?.daysNeeded, 3);
  assert.equal(getNextTreeStageTarget(6)?.daysNeeded, 4);
  assert.equal(getNextTreeStageTarget(10), null);
});

test('temporary risk boost isolates keys, clamps probability, formats duration, and expires cleanly', () => {
  assert.equal(getTempRiskBoostKey('pelajar'), 'belajarku_temp_risk_boost_pelajar');
  assert.equal(getTempRiskBoostKey('tamu'), 'belajarku_temp_risk_boost_tamu');

  assert.equal(Number(applyTemporaryRiskBoost(0.4, 50).toFixed(4)), 0.6);
  assert.equal(applyTemporaryRiskBoost(0.8, 100), 1);
  assert.equal(applyTemporaryRiskBoost(0.3, 0), 0.3);

  assert.equal(formatBoostDurationID(30), '30 mnt');
  assert.equal(formatBoostDurationID(120), '2 jam');
  assert.equal(formatBoostDurationID(90), '1 jam 30 mnt');
  assert.equal(formatRemainingCountdownID(3_665_000), '1 jam 01 mnt 05 dtk');
  assert.equal(formatRemainingCountdownID(95_000), '1 mnt 35 dtk');
  assert.equal(formatRemainingCountdownID(12_000), '12 dtk');

  const start = new Date('2026-12-25T10:00:00.000Z');
  const expires = new Date('2026-12-25T12:00:00.000Z');
  const boost = {
    id: 'b1',
    label: 'Keluar rumah',
    increasePct: 50,
    durationMinutes: 120,
    startedAt: start.toISOString(),
    expiresAt: expires.toISOString(),
  };

  const mid = getTemporaryRiskBoostStatus(boost, new Date('2026-12-25T11:00:00.000Z').getTime());
  assert.equal(mid.isActive, true);
  assert.equal(Math.round(mid.elapsedPercent), 50);

  const after = getTemporaryRiskBoostStatus(boost, new Date('2026-12-25T12:00:00.000Z').getTime());
  assert.equal(after.isActive, false);
  assert.equal(after.remainingMs, 0);

  const refDate = new Date(2026, 11, 24, 9, 0);
  const habit: HabitItem = {
    id: 'h-boost',
    name: 'Membaca',
    category: 'Belajar',
    icon: 'book',
    color: 'emerald',
    frequency: 'Harian',
    reminderTime: 'Pagi',
    targetType: 'checkbox',
    linkedToPomodoro: false,
    completedDates: ['2026-12-23', '2026-12-22', '2026-12-21', '2026-12-20'],
  };
  const normal = computeHabitRiskSummary(habit, 7, refDate, 7, 7, 0);
  const boosted = computeHabitRiskSummary(habit, 7, refDate, 7, 7, 50);
  assert.ok(normal && boosted);
  assert.ok(boosted.pUsed > normal.pUsed);
  assert.ok(boosted.riskScore >= normal.riskScore);
});
