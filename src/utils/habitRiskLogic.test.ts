import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyTempBoostToOccurrence,
  applyTemporaryRiskBoost,
  calculateActionPriority,
  calculateFMEAMetrics,
  calculateFMEAMitigation,
  calculateFoggBehaviorScore,
  calculateHabitAutomaticity,
  calculateMitigationSimulation,
  calculateRiskMetrics,
  computeCombinedFMEAWithTempEvents,
  computeCombinedRiskWithTempEvents,
  computeFormulaLinkMetrics,
  computeGoalPeriodCounts,
  computeGoalRiskSummary,
  computeHabitPeriodCounts,
  computeHabitRiskSummary,
  derivePsychologyInsights,
  filterRiskLogsForSource,
  filterTempEventsForSource,
  formatBoostDurationID,
  formatRemainingCountdownID,
  getActiveRiskSourceKey,
  getHabitRiskLogsKey,
  getNextTreeStageTarget,
  getRiskCategory,
  getRiskSourceKey,
  getRpnCategory,
  getTempRiskBoostKey,
  getTempRiskEventsKey,
  getTemporaryRiskBoostStatus,
  getTopReasons,
  groupRiskLogsBySource,
  mapProbabilityToOccurrence,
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
  assert.equal(updated.fmeaS, 5);
  assert.equal(updated.fmeaO, 1);
  assert.equal(updated.fmeaD, 5);
  assert.equal(updated.rpn, 25);
  assert.equal(updated.actionPriority, 'L');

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

test('getTempRiskEventsKey isolates per profile and computeCombinedRiskWithTempEvents weights durations accurately', () => {
  assert.equal(getTempRiskEventsKey('pelajar'), 'belajarku_temp_risk_events_pelajar');
  assert.equal(getTempRiskEventsKey('tamu'), 'belajarku_temp_risk_events_tamu');

  // 0 events returns normal baseline untouched
  const emptyRes = computeCombinedRiskWithTempEvents({
    pNormal: 0.3,
    m: 1,
    impactD: 7,
    events: [],
    windowMinutes: 1440,
  });
  assert.equal(emptyRes.pFinal, 0.3);
  assert.equal(emptyRes.riskScoreFinal, emptyRes.riskScoreNormal);
  assert.equal(emptyRes.riskDelta, 0);
  assert.equal(emptyRes.weightedBoostPct, 0);

  // Single 5-min event (+40%) has larger weight in 60-min window than 1440-min window
  const singleEvt = [
    {
      id: 'e1',
      dateKey: '2026-12-25',
      label: 'Beli sekop kecil sore hari',
      increasePct: 40,
      durationMinutes: 5,
      createdAt: '2026-12-25T10:00:00.000Z',
    },
  ];
  const win24h = computeCombinedRiskWithTempEvents({
    pNormal: 0.3,
    m: 1,
    impactD: 7,
    events: singleEvt,
    windowMinutes: 1440,
  });
  const win1h = computeCombinedRiskWithTempEvents({
    pNormal: 0.3,
    m: 1,
    impactD: 7,
    events: singleEvt,
    windowMinutes: 60,
  });
  assert.equal(win24h.totalEventMinutes, 5);
  assert.equal(win24h.normalMinutes, 1435);
  assert.ok(win24h.pFinal > 0.3);
  assert.ok(win1h.pFinal > win24h.pFinal);
  assert.ok(win1h.riskScoreFinal > win24h.riskScoreFinal);
  // Check exact weighted average for 1h window: (55*0.3 + 5*0.42) / 60 = 0.31
  assert.equal(Number(win1h.pFinal.toFixed(4)), 0.31);
  assert.equal(win1h.riskScoreFinal, 2.17);

  // Multiple events exceeding window clamp normalMinutes to 0 and clamp event p at 1
  const multi = computeCombinedRiskWithTempEvents({
    pNormal: 0.8,
    m: 7,
    impactD: 10,
    events: [
      {
        id: 'e2',
        dateKey: '2026-12-25',
        label: 'Keluar rumah',
        increasePct: 50,
        durationMinutes: 40,
        createdAt: '2026-12-25T10:00:00.000Z',
      },
      {
        id: 'e3',
        dateKey: '2026-12-25',
        label: 'Perjalanan',
        increasePct: 100,
        durationMinutes: 30,
        createdAt: '2026-12-25T11:00:00.000Z',
      },
    ],
    windowMinutes: 60,
  });
  assert.equal(multi.normalMinutes, 0);
  assert.equal(multi.effectiveTotalMinutes, 70);
  assert.equal(multi.pFinal, 1);
  assert.equal(multi.pRepeatFinal, 1);
  assert.equal(multi.riskScoreFinal, 10);
  assert.equal(multi.categoryFinal, 'Tinggi');
});

test('FMEA RPN and AIAG-VDA Action Priority (AP) calculate accurately and sync on log edits', () => {
  assert.equal(mapProbabilityToOccurrence(0), 1);
  assert.equal(mapProbabilityToOccurrence(0.05), 3);
  assert.equal(mapProbabilityToOccurrence(0.2), 5);
  assert.equal(mapProbabilityToOccurrence(0.5), 7);
  assert.equal(mapProbabilityToOccurrence(0.8), 9);
  assert.equal(mapProbabilityToOccurrence(0.95), 10);

  assert.equal(getRpnCategory(99), 'Rendah');
  assert.equal(getRpnCategory(100), 'Sedang');
  assert.equal(getRpnCategory(199), 'Sedang');
  assert.equal(getRpnCategory(200), 'Tinggi');

  const high = calculateFMEAMetrics({ severity: 9, occurrence: 5, detection: 4 });
  assert.equal(high.rpn, 180);
  assert.equal(high.rpnCategory, 'Sedang');
  assert.equal(high.ap, 'H');

  const med = calculateActionPriority(9, 2, 5);
  assert.equal(med.level, 'M');

  const low = calculateActionPriority(3, 2, 2);
  assert.equal(low.level, 'L');

  const s1 = calculateActionPriority(1, 10, 10);
  assert.equal(s1.level, 'L');

  // High severity, low occurrence, hard to detect -> still H despite moderate RPN
  const hiddenHighImpact = calculateFMEAMetrics({ severity: 10, occurrence: 2, detection: 8 });
  assert.equal(hiddenHighImpact.rpn, 160);
  assert.equal(hiddenHighImpact.ap, 'H');

  const logEntry: HabitRiskLogEntry = {
    id: 'fmea-log-1',
    habitId: 'h1',
    habitName: 'Membaca',
    date: '2026-12-25T10:00:00.000Z',
    periodDays: 7,
    k: 3,
    n: 6,
    useLaplace: false,
    m: 1,
    impactD: 8,
    pBase: 0.5,
    pLaplace: 0.5,
    pUsed: 0.5,
    pRepeat: 0.5,
    riskScore: 4,
    category: 'Sedang',
    fmeaS: 8,
    fmeaO: 7,
    fmeaD: 5,
    rpn: 280,
    actionPriority: 'H',
  };
  const updated = recalculateRiskLogEntry(logEntry, { k: 0, n: 10, useLaplace: false, impactD: 3 });
  assert.equal(updated.fmeaS, 3);
  assert.equal(updated.fmeaO, 1);
  assert.equal(updated.fmeaD, 5);
  assert.equal(updated.rpn, 15);
  assert.equal(updated.actionPriority, 'L');
});

test('pure FMEA temporary vulnerability weighting and mitigation work without n/k/Laplace', () => {
  assert.equal(Number(applyTempBoostToOccurrence(5, 40).toFixed(2)), 7);
  assert.equal(applyTempBoostToOccurrence(9, 50), 10);

  const combined = computeCombinedFMEAWithTempEvents({
    s: 7,
    oNormal: 5,
    d: 5,
    events: [
      {
        id: 'fe1',
        dateKey: '2026-12-26',
        label: 'Keluar rumah',
        increasePct: 40,
        durationMinutes: 30,
        createdAt: '2026-12-26T08:00:00.000Z',
      },
    ],
    windowMinutes: 60,
  });
  assert.equal(combined.normalMinutes, 30);
  assert.equal(combined.oFinalRaw, 6);
  assert.equal(combined.oFinalRounded, 6);
  assert.equal(combined.fmeaNormal.rpn, 175);
  assert.equal(combined.fmeaFinal.rpn, 210);
  assert.equal(combined.rpnDelta, 35);

  const sim = calculateFMEAMitigation({
    s: 8,
    o: 6,
    d: 6,
    oReductionPct: 50,
    dReductionPct: 50,
  });
  assert.equal(sim.baseFmea.rpn, 288);
  assert.equal(sim.newFmea.o, 3);
  assert.equal(sim.newFmea.d, 3);
  assert.equal(sim.newFmea.rpn, 72);
  assert.equal(sim.rpnDelta, -216);
  assert.equal(sim.rpnReductionPct, 75);

  const savedSimLog = recalculateRiskLogEntry(
    {
      id: 'sim-log-1',
      habitId: 'h1',
      habitName: 'Fokus di jalan',
      date: '2026-12-26T08:00:00.000Z',
      periodDays: 7,
      k: 0,
      n: 0,
      useLaplace: false,
      m: 1,
      impactD: 9,
      pBase: 0.9,
      pLaplace: 0.9,
      pUsed: 0.9,
      pRepeat: 0.9,
      riskScore: 7.29,
      category: 'Tinggi',
      fmeaS: 9,
      fmeaO: 9,
      fmeaD: 9,
      rpn: 729,
      actionPriority: 'H',
    },
    { simOReductionPct: 60, simDReductionPct: 120 }
  );
  assert.equal(savedSimLog.simOReductionPct, 60);
  assert.equal(savedSimLog.simDReductionPct, 90);
});

test('Fogg behavior score, Lally automaticity curve, and psychology insights behave accurately', () => {
  const weak = calculateFoggBehaviorScore({ motivation: 2, ability: 3, prompt: 2 });
  assert.equal(weak.rawProduct, 12);
  assert.equal(weak.score, 1);
  assert.equal(weak.level, 'Lemah');

  const mid = calculateFoggBehaviorScore({ motivation: 7, ability: 6, prompt: 7 });
  assert.equal(mid.score, 29);
  assert.equal(mid.level, 'Sedang');
  assert.equal(mid.bottleneck, 'A');

  const strong = calculateFoggBehaviorScore({ motivation: 9, ability: 8, prompt: 8 });
  assert.equal(strong.score, 58);
  assert.equal(strong.level, 'Kuat');

  // Clamping boundaries
  const clamped = calculateFoggBehaviorScore({ motivation: 15, ability: -2, prompt: 10 });
  assert.equal(clamped.m, 10);
  assert.equal(clamped.a, 1);
  assert.equal(clamped.p, 10);
  assert.equal(clamped.score, 10);

  // Lally automaticity curve: t=0 -> 0%, t=66 -> ~95%
  const day0 = calculateHabitAutomaticity(0);
  assert.equal(day0.percent, 0);
  assert.equal(day0.stageLabel, 'Belum Mulai');
  assert.equal(day0.daysTo95, 66);

  const day66 = calculateHabitAutomaticity(66);
  assert.ok(day66.percent >= 94.5 && day66.percent <= 95.5);
  assert.equal(day66.stageLabel, 'Sudah Otomatis');
  assert.equal(day66.daysTo95, 0);

  // High severity + high occurrence + strong Fogg loop -> surfaces amygdala & habit loop insights
  const riskyInsights = derivePsychologyInsights({
    s: 8,
    o: 7,
    d: 7,
    rpn: 392,
    ap: 'H',
    m: 8,
    a: 8,
    p: 8,
    foggScore: 51,
    automaticityPct: 70,
    days: 30,
    lens: 'prevent',
  });
  assert.ok(riskyInsights.length >= 2 && riskyInsights.length <= 3);
  assert.equal(riskyInsights[0].id, 'amygdala-negativity');
  assert.ok(riskyInsights.some((i) => i.id === 'habit-loop-strong'));

  // Build lens + low friction gap -> intention-behavior gap & positive reinforcement
  const buildGapInsights = derivePsychologyInsights({
    s: 3,
    o: 2,
    d: 3,
    rpn: 18,
    ap: 'L',
    m: 8,
    a: 7,
    p: 3,
    foggScore: 17,
    automaticityPct: 15,
    days: 4,
    lens: 'build',
  });
  assert.ok(buildGapInsights.some((i) => i.id === 'intention-behavior-gap'));

  // Strong build lens -> positive reinforcement insight
  const buildStrongInsights = derivePsychologyInsights({
    s: 3,
    o: 2,
    d: 2,
    rpn: 12,
    ap: 'L',
    m: 9,
    a: 9,
    p: 8,
    foggScore: 65,
    automaticityPct: 80,
    days: 36,
    lens: 'build',
  });
  assert.ok(buildStrongInsights.some((i) => i.id === 'positive-reinforcement-build'));

  // recalculateRiskLogEntry persists & recomputes behavioral formula metrics on snapshot edits
  const editedLog = recalculateRiskLogEntry(
    {
      id: 'habit-log-1',
      habitId: 'h1',
      habitName: 'Fokus Harian',
      date: '2026-12-27T01:00:00.000Z',
      periodDays: 7,
      k: 0,
      n: 0,
      useLaplace: false,
      m: 1,
      impactD: 4,
      pBase: 0.7,
      pLaplace: 0.7,
      pUsed: 0.7,
      pRepeat: 0.7,
      riskScore: 1.68,
      category: 'Sedang',
      fmeaS: 4,
      fmeaO: 7,
      fmeaD: 6,
      rpn: 168,
      actionPriority: 'M',
    },
    {
      behaviorLens: 'prevent',
      foggM: 6,
      foggA: 6,
      foggP: 6,
      habitDays: 52,
    }
  );
  assert.equal(editedLog.behaviorLens, 'prevent');
  assert.equal(editedLog.foggScore, 22);
  assert.equal(editedLog.habitDays, 52);
  assert.ok(editedLog.automaticityPct !== undefined && editedLog.automaticityPct >= 90 && editedLog.automaticityPct <= 91);
});

test('per-source risk log grouping and filtering keep Tujuan 1 and Tujuan 2 strictly separate', () => {
  const baseLog = (
    overrides: Partial<HabitRiskLogEntry> & Pick<HabitRiskLogEntry, 'id' | 'habitId' | 'habitName' | 'date'>
  ): HabitRiskLogEntry => ({
    periodDays: 7,
    k: 0,
    n: 0,
    useLaplace: false,
    m: 1,
    impactD: 5,
    pBase: 0.5,
    pLaplace: 0.5,
    pUsed: 0.5,
    pRepeat: 0.5,
    riskScore: 1.75,
    category: 'Sedang',
    ...overrides,
  });

  const logs: HabitRiskLogEntry[] = [
    baseLog({
      id: 'l-g2-1',
      habitId: 'goal:g2',
      habitName: 'Pengendalian diri di sekolah',
      goalId: 'g2',
      goalTitle: 'Pengendalian diri di sekolah',
      date: '2026-12-31T04:26:00.000Z',
      rpn: 504,
      actionPriority: 'H',
      failureReason: 'isolasi sosial, manipulasi psikologis',
    }),
    baseLog({
      id: 'l-g1-2',
      habitId: 'goal:g1',
      habitName: 'Kendaraan bermotor',
      goalId: 'g1',
      goalTitle: 'Kendaraan bermotor',
      date: '2026-12-31T03:56:00.000Z',
      rpn: 175,
      actionPriority: 'M',
      failureReason: 'orang-orang jahil',
      successReason: 'ditemani teman',
    }),
    baseLog({
      id: 'l-g1-1',
      habitId: 'goal:g1',
      habitName: 'Kendaraan bermotor',
      goalId: 'g1',
      goalTitle: 'Kendaraan bermotor',
      date: '2026-12-26T16:40:00.000Z',
      rpn: 168,
      actionPriority: 'M',
    }),
    baseLog({
      id: 'l-h1-1',
      habitId: 'h1',
      habitName: 'Membaca',
      date: '2026-12-25T10:00:00.000Z',
      rpn: 90,
      actionPriority: 'L',
      failureReason: 'mengantuk',
    }),
  ];

  assert.equal(getActiveRiskSourceKey('goal', 'g1'), 'goal:g1');
  assert.equal(getActiveRiskSourceKey('habit', 'h1'), 'habit:h1');
  assert.equal(getRiskSourceKey(logs[0]), 'goal:g2');
  assert.equal(getRiskSourceKey(logs[1]), 'goal:g1');
  assert.equal(getRiskSourceKey(logs[3]), 'habit:h1');

  const g1Only = filterRiskLogsForSource(logs, 'goal', 'g1');
  assert.deepEqual(g1Only.map((l) => l.id), ['l-g1-2', 'l-g1-1']);
  const g2Only = filterRiskLogsForSource(logs, 'goal', 'g2');
  assert.deepEqual(g2Only.map((l) => l.id), ['l-g2-1']);
  const h1Only = filterRiskLogsForSource(logs, 'habit', 'h1');
  assert.deepEqual(h1Only.map((l) => l.id), ['l-h1-1']);

  const groups = groupRiskLogsBySource(logs);
  assert.equal(groups.length, 3);
  assert.equal(groups[0].key, 'goal:g2');
  assert.deepEqual(groups[0].logs.map((l) => l.id), ['l-g2-1']);
  assert.deepEqual(groups[0].topFailureReasons.map((r) => r.label), ['isolasi sosial', 'manipulasi psikologis']);
  assert.deepEqual(groups[0].topSuccessReasons, []);

  assert.equal(groups[1].key, 'goal:g1');
  assert.deepEqual(groups[1].trendLogs.map((l) => l.rpn), [168, 175]);
  assert.deepEqual(groups[1].topFailureReasons.map((r) => r.label), ['orang-orang jahil']);
  assert.deepEqual(groups[1].topSuccessReasons.map((r) => r.label), ['ditemani teman']);

  assert.equal(groups[2].key, 'habit:h1');
  assert.equal(groups[2].kind, 'habit');

  const tempEvents = [
    {
      id: 't1',
      dateKey: '2026-12-31',
      label: 'Di jalan',
      increasePct: 40,
      durationMinutes: 20,
      sourceId: 'g1',
      createdAt: '2026-12-31T01:00:00.000Z',
    },
    {
      id: 't2',
      dateKey: '2026-12-31',
      label: 'Di kelas',
      increasePct: 50,
      durationMinutes: 30,
      sourceId: 'goal:g2',
      createdAt: '2026-12-31T02:00:00.000Z',
    },
    {
      id: 't3',
      dateKey: '2026-12-31',
      label: 'Legacy tanpa sourceId',
      increasePct: 20,
      durationMinutes: 10,
      createdAt: '2026-12-31T03:00:00.000Z',
    },
    {
      id: 't4',
      dateKey: '2026-12-31',
      label: 'Kebiasaan g1',
      increasePct: 10,
      durationMinutes: 10,
      sourceId: 'habit:g1',
      createdAt: '2026-12-31T04:00:00.000Z',
    },
  ];
  assert.deepEqual(
    filterTempEventsForSource(tempEvents, '2026-12-31', 'goal', 'g1').map((e) => e.id),
    ['t1', 't3']
  );
  assert.deepEqual(
    filterTempEventsForSource(tempEvents, '2026-12-31', 'goal', 'g2').map((e) => e.id),
    ['t2', 't3']
  );
  assert.deepEqual(
    filterTempEventsForSource(tempEvents, '2026-12-31', 'habit', 'g1').map((e) => e.id),
    ['t1', 't3', 't4']
  );
});




