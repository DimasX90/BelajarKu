import type {
  HabitGoalItem,
  HabitItem,
  HabitRiskCategory,
  HabitRiskLogEntry,
  HabitRiskPeriodDays,
  ProfileId,
  TemporaryRiskBoost,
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

export function recalculateRiskLogEntry(
  entry: HabitRiskLogEntry,
  patch: Partial<
    Pick<
      HabitRiskLogEntry,
      'label' | 'k' | 'n' | 'useLaplace' | 'm' | 'impactD' | 'failureReason' | 'successReason'
    >
  >
): HabitRiskLogEntry {
  const nextN = patch.n ?? entry.n;
  const nextK = Math.min(nextN, patch.k ?? entry.k);
  const nextUseLaplace = patch.useLaplace ?? entry.useLaplace;
  const nextM = patch.m ?? entry.m;
  const nextD = patch.impactD ?? entry.impactD;
  const metrics = calculateRiskMetrics({
    k: nextK,
    n: nextN,
    useLaplace: nextUseLaplace,
    m: nextM,
    impactD: nextD,
  });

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
  };
}
