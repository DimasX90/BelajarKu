import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  BookmarkPlus,
  Clock,
  Download,
  Edit3,
  Flame,
  Info,
  RotateCcw,
  Save,
  ShieldAlert,
  SlidersHorizontal,
  Target,
  Trash2,
  TrendingDown,
  X,
} from 'lucide-react';
import type {
  HabitGoalItem,
  HabitItem,
  HabitRiskCategory,
  HabitRiskLogEntry,
  HabitRiskPeriodDays,
  HabitRiskProjectionMode,
  TemporaryRiskBoost,
} from '../types/planner';
import {
  applyTemporaryRiskBoost,
  calculateMitigationSimulation,
  calculateRiskMetrics,
  computeFormulaLinkMetrics,
  computeGoalPeriodCounts,
  computeHabitPeriodCounts,
  formatBoostDurationID,
  formatPercentID,
  formatScoreID,
  getNextTreeStageTarget,
  getRiskCategory,
  getTemporaryRiskBoostStatus,
  getTopReasons,
  shouldAutoEnableLaplace,
} from '../utils/habitRiskLogic';
import { calculateGoalProgress } from '../utils/goalsLogic';
import {
  calculateHabitStats,
  getHabitCircleProgress,
  getHabitDailyProgress,
  getHabitTreeStage,
  getLocalDateKey,
  sanitizeNumericInput,
} from '../utils/plannerLogic';
import { AssistantMarkdown } from './AssistantMarkdown';

interface HabitRiskViewProps {
  habits: HabitItem[];
  goals: HabitGoalItem[];
  initialHabitId?: string | null;
  onClearInitialHabit?: () => void;
  initialGoalId?: string | null;
  onClearInitialGoal?: () => void;
  riskLogs: HabitRiskLogEntry[];
  tempRiskBoost?: TemporaryRiskBoost | null;
  onActivateTempRiskBoost?: (boost: TemporaryRiskBoost) => void;
  onClearTempRiskBoost?: () => void;
  onSaveLog: (entry: HabitRiskLogEntry) => void;
  onUpdateLog: (
    logId: string,
    patch: Partial<
      Pick<
        HabitRiskLogEntry,
        'label' | 'k' | 'n' | 'useLaplace' | 'm' | 'impactD' | 'failureReason' | 'successReason'
      >
    >
  ) => void;
  onDeleteLog: (logId: string) => void;
  onClearAllLogs: () => void;
  onGoToHabits: () => void;
  onGoToGoals: () => void;
}

const PERIOD_OPTIONS: HabitRiskPeriodDays[] = [7, 14, 30];

const CATEGORY_STYLE: Record<
  HabitRiskCategory,
  { badge: string; bar: string; text: string }
> = {
  Rendah: {
    badge: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800/60',
    bar: 'bg-emerald-500',
    text: 'text-emerald-700 dark:text-emerald-300',
  },
  Sedang: {
    badge: 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800/60',
    bar: 'bg-amber-500',
    text: 'text-amber-700 dark:text-amber-300',
  },
  Tinggi: {
    badge: 'bg-[#FFF3F1] text-[#C93F2E] border-[#DE4C3A]/35 dark:bg-[#2F1D1B] dark:text-[#FCA5A5] dark:border-[#DE4C3A]/40',
    bar: 'bg-[#DE4C3A]',
    text: 'text-[#C93F2E] dark:text-[#FCA5A5]',
  },
};

function formatLogDateID(iso: string): string {
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return iso;
    return new Intl.DateTimeFormat('id-ID', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).format(d);
  } catch {
    return iso;
  }
}

export const HabitRiskView: React.FC<HabitRiskViewProps> = ({
  habits,
  goals,
  initialHabitId,
  onClearInitialHabit,
  initialGoalId,
  onClearInitialGoal,
  riskLogs,
  tempRiskBoost = null,
  onActivateTempRiskBoost,
  onClearTempRiskBoost,
  onSaveLog,
  onUpdateLog,
  onDeleteLog,
  onClearAllLogs,
  onGoToHabits,
  onGoToGoals,
}) => {
  const [sourceMode, setSourceMode] = useState<'habit' | 'goal'>(() =>
    initialGoalId ? 'goal' : initialHabitId ? 'habit' : habits.length > 0 ? 'habit' : 'goal'
  );
  const [selectedHabitId, setSelectedHabitId] = useState<string>(
    () => initialHabitId || habits[0]?.id || ''
  );
  const [selectedGoalId, setSelectedGoalId] = useState<string>(
    () => initialGoalId || goals[0]?.id || ''
  );
  const [linkedGoalTagId, setLinkedGoalTagId] = useState<string>('');
  const [periodDays, setPeriodDays] = useState<HabitRiskPeriodDays>(14);
  const [includeIncompleteToday, setIncludeIncompleteToday] = useState(false);

  const [projectionMode, setProjectionMode] = useState<HabitRiskProjectionMode | 'goal_remaining'>(
    'weekly'
  );
  const [customMInput, setCustomMInput] = useState('14');
  const [impactD, setImpactD] = useState(7);

  // Mitigation sliders
  const [vulnReductionPct, setVulnReductionPct] = useState(30);
  const [trialReductionPct, setTrialReductionPct] = useState(25);

  // Temporary vulnerability boost form state
  const [boostPresetLabel, setBoostPresetLabel] = useState<'Keluar rumah' | 'Perjalanan' | 'Sedang sibuk' | 'Kustom'>('Keluar rumah');
  const [boostCustomLabel, setBoostCustomLabel] = useState('');
  const [boostIncreasePct, setBoostIncreasePct] = useState(40);
  const [boostDurationMin, setBoostDurationMin] = useState(120);
  const [boostIsCustomDuration, setBoostIsCustomDuration] = useState(false);
  const [boostCustomDurationInput, setBoostCustomDurationInput] = useState('45');
  const [boostCustomUnit, setBoostCustomUnit] = useState<'min' | 'hour'>('min');
  const [boostNowMs, setBoostNowMs] = useState(() => Date.now());

  useEffect(() => {
    if (!tempRiskBoost) return;
    setBoostNowMs(Date.now());
    const id = window.setInterval(() => setBoostNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [tempRiskBoost]);

  const boostStatus = getTemporaryRiskBoostStatus(tempRiskBoost, boostNowMs);
  const activeBoostPct = boostStatus.isActive && tempRiskBoost ? tempRiskBoost.increasePct : 0;

  // Snapshot save form
  const [snapshotLabel, setSnapshotLabel] = useState('');
  const [failureReason, setFailureReason] = useState('');
  const [successReason, setSuccessReason] = useState('');

  // Educational disclosure
  const [showFormulaInfo, setShowFormulaInfo] = useState(false);

  // Logs filter & inline edit
  const [logScope, setLogScope] = useState<'selected' | 'all'>('all');
  const [editingLogId, setEditingLogId] = useState<string | null>(null);
  const [editLabel, setEditLabel] = useState('');
  const [editK, setEditK] = useState('0');
  const [editN, setEditN] = useState('1');
  const [editM, setEditM] = useState('7');
  const [editD, setEditD] = useState('7');
  const [editLaplace, setEditLaplace] = useState(false);
  const [editFailReason, setEditFailReason] = useState('');
  const [editSuccessReason, setEditSuccessReason] = useState('');
  const [confirmClearAll, setConfirmClearAll] = useState(false);

  // Respond when user clicks "Cek Risiko" from a Habit card
  useEffect(() => {
    if (initialHabitId && habits.some((h) => h.id === initialHabitId)) {
      setSourceMode('habit');
      setSelectedHabitId(initialHabitId);
      setPeriodDays(7);
      setProjectionMode('weekly');
      onClearInitialHabit?.();
    }
  }, [initialHabitId, habits, onClearInitialHabit]);

  // Respond when user clicks "Cek Risiko" from a Goal card
  useEffect(() => {
    if (initialGoalId && goals.some((g) => g.id === initialGoalId)) {
      setSourceMode('goal');
      setSelectedGoalId(initialGoalId);
      setProjectionMode('weekly');
      onClearInitialGoal?.();
    }
  }, [initialGoalId, goals, onClearInitialGoal]);

  // Keep selected habit & goal valid if lists change
  useEffect(() => {
    if (habits.length === 0) {
      setSelectedHabitId('');
      return;
    }
    if (!habits.some((h) => h.id === selectedHabitId)) {
      setSelectedHabitId(habits[0].id);
    }
  }, [habits, selectedHabitId]);

  useEffect(() => {
    if (goals.length === 0) {
      setSelectedGoalId('');
      return;
    }
    if (!goals.some((g) => g.id === selectedGoalId)) {
      setSelectedGoalId(goals[0].id);
    }
  }, [goals, selectedGoalId]);

  // Reset goal_remaining projection when switching back to habit mode
  useEffect(() => {
    if (sourceMode === 'habit' && projectionMode === 'goal_remaining') {
      setProjectionMode('weekly');
    }
  }, [sourceMode, projectionMode]);

  const selectedHabit = useMemo(
    () => habits.find((h) => h.id === selectedHabitId) || null,
    [habits, selectedHabitId]
  );

  const selectedGoal = useMemo(
    () => goals.find((g) => g.id === selectedGoalId) || null,
    [goals, selectedGoalId]
  );

  const matchingGoalsForHabit = useMemo(() => {
    if (!selectedHabit) return [];
    return goals.filter((g) => g.linkedHabitIds.includes(selectedHabit.id));
  }, [goals, selectedHabit]);

  useEffect(() => {
    if (sourceMode !== 'habit') return;
    if (matchingGoalsForHabit.length === 1) {
      setLinkedGoalTagId(matchingGoalsForHabit[0].id);
    } else if (!matchingGoalsForHabit.some((g) => g.id === linkedGoalTagId)) {
      setLinkedGoalTagId('');
    }
  }, [sourceMode, selectedHabitId, matchingGoalsForHabit, linkedGoalTagId]);

  const todayKey = getLocalDateKey();
  const selectedGoalProgress = useMemo(
    () => (selectedGoal ? calculateGoalProgress(selectedGoal, habits, todayKey) : null),
    [selectedGoal, habits, todayKey]
  );

  const counts = useMemo(() => {
    if (sourceMode === 'goal') {
      if (!selectedGoal) {
        return {
          scheduledCount: 0,
          completedCount: 0,
          missedCount: 0,
          todayPendingExcluded: false,
          linkedHabitCount: 0,
        };
      }
      return computeGoalPeriodCounts(
        selectedGoal,
        habits,
        periodDays,
        new Date(),
        includeIncompleteToday
      );
    }
    if (!selectedHabit) {
      return {
        scheduledCount: 0,
        completedCount: 0,
        missedCount: 0,
        todayPendingExcluded: false,
        linkedHabitCount: 0,
      };
    }
    const habitCounts = computeHabitPeriodCounts(
      selectedHabit,
      periodDays,
      new Date(),
      includeIncompleteToday
    );
    return {
      ...habitCounts,
      linkedHabitCount: 1,
    };
  }, [sourceMode, selectedGoal, selectedHabit, habits, periodDays, includeIncompleteToday]);

  // Allow user to edit Percobaan (n) & Kegagalan (k) manually while keeping auto-fill
  const [isManualCounts, setIsManualCounts] = useState(false);
  const [manualNInput, setManualNInput] = useState(String(counts.scheduledCount));
  const [manualKInput, setManualKInput] = useState(String(counts.missedCount));

  // Reset to auto-calculated counts whenever source, period, or today-toggle changes
  useEffect(() => {
    setIsManualCounts(false);
    setManualNInput(String(counts.scheduledCount));
    setManualKInput(String(counts.missedCount));
  }, [
    sourceMode,
    selectedHabitId,
    selectedGoalId,
    periodDays,
    includeIncompleteToday,
    counts.scheduledCount,
    counts.missedCount,
  ]);

  const rawManualN = manualNInput === '' ? 0 : Number(manualNInput);
  const rawManualK = manualKInput === '' ? 0 : Number(manualKInput);
  const activeN = isManualCounts ? Math.max(0, Math.round(rawManualN || 0)) : counts.scheduledCount;
  const isKExceedingN = isManualCounts && rawManualK > activeN;
  const activeK = isManualCounts
    ? Math.max(0, Math.min(activeN, Math.round(rawManualK || 0)))
    : counts.missedCount;
  const activeSuccessCount = Math.max(0, activeN - activeK);

  // Auto-sync Laplace default whenever active n crosses < 10 / >= 10
  const autoLaplace = shouldAutoEnableLaplace(activeN);
  const [useLaplace, setUseLaplace] = useState<boolean>(autoLaplace);

  useEffect(() => {
    setUseLaplace(shouldAutoEnableLaplace(activeN));
  }, [sourceMode, selectedHabitId, selectedGoalId, periodDays, includeIncompleteToday, activeN]);

  const goalRemainingDays = selectedGoalProgress?.daysRemaining ?? 0;
  const activeM = useMemo(() => {
    if (projectionMode === 'daily') return 1;
    if (projectionMode === 'weekly') return 7;
    if (projectionMode === 'goal_remaining' && goalRemainingDays > 0) {
      return goalRemainingDays;
    }
    return Math.max(1, Number(customMInput) || 1);
  }, [projectionMode, customMInput, goalRemainingDays]);

  const metrics = useMemo(
    () =>
      calculateRiskMetrics({
        k: activeK,
        n: activeN,
        useLaplace,
        m: activeM,
        impactD,
      }),
    [activeK, activeN, useLaplace, activeM, impactD]
  );

  const effectiveP = useMemo(
    () => (activeBoostPct > 0 ? applyTemporaryRiskBoost(metrics.pUsed, activeBoostPct) : metrics.pUsed),
    [metrics.pUsed, activeBoostPct]
  );
  const effectivePRepeat = useMemo(
    () => Math.max(0, Math.min(1, 1 - Math.pow(1 - effectiveP, metrics.m))),
    [effectiveP, metrics.m]
  );
  const effectiveRiskScore = useMemo(
    () => Number((effectivePRepeat * metrics.impactD).toFixed(2)),
    [effectivePRepeat, metrics.impactD]
  );
  const effectiveCategory = useMemo(
    () => getRiskCategory(effectiveRiskScore),
    [effectiveRiskScore]
  );

  const simulation = useMemo(
    () =>
      calculateMitigationSimulation({
        pUsed: effectiveP,
        m: activeM,
        impactD,
        vulnReductionPct,
        trialReductionPct,
      }),
    [effectiveP, activeM, impactD, vulnReductionPct, trialReductionPct]
  );

  const formulaLink = useMemo(
    () =>
      computeFormulaLinkMetrics({
        pBase: metrics.pBase,
        pUsed: effectiveP,
        m: metrics.m,
      }),
    [metrics.pBase, effectiveP, metrics.m]
  );

  const resolvedBoostDurationMin = useMemo(() => {
    if (!boostIsCustomDuration) return boostDurationMin;
    const raw = Math.max(1, Number(boostCustomDurationInput) || 1);
    return boostCustomUnit === 'hour' ? Math.min(720, raw * 60) : Math.min(720, raw);
  }, [boostIsCustomDuration, boostDurationMin, boostCustomDurationInput, boostCustomUnit]);

  const previewBoostP = useMemo(
    () => applyTemporaryRiskBoost(metrics.pUsed, boostIncreasePct),
    [metrics.pUsed, boostIncreasePct]
  );
  const previewBoostScore = useMemo(() => {
    const pRep = Math.max(0, Math.min(1, 1 - Math.pow(1 - previewBoostP, metrics.m)));
    return Number((pRep * metrics.impactD).toFixed(2));
  }, [previewBoostP, metrics.m, metrics.impactD]);

  const handleActivateBoost = () => {
    if (!onActivateTempRiskBoost) return;
    const label =
      boostPresetLabel === 'Kustom'
        ? boostCustomLabel.trim() || 'Situasi Khusus'
        : boostPresetLabel;
    const now = new Date();
    const expires = new Date(now.getTime() + resolvedBoostDurationMin * 60_000);
    onActivateTempRiskBoost({
      id: `boost-${Date.now()}`,
      label,
      increasePct: boostIncreasePct,
      durationMinutes: resolvedBoostDurationMin,
      startedAt: now.toISOString(),
      expiresAt: expires.toISOString(),
    });
  };

  const habitFormulaInfo = useMemo(() => {
    if (sourceMode !== 'habit' || !selectedHabit) return null;
    const stats = calculateHabitStats(
      selectedHabit.completedDates,
      new Date(),
      selectedHabit.frequency,
      selectedHabit.scheduledDays
    );
    const dailyProg = getHabitDailyProgress(selectedHabit, todayKey);
    const treeStage = getHabitTreeStage(stats.currentStreak);
    const circleProg = getHabitCircleProgress(
      dailyProg.isDone,
      stats.currentStreak,
      selectedHabit.targetType === 'count' ? dailyProg.ratio : undefined
    );
    const nextStage = getNextTreeStageTarget(stats.currentStreak);
    return { stats, dailyProg, treeStage, circleProg, nextStage };
  }, [sourceMode, selectedHabit, todayKey]);

  const visibleLogs = useMemo(() => {
    if (logScope === 'selected') {
      if (sourceMode === 'goal' && selectedGoal) {
        return riskLogs.filter(
          (l) =>
            l.goalId === selectedGoal.id || l.habitId === `goal:${selectedGoal.id}`
        );
      }
      if (selectedHabit) {
        return riskLogs.filter((l) => l.habitId === selectedHabit.id);
      }
    }
    return riskLogs;
  }, [riskLogs, logScope, sourceMode, selectedGoal, selectedHabit]);

  const trendLogs = useMemo(
    () => [...visibleLogs].reverse().slice(-10),
    [visibleLogs]
  );

  const topFailureReasons = useMemo(
    () => getTopReasons(visibleLogs, 'failureReason', 3),
    [visibleLogs]
  );
  const topSuccessReasons = useMemo(
    () => getTopReasons(visibleLogs, 'successReason', 3),
    [visibleLogs]
  );

  const activeSourceName =
    sourceMode === 'goal'
      ? selectedGoal?.title || 'Tujuan'
      : selectedHabit?.name || 'Kebiasaan';

  const handleSaveSnapshot = () => {
    if (sourceMode === 'goal') {
      if (!selectedGoal) return;
      const entry: HabitRiskLogEntry = {
        id: `risk-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        habitId: `goal:${selectedGoal.id}`,
        habitName: selectedGoal.title,
        goalId: selectedGoal.id,
        goalTitle: selectedGoal.title,
        label: snapshotLabel.trim() || undefined,
        date: new Date().toISOString(),
        periodDays,
        k: metrics.k,
        n: metrics.n,
        useLaplace,
        m: metrics.m,
        impactD: metrics.impactD,
        pBase: metrics.pBase,
        pLaplace: metrics.pLaplace,
        pUsed: metrics.pUsed,
        pRepeat: metrics.pRepeat,
        riskScore: metrics.riskScore,
        category: metrics.category,
        failureReason: failureReason.trim() || undefined,
        successReason: successReason.trim() || undefined,
      };
      onSaveLog(entry);
    } else {
      if (!selectedHabit) return;
      const taggedGoal = goals.find((g) => g.id === linkedGoalTagId);
      const entry: HabitRiskLogEntry = {
        id: `risk-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        habitId: selectedHabit.id,
        habitName: selectedHabit.name,
        goalId: taggedGoal?.id,
        goalTitle: taggedGoal?.title,
        label: snapshotLabel.trim() || undefined,
        date: new Date().toISOString(),
        periodDays,
        k: metrics.k,
        n: metrics.n,
        useLaplace,
        m: metrics.m,
        impactD: metrics.impactD,
        pBase: metrics.pBase,
        pLaplace: metrics.pLaplace,
        pUsed: metrics.pUsed,
        pRepeat: metrics.pRepeat,
        riskScore: metrics.riskScore,
        category: metrics.category,
        failureReason: failureReason.trim() || undefined,
        successReason: successReason.trim() || undefined,
      };
      onSaveLog(entry);
    }
    setSnapshotLabel('');
    setFailureReason('');
    setSuccessReason('');
  };

  const startEditLog = (log: HabitRiskLogEntry) => {
    setEditingLogId(log.id);
    setEditLabel(log.label || '');
    setEditK(String(log.k));
    setEditN(String(log.n));
    setEditM(String(log.m));
    setEditD(String(log.impactD));
    setEditLaplace(log.useLaplace);
    setEditFailReason(log.failureReason || '');
    setEditSuccessReason(log.successReason || '');
  };

  const commitEditLog = (logId: string) => {
    const parsedN = Math.max(0, Number(editN) || 0);
    const parsedK = Math.max(0, Math.min(parsedN, Number(editK) || 0));
    const parsedM = Math.max(1, Number(editM) || 1);
    const parsedD = Math.max(1, Math.min(10, Number(editD) || 1));
    onUpdateLog(logId, {
      label: editLabel,
      k: parsedK,
      n: parsedN,
      m: parsedM,
      impactD: parsedD,
      useLaplace: editLaplace,
      failureReason: editFailReason,
      successReason: editSuccessReason,
    });
    setEditingLogId(null);
  };

  const handleExportCSV = () => {
    if (riskLogs.length === 0) return;
    const header = [
      'Tanggal',
      'Sumber',
      'Tujuan',
      'Label',
      'Periode (hari)',
      'k (kegagalan)',
      'n (percobaan)',
      'Laplace',
      'p (%)',
      'm (proyeksi)',
      'P_ulang (%)',
      'Dampak D',
      'Skor R',
      'Kategori',
      'Alasan Terlewat',
      'Alasan Berhasil',
    ];
    const escape = (v: string | number) => `"${String(v).replace(/"/g, '""')}"`;
    const rows = riskLogs.map((l) =>
      [
        formatLogDateID(l.date),
        l.habitName,
        l.goalTitle || '',
        l.label || '',
        l.periodDays,
        l.k,
        l.n,
        l.useLaplace ? 'Ya' : 'Tidak',
        (l.pUsed * 100).toFixed(1),
        l.m,
        (l.pRepeat * 100).toFixed(1),
        l.impactD,
        l.riskScore.toFixed(2),
        l.category,
        l.failureReason || '',
        l.successReason || '',
      ]
        .map(escape)
        .join(',')
    );
    const csv = `\uFEFF${[header.map(escape).join(','), ...rows].join('\n')}`;
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'evaluasi-risiko-kebiasaan-tujuan.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  if (habits.length === 0 && goals.length === 0) {
    return (
      <div className="rounded-2xl border border-[#E5E7EB] dark:border-[#2E3035] bg-white dark:bg-[#1E1F22] p-8 sm:p-10 text-center space-y-3">
        <div className="w-12 h-12 rounded-2xl bg-[#DE4C3A]/10 text-[#DE4C3A] flex items-center justify-center mx-auto">
          <AlertCircle className="w-6 h-6" />
        </div>
        <div className="space-y-1">
          <h2 className="text-base font-semibold text-[#1F2329] dark:text-[#F3F4F6]">
            Belum ada kebiasaan atau tujuan untuk dianalisis
          </h2>
          <p className="text-xs text-[#6B7280] dark:text-[#9CA3AF] max-w-md mx-auto leading-relaxed">
            Tambahkan minimal satu kebiasaan atau tujuan terlebih dahulu agar BelajarKu dapat
            menghitung peluang kegagalan dan skor risikonya.
          </p>
        </div>
        <div className="flex flex-wrap items-center justify-center gap-2">
          <button
            type="button"
            onClick={onGoToHabits}
            className="inline-flex items-center justify-center px-4 py-2.5 rounded-xl bg-[#DE4C3A] text-white text-xs sm:text-sm font-semibold hover:bg-[#C93F2E] cursor-pointer"
          >
            Buka Daftar Kebiasaan
          </button>
          <button
            type="button"
            onClick={onGoToGoals}
            className="inline-flex items-center justify-center px-4 py-2.5 rounded-xl border border-[#E5E7EB] dark:border-[#34363C] bg-white dark:bg-[#1E1F22] text-[#1F2329] dark:text-[#F3F4F6] text-xs sm:text-sm font-semibold hover:bg-[#F5F6F8] dark:hover:bg-[#26282C] cursor-pointer"
          >
            Buka Tujuan
          </button>
        </div>
      </div>
    );
  }

  const baseStyle = CATEGORY_STYLE[effectiveCategory];
  const simStyle = CATEGORY_STYLE[simulation.newCategory];
  const maxBarScore = 10;

  return (
    <div className="space-y-5">
      {/* 1. Source (Kebiasaan / Tujuan) & Period Card */}
      <section className="rounded-2xl border border-[#E5E7EB] dark:border-[#2E3035] bg-white dark:bg-[#1E1F22] p-4 sm:p-5 space-y-4">
        {/* Source Mode Switcher */}
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <span className="text-xs font-semibold text-[#374151] dark:text-[#D1D5DB]">
            Sumber Analisis Risiko
          </span>
          <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-[#EAECEF] dark:bg-[#24262B]">
            <button
              type="button"
              onClick={() => setSourceMode('habit')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                sourceMode === 'habit'
                  ? 'bg-white dark:bg-[#1E1F22] text-[#1F2329] dark:text-[#F3F4F6] shadow-xs'
                  : 'text-[#6B7280] dark:text-[#9CA3AF] hover:text-[#1F2329] dark:hover:text-[#F3F4F6]'
              }`}
            >
              <Flame className={`w-3.5 h-3.5 ${sourceMode === 'habit' ? 'text-[#DE4C3A]' : ''}`} />
              <span>Kebiasaan ({habits.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setSourceMode('goal')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                sourceMode === 'goal'
                  ? 'bg-white dark:bg-[#1E1F22] text-[#1F2329] dark:text-[#F3F4F6] shadow-xs'
                  : 'text-[#6B7280] dark:text-[#9CA3AF] hover:text-[#1F2329] dark:hover:text-[#F3F4F6]'
              }`}
            >
              <Target className={`w-3.5 h-3.5 ${sourceMode === 'goal' ? 'text-[#DE4C3A]' : ''}`} />
              <span>Tujuan ({goals.length})</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-[minmax(0,1.2fr)_minmax(0,0.8fr)] gap-4 items-end">
          <div className="space-y-1.5">
            <label
              htmlFor="risk-source-select"
              className="block text-xs font-semibold text-[#374151] dark:text-[#D1D5DB]"
            >
              {sourceMode === 'goal'
                ? 'Pilih Tujuan yang Dianalisis'
                : 'Pilih Kebiasaan yang Dianalisis'}
            </label>
            {sourceMode === 'goal' ? (
              goals.length > 0 ? (
                <select
                  id="risk-source-select"
                  value={selectedGoalId}
                  onChange={(e) => setSelectedGoalId(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[#E5E7EB] dark:border-[#34363C] bg-[#FAFAFB] dark:bg-[#18191A] text-sm font-medium text-[#1F2329] dark:text-[#F3F4F6] focus:outline-none focus:border-[#DE4C3A]"
                >
                  {goals.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.title} ({g.linkedHabitIds.length} kebiasaan)
                    </option>
                  ))}
                </select>
              ) : (
                <div className="flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl border border-dashed border-[#D1D5DB] dark:border-[#34363C] bg-[#FAFAFB] dark:bg-[#18191A]">
                  <span className="text-xs text-[#6B7280] dark:text-[#9CA3AF]">
                    Belum ada tujuan dibuat.
                  </span>
                  <button
                    type="button"
                    onClick={onGoToGoals}
                    className="text-xs font-semibold text-[#DE4C3A] hover:underline cursor-pointer shrink-0"
                  >
                    Buat Tujuan
                  </button>
                </div>
              )
            ) : habits.length > 0 ? (
              <select
                id="risk-source-select"
                value={selectedHabitId}
                onChange={(e) => setSelectedHabitId(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-[#E5E7EB] dark:border-[#34363C] bg-[#FAFAFB] dark:bg-[#18191A] text-sm font-medium text-[#1F2329] dark:text-[#F3F4F6] focus:outline-none focus:border-[#DE4C3A]"
              >
                {habits.map((h) => (
                  <option key={h.id} value={h.id}>
                    {h.name} ({h.category})
                  </option>
                ))}
              </select>
            ) : (
              <div className="flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl border border-dashed border-[#D1D5DB] dark:border-[#34363C] bg-[#FAFAFB] dark:bg-[#18191A]">
                <span className="text-xs text-[#6B7280] dark:text-[#9CA3AF]">
                  Belum ada kebiasaan dibuat.
                </span>
                <button
                  type="button"
                  onClick={onGoToHabits}
                  className="text-xs font-semibold text-[#DE4C3A] hover:underline cursor-pointer shrink-0"
                >
                  Buat Kebiasaan
                </button>
              </div>
            )}
          </div>

          <div className="space-y-1.5">
            <span className="block text-xs font-semibold text-[#374151] dark:text-[#D1D5DB]">
              Periode Data Historis
            </span>
            <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-[#EAECEF] dark:bg-[#24262B]">
              {PERIOD_OPTIONS.map((days) => (
                <button
                  key={days}
                  type="button"
                  onClick={() => setPeriodDays(days)}
                  className={`py-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                    periodDays === days
                      ? 'bg-white dark:bg-[#1E1F22] text-[#1F2329] dark:text-[#F3F4F6] shadow-xs'
                      : 'text-[#6B7280] dark:text-[#9CA3AF] hover:text-[#1F2329] dark:hover:text-[#F3F4F6]'
                  }`}
                >
                  {days} Hari
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Linked Goal context banner */}
        {sourceMode === 'goal' && selectedGoal && selectedGoalProgress && (
          <div className="rounded-xl border border-[#E5E7EB] dark:border-[#2E3035] bg-[#F8FAFC] dark:bg-[#18191A] px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[#374151] dark:text-[#D1D5DB] tabular-nums">
              <Target className="w-3.5 h-3.5 text-[#DE4C3A] shrink-0" />
              <span className="font-semibold">Progres {selectedGoalProgress.percent}%</span>
              <span className="text-[#9CA3AF]">·</span>
              <span>
                {selectedGoalProgress.linkedHabits.length} kebiasaan terhubung
              </span>
              <span className="text-[#9CA3AF]">·</span>
              <span>
                {selectedGoalProgress.daysRemaining > 0
                  ? `${selectedGoalProgress.daysRemaining} hari tersisa`
                  : selectedGoalProgress.statusLabel}
              </span>
            </div>
            <button
              type="button"
              onClick={onGoToGoals}
              className="text-[11px] font-semibold text-[#1E3A5F] dark:text-sky-300 hover:underline cursor-pointer"
            >
              Lihat Tujuan
            </button>
          </div>
        )}

        {sourceMode === 'habit' && habitFormulaInfo && (
          <div className="rounded-xl border border-[#E5E7EB] dark:border-[#2E3035] bg-[#FAFAFB] dark:bg-[#18191A] p-3 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-semibold text-[#1F2329] dark:text-[#F3F4F6]">
                Terhubung ke Rumus Kebiasaan
              </span>
              <span className="text-[11px] text-[#6B7280] dark:text-[#9CA3AF] tabular-nums">
                {habitFormulaInfo.treeStage} · {habitFormulaInfo.circleProg.label}
              </span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px] tabular-nums">
              <div className="rounded-lg border border-[#EAECEF] dark:border-[#2A2C31] bg-white dark:bg-[#1E1F22] px-2.5 py-2">
                <p className="text-[#6B7280] dark:text-[#9CA3AF]">Streak Aktif</p>
                <p className="font-bold text-[#1F2329] dark:text-[#F3F4F6] mt-0.5">
                  {habitFormulaInfo.stats.currentStreak} hari
                  <span className="font-normal text-[#9CA3AF]">
                    {' '}/ {habitFormulaInfo.stats.bestStreak}
                  </span>
                </p>
              </div>
              <div className="rounded-lg border border-[#EAECEF] dark:border-[#2A2C31] bg-white dark:bg-[#1E1F22] px-2.5 py-2">
                <p className="text-[#6B7280] dark:text-[#9CA3AF]">
                  {isManualCounts ? 'Konsistensi (Manual)' : `Konsistensi ${periodDays} Hari`}
                </p>
                <p className="font-bold text-[#1F2329] dark:text-[#F3F4F6] mt-0.5">
                  {activeN > 0 ? Math.round((activeSuccessCount / activeN) * 100) : 0}%
                  <span className="font-normal text-[#9CA3AF]">
                    {' '}({activeSuccessCount}/{activeN})
                  </span>
                </p>
              </div>
              <div className="rounded-lg border border-[#EAECEF] dark:border-[#2A2C31] bg-white dark:bg-[#1E1F22] px-2.5 py-2">
                <p className="text-[#6B7280] dark:text-[#9CA3AF]">
                  Peluang Berhasil (1 − p)
                </p>
                <p className="font-bold text-emerald-700 dark:text-emerald-300 mt-0.5">
                  {formatPercentID(formulaLink.singleSuccessProb)}
                </p>
              </div>
              <div className="rounded-lg border border-[#EAECEF] dark:border-[#2A2C31] bg-white dark:bg-[#1E1F22] px-2.5 py-2">
                <p className="text-[#6B7280] dark:text-[#9CA3AF]">Peluang Streak Aman</p>
                <p className="font-bold text-[#1E3A5F] dark:text-sky-300 mt-0.5">
                  {formatPercentID(formulaLink.streakSurvivalProb)} ({metrics.m}×)
                </p>
              </div>
            </div>
            {habitFormulaInfo.nextStage && (
              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#6B7280] dark:text-[#9CA3AF]">
                <span>
                  Target tahap berikutnya: <strong>{habitFormulaInfo.nextStage.nextLabel}</strong>{' '}
                  (+{habitFormulaInfo.nextStage.daysNeeded} hari beruntun)
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setProjectionMode('custom');
                    setCustomMInput(String(habitFormulaInfo.nextStage!.daysNeeded));
                  }}
                  className="font-semibold text-[#1E3A5F] dark:text-sky-300 hover:underline cursor-pointer"
                >
                  Hitung risiko m={habitFormulaInfo.nextStage.daysNeeded}
                </button>
              </div>
            )}
          </div>
        )}

        {sourceMode === 'habit' && matchingGoalsForHabit.length > 0 && (
          <div className="rounded-xl border border-[#E5E7EB] dark:border-[#2E3035] bg-[#F8FAFC] dark:bg-[#18191A] px-3.5 py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-1.5 text-[#374151] dark:text-[#D1D5DB] min-w-0">
              <Target className="w-3.5 h-3.5 text-[#DE4C3A] shrink-0" />
              <span className="truncate">
                Terhubung ke tujuan:{' '}
                <strong>{matchingGoalsForHabit.map((g) => g.title).join(', ')}</strong>
              </span>
            </div>
            {matchingGoalsForHabit.length > 1 ? (
              <select
                value={linkedGoalTagId}
                onChange={(e) => setLinkedGoalTagId(e.target.value)}
                aria-label="Kaitkan snapshot ke tujuan"
                className="px-2 py-1 rounded-lg border border-[#E5E7EB] dark:border-[#34363C] bg-white dark:bg-[#1E1F22] text-[11px] text-[#1F2329] dark:text-[#F3F4F6]"
              >
                <option value="">Tanpa label tujuan</option>
                {matchingGoalsForHabit.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.title}
                  </option>
                ))}
              </select>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setSourceMode('goal');
                  setSelectedGoalId(matchingGoalsForHabit[0].id);
                }}
                className="text-[11px] font-semibold text-[#DE4C3A] hover:underline cursor-pointer shrink-0"
              >
                Analisis Tujuan
              </button>
            )}
          </div>
        )}

        {/* Editable Percobaan (n), auto Berhasil, editable Kegagalan (k) */}
        <div className="grid grid-cols-3 gap-2.5 pt-1">
          <div className="rounded-xl border border-[#E5E7EB] dark:border-[#34363C] bg-[#FAFAFB] dark:bg-[#18191A] p-3 focus-within:border-[#DE4C3A] transition-colors">
            <label
              htmlFor="risk-input-n"
              className="block text-[11px] font-medium text-[#6B7280] dark:text-[#9CA3AF]"
            >
              Percobaan (n)
            </label>
            <input
              id="risk-input-n"
              type="text"
              inputMode="numeric"
              value={isManualCounts ? manualNInput : String(counts.scheduledCount)}
              onChange={(e) => {
                const cleaned = sanitizeNumericInput(e.target.value);
                if (!isManualCounts) {
                  setIsManualCounts(true);
                  setManualKInput(String(counts.missedCount));
                }
                setManualNInput(cleaned);
              }}
              placeholder="0"
              className="w-full bg-transparent text-lg sm:text-xl font-bold text-[#1F2329] dark:text-[#F3F4F6] tabular-nums mt-0.5 focus:outline-none"
            />
          </div>

          <div className="rounded-xl border border-[#E5E7EB] dark:border-[#2E3035] bg-[#FAFAFB] dark:bg-[#18191A] p-3">
            <p className="text-[11px] font-medium text-[#6B7280] dark:text-[#9CA3AF]">Berhasil</p>
            <p className="text-lg sm:text-xl font-bold text-emerald-600 dark:text-emerald-400 tabular-nums mt-0.5">
              {activeSuccessCount}
            </p>
          </div>

          <div className="rounded-xl border border-[#E5E7EB] dark:border-[#34363C] bg-[#FAFAFB] dark:bg-[#18191A] p-3 focus-within:border-[#DE4C3A] transition-colors">
            <label
              htmlFor="risk-input-k"
              className="block text-[11px] font-medium text-[#6B7280] dark:text-[#9CA3AF]"
            >
              Kegagalan (k)
            </label>
            <input
              id="risk-input-k"
              type="text"
              inputMode="numeric"
              value={isManualCounts ? manualKInput : String(counts.missedCount)}
              onChange={(e) => {
                const cleaned = sanitizeNumericInput(e.target.value);
                if (!isManualCounts) {
                  setIsManualCounts(true);
                  setManualNInput(String(counts.scheduledCount));
                }
                setManualKInput(cleaned);
              }}
              placeholder="0"
              className="w-full bg-transparent text-lg sm:text-xl font-bold text-[#DE4C3A] tabular-nums mt-0.5 focus:outline-none"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#6B7280] dark:text-[#9CA3AF]">
          <span>
            {isManualCounts
              ? 'Nilai percobaan & kegagalan sedang diisi manual.'
              : sourceMode === 'goal'
              ? 'Gabungan otomatis dari semua kebiasaan tujuan — ketuk angka untuk ubah sendiri.'
              : 'Terisi otomatis dari kebiasaan — ketuk angka untuk ubah sendiri.'}
          </span>
          {isManualCounts && (
            <button
              type="button"
              onClick={() => {
                setIsManualCounts(false);
                setManualNInput(String(counts.scheduledCount));
                setManualKInput(String(counts.missedCount));
              }}
              className="font-semibold text-[#DE4C3A] hover:underline cursor-pointer"
            >
              {sourceMode === 'goal' ? 'Ambil dari Tujuan' : 'Ambil dari Kebiasaan'}
            </button>
          )}
        </div>

        {isKExceedingN && (
          <p className="text-xs text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/50 rounded-xl px-3 py-2">
            Nilai kegagalan (k) tidak boleh melebihi percobaan (n). Perhitungan otomatis membatasi k
            = {activeN}.
          </p>
        )}

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1 border-t border-[#F0F1F4] dark:border-[#2A2C31]">
          <label className="inline-flex items-center gap-2 text-xs text-[#4B5563] dark:text-[#D1D5DB] cursor-pointer select-none">
            <input
              type="checkbox"
              checked={includeIncompleteToday}
              onChange={(e) => setIncludeIncompleteToday(e.target.checked)}
              className="w-4 h-4 rounded accent-[#DE4C3A] cursor-pointer"
            />
            <span>Ikutkan hari ini yang belum dicentang sebagai kegagalan</span>
          </label>

          <label className="inline-flex items-center gap-2 text-xs font-medium text-[#1F2329] dark:text-[#F3F4F6] cursor-pointer select-none">
            <input
              type="checkbox"
              checked={useLaplace}
              onChange={(e) => setUseLaplace(e.target.checked)}
              className="w-4 h-4 rounded accent-emerald-600 cursor-pointer"
            />
            <span>
              Koreksi Laplace{' '}
              <span className="text-[11px] font-normal text-[#6B7280] dark:text-[#9CA3AF]">
                {autoLaplace ? '(otomatis aktif karena n < 10)' : '(opsional)'}
              </span>
            </span>
          </label>
        </div>

        {activeN === 0 && (
          <p className="text-xs text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/50 rounded-xl px-3 py-2">
            Belum ada data percobaan. Isi <strong>Percobaan (n)</strong> secara manual di atas, atau
            pilih periode lebih panjang (14 / 30 hari).
          </p>
        )}
      </section>

      {/* 2. Projection & Risk Score Card */}
      <section className="rounded-2xl border border-[#E5E7EB] dark:border-[#2E3035] bg-white dark:bg-[#1E1F22] p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-[#1F2329] dark:text-[#F3F4F6]">
              Proyeksi Ke Depan &amp; Skor Risiko
            </h2>
            <p className="text-xs text-[#6B7280] dark:text-[#9CA3AF] mt-0.5">
              Perkirakan peluang minimal 1× terlewat pada percobaan berikutnya dan bobot dampaknya.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowFormulaInfo((v) => !v)}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-[#E5E7EB] dark:border-[#34363C] text-xs font-medium text-[#4B5563] dark:text-[#D1D5DB] hover:bg-[#F5F6F8] dark:hover:bg-[#26282C] cursor-pointer"
          >
            <Info className="w-3.5 h-3.5 text-[#3B5998] dark:text-sky-400" />
            <span>{showFormulaInfo ? 'Tutup Rumus' : 'Pelajari Rumus'}</span>
          </button>
        </div>

        {showFormulaInfo && (
          <div className="rounded-xl border border-[#E5E7EB] dark:border-[#34363C] bg-[#F8FAFC] dark:bg-[#18191A] p-4 space-y-3">
            <AssistantMarkdown
              content={`### 1. Konsistensi & Peluang Dasar
$$\\text{Konsistensi} = \\frac{n - k}{n}$$
$$p_{\\text{dasar}} = \\frac{k}{n} = 1 - \\text{Konsistensi}$$
Peluang gagal murni dari rumus kebiasaan ($k$ = kegagalan, $n$ = percobaan).

### 2. Koreksi Sampel Kecil (Aturan Laplace)
$$p_{\\text{laplace}} = \\frac{k + 1}{n + 2}$$
Otomatis aktif saat data masih sedikit ($n < 10$) agar hasil tidak langsung ekstrem $0\\%$ atau $100\\%$.

### 3. Peluang Streak Aman vs Putus
$$P_{\\text{aman}} = (1 - p)^m$$
$$P_{\\text{ulang}} = 1 - (1 - p)^m$$
- $P_{\\text{aman}}$: peluang berhasil beruntun tanpa putus selama $m$ jadwal ke depan.
- $P_{\\text{ulang}}$: kebalikannya, yaitu peluang minimal $1\\times$ terlewat dalam $m$ jadwal ke depan.

### 4. Skor Risiko ($R$)
$$R = P_{\\text{ulang}} \\times D$$
Dengan $D$ = tingkat dampak ($1\\text{–}10$).

| Kategori | Rentang Skor $R$ |
| :--- | :--- |
| **Rendah** | $< 3{,}00$ |
| **Sedang** | $3{,}00 - 5{,}99$ |
| **Tinggi** | $\\ge 6{,}00$ |`}
            />
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="space-y-2">
            <span className="block text-xs font-medium text-[#374151] dark:text-[#D1D5DB]">
              Mode Proyeksi (m)
            </span>
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { id: 'daily', label: 'Harian (m=1)' },
                  { id: 'weekly', label: 'Mingguan (m=7)' },
                  ...(sourceMode === 'goal' && goalRemainingDays > 0
                    ? [{ id: 'goal_remaining' as const, label: `Sisa Hari (m=${goalRemainingDays})` }]
                    : []),
                  { id: 'custom', label: 'Kustom' },
                ] as const
              ).map((mode) => (
                <button
                  key={mode.id}
                  type="button"
                  onClick={() => setProjectionMode(mode.id)}
                  className={`px-3 py-2 rounded-xl border text-xs font-medium cursor-pointer transition-colors ${
                    projectionMode === mode.id
                      ? 'border-[#1E3A5F] bg-[#1E3A5F] text-white dark:border-sky-400 dark:bg-sky-500/20 dark:text-sky-200'
                      : 'border-[#E5E7EB] dark:border-[#34363C] bg-white dark:bg-[#18191A] text-[#4B5563] dark:text-[#D1D5DB] hover:bg-[#F5F6F8] dark:hover:bg-[#26282C]'
                  }`}
                >
                  {mode.label}
                </button>
              ))}
            </div>
            {projectionMode === 'custom' && (
              <div className="flex items-center gap-2 pt-1">
                <label
                  htmlFor="risk-custom-m"
                  className="text-xs text-[#6B7280] dark:text-[#9CA3AF]"
                >
                  Jumlah percobaan (m):
                </label>
                <input
                  id="risk-custom-m"
                  type="text"
                  inputMode="numeric"
                  value={customMInput}
                  onChange={(e) => setCustomMInput(sanitizeNumericInput(e.target.value))}
                  placeholder="14"
                  className="w-20 px-2.5 py-1.5 rounded-lg border border-[#E5E7EB] dark:border-[#34363C] bg-white dark:bg-[#18191A] text-xs font-semibold text-[#1F2329] dark:text-[#F3F4F6] tabular-nums focus:outline-none focus:border-[#DE4C3A]"
                />
              </div>
            )}
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="risk-impact-slider"
                className="text-xs font-medium text-[#374151] dark:text-[#D1D5DB]"
              >
                Dampak jika terlewat (D)
              </label>
              <span className="text-xs font-bold text-[#1E3A5F] dark:text-sky-300 tabular-nums">
                {impactD} / 10
              </span>
            </div>
            <input
              id="risk-impact-slider"
              type="range"
              min={1}
              max={10}
              step={1}
              value={impactD}
              onChange={(e) => setImpactD(Number(e.target.value))}
              className="w-full accent-[#1E3A5F] dark:accent-sky-400 cursor-pointer"
            />
            <div className="flex justify-between text-[10px] text-[#9CA3AF]">
              <span>1 (Ringan)</span>
              <span>5 (Sedang)</span>
              <span>10 (Sangat penting)</span>
            </div>
          </div>
        </div>

        {/* Result Readout */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2">
          <div className="rounded-xl border border-[#E5E7EB] dark:border-[#2E3035] bg-[#FAFAFB] dark:bg-[#18191A] p-3.5 space-y-1">
            <p className="text-[11px] text-[#6B7280] dark:text-[#9CA3AF]">
              Peluang Terlewat per Sesi (p)
            </p>
            <p className="text-xl font-bold text-[#1F2329] dark:text-[#F3F4F6] tabular-nums">
              {formatPercentID(effectiveP)}
            </p>
            <p className="text-[11px] text-[#6B7280] dark:text-[#9CA3AF] tabular-nums">
              {activeBoostPct > 0 && tempRiskBoost
                ? `Normal: ${formatPercentID(metrics.pUsed)} · +${activeBoostPct}% sementara`
                : `Dasar: ${formatPercentID(metrics.pBase)} · Laplace: ${formatPercentID(metrics.pLaplace)}`}
            </p>
          </div>

          <div className="rounded-xl border border-[#E5E7EB] dark:border-[#2E3035] bg-[#FAFAFB] dark:bg-[#18191A] p-3.5 space-y-1">
            <p className="text-[11px] text-[#6B7280] dark:text-[#9CA3AF]">
              Peluang Min. 1× Terlewat (P_ulang)
            </p>
            <p className="text-xl font-bold text-[#1E3A5F] dark:text-sky-300 tabular-nums">
              {formatPercentID(effectivePRepeat)}
            </p>
            <p className="text-[11px] text-[#6B7280] dark:text-[#9CA3AF] tabular-nums">
              Streak aman {metrics.m}×: {formatPercentID(formulaLink.streakSurvivalProb)}
            </p>
          </div>

          <div className={`rounded-xl border p-3.5 space-y-1 ${baseStyle.badge}`}>
            <p className="text-[11px] opacity-85">
              Skor Risiko (R){activeBoostPct > 0 ? ' · Sementara' : ''}
            </p>
            <div className="flex items-baseline justify-between gap-2">
              <p className="text-2xl font-bold tabular-nums">{formatScoreID(effectiveRiskScore)}</p>
              <span className="text-xs font-semibold">{effectiveCategory}</span>
            </div>
            <p className="text-[11px] opacity-80 tabular-nums">
              {activeBoostPct > 0
                ? `Normal: ${formatScoreID(metrics.riskScore)} · Skala 0 – 10`
                : 'Skala 0 – 10'}
            </p>
          </div>
        </div>
      </section>

      {/* 2.5. Temporary Vulnerability Boost (Situasi Khusus) */}
      {onActivateTempRiskBoost && (
        <section
          className={`rounded-2xl border p-4 sm:p-5 space-y-3.5 transition-colors ${
            boostStatus.isActive && tempRiskBoost
              ? 'border-amber-300 dark:border-amber-700/70 bg-amber-50/70 dark:bg-amber-950/25'
              : 'border-[#E5E7EB] dark:border-[#2E3035] bg-white dark:bg-[#1E1F22]'
          }`}
        >
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="flex items-start gap-2">
              <Clock className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
              <div>
                <h2 className="text-sm font-semibold text-[#1F2329] dark:text-[#F3F4F6]">
                  Kerentanan Sementara (Situasi Khusus)
                </h2>
                <p className="text-xs text-[#6B7280] dark:text-[#9CA3AF]">
                  Naikkan peluang terlewat selama beberapa menit/jam (mis. keluar rumah), lalu
                  kembali normal otomatis saat waktu habis.
                </p>
              </div>
            </div>
            {boostStatus.isActive && tempRiskBoost && onClearTempRiskBoost && (
              <button
                type="button"
                onClick={onClearTempRiskBoost}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-amber-300 dark:border-amber-700 bg-white dark:bg-[#1E1F22] text-xs font-semibold text-amber-800 dark:text-amber-200 hover:bg-amber-100/60 dark:hover:bg-amber-900/30 cursor-pointer shrink-0"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Kembali Normal</span>
              </button>
            )}
          </div>

          {boostStatus.isActive && tempRiskBoost ? (
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs tabular-nums">
                <span className="inline-flex items-center gap-1.5 font-semibold text-amber-900 dark:text-amber-200">
                  <ShieldAlert className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
                  <span>
                    {tempRiskBoost.label} · +{tempRiskBoost.increasePct}%
                  </span>
                </span>
                <span className="font-bold text-amber-800 dark:text-amber-200">
                  Sisa {boostStatus.remainingLabel}
                </span>
              </div>
              <div className="h-2.5 rounded-full bg-amber-200/70 dark:bg-amber-900/40 overflow-hidden">
                <div
                  className="h-full rounded-full bg-amber-500 transition-all duration-1000"
                  style={{ width: `${Math.max(0, Math.min(100, 100 - boostStatus.elapsedPercent))}%` }}
                />
              </div>
              <p className="text-[11px] text-amber-800/85 dark:text-amber-300/85 tabular-nums">
                p naik sementara dari {formatPercentID(metrics.pUsed)} →{' '}
                <strong>{formatPercentID(effectiveP)}</strong>. Riwayat asli Anda tetap aman.
              </p>
            </div>
          ) : (
            <div className="space-y-3.5">
              {/* Situation Preset */}
              <div className="space-y-1.5">
                <span className="block text-xs font-medium text-[#374151] dark:text-[#D1D5DB]">
                  Situasi
                </span>
                <div className="flex flex-wrap items-center gap-1.5">
                  {(['Keluar rumah', 'Perjalanan', 'Sedang sibuk', 'Kustom'] as const).map(
                    (preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => setBoostPresetLabel(preset)}
                        className={`px-3 py-1.5 rounded-xl border text-xs font-medium cursor-pointer transition-colors ${
                          boostPresetLabel === preset
                            ? 'border-amber-500 bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-200'
                            : 'border-[#E5E7EB] dark:border-[#34363C] bg-[#FAFAFB] dark:bg-[#18191A] text-[#4B5563] dark:text-[#D1D5DB] hover:bg-[#F5F6F8] dark:hover:bg-[#26282C]'
                        }`}
                      >
                        {preset}
                      </button>
                    )
                  )}
                </div>
                {boostPresetLabel === 'Kustom' && (
                  <input
                    type="text"
                    value={boostCustomLabel}
                    onChange={(e) => setBoostCustomLabel(e.target.value)}
                    placeholder="Mis. Main ke rumah teman"
                    className="mt-1.5 w-full sm:max-w-xs px-3 py-2 rounded-xl border border-[#E5E7EB] dark:border-[#34363C] bg-[#FAFAFB] dark:bg-[#18191A] text-xs text-[#1F2329] dark:text-[#F3F4F6] focus:outline-none focus:border-amber-500"
                  />
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <label
                      htmlFor="risk-boost-slider"
                      className="font-medium text-[#374151] dark:text-[#D1D5DB]"
                    >
                      Kenaikan kerentanan
                    </label>
                    <span className="font-semibold text-amber-700 dark:text-amber-300 tabular-nums">
                      +{boostIncreasePct}%
                    </span>
                  </div>
                  <input
                    id="risk-boost-slider"
                    type="range"
                    min={10}
                    max={150}
                    step={5}
                    value={boostIncreasePct}
                    onChange={(e) => setBoostIncreasePct(Number(e.target.value))}
                    className="w-full accent-amber-500 cursor-pointer"
                  />
                  <p className="text-[11px] text-[#6B7280] dark:text-[#9CA3AF] tabular-nums">
                    Pratinjau: p {formatPercentID(metrics.pUsed)} →{' '}
                    <strong>{formatPercentID(previewBoostP)}</strong> · R ={' '}
                    {formatScoreID(previewBoostScore)}
                  </p>
                </div>

                <div className="space-y-1.5">
                  <span className="block text-xs font-medium text-[#374151] dark:text-[#D1D5DB]">
                    Durasi
                  </span>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {(
                      [
                        { min: 15, label: '15 mnt' },
                        { min: 30, label: '30 mnt' },
                        { min: 60, label: '1 jam' },
                        { min: 120, label: '2 jam' },
                        { min: 240, label: '4 jam' },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.min}
                        type="button"
                        onClick={() => {
                          setBoostIsCustomDuration(false);
                          setBoostDurationMin(opt.min);
                        }}
                        className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-medium cursor-pointer transition-colors ${
                          !boostIsCustomDuration && boostDurationMin === opt.min
                            ? 'border-amber-500 bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-200'
                            : 'border-[#E5E7EB] dark:border-[#34363C] bg-[#FAFAFB] dark:bg-[#18191A] text-[#4B5563] dark:text-[#D1D5DB]'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                    <button
                      type="button"
                      onClick={() => setBoostIsCustomDuration(true)}
                      className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-medium cursor-pointer transition-colors ${
                        boostIsCustomDuration
                          ? 'border-amber-500 bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-200'
                          : 'border-[#E5E7EB] dark:border-[#34363C] bg-[#FAFAFB] dark:bg-[#18191A] text-[#4B5563] dark:text-[#D1D5DB]'
                      }`}
                    >
                      Kustom
                    </button>
                  </div>
                  {boostIsCustomDuration && (
                    <div className="flex items-center gap-2 pt-1">
                      <input
                        type="text"
                        inputMode="numeric"
                        value={boostCustomDurationInput}
                        onChange={(e) =>
                          setBoostCustomDurationInput(sanitizeNumericInput(e.target.value))
                        }
                        aria-label="Durasi kerentanan sementara"
                        className="w-20 px-2.5 py-1.5 rounded-lg border border-[#E5E7EB] dark:border-[#34363C] bg-[#FAFAFB] dark:bg-[#18191A] text-xs font-semibold tabular-nums focus:outline-none focus:border-amber-500"
                      />
                      <select
                        value={boostCustomUnit}
                        onChange={(e) =>
                          setBoostCustomUnit(e.target.value === 'hour' ? 'hour' : 'min')
                        }
                        aria-label="Satuan durasi"
                        className="px-2.5 py-1.5 rounded-lg border border-[#E5E7EB] dark:border-[#34363C] bg-[#FAFAFB] dark:bg-[#18191A] text-xs"
                      >
                        <option value="min">menit</option>
                        <option value="hour">jam</option>
                      </select>
                    </div>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <span className="text-[11px] text-[#6B7280] dark:text-[#9CA3AF]">
                  Otomatis kembali normal setelah {formatBoostDurationID(resolvedBoostDurationMin)}.
                </span>
                <button
                  type="button"
                  onClick={handleActivateBoost}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-amber-600 text-white text-xs font-semibold hover:bg-amber-700 transition-colors cursor-pointer"
                >
                  <Clock className="w-3.5 h-3.5" />
                  <span>
                    Aktifkan (+{boostIncreasePct}% · {formatBoostDurationID(resolvedBoostDurationMin)})
                  </span>
                </button>
              </div>
            </div>
          )}
        </section>
      )}

      {/* 3. Simulation Panel: Turunkan Risiko */}
      <section className="rounded-2xl border border-[#E5E7EB] dark:border-[#2E3035] bg-white dark:bg-[#1E1F22] p-4 sm:p-5 space-y-4">
        <div className="flex items-center gap-2">
          <SlidersHorizontal className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
          <div>
            <h2 className="text-sm font-semibold text-[#1F2329] dark:text-[#F3F4F6]">
              Simulasi &ldquo;Turunkan Risiko&rdquo;
            </h2>
            <p className="text-xs text-[#6B7280] dark:text-[#9CA3AF]">
              Coba seberapa besar risiko turun jika hambatan atau frekuensi percobaan dikurangi.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <label
                htmlFor="risk-vuln-slider"
                className="font-medium text-[#374151] dark:text-[#D1D5DB]"
              >
                Pengurangan kerentanan
              </label>
              <span className="font-semibold text-emerald-700 dark:text-emerald-300 tabular-nums">
                -{vulnReductionPct}%
              </span>
            </div>
            <input
              id="risk-vuln-slider"
              type="range"
              min={0}
              max={90}
              step={5}
              value={vulnReductionPct}
              onChange={(e) => setVulnReductionPct(Number(e.target.value))}
              className="w-full accent-emerald-600 cursor-pointer"
            />
            <p className="text-[11px] text-[#6B7280] dark:text-[#9CA3AF] tabular-nums">
              Mis. siapkan alat lebih awal: p {formatPercentID(effectiveP)} →{' '}
              {formatPercentID(simulation.newP)}
            </p>
          </div>

          <div className={`space-y-1.5 ${simulation.isTrialSliderLocked ? 'opacity-65' : ''}`}>
            <div className="flex items-center justify-between text-xs">
              <label
                htmlFor="risk-trial-slider"
                className="font-medium text-[#374151] dark:text-[#D1D5DB]"
              >
                Pengurangan jumlah percobaan
              </label>
              <span className="font-semibold text-[#1E3A5F] dark:text-sky-300 tabular-nums">
                {simulation.isTrialSliderLocked ? 'Terkunci (m=1)' : `-${trialReductionPct}%`}
              </span>
            </div>
            <input
              id="risk-trial-slider"
              type="range"
              min={0}
              max={90}
              step={5}
              value={simulation.isTrialSliderLocked ? 0 : trialReductionPct}
              disabled={simulation.isTrialSliderLocked}
              onChange={(e) => setTrialReductionPct(Number(e.target.value))}
              className="w-full accent-[#1E3A5F] dark:accent-sky-400 cursor-pointer disabled:cursor-not-allowed"
            />
            <p className="text-[11px] text-[#6B7280] dark:text-[#9CA3AF] leading-snug tabular-nums">
              {simulation.isTrialSliderLocked
                ? 'Saat mode Harian (m = 1), fokuskan pada pengurangan kerentanan. Pilih Mingguan atau Kustom untuk simulasi mengurangi frekuensi.'
                : `Frekuensi percobaan: ${metrics.m} → ${simulation.newM} jadwal`}
            </p>
          </div>
        </div>

        {/* Comparison Table + Visual Bar Chart */}
        <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,0.75fr)] gap-4 pt-1 items-center">
          <div className="overflow-x-auto rounded-xl border border-[#E5E7EB] dark:border-[#2E3035]">
            <table className="w-full text-xs text-left">
              <thead className="bg-[#FAFAFB] dark:bg-[#18191A] text-[#6B7280] dark:text-[#9CA3AF]">
                <tr>
                  <th className="px-3 py-2 font-medium">Metrik</th>
                  <th className="px-3 py-2 font-medium text-right">Sebelum</th>
                  <th className="px-3 py-2 font-medium text-right">Sesudah</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F0F1F4] dark:divide-[#2A2C31] tabular-nums">
                <tr>
                  <td className="px-3 py-2 text-[#4B5563] dark:text-[#D1D5DB]">Peluang per sesi (p)</td>
                  <td className="px-3 py-2 text-right font-medium">{formatPercentID(effectiveP)}</td>
                  <td className="px-3 py-2 text-right font-semibold text-emerald-700 dark:text-emerald-300">
                    {formatPercentID(simulation.newP)}
                  </td>
                </tr>
                <tr>
                  <td className="px-3 py-2 text-[#4B5563] dark:text-[#D1D5DB]">Percobaan (m)</td>
                  <td className="px-3 py-2 text-right font-medium">{metrics.m}×</td>
                  <td className="px-3 py-2 text-right font-semibold">{simulation.newM}×</td>
                </tr>
                <tr>
                  <td className="px-3 py-2 text-[#4B5563] dark:text-[#D1D5DB]">Peluang berulang (P_ulang)</td>
                  <td className="px-3 py-2 text-right font-medium">{formatPercentID(simulation.basePRepeat)}</td>
                  <td className="px-3 py-2 text-right font-semibold text-emerald-700 dark:text-emerald-300">
                    {formatPercentID(simulation.newPRepeat)}
                  </td>
                </tr>
                <tr>
                  <td className="px-3 py-2 text-[#1F2329] dark:text-[#F3F4F6] font-semibold">
                    Skor Risiko (R)
                  </td>
                  <td className={`px-3 py-2 text-right font-bold ${baseStyle.text}`}>
                    {formatScoreID(simulation.baseRiskScore)} ({effectiveCategory})
                  </td>
                  <td className={`px-3 py-2 text-right font-bold ${simStyle.text}`}>
                    {formatScoreID(simulation.newRiskScore)} ({simulation.newCategory})
                  </td>
                </tr>
              </tbody>
            </table>
          </div>

          <div className="rounded-xl border border-[#E5E7EB] dark:border-[#2E3035] bg-[#FAFAFB] dark:bg-[#18191A] p-4 space-y-3">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-[#1F2329] dark:text-[#F3F4F6]">
                Perbandingan Skor R
              </span>
              {simulation.riskDelta < 0 && (
                <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300 tabular-nums">
                  <TrendingDown className="w-3.5 h-3.5" />
                  <span>-{simulation.riskReductionPct}%</span>
                </span>
              )}
            </div>

            <div className="space-y-2.5">
              <div className="space-y-1">
                <div className="flex justify-between text-[11px] tabular-nums">
                  <span className="text-[#6B7280] dark:text-[#9CA3AF]">Sebelum</span>
                  <span className="font-semibold text-[#1F2329] dark:text-[#F3F4F6]">
                    {formatScoreID(simulation.baseRiskScore)} / 10
                  </span>
                </div>
                <div className="h-3 rounded-full bg-[#E5E7EB] dark:bg-[#2A2C31] overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all duration-300 ${baseStyle.bar}`}
                    style={{ width: `${Math.min(100, (simulation.baseRiskScore / maxBarScore) * 100)}%` }}
                  />
                </div>
              </div>

              <div className="space-y-1">
                <div className="flex justify-between text-[11px] tabular-nums">
                  <span className="text-[#6B7280] dark:text-[#9CA3AF]">Sesudah simulasi</span>
                  <span className="font-semibold text-emerald-700 dark:text-emerald-300">
                    {formatScoreID(simulation.newRiskScore)} / 10
                  </span>
                </div>
                <div className="h-3 rounded-full bg-[#E5E7EB] dark:bg-[#2A2C31] overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all duration-300 ${simStyle.bar}`}
                    style={{ width: `${Math.min(100, (simulation.newRiskScore / maxBarScore) * 100)}%` }}
                  />
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 4. Save Evaluation Snapshot */}
      <section className="rounded-2xl border border-[#E5E7EB] dark:border-[#2E3035] bg-white dark:bg-[#1E1F22] p-4 sm:p-5 space-y-3">
        <div>
          <h2 className="text-sm font-semibold text-[#1F2329] dark:text-[#F3F4F6]">
            Simpan Snapshot Evaluasi
          </h2>
          <p className="text-xs text-[#6B7280] dark:text-[#9CA3AF] mt-0.5">
            Catat kondisi saat ini beserta alasan terlewat atau berhasil untuk melacak perkembangan
            kebiasaan Anda dari waktu ke waktu.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          <input
            type="text"
            value={snapshotLabel}
            onChange={(e) => setSnapshotLabel(e.target.value)}
            placeholder="Label opsional (mis. Evaluasi Minggu 1)"
            className="px-3 py-2.5 rounded-xl border border-[#E5E7EB] dark:border-[#34363C] bg-[#FAFAFB] dark:bg-[#18191A] text-xs text-[#1F2329] dark:text-[#F3F4F6] placeholder:text-[#9CA3AF] focus:outline-none focus:border-[#DE4C3A]"
          />
          <input
            type="text"
            value={failureReason}
            onChange={(e) => setFailureReason(e.target.value)}
            placeholder="Alasan terlewat (pisahkan koma)"
            className="px-3 py-2.5 rounded-xl border border-[#E5E7EB] dark:border-[#34363C] bg-[#FAFAFB] dark:bg-[#18191A] text-xs text-[#1F2329] dark:text-[#F3F4F6] placeholder:text-[#9CA3AF] focus:outline-none focus:border-[#DE4C3A]"
          />
          <input
            type="text"
            value={successReason}
            onChange={(e) => setSuccessReason(e.target.value)}
            placeholder="Alasan berhasil (pisahkan koma)"
            className="px-3 py-2.5 rounded-xl border border-[#E5E7EB] dark:border-[#34363C] bg-[#FAFAFB] dark:bg-[#18191A] text-xs text-[#1F2329] dark:text-[#F3F4F6] placeholder:text-[#9CA3AF] focus:outline-none focus:border-[#DE4C3A]"
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <span className="text-[11px] text-[#6B7280] dark:text-[#9CA3AF] tabular-nums">
            Akan disimpan: {activeSourceName} · k/n = {metrics.k}/{metrics.n} · R ={' '}
            {formatScoreID(metrics.riskScore)} ({metrics.category})
          </span>
          <button
            type="button"
            onClick={handleSaveSnapshot}
            disabled={sourceMode === 'goal' ? !selectedGoal : !selectedHabit}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#DE4C3A] text-white text-xs font-semibold hover:bg-[#C93F2E] disabled:opacity-50 transition-colors cursor-pointer"
          >
            <BookmarkPlus className="w-4 h-4" />
            <span>Simpan Snapshot</span>
          </button>
        </div>
      </section>

      {/* 5. Saved Evaluation Logs + Trend & Reason Insights */}
      <section className="rounded-2xl border border-[#E5E7EB] dark:border-[#2E3035] bg-white dark:bg-[#1E1F22] p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div>
            <h2 className="text-sm font-semibold text-[#1F2329] dark:text-[#F3F4F6]">
              Riwayat Evaluasi Risiko ({visibleLogs.length})
            </h2>
            <p className="text-xs text-[#6B7280] dark:text-[#9CA3AF] mt-0.5">
              Tersimpan lokal per profil di browser ini. Anda bisa mengedit langsung setiap baris.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {riskLogs.length > 0 && (
              <>
                <div className="inline-flex p-0.5 rounded-lg bg-[#EAECEF] dark:bg-[#24262B] text-[11px]">
                  <button
                    type="button"
                    onClick={() => setLogScope('all')}
                    className={`px-2.5 py-1 rounded-md font-medium cursor-pointer ${
                      logScope === 'all'
                        ? 'bg-white dark:bg-[#1E1F22] text-[#1F2329] dark:text-[#F3F4F6]'
                        : 'text-[#6B7280] dark:text-[#9CA3AF]'
                    }`}
                  >
                    Semua
                  </button>
                  <button
                    type="button"
                    onClick={() => setLogScope('selected')}
                    className={`px-2.5 py-1 rounded-md font-medium cursor-pointer ${
                      logScope === 'selected'
                        ? 'bg-white dark:bg-[#1E1F22] text-[#1F2329] dark:text-[#F3F4F6]'
                        : 'text-[#6B7280] dark:text-[#9CA3AF]'
                    }`}
                  >
                    {sourceMode === 'goal' ? 'Tujuan Ini' : 'Kebiasaan Ini'}
                  </button>
                </div>
                <button
                  type="button"
                  onClick={handleExportCSV}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#E5E7EB] dark:border-[#34363C] text-xs font-medium text-[#374151] dark:text-[#D1D5DB] hover:bg-[#F5F6F8] dark:hover:bg-[#26282C] cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>CSV</span>
                </button>
                {!confirmClearAll ? (
                  <button
                    type="button"
                    onClick={() => setConfirmClearAll(true)}
                    className="px-2.5 py-1.5 rounded-lg text-xs font-medium text-[#6B7280] hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40 cursor-pointer"
                  >
                    Bersihkan Semua
                  </button>
                ) : (
                  <div className="inline-flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setConfirmClearAll(false)}
                      className="px-2 py-1 rounded-lg border border-[#E5E7EB] dark:border-[#34363C] text-[11px] cursor-pointer"
                    >
                      Batal
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onClearAllLogs();
                        setConfirmClearAll(false);
                      }}
                      className="px-2.5 py-1 rounded-lg bg-red-600 text-white text-[11px] font-semibold cursor-pointer"
                    >
                      Ya, Hapus Semua
                    </button>
                  </div>
                )}
              </>
            )}
          </div>
        </div>

        {/* Trend Bars & Top Reasons */}
        {visibleLogs.length > 0 && (
          <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,0.8fr)] gap-3">
            {trendLogs.length >= 2 && (
              <div className="rounded-xl border border-[#E5E7EB] dark:border-[#2E3035] bg-[#FAFAFB] dark:bg-[#18191A] p-3.5 space-y-2">
                <p className="text-[11px] font-semibold text-[#374151] dark:text-[#D1D5DB]">
                  Tren Skor Risiko ({trendLogs.length} snapshot terakhir)
                </p>
                <div className="flex items-end gap-1.5 h-20 pt-2">
                  {trendLogs.map((log) => {
                    const st = CATEGORY_STYLE[log.category];
                    const heightPct = Math.max(10, Math.min(100, (log.riskScore / 10) * 100));
                    return (
                      <div
                        key={log.id}
                        title={`${log.label || log.habitName}: R = ${formatScoreID(log.riskScore)}`}
                        className="flex-1 flex flex-col items-center gap-1 h-full justify-end min-w-0"
                      >
                        <span className="text-[10px] text-[#6B7280] dark:text-[#9CA3AF] tabular-nums leading-none">
                          {log.riskScore.toFixed(1).replace('.', ',')}
                        </span>
                        <div
                          className={`w-full rounded-t-md transition-all ${st.bar}`}
                          style={{ height: `${heightPct}%` }}
                        />
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {(topFailureReasons.length > 0 || topSuccessReasons.length > 0) && (
              <div className="rounded-xl border border-[#E5E7EB] dark:border-[#2E3035] bg-[#FAFAFB] dark:bg-[#18191A] p-3.5 space-y-2.5 text-xs">
                {topFailureReasons.length > 0 && (
                  <div>
                    <p className="text-[11px] font-semibold text-[#C93F2E] dark:text-[#FCA5A5] mb-1">
                      Alasan terlewat paling sering
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {topFailureReasons.map((r) => (
                        <span
                          key={r.label}
                          className="px-2 py-0.5 rounded-md bg-white dark:bg-[#1E1F22] border border-[#E5E7EB] dark:border-[#34363C] text-[11px] text-[#374151] dark:text-[#D1D5DB]"
                        >
                          {r.label} ({r.count}×)
                        </span>
                      ))}
                    </div>
                  </div>
                )}
                {topSuccessReasons.length > 0 && (
                  <div>
                    <p className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-300 mb-1">
                      Alasan berhasil paling sering
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {topSuccessReasons.map((r) => (
                        <span
                          key={r.label}
                          className="px-2 py-0.5 rounded-md bg-white dark:bg-[#1E1F22] border border-[#E5E7EB] dark:border-[#34363C] text-[11px] text-[#374151] dark:text-[#D1D5DB]"
                        >
                          {r.label} ({r.count}×)
                        </span>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* Log Rows */}
        {visibleLogs.length === 0 ? (
          <p className="text-xs text-[#6B7280] dark:text-[#9CA3AF] py-6 text-center">
            Belum ada snapshot evaluasi tersimpan. Tekan <strong>Simpan Snapshot</strong> di atas
            untuk mulai melacak tren risiko kebiasaan Anda.
          </p>
        ) : (
          <div className="divide-y divide-[#F0F1F4] dark:divide-[#2A2C31] rounded-xl border border-[#E5E7EB] dark:border-[#2E3035]">
            {visibleLogs.map((log) => {
              const isEditing = editingLogId === log.id;
              const st = CATEGORY_STYLE[log.category];

              if (isEditing) {
                return (
                  <div key={log.id} className="p-3.5 bg-[#FAFAFB] dark:bg-[#18191A] space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-[#1F2329] dark:text-[#F3F4F6]">
                        Edit Snapshot — {log.habitName}
                      </span>
                      <button
                        type="button"
                        onClick={() => setEditingLogId(null)}
                        aria-label="Tutup edit snapshot"
                        className="p-1 rounded-lg text-[#6B7280] hover:bg-[#EAECEF] dark:hover:bg-[#26282C] cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                      <input
                        type="text"
                        value={editLabel}
                        onChange={(e) => setEditLabel(e.target.value)}
                        placeholder="Label"
                        className="col-span-2 sm:col-span-1 px-2.5 py-1.5 rounded-lg border border-[#E5E7EB] dark:border-[#34363C] bg-white dark:bg-[#1E1F22] text-xs"
                      />
                      <input
                        type="text"
                        inputMode="numeric"
                        value={editK}
                        onChange={(e) => setEditK(sanitizeNumericInput(e.target.value))}
                        placeholder="k"
                        aria-label="Edit nilai k"
                        className="px-2.5 py-1.5 rounded-lg border border-[#E5E7EB] dark:border-[#34363C] bg-white dark:bg-[#1E1F22] text-xs tabular-nums"
                      />
                      <input
                        type="text"
                        inputMode="numeric"
                        value={editN}
                        onChange={(e) => setEditN(sanitizeNumericInput(e.target.value))}
                        placeholder="n"
                        aria-label="Edit nilai n"
                        className="px-2.5 py-1.5 rounded-lg border border-[#E5E7EB] dark:border-[#34363C] bg-white dark:bg-[#1E1F22] text-xs tabular-nums"
                      />
                      <input
                        type="text"
                        inputMode="numeric"
                        value={editM}
                        onChange={(e) => setEditM(sanitizeNumericInput(e.target.value))}
                        placeholder="m"
                        aria-label="Edit nilai m"
                        className="px-2.5 py-1.5 rounded-lg border border-[#E5E7EB] dark:border-[#34363C] bg-white dark:bg-[#1E1F22] text-xs tabular-nums"
                      />
                      <input
                        type="text"
                        inputMode="numeric"
                        value={editD}
                        onChange={(e) => setEditD(sanitizeNumericInput(e.target.value))}
                        placeholder="D (1-10)"
                        aria-label="Edit dampak D"
                        className="px-2.5 py-1.5 rounded-lg border border-[#E5E7EB] dark:border-[#34363C] bg-white dark:bg-[#1E1F22] text-xs tabular-nums"
                      />
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <input
                        type="text"
                        value={editFailReason}
                        onChange={(e) => setEditFailReason(e.target.value)}
                        placeholder="Alasan terlewat"
                        className="px-2.5 py-1.5 rounded-lg border border-[#E5E7EB] dark:border-[#34363C] bg-white dark:bg-[#1E1F22] text-xs"
                      />
                      <input
                        type="text"
                        value={editSuccessReason}
                        onChange={(e) => setEditSuccessReason(e.target.value)}
                        placeholder="Alasan berhasil"
                        className="px-2.5 py-1.5 rounded-lg border border-[#E5E7EB] dark:border-[#34363C] bg-white dark:bg-[#1E1F22] text-xs"
                      />
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <label className="inline-flex items-center gap-1.5 text-xs text-[#4B5563] dark:text-[#D1D5DB] cursor-pointer">
                        <input
                          type="checkbox"
                          checked={editLaplace}
                          onChange={(e) => setEditLaplace(e.target.checked)}
                          className="accent-emerald-600"
                        />
                        <span>Aktifkan Laplace</span>
                      </label>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setEditingLogId(null)}
                          className="px-2.5 py-1.5 rounded-lg border border-[#E5E7EB] dark:border-[#34363C] text-xs cursor-pointer"
                        >
                          Batal
                        </button>
                        <button
                          type="button"
                          onClick={() => commitEditLog(log.id)}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#DE4C3A] text-white text-xs font-semibold cursor-pointer"
                        >
                          <Save className="w-3.5 h-3.5" />
                          <span>Simpan &amp; Hitung Ulang</span>
                        </button>
                      </div>
                    </div>
                  </div>
                );
              }

              return (
                <div
                  key={log.id}
                  className="p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                >
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                      <span className="text-xs font-semibold text-[#1F2329] dark:text-[#F3F4F6]">
                        {log.label || log.habitName}
                      </span>
                      {log.label && (
                        <span className="text-[11px] text-[#6B7280] dark:text-[#9CA3AF]">
                          · {log.habitName}
                        </span>
                      )}
                      {log.habitId.startsWith('goal:') && (
                        <span className="px-1.5 py-0.5 rounded bg-[#EAECEF] dark:bg-[#2A2C31] text-[10px] font-medium text-[#374151] dark:text-[#D1D5DB]">
                          Tujuan
                        </span>
                      )}
                      {!log.habitId.startsWith('goal:') && log.goalTitle && (
                        <span className="px-1.5 py-0.5 rounded bg-[#F0F4FF] dark:bg-sky-950/40 text-[10px] font-medium text-[#1E3A5F] dark:text-sky-300">
                          Tujuan: {log.goalTitle}
                        </span>
                      )}
                      <span className={`px-2 py-0.5 rounded-md border text-[11px] font-semibold tabular-nums ${st.badge}`}>
                        R = {formatScoreID(log.riskScore)} · {log.category}
                      </span>
                    </div>
                    <p className="text-[11px] text-[#6B7280] dark:text-[#9CA3AF] tabular-nums">
                      {formatLogDateID(log.date)} · k/n = {log.k}/{log.n} · p ={' '}
                      {formatPercentID(log.pUsed)}
                      {log.useLaplace ? ' (Laplace)' : ''} · m={log.m} · D={log.impactD}
                    </p>
                    {(log.failureReason || log.successReason) && (
                      <p className="text-[11px] text-[#4B5563] dark:text-[#D1D5DB]">
                        {log.failureReason ? `Terlewat: ${log.failureReason}` : ''}
                        {log.failureReason && log.successReason ? ' · ' : ''}
                        {log.successReason ? `Berhasil: ${log.successReason}` : ''}
                      </p>
                    )}
                  </div>

                  <div className="flex items-center gap-1 shrink-0 self-end sm:self-center">
                    <button
                      type="button"
                      onClick={() => startEditLog(log)}
                      aria-label={`Edit evaluasi ${log.habitName}`}
                      title="Edit snapshot"
                      className="p-2 rounded-lg text-[#6B7280] hover:bg-[#F0F1F4] dark:hover:bg-[#2C2E33] cursor-pointer"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteLog(log.id)}
                      aria-label={`Hapus evaluasi ${log.habitName}`}
                      title="Hapus snapshot"
                      className="p-2 rounded-lg text-[#6B7280] hover:bg-red-50 dark:hover:bg-red-950/40 hover:text-red-600 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
};
