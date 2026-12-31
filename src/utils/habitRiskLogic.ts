import type {
  ActionPriorityLevel,
  HabitGoalItem,
  HabitItem,
  HabitRiskCategory,
  HabitRiskLogEntry,
  HabitRiskPeriodDays,
  ProfileId,
  TemporaryRiskBoost,
  TemporaryRiskEvent,
} from '../types/planner';
import {
  addDaysToDateKey,
  calculateHabitStats,
  getHabitDailyProgress,
  getHabitTreeStage,
  getLocalDateKey,
  isHabitScheduledOnDate,
} from './plannerLogic';

export function getHabitRiskLogsKey(profile: ProfileId): string {
  return `belajarku_habit_risk_logs_${profile}`;
}

export function getTempRiskBoostKey(profile: ProfileId): string {
  return `belajarku_temp_risk_boost_${profile}`;
}

export function getTempRiskEventsKey(profile: ProfileId): string {
  return `belajarku_temp_risk_events_${profile}`;
}

export interface TempEventRiskBreakdown {
  event: TemporaryRiskEvent;
  eventP: number;
  eventPRepeat: number;
  eventRiskScore: number;
  eventCategory: HabitRiskCategory;
}

export interface CombinedRiskResult {
  windowMinutes: number;
  totalEventMinutes: number;
  normalMinutes: number;
  effectiveTotalMinutes: number;
  pNormal: number;
  pFinal: number;
  pRepeatNormal: number;
  pRepeatFinal: number;
  riskScoreNormal: number;
  riskScoreFinal: number;
  categoryNormal: HabitRiskCategory;
  categoryFinal: HabitRiskCategory;
  riskDelta: number;
  weightedBoostPct: number;
  eventBreakdowns: TempEventRiskBreakdown[];
}

export function computeCombinedRiskWithTempEvents(input: {
  pNormal: number;
  m: number;
  impactD: number;
  events: TemporaryRiskEvent[];
  windowMinutes: number;
}): CombinedRiskResult {
  const safePNormal = Math.max(0, Math.min(1, input.pNormal));
  const safeM = Math.max(1, Math.round(input.m));
  const safeD = Math.max(1, Math.min(10, Math.round(input.impactD)));
  const safeWindow = Math.max(1, Math.round(input.windowMinutes));

  const pRepeatNormal = Math.max(0, Math.min(1, 1 - Math.pow(1 - safePNormal, safeM)));
  const riskScoreNormal = Number((pRepeatNormal * safeD).toFixed(2));
  const categoryNormal = getRiskCategory(riskScoreNormal);

  let totalEventMinutes = 0;
  let weightedPSum = 0;
  let weightedBoostSum = 0;

  const eventBreakdowns: TempEventRiskBreakdown[] = input.events.map((event) => {
    const dur = Math.max(1, Math.round(event.durationMinutes));
    const eventP = applyTemporaryRiskBoost(safePNormal, event.increasePct);
    const eventPRepeat = Math.max(0, Math.min(1, 1 - Math.pow(1 - eventP, safeM)));
    const eventRiskScore = Number((eventPRepeat * safeD).toFixed(2));
    totalEventMinutes += dur;
    weightedPSum += dur * eventP;
    weightedBoostSum += dur * Math.max(0, event.increasePct);
    return {
      event,
      eventP,
      eventPRepeat,
      eventRiskScore,
      eventCategory: getRiskCategory(eventRiskScore),
    };
  });

  const normalMinutes = Math.max(0, safeWindow - totalEventMinutes);
  const effectiveTotalMinutes = Math.max(1, normalMinutes + totalEventMinutes);
  const pFinal =
    input.events.length === 0
      ? safePNormal
      : Math.max(0, Math.min(1, (normalMinutes * safePNormal + weightedPSum) / effectiveTotalMinutes));
  const pRepeatFinal = Math.max(0, Math.min(1, 1 - Math.pow(1 - pFinal, safeM)));
  const riskScoreFinal = Number((pRepeatFinal * safeD).toFixed(2));
  const categoryFinal = getRiskCategory(riskScoreFinal);
  const riskDelta = Number((riskScoreFinal - riskScoreNormal).toFixed(2));
  const weightedBoostPct =
    input.events.length === 0 ? 0 : weightedBoostSum / effectiveTotalMinutes;

  return {
    windowMinutes: safeWindow,
    totalEventMinutes,
    normalMinutes,
    effectiveTotalMinutes,
    pNormal: safePNormal,
    pFinal,
    pRepeatNormal,
    pRepeatFinal,
    riskScoreNormal,
    riskScoreFinal,
    categoryNormal,
    categoryFinal,
    riskDelta,
    weightedBoostPct,
    eventBreakdowns,
  };
}

export function applyTemporaryRiskBoost(pUsed: number, increasePct: number): number {
  const safeP = Math.max(0, Math.min(1, pUsed));
  const safeBoost = Math.max(0, Math.min(200, increasePct));
  return Math.max(0, Math.min(1, safeP * (1 + safeBoost / 100)));
}

export function formatBoostDurationID(minutes: number): string {
  const safe = Math.max(1, Math.round(minutes));
  const h = Math.floor(safe / 60);
  const m = safe % 60;
  if (h === 0) return `${m} mnt`;
  if (m === 0) return `${h} jam`;
  return `${h} jam ${m} mnt`;
}

export function formatRemainingCountdownID(ms: number): string {
  const totalSec = Math.max(0, Math.ceil(ms / 1000));
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  if (h > 0) return `${h} jam ${pad(m)} mnt ${pad(s)} dtk`;
  if (m > 0) return `${m} mnt ${pad(s)} dtk`;
  return `${s} dtk`;
}

export interface TemporaryRiskBoostStatus {
  isActive: boolean;
  remainingMs: number;
  remainingLabel: string;
  elapsedPercent: number;
}

export function getTemporaryRiskBoostStatus(
  boost: TemporaryRiskBoost | null,
  nowMs: number = Date.now()
): TemporaryRiskBoostStatus {
  if (!boost) {
    return { isActive: false, remainingMs: 0, remainingLabel: '0 dtk', elapsedPercent: 100 };
  }
  const startMs = new Date(boost.startedAt).getTime();
  const endMs = new Date(boost.expiresAt).getTime();
  if (!Number.isFinite(endMs) || nowMs >= endMs) {
    return { isActive: false, remainingMs: 0, remainingLabel: '0 dtk', elapsedPercent: 100 };
  }
  const totalMs = Math.max(1000, endMs - (Number.isFinite(startMs) ? startMs : endMs - boost.durationMinutes * 60_000));
  const remainingMs = Math.max(0, endMs - nowMs);
  const elapsedPercent = Math.max(0, Math.min(100, ((totalMs - remainingMs) / totalMs) * 100));
  return {
    isActive: true,
    remainingMs,
    remainingLabel: formatRemainingCountdownID(remainingMs),
    elapsedPercent,
  };
}

export function shouldAutoEnableLaplace(n: number): boolean {
  return n < 10;
}

export function getRiskCategory(score: number): HabitRiskCategory {
  if (score >= 6) return 'Tinggi';
  if (score >= 3) return 'Sedang';
  return 'Rendah';
}

export interface HabitPeriodCounts {
  scheduledCount: number; // n
  completedCount: number;
  missedCount: number; // k
  todayPendingExcluded: boolean;
  dateKeys: string[];
}

export function computeHabitPeriodCounts(
  habit: HabitItem,
  periodDays: HabitRiskPeriodDays,
  referenceDate: Date = new Date(),
  includeIncompleteToday = false
): HabitPeriodCounts {
  const todayKey = getLocalDateKey(referenceDate);
  let scheduledCount = 0;
  let completedCount = 0;
  let missedCount = 0;
  let todayPendingExcluded = false;
  const dateKeys: string[] = [];

  for (let offset = -(periodDays - 1); offset <= 0; offset++) {
    const dateKey = addDaysToDateKey(todayKey, offset);
    const scheduled = isHabitScheduledOnDate(habit.frequency, dateKey, habit.scheduledDays);
    if (!scheduled) continue;

    const daily = getHabitDailyProgress(habit, dateKey);
    const isToday = offset === 0;

    if (isToday && !daily.isDone && !includeIncompleteToday) {
      todayPendingExcluded = true;
      continue;
    }

    scheduledCount += 1;
    dateKeys.push(dateKey);
    if (daily.isDone) {
      completedCount += 1;
    } else {
      missedCount += 1;
    }
  }

  return {
    scheduledCount,
    completedCount,
    missedCount,
    todayPendingExcluded,
    dateKeys,
  };
}

export interface GoalPeriodCounts {
  linkedHabitCount: number;
  scheduledCount: number; // n
  completedCount: number;
  missedCount: number; // k
  todayPendingExcluded: boolean;
}

export function computeGoalPeriodCounts(
  goal: HabitGoalItem,
  habits: HabitItem[],
  periodDays: HabitRiskPeriodDays,
  referenceDate: Date = new Date(),
  includeIncompleteToday = false
): GoalPeriodCounts {
  const habitById = new Map(habits.map((h) => [h.id, h]));
  const linkedHabits = goal.linkedHabitIds
    .map((id) => habitById.get(id))
    .filter((h): h is HabitItem => Boolean(h));

  let scheduledCount = 0;
  let completedCount = 0;
  let missedCount = 0;
  let todayPendingExcluded = false;

  for (const habit of linkedHabits) {
    const res = computeHabitPeriodCounts(habit, periodDays, referenceDate, includeIncompleteToday);
    scheduledCount += res.scheduledCount;
    completedCount += res.completedCount;
    missedCount += res.missedCount;
    if (res.todayPendingExcluded) todayPendingExcluded = true;
  }

  return {
    linkedHabitCount: linkedHabits.length,
    scheduledCount,
    completedCount,
    missedCount,
    todayPendingExcluded,
  };
}

export interface GoalRiskSummary extends RiskCalculationResult {
  useLaplace: boolean;
  linkedHabitCount: number;
}

export function computeGoalRiskSummary(
  goal: HabitGoalItem,
  habits: HabitItem[],
  periodDays: HabitRiskPeriodDays = 14,
  referenceDate: Date = new Date(),
  impactD = 7,
  projectionM = 7,
  tempBoostPct = 0
): GoalRiskSummary | null {
  const counts = computeGoalPeriodCounts(goal, habits, periodDays, referenceDate, false);
  if (counts.linkedHabitCount === 0 || counts.scheduledCount === 0) return null;
  const useLaplace = shouldAutoEnableLaplace(counts.scheduledCount);
  const metrics = calculateRiskMetrics({
    k: counts.missedCount,
    n: counts.scheduledCount,
    useLaplace,
    m: Math.max(1, Math.round(projectionM)),
    impactD,
  });
  const finalP = tempBoostPct > 0 ? applyTemporaryRiskBoost(metrics.pUsed, tempBoostPct) : metrics.pUsed;
  const finalPRepeat = Math.max(0, Math.min(1, 1 - Math.pow(1 - finalP, metrics.m)));
  const finalScore = Number((finalPRepeat * metrics.impactD).toFixed(2));
  return {
    ...metrics,
    pUsed: finalP,
    pRepeat: finalPRepeat,
    riskScore: finalScore,
    category: getRiskCategory(finalScore),
    useLaplace,
    linkedHabitCount: counts.linkedHabitCount,
  };
}

export interface HabitRiskSummary extends RiskCalculationResult {
  useLaplace: boolean;
  streakSurvival: number; // (1 - pUsed)^m
  consistencyPeriodPct: number; // (1 - pBase) * 100
  currentStreak: number;
  bestStreak: number;
  consistency7d: number;
  treeStage: string;
}

export function computeHabitRiskSummary(
  habit: HabitItem,
  periodDays: HabitRiskPeriodDays = 14,
  referenceDate: Date = new Date(),
  impactD = 7,
  projectionM = 7,
  tempBoostPct = 0
): HabitRiskSummary | null {
  const counts = computeHabitPeriodCounts(habit, periodDays, referenceDate, false);
  if (counts.scheduledCount === 0) return null;
  const useLaplace = shouldAutoEnableLaplace(counts.scheduledCount);
  const metrics = calculateRiskMetrics({
    k: counts.missedCount,
    n: counts.scheduledCount,
    useLaplace,
    m: Math.max(1, Math.round(projectionM)),
    impactD,
  });
  const finalP = tempBoostPct > 0 ? applyTemporaryRiskBoost(metrics.pUsed, tempBoostPct) : metrics.pUsed;
  const finalPRepeat = Math.max(0, Math.min(1, 1 - Math.pow(1 - finalP, metrics.m)));
  const finalScore = Number((finalPRepeat * metrics.impactD).toFixed(2));
  const stats = calculateHabitStats(
    habit.completedDates,
    referenceDate,
    habit.frequency,
    habit.scheduledDays
  );
  return {
    ...metrics,
    pUsed: finalP,
    pRepeat: finalPRepeat,
    riskScore: finalScore,
    category: getRiskCategory(finalScore),
    useLaplace,
    streakSurvival: Math.max(0, Math.min(1, 1 - finalPRepeat)),
    consistencyPeriodPct: Math.round((1 - metrics.pBase) * 100),
    currentStreak: stats.currentStreak,
    bestStreak: stats.bestStreak,
    consistency7d: stats.consistency7d,
    treeStage: getHabitTreeStage(stats.currentStreak),
  };
}

export interface FormulaLinkMetrics {
  periodConsistency: number; // 1 - pBase (0..1)
  singleSuccessProb: number; // 1 - pUsed (0..1)
  streakSurvivalProb: number; // (1 - pUsed)^m (0..1)
  streakBreakProb: number; // 1 - (1 - pUsed)^m (0..1)
}

export function computeFormulaLinkMetrics(input: {
  pBase: number;
  pUsed: number;
  m: number;
}): FormulaLinkMetrics {
  const safePBase = Math.max(0, Math.min(1, input.pBase));
  const safePUsed = Math.max(0, Math.min(1, input.pUsed));
  const safeM = Math.max(1, Math.round(input.m));
  const streakSurvivalProb = Math.max(0, Math.min(1, Math.pow(1 - safePUsed, safeM)));
  return {
    periodConsistency: 1 - safePBase,
    singleSuccessProb: 1 - safePUsed,
    streakSurvivalProb,
    streakBreakProb: 1 - streakSurvivalProb,
  };
}

export function getNextTreeStageTarget(
  currentStreak: number
): { nextLabel: string; targetStreak: number; daysNeeded: number } | null {
  const s = Math.max(0, Math.floor(Number(currentStreak) || 0));
  if (s < 1) return { nextLabel: '🌿 Tunas', targetStreak: 1, daysNeeded: 1 };
  if (s < 3) return { nextLabel: '🪴 Tanaman', targetStreak: 3, daysNeeded: 3 - s };
  if (s < 6) return { nextLabel: '🌲 Pohon Muda', targetStreak: 6, daysNeeded: 6 - s };
  if (s < 10) return { nextLabel: '🌳 Pohon Rindang', targetStreak: 10, daysNeeded: 10 - s };
  return null;
}

export interface RiskCalculationInput {
  k: number;
  n: number;
  useLaplace: boolean;
  m: number;
  impactD: number;
}

export interface RiskCalculationResult {
  k: number;
  n: number;
  m: number;
  impactD: number;
  pBase: number;
  pLaplace: number;
  pUsed: number;
  pRepeat: number;
  riskScore: number;
  category: HabitRiskCategory;
}

export function calculateRiskMetrics(input: RiskCalculationInput): RiskCalculationResult {
  const safeN = Math.max(0, Math.round(input.n));
  const safeK = Math.max(0, Math.min(safeN, Math.round(input.k)));
  const safeM = Math.max(1, Math.round(input.m));
  const safeD = Math.max(1, Math.min(10, Math.round(input.impactD)));

  const pBase = safeN > 0 ? safeK / safeN : 0;
  const pLaplace = (safeK + 1) / (safeN + 2);
  const pUsed = input.useLaplace ? pLaplace : pBase;
  const pRepeat = Math.max(0, Math.min(1, 1 - Math.pow(1 - pUsed, safeM)));
  const riskScore = Number((pRepeat * safeD).toFixed(2));
  const category = getRiskCategory(riskScore);

  return {
    k: safeK,
    n: safeN,
    m: safeM,
    impactD: safeD,
    pBase,
    pLaplace,
    pUsed,
    pRepeat,
    riskScore,
    category,
  };
}

export interface MitigationSimulationInput {
  pUsed: number;
  m: number;
  impactD: number;
  vulnReductionPct: number; // 0–90
  trialReductionPct: number; // 0–90
}

export interface MitigationSimulationResult {
  isTrialSliderLocked: boolean;
  newP: number;
  newM: number;
  newPRepeat: number;
  newRiskScore: number;
  newCategory: HabitRiskCategory;
  basePRepeat: number;
  baseRiskScore: number;
  riskDelta: number; // negative means reduction
  riskReductionPct: number;
}

export function calculateMitigationSimulation(
  input: MitigationSimulationInput
): MitigationSimulationResult {
  const safeM = Math.max(1, Math.round(input.m));
  const safeD = Math.max(1, Math.min(10, Math.round(input.impactD)));
  const safeP = Math.max(0, Math.min(1, input.pUsed));
  const safeVulnPct = Math.max(0, Math.min(90, input.vulnReductionPct));
  const isTrialSliderLocked = safeM <= 1;
  const safeTrialPct = isTrialSliderLocked ? 0 : Math.max(0, Math.min(90, input.trialReductionPct));

  const basePRepeat = 1 - Math.pow(1 - safeP, safeM);
  const baseRiskScore = Number((basePRepeat * safeD).toFixed(2));

  const newP = Math.max(0, Math.min(1, safeP * (1 - safeVulnPct / 100)));
  const newM = isTrialSliderLocked ? 1 : Math.max(1, Math.round(safeM * (1 - safeTrialPct / 100)));
  const newPRepeat = Math.max(0, Math.min(1, 1 - Math.pow(1 - newP, newM)));
  const newRiskScore = Number((newPRepeat * safeD).toFixed(2));
  const riskDelta = Number((newRiskScore - baseRiskScore).toFixed(2));
  const riskReductionPct =
    baseRiskScore > 0 ? Math.max(0, Math.round(((baseRiskScore - newRiskScore) / baseRiskScore) * 100)) : 0;

  return {
    isTrialSliderLocked,
    newP,
    newM,
    newPRepeat,
    newRiskScore,
    newCategory: getRiskCategory(newRiskScore),
    basePRepeat,
    baseRiskScore,
    riskDelta,
    riskReductionPct,
  };
}

export function formatPercentID(value: number, decimals = 1): string {
  const pct = Math.max(0, Math.min(100, value * 100));
  return `${pct.toFixed(decimals).replace('.', ',')}%`;
}

export function formatScoreID(score: number): string {
  return score.toFixed(2).replace('.', ',');
}

export function getTopReasons(
  logs: HabitRiskLogEntry[],
  field: 'failureReason' | 'successReason',
  limit = 3
): { label: string; count: number }[] {
  const counts = new Map<string, { label: string; count: number }>();
  for (const log of logs) {
    const raw = (log[field] || '').trim();
    if (!raw) continue;
    // Allow comma/semicolon separated short tags or single phrase
    const parts = raw
      .split(/[,;]+/)
      .map((p) => p.trim())
      .filter((p) => p.length >= 2);
    for (const part of parts) {
      const key = part.toLowerCase();
      const prev = counts.get(key);
      if (prev) {
        prev.count += 1;
      } else {
        counts.set(key, { label: part, count: 1 });
      }
    }
  }
  return Array.from(counts.values())
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label, 'id'))
    .slice(0, limit);
}

export type HabitRiskLogPatch = Partial<
  Pick<
    HabitRiskLogEntry,
    | 'label'
    | 'k'
    | 'n'
    | 'useLaplace'
    | 'm'
    | 'impactD'
    | 'failureReason'
    | 'successReason'
    | 'fmeaS'
    | 'fmeaO'
    | 'fmeaD'
    | 'simOReductionPct'
    | 'simDReductionPct'
    | 'behaviorLens'
    | 'foggM'
    | 'foggA'
    | 'foggP'
    | 'habitDays'
  >
>;

export function recalculateRiskLogEntry(
  entry: HabitRiskLogEntry,
  patch: HabitRiskLogPatch
): HabitRiskLogEntry {
  const nextN = patch.n ?? entry.n;
  const nextK = Math.min(nextN, patch.k ?? entry.k);
  const nextUseLaplace = patch.useLaplace ?? entry.useLaplace;
  const nextM = patch.m ?? entry.m;
  const nextS = patch.fmeaS ?? patch.impactD ?? entry.fmeaS ?? entry.impactD;
  const metrics = calculateRiskMetrics({
    k: nextK,
    n: nextN,
    useLaplace: nextUseLaplace,
    m: nextM,
    impactD: nextS,
  });

  const nextO = patch.fmeaO ?? mapProbabilityToOccurrence(metrics.pRepeat);
  const nextD = patch.fmeaD ?? entry.fmeaD ?? 5;
  const fmea = calculateFMEAMetrics({
    severity: metrics.impactD,
    occurrence: nextO,
    detection: nextD,
  });
  const clampPct = (val?: number) =>
    val === undefined || Number.isNaN(val)
      ? undefined
      : Math.max(0, Math.min(90, Math.round(val)));
  const nextSimO =
    patch.simOReductionPct !== undefined
      ? clampPct(patch.simOReductionPct)
      : entry.simOReductionPct;
  const nextSimD =
    patch.simDReductionPct !== undefined
      ? clampPct(patch.simDReductionPct)
      : entry.simDReductionPct;

  const hasBehaviorPatch =
    patch.behaviorLens !== undefined ||
    patch.foggM !== undefined ||
    patch.foggA !== undefined ||
    patch.foggP !== undefined ||
    patch.habitDays !== undefined;
  const hasExistingBehavior =
    entry.foggM !== undefined ||
    entry.foggA !== undefined ||
    entry.foggP !== undefined ||
    entry.habitDays !== undefined;

  let behaviorFields: Partial<HabitRiskLogEntry> = {};
  if (hasBehaviorPatch || hasExistingBehavior) {
    const nextLens: HabitBehaviorLens =
      patch.behaviorLens ?? entry.behaviorLens ?? 'prevent';
    const nextFoggM = Math.max(1, Math.min(10, Math.round(patch.foggM ?? entry.foggM ?? 6)));
    const nextFoggA = Math.max(1, Math.min(10, Math.round(patch.foggA ?? entry.foggA ?? 6)));
    const nextFoggP = Math.max(1, Math.min(10, Math.round(patch.foggP ?? entry.foggP ?? 6)));
    const foggCalc = calculateFoggBehaviorScore({
      motivation: nextFoggM,
      ability: nextFoggA,
      prompt: nextFoggP,
    });
    const nextHabitDays = Math.max(
      0,
      Math.min(365, Math.round(patch.habitDays ?? entry.habitDays ?? 0))
    );
    const autoCalc = calculateHabitAutomaticity(nextHabitDays);
    behaviorFields = {
      behaviorLens: nextLens,
      foggM: foggCalc.m,
      foggA: foggCalc.a,
      foggP: foggCalc.p,
      foggScore: foggCalc.score,
      habitDays: autoCalc.days,
      automaticityPct: autoCalc.percent,
    };
  }

  return {
    ...entry,
    label: patch.label !== undefined ? patch.label.trim() : entry.label,
    failureReason:
      patch.failureReason !== undefined ? patch.failureReason.trim() : entry.failureReason,
    successReason:
      patch.successReason !== undefined ? patch.successReason.trim() : entry.successReason,
    k: metrics.k,
    n: metrics.n,
    useLaplace: nextUseLaplace,
    m: metrics.m,
    impactD: metrics.impactD,
    pBase: metrics.pBase,
    pLaplace: metrics.pLaplace,
    pUsed: metrics.pUsed,
    pRepeat: metrics.pRepeat,
    riskScore: metrics.riskScore,
    category: metrics.category,
    fmeaS: fmea.s,
    fmeaO: fmea.o,
    fmeaD: fmea.d,
    rpn: fmea.rpn,
    actionPriority: fmea.ap,
    simOReductionPct: nextSimO,
    simDReductionPct: nextSimD,
    ...behaviorFields,
  };
}

export function mapProbabilityToOccurrence(probability: number): number {
  const p = Math.max(0, Math.min(1, probability));
  if (p <= 0.001) return 1;
  if (p <= 0.01) return 2;
  if (p <= 0.05) return 3;
  if (p <= 0.1) return 4;
  if (p <= 0.2) return 5;
  if (p <= 0.35) return 6;
  if (p <= 0.5) return 7;
  if (p <= 0.65) return 8;
  if (p <= 0.8) return 9;
  return 10;
}

export function getSeverityLabelID(s: number): string {
  const safe = Math.max(1, Math.min(10, Math.round(s)));
  if (safe === 1) return 'Tidak terasa';
  if (safe === 2) return 'Sangat ringan';
  if (safe === 3) return 'Ringan';
  if (safe === 4) return 'Agak rendah';
  if (safe === 5) return 'Sedang';
  if (safe === 6) return 'Cukup berat';
  if (safe === 7) return 'Berat';
  if (safe === 8) return 'Sangat berat';
  if (safe === 9) return 'Kritis';
  return 'Maksimal';
}

export function getOccurrenceLabelID(o: number): string {
  const safe = Math.max(1, Math.min(10, Math.round(o)));
  if (safe === 1) return 'Hampir tidak pernah';
  if (safe === 2) return 'Sangat jarang';
  if (safe === 3) return 'Jarang';
  if (safe === 4) return 'Agak rendah';
  if (safe === 5) return 'Sedang rendah';
  if (safe === 6) return 'Sedang';
  if (safe === 7) return 'Cukup tinggi';
  if (safe === 8) return 'Tinggi';
  if (safe === 9) return 'Sangat tinggi';
  return 'Hampir pasti';
}

export function getDetectionLabelID(d: number): string {
  const safe = Math.max(1, Math.min(10, Math.round(d)));
  if (safe === 1) return 'Hampir pasti disadari';
  if (safe === 2) return 'Sangat mudah disadari';
  if (safe === 3) return 'Mudah disadari';
  if (safe === 4) return 'Cukup mudah disadari';
  if (safe === 5) return 'Sedang';
  if (safe === 6) return 'Agak sulit disadari';
  if (safe === 7) return 'Sulit disadari';
  if (safe === 8) return 'Sangat sulit disadari';
  if (safe === 9) return 'Hampir tak terlihat';
  return 'Tidak terdeteksi';
}

export function getRpnCategory(rpn: number): HabitRiskCategory {
  if (rpn >= 200) return 'Tinggi';
  if (rpn >= 100) return 'Sedang';
  return 'Rendah';
}

export function getActionPriorityLabelID(ap: ActionPriorityLevel): string {
  if (ap === 'H') return 'Tinggi (H)';
  if (ap === 'M') return 'Sedang (M)';
  return 'Rendah (L)';
}

export interface ActionPriorityResult {
  level: ActionPriorityLevel;
  label: string;
  reason: string;
}

/**
 * AIAG & VDA FMEA (2019) Action Priority table based on Severity (S),
 * Occurrence (O), and Detection difficulty (D), each scored 1–10.
 */
export function calculateActionPriority(
  severity: number,
  occurrence: number,
  detection: number
): ActionPriorityResult {
  const s = Math.max(1, Math.min(10, Math.round(severity)));
  const o = Math.max(1, Math.min(10, Math.round(occurrence)));
  const d = Math.max(1, Math.min(10, Math.round(detection)));

  let level: ActionPriorityLevel = 'L';
  let reason = 'Kombinasi dampak, frekuensi, dan deteksi masih terkendali — cukup pantau rutin.';

  if (s >= 9) {
    if (o >= 6) {
      level = 'H';
      reason = 'Dampak sangat berat dan sering terjadi — wajib segera ditangani.';
    } else if (o >= 4) {
      if (d >= 2) {
        level = 'H';
        reason = 'Dampak sangat berat dengan kemungkinan cukup sering dan belum pasti terdeteksi.';
      } else {
        level = 'M';
        reason = 'Dampak sangat berat meski sangat mudah disadari — perlu penguatan pencegahan.';
      }
    } else if (o >= 2) {
      if (d >= 7) {
        level = 'H';
        reason = 'Dampak sangat berat dan pemicunya sulit disadari sebelum terlewat.';
      } else if (d >= 5) {
        level = 'M';
        reason = 'Dampak sangat berat meski jarang terjadi — tingkatkan pengingat/deteksi.';
      } else {
        level = 'L';
        reason = 'Jarang terjadi dan mudah disadari meski dampaknya besar — tetap waspadai.';
      }
    } else {
      level = 'L';
      reason = 'Sangat jarang terjadi — pertahankan pencegahan yang ada.';
    }
  } else if (s >= 7) {
    if (o >= 8) {
      level = 'H';
      reason = 'Dampak tinggi dan sangat sering terjadi — prioritaskan perbaikan utama.';
    } else if (o >= 6) {
      if (d >= 2) {
        level = 'H';
        reason = 'Dampak tinggi dan sering terjadi dengan celah deteksi — perlu tindakan segera.';
      } else {
        level = 'M';
        reason = 'Dampak tinggi dan sering terjadi, tetapi pemicu sudah sangat mudah terlihat.';
      }
    } else if (o >= 4) {
      if (d >= 7) {
        level = 'H';
        reason = 'Dampak tinggi, cukup sering terjadi, dan sulit disadari lebih awal.';
      } else {
        level = 'M';
        reason = 'Dampak tinggi dengan frekuensi sedang — jadwalkan langkah pengurangan hambatan.';
      }
    } else if (o >= 2) {
      if (d >= 5) {
        level = 'M';
        reason = 'Dampak tinggi dan deteksi belum cukup kuat — perjelas tanda peringatan.';
      } else {
        level = 'L';
        reason = 'Jarang terjadi dan cukup mudah disadari — cukup dipantau.';
      }
    } else {
      level = 'L';
      reason = 'Sangat jarang terjadi — risiko terkendali.';
    }
  } else if (s >= 4) {
    if (o >= 8) {
      if (d >= 5) {
        level = 'H';
        reason = 'Sangat sering terjadi dan cukup sulit terdeteksi — segera ubah pemicu atau pengingat.';
      } else {
        level = 'M';
        reason = 'Sangat sering terjadi meski cukup mudah disadari — kurangi frekuensi hambatan.';
      }
    } else if (o >= 6) {
      if (d >= 2) {
        level = 'M';
        reason = 'Cukup sering terjadi dengan dampak sedang — evaluasi cara pencegahan.';
      } else {
        level = 'L';
        reason = 'Dampak sedang dan pemicu sangat mudah disadari.';
      }
    } else if (o >= 4) {
      if (d >= 7) {
        level = 'M';
        reason = 'Frekuensi sedang dan pemicunya sulit disadari sebelum terlewat.';
      } else {
        level = 'L';
        reason = 'Risiko berada di tingkat terkendali — lanjutkan pemantauan.';
      }
    } else {
      level = 'L';
      reason = 'Frekuensi rendah dan dampak sedang — cukup pantau berkala.';
    }
  } else if (s >= 2) {
    if (o >= 8 && d >= 5) {
      level = 'M';
      reason = 'Dampak ringan tetapi sangat sering terjadi dan sulit disadari — perbaiki rutinitas kecil.';
    } else {
      level = 'L';
      reason = 'Dampak ringan — fokuskan energi pada kebiasaan berprioritas lebih tinggi.';
    }
  } else {
    level = 'L';
    reason = 'Dampak sangat kecil — tidak memerlukan tindakan khusus.';
  }

  return {
    level,
    label: getActionPriorityLabelID(level),
    reason,
  };
}

export interface FMEAResult {
  s: number;
  o: number;
  d: number;
  rpn: number;
  rpnCategory: HabitRiskCategory;
  ap: ActionPriorityLevel;
  apLabel: string;
  apReason: string;
}

export function calculateFMEAMetrics(input: {
  severity: number;
  occurrence: number;
  detection: number;
}): FMEAResult {
  const s = Math.max(1, Math.min(10, Math.round(input.severity)));
  const o = Math.max(1, Math.min(10, Math.round(input.occurrence)));
  const d = Math.max(1, Math.min(10, Math.round(input.detection)));
  const rpn = s * o * d;
  const apInfo = calculateActionPriority(s, o, d);

  return {
    s,
    o,
    d,
    rpn,
    rpnCategory: getRpnCategory(rpn),
    ap: apInfo.level,
    apLabel: apInfo.label,
    apReason: apInfo.reason,
  };
}

export function applyTempBoostToOccurrence(baseO: number, increasePct: number): number {
  const safeO = Math.max(1, Math.min(10, baseO));
  const safeBoost = Math.max(0, Math.min(200, increasePct));
  return Math.max(1, Math.min(10, safeO * (1 + safeBoost / 100)));
}

export interface TempEventFMEABreakdown {
  event: TemporaryRiskEvent;
  eventORaw: number;
  eventO: number;
  eventFmea: FMEAResult;
}

export interface CombinedFMEAResult {
  windowMinutes: number;
  totalEventMinutes: number;
  normalMinutes: number;
  effectiveTotalMinutes: number;
  oNormal: number;
  oFinalRaw: number;
  oFinalRounded: number;
  fmeaNormal: FMEAResult;
  fmeaFinal: FMEAResult;
  rpnDelta: number;
  eventBreakdowns: TempEventFMEABreakdown[];
}

export function computeCombinedFMEAWithTempEvents(input: {
  s: number;
  oNormal: number;
  d: number;
  events: TemporaryRiskEvent[];
  windowMinutes: number;
}): CombinedFMEAResult {
  const safeS = Math.max(1, Math.min(10, Math.round(input.s)));
  const safeO = Math.max(1, Math.min(10, Math.round(input.oNormal)));
  const safeD = Math.max(1, Math.min(10, Math.round(input.d)));
  const safeWindow = Math.max(1, Math.round(input.windowMinutes));

  const fmeaNormal = calculateFMEAMetrics({ severity: safeS, occurrence: safeO, detection: safeD });

  let totalEventMinutes = 0;
  let weightedOSum = 0;

  const eventBreakdowns: TempEventFMEABreakdown[] = input.events.map((event) => {
    const dur = Math.max(1, Math.round(event.durationMinutes));
    const eventORaw = applyTempBoostToOccurrence(safeO, event.increasePct);
    const eventO = Math.max(1, Math.min(10, Math.round(eventORaw)));
    totalEventMinutes += dur;
    weightedOSum += dur * eventORaw;
    return {
      event,
      eventORaw,
      eventO,
      eventFmea: calculateFMEAMetrics({ severity: safeS, occurrence: eventO, detection: safeD }),
    };
  });

  const normalMinutes = Math.max(0, safeWindow - totalEventMinutes);
  const effectiveTotalMinutes = Math.max(1, normalMinutes + totalEventMinutes);
  const oFinalRaw =
    input.events.length === 0
      ? safeO
      : Math.max(1, Math.min(10, (normalMinutes * safeO + weightedOSum) / effectiveTotalMinutes));
  const oFinalRounded = Math.max(1, Math.min(10, Math.round(oFinalRaw)));
  const fmeaFinal = calculateFMEAMetrics({
    severity: safeS,
    occurrence: oFinalRounded,
    detection: safeD,
  });

  return {
    windowMinutes: safeWindow,
    totalEventMinutes,
    normalMinutes,
    effectiveTotalMinutes,
    oNormal: safeO,
    oFinalRaw,
    oFinalRounded,
    fmeaNormal,
    fmeaFinal,
    rpnDelta: fmeaFinal.rpn - fmeaNormal.rpn,
    eventBreakdowns,
  };
}

export interface FMEAMitigationResult {
  baseFmea: FMEAResult;
  newFmea: FMEAResult;
  rpnDelta: number;
  rpnReductionPct: number;
}

export function calculateFMEAMitigation(input: {
  s: number;
  o: number;
  d: number;
  oReductionPct: number;
  dReductionPct: number;
}): FMEAMitigationResult {
  const baseFmea = calculateFMEAMetrics({
    severity: input.s,
    occurrence: input.o,
    detection: input.d,
  });
  const safeORed = Math.max(0, Math.min(90, input.oReductionPct));
  const safeDRed = Math.max(0, Math.min(90, input.dReductionPct));
  const newO = Math.max(1, Math.round(baseFmea.o * (1 - safeORed / 100)));
  const newD = Math.max(1, Math.round(baseFmea.d * (1 - safeDRed / 100)));
  const newFmea = calculateFMEAMetrics({
    severity: baseFmea.s,
    occurrence: newO,
    detection: newD,
  });
  const rpnDelta = newFmea.rpn - baseFmea.rpn;
  const rpnReductionPct =
    baseFmea.rpn > 0 && rpnDelta < 0
      ? Math.round(((baseFmea.rpn - newFmea.rpn) / baseFmea.rpn) * 100)
      : 0;

  return {
    baseFmea,
    newFmea,
    rpnDelta,
    rpnReductionPct,
  };
}

export type FoggBehaviorLevel = 'Lemah' | 'Sedang' | 'Kuat';
export type HabitBehaviorLens = 'prevent' | 'build';

export interface FoggBehaviorResult {
  m: number;
  a: number;
  p: number;
  rawProduct: number; // 1–1000
  score: number; // 0–100 normalized: Math.round((M * A * P) / 10)
  level: FoggBehaviorLevel;
  bottleneck: 'M' | 'A' | 'P' | 'Seimbang';
  bottleneckLabel: string;
}

export function calculateFoggBehaviorScore(input: {
  motivation: number;
  ability: number;
  prompt: number;
}): FoggBehaviorResult {
  const safeM = Math.max(1, Math.min(10, Math.round(input.motivation)));
  const safeA = Math.max(1, Math.min(10, Math.round(input.ability)));
  const safeP = Math.max(1, Math.min(10, Math.round(input.prompt)));
  const rawProduct = safeM * safeA * safeP;
  const score = Math.round(rawProduct / 10);

  let level: FoggBehaviorLevel = 'Lemah';
  if (score >= 55) {
    level = 'Kuat';
  } else if (score >= 25) {
    level = 'Sedang';
  }

  let bottleneck: 'M' | 'A' | 'P' | 'Seimbang' = 'Seimbang';
  let bottleneckLabel = 'Ketiga faktor seimbang';
  if (!(safeM === safeA && safeA === safeP)) {
    const minVal = Math.min(safeM, safeA, safeP);
    if (safeM === minVal) {
      bottleneck = 'M';
      bottleneckLabel = 'Motivasi (M) paling rendah';
    } else if (safeA === minVal) {
      bottleneck = 'A';
      bottleneckLabel = 'Kemudahan (A) paling rendah';
    } else {
      bottleneck = 'P';
      bottleneckLabel = 'Pemicu (P) paling rendah';
    }
  }

  return {
    m: safeM,
    a: safeA,
    p: safeP,
    rawProduct,
    score,
    level,
    bottleneck,
    bottleneckLabel,
  };
}

export interface HabitAutomaticityResult {
  days: number;
  tau: number;
  ratio: number; // 0–1
  percent: number; // 0–100 (1 decimal)
  stageLabel: string;
  daysTo95: number;
}

export function calculateHabitAutomaticity(
  daysCompleted: number,
  tau = 22
): HabitAutomaticityResult {
  const safeDays = Math.max(0, Math.round(Number.isFinite(daysCompleted) ? daysCompleted : 0));
  const safeTau = Math.max(1, Number.isFinite(tau) ? tau : 22);
  const ratio = Math.max(0, Math.min(1, 1 - Math.exp(-safeDays / safeTau)));
  const percent = Math.round(ratio * 1000) / 10;
  const target95Day = Math.ceil(Math.log(20) * safeTau); // ~66 days at tau=22
  const daysTo95 = Math.max(0, target95Day - safeDays);

  let stageLabel = 'Belum Mulai';
  if (safeDays === 0) {
    stageLabel = 'Belum Mulai';
  } else if (safeDays < 10) {
    stageLabel = 'Adaptasi Awal';
  } else if (safeDays < 22) {
    stageLabel = 'Mulai Terbentuk';
  } else if (safeDays < 45) {
    stageLabel = 'Menuju Otomatis';
  } else if (safeDays < target95Day) {
    stageLabel = 'Hampir Otomatis';
  } else {
    stageLabel = 'Sudah Otomatis';
  }

  return {
    days: safeDays,
    tau: safeTau,
    ratio,
    percent,
    stageLabel,
    daysTo95,
  };
}

export interface HabitPsychologyInsight {
  id: string;
  title: string;
  tag: string;
  principle: string;
  tone: 'amber' | 'rose' | 'sky' | 'emerald' | 'indigo';
  why: string;
  action: string;
}

export function derivePsychologyInsights(input: {
  s: number;
  o: number;
  d: number;
  rpn: number;
  ap: ActionPriorityLevel;
  m: number;
  a: number;
  p: number;
  foggScore: number;
  automaticityPct: number;
  days: number;
  lens: HabitBehaviorLens;
}): HabitPsychologyInsight[] {
  const { s, o, d, rpn, ap, m, a, p, foggScore, automaticityPct, days, lens } = input;
  const candidates: Array<{ priority: number; item: HabitPsychologyInsight }> = [];

  if (s >= 7 && (o >= 5 || ap === 'H')) {
    candidates.push({
      priority: 95 + (ap === 'H' ? 5 : 0),
      item: {
        id: 'amygdala-negativity',
        title: 'Kewaspadaan Berlebih & Bias Negatif',
        tag: `S=${s} · O=${o}`,
        principle: 'Amygdala Hijack & Negativity Bias',
        tone: 'rose',
        why: 'Saat dampak dirasa berat (S tinggi) dan cukup sering terjadi, otak emosional lebih cepat aktif dibanding logika sehingga dorongan bereaksi spontan menguat.',
        action: 'Beri jeda napas tenang 10 detik sebelum memutuskan sesuatu agar logika kembali mengambil alih.',
      },
    });
  }

  if (lens === 'prevent' && (foggScore >= 50 || (o >= 6 && p >= 6))) {
    candidates.push({
      priority: 92,
      item: {
        id: 'habit-loop-strong',
        title: 'Siklus Kebiasaan Berpemicu Kuat',
        tag: `B=${foggScore}/100 · P=${p}`,
        principle: 'Habit Loop (Cue → Routine → Reward)',
        tone: 'amber',
        why: 'Pemicu jelas (P tinggi) bertemu kemudahan dan dorongan membuat siklus risiko berjalan cepat hampir tanpa hambatan.',
        action: 'Terapkan kontrol lingkungan: jauhkan pemicu utama atau tambah 1 langkah penghambat sebelum kebiasaan itu muncul.',
      },
    });
  }

  if (d >= 7 || (s >= 7 && d >= 6)) {
    candidates.push({
      priority: 86,
      item: {
        id: 'hypervigilance-confirmation',
        title: 'Sulit Dideteksi & Bias Konfirmasi',
        tag: `D=${d}/10`,
        principle: 'Hypervigilance & Confirmation Bias',
        tone: 'indigo',
        why: 'Nilai deteksi tinggi (D tinggi) berarti tanda awal sering terlewat, sehingga otak cenderung menebak atau terus mencari bukti bahaya yang belum tentu nyata.',
        action: 'Gunakan pengingat atau daftar cek sederhana (fakta tertulis) untuk menurunkan nilai D secara objektif.',
      },
    });
  }

  if (m >= 6 && p <= 4) {
    candidates.push({
      priority: 84,
      item: {
        id: 'intention-behavior-gap',
        title: 'Kesenjangan Niat dan Tindakan',
        tag: `M=${m} · P=${p}`,
        principle: 'Intention–Behavior Gap',
        tone: 'sky',
        why: 'Motivasi sebenarnya sudah baik (M tinggi), tetapi pemicu pengingatnya lemah (P rendah) sehingga niat sering terlewat begitu saja.',
        action: 'Gunakan kalimat pemicu spesifik: "Setelah [rutinitas harian], saya langsung [tindakan kecil]."',
      },
    });
  }

  if (automaticityPct >= 60 || (days >= 22 && lens === 'prevent' && o >= 5)) {
    candidates.push({
      priority: lens === 'prevent' ? 80 : 78,
      item: {
        id: 'system-1-autopilot',
        title: 'Mode Autopilot (Sistem 1)',
        tag: `A(${days})=${Math.round(automaticityPct)}%`,
        principle: 'Dual-Process Theory (System 1 vs 2)',
        tone: lens === 'prevent' ? 'amber' : 'emerald',
        why:
          lens === 'prevent'
            ? 'Jalur kebiasaan sudah cukup otomatis sehingga sering berjalan tanpa disadari pikiran sadar (Sistem 2).'
            : 'Pengulangan konsisten membuat otak menghemat energi karena perilaku mulai berpindah ke mode otomatis.',
        action:
          lens === 'prevent'
            ? 'Ubah posisi atau urutan aktivitas harian untuk "membangunkan" kesadaran sebelum pola lama terpicu.'
            : 'Jaga konsistensi pada waktu dan tempat yang sama agar jalur saraf ini makin kokoh.',
      },
    });
  }

  if (m <= 4 || a <= 4) {
    candidates.push({
      priority: 75,
      item: {
        id: 'present-bias-friction',
        title: 'Bias Masa Kini & Kelelahan Energi',
        tag: `M=${m} · A=${a}`,
        principle: 'Present Bias & Cognitive Friction',
        tone: 'sky',
        why:
          lens === 'prevent'
            ? 'Saat energi atau kemudahan rendah, otak cenderung memilih jalan paling singkat dan nyaman sesaat.'
            : 'Langkah yang terasa berat (A rendah) atau kurang menarik (M rendah) memicu otak menunda demi kenyamanan instan.',
        action:
          lens === 'prevent'
            ? 'Permudah alternatif positifnya (mis. siapkan dari awal) dan persulit akses ke kebiasaan berisiko.'
            : 'Kecilkan target menjadi versi 2 menit agar kemampuan (A) naik tanpa bergantung pada semangat besar.',
      },
    });
  }

  if (lens === 'build' && foggScore >= 50) {
    candidates.push({
      priority: 90,
      item: {
        id: 'positive-reinforcement-build',
        title: 'Penguatan Positif & Neuroplastisitas',
        tag: `B=${foggScore}/100`,
        principle: 'Positive Reinforcement (Operant Conditioning)',
        tone: 'emerald',
        why: 'Kombinasi dorongan, kemudahan, dan pemicu yang kuat menciptakan peluang besar bagi otak untuk mengulang dan mengunci kebiasaan baik.',
        action: 'Beri tanda selesai atau apresiasi kecil segera setelah melakukannya agar otak mencatat rasa berhasil.',
      },
    });
  }

  if (rpn < 100 && s < 7 && candidates.length < 2) {
    candidates.push({
      priority: 65,
      item: {
        id: 'calm-neuroplasticity',
        title: 'Kondisi Terkendali & Ruang Belajar',
        tag: `RPN=${rpn}`,
        principle: 'Regulasi Emosi & Neuroplastisitas',
        tone: 'emerald',
        why: 'Skor risiko relatif rendah memberi ruang aman bagi otak untuk membentuk pola pikir dan kebiasaan baru dengan tenang.',
        action: 'Pertahankan ritme evaluasi berkala dan fokus menaikkan konsistensi kecil tiap hari.',
      },
    });
  }

  // Fallback so UI always offers grounded behavioral perspective
  if (candidates.length === 0) {
    candidates.push({
      priority: 50,
      item: {
        id: 'balanced-loop',
        title: 'Keseimbangan Faktor Kebiasaan',
        tag: `B=${foggScore}/100`,
        principle: 'Fogg Behavior Model (B = M × A × P)',
        tone: 'sky',
        why: 'Skor risiko dan faktor perilaku berada di rentang menengah sehingga perubahan kecil pada satu faktor sudah terasa dampaknya.',
        action: 'Pilih satu faktor termudah untuk diatur lebih dulu—biasanya kemudahan (A) atau pemicu (P).',
      },
    });
  }

  return candidates
    .sort((x, y) => y.priority - x.priority)
    .slice(0, 3)
    .map((c) => c.item);
}

export function getActiveRiskSourceKey(
  sourceMode: 'habit' | 'goal',
  sourceId?: string
): string {
  const cleanId = (sourceId || '').trim();
  if (!cleanId) return '';
  return `${sourceMode}:${cleanId}`;
}

export function getRiskSourceKey(
  entry: Pick<HabitRiskLogEntry, 'habitId' | 'goalId'>
): string {
  if (entry.habitId.startsWith('goal:')) {
    return entry.habitId;
  }
  if (entry.goalId && entry.goalId.trim()) {
    return `goal:${entry.goalId.trim()}`;
  }
  return `habit:${entry.habitId}`;
}

export interface RiskLogGroup {
  key: string;
  kind: 'goal' | 'habit';
  sourceId: string;
  title: string;
  logs: HabitRiskLogEntry[];
  trendLogs: HabitRiskLogEntry[];
  topFailureReasons: { label: string; count: number }[];
  topSuccessReasons: { label: string; count: number }[];
}

export function groupRiskLogsBySource(logs: HabitRiskLogEntry[]): RiskLogGroup[] {
  const map = new Map<
    string,
    {
      key: string;
      kind: 'goal' | 'habit';
      sourceId: string;
      title: string;
      logs: HabitRiskLogEntry[];
    }
  >();

  for (const log of logs) {
    const key = getRiskSourceKey(log);
    const kind: 'goal' | 'habit' = key.startsWith('goal:') ? 'goal' : 'habit';
    const sourceId = key.slice(kind.length + 1);
    const title =
      kind === 'goal'
        ? (log.goalTitle || log.habitName || 'Tujuan').trim()
        : (log.habitName || 'Kebiasaan').trim();
    const existing = map.get(key);
    if (existing) {
      existing.logs.push(log);
    } else {
      map.set(key, { key, kind, sourceId, title, logs: [log] });
    }
  }

  return Array.from(map.values()).map((group) => ({
    ...group,
    trendLogs: [...group.logs].reverse().slice(-10),
    topFailureReasons: getTopReasons(group.logs, 'failureReason', 3),
    topSuccessReasons: getTopReasons(group.logs, 'successReason', 3),
  }));
}

export function filterTempEventsForSource(
  events: TemporaryRiskEvent[],
  dateKey: string,
  sourceMode: 'habit' | 'goal',
  sourceId?: string
): TemporaryRiskEvent[] {
  const cleanId = (sourceId || '').trim();
  return events.filter((e) => {
    if (e.dateKey !== dateKey) return false;
    // Keep legacy events created before per-source tagging visible
    if (!e.sourceId) return true;
    if (!cleanId) return false;
    if (sourceMode === 'goal') {
      return e.sourceId === cleanId || e.sourceId === `goal:${cleanId}`;
    }
    return e.sourceId === cleanId || e.sourceId === `habit:${cleanId}`;
  });
}

export function filterRiskLogsForSource(
  logs: HabitRiskLogEntry[],
  sourceMode: 'habit' | 'goal',
  sourceId?: string
): HabitRiskLogEntry[] {
  const cleanId = (sourceId || '').trim();
  if (!cleanId) return [];
  if (sourceMode === 'goal') {
    return logs.filter(
      (l) => l.goalId === cleanId || l.habitId === `goal:${cleanId}`
    );
  }
  return logs.filter((l) => l.habitId === cleanId);
}
