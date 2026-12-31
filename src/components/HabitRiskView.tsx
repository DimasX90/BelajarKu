import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  BookmarkPlus,
  BookOpen,
  Brain,
  CheckCircle2,
  Clock,
  Download,
  Edit3,
  Flame,
  Info,
  Loader2,
  Mic,
  RotateCcw,
  Save,
  ShieldAlert,
  SlidersHorizontal,
  Sparkles,
  Square,
  Target,
  Trash2,
  TrendingDown,
  Upload,
  X,
} from 'lucide-react';
import type {
  ActionPriorityLevel,
  HabitGoalItem,
  HabitItem,
  HabitRiskCategory,
  HabitRiskLogEntry,
  TemporaryRiskBoost,
  TemporaryRiskEvent,
} from '../types/planner';
import {
  applyTempBoostToOccurrence,
  calculateFMEAMetrics,
  calculateFMEAMitigation,
  calculateFoggBehaviorScore,
  calculateHabitAutomaticity,
  computeCombinedFMEAWithTempEvents,
  derivePsychologyInsights,
  filterRiskLogsForSource,
  filterTempEventsForSource,
  formatBoostDurationID,
  getActiveRiskSourceKey,
  getDetectionLabelID,
  getOccurrenceLabelID,
  getSeverityLabelID,
  getTemporaryRiskBoostStatus,
  getTopReasons,
  groupRiskLogsBySource,
  type HabitBehaviorLens,
} from '../utils/habitRiskLogic';
import { calculateGoalProgress } from '../utils/goalsLogic';
import {
  calculateHabitStats,
  getHabitTreeStage,
  getLocalDateKey,
  sanitizeNumericInput,
} from '../utils/plannerLogic';
import { AssistantMarkdown } from './AssistantMarkdown';
import {
  blobToBase64,
  compressAudioBlobIfNeeded,
  formatRecordingSeconds,
  inferAudioMimeFromFile,
  normalizeAudioMimeType,
  parseRiskAudioAnalysis,
  type RiskAudioAnalysis,
} from '../utils/riskAudioLogic';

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
  tempRiskEvents?: TemporaryRiskEvent[];
  onAddTempRiskEvent?: (evt: TemporaryRiskEvent) => void;
  onDeleteTempRiskEvent?: (eventId: string) => void;
  onClearTempRiskEventsForDate?: (dateKey: string) => void;
  onSaveLog: (entry: HabitRiskLogEntry) => void;
  onUpdateLog: (
    logId: string,
    patch: Partial<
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
    >
  ) => void;
  onDeleteLog: (logId: string) => void;
  onDeleteLogsByIds?: (logIds: string[], scopeLabel?: string) => void;
  onClearAllLogs: () => void;
  onGoToHabits: () => void;
  onGoToGoals: () => void;
  geminiApiKey?: string;
}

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

const AP_STYLE: Record<ActionPriorityLevel, { badge: string; label: string }> = {
  L: {
    badge: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800/60',
    label: 'Rendah (L)',
  },
  M: {
    badge: 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800/60',
    label: 'Sedang (M)',
  },
  H: {
    badge: 'bg-[#FFF3F1] text-[#C93F2E] border-[#DE4C3A]/35 dark:bg-[#2F1D1B] dark:text-[#FCA5A5] dark:border-[#DE4C3A]/40',
    label: 'Tinggi (H)',
  },
};

function formatDecimalID(value: number, decimals = 1): string {
  return value.toFixed(decimals).replace('.', ',');
}

const BASE_10_REDUCTION_GUIDE = [
  {
    pct: 0,
    score: 10,
    noteO: 'Belum ada pencegahan',
    noteD: 'Belum ada tanda / pengingat',
  },
  {
    pct: 10,
    score: 9,
    noteO: 'Hindari pemicu sesekali',
    noteD: 'Mulai peka saat terasa janggal',
  },
  {
    pct: 20,
    score: 8,
    noteO: 'Kurangi waktu di situasi rawan',
    noteD: 'Sesekali cek kondisi sekitar',
  },
  {
    pct: 30,
    score: 7,
    noteO: 'Siapkan rencana alternatif ringan',
    noteD: 'Pasang pengingat / alarm sesekali',
  },
  {
    pct: 40,
    score: 6,
    noteO: 'Rutinkan batas jarak dari pemicu',
    noteD: 'Pakai pengingat atau catatan rutin',
  },
  {
    pct: 50,
    score: 5,
    noteO: 'Separuh pemicu berhasil dicegah',
    noteD: 'Separuh tanda awal cepat disadari',
  },
  {
    pct: 60,
    score: 4,
    noteO: 'Ubah rute / jadwal / lingkungan',
    noteD: 'Checklist jelas sebelum beraktivitas',
  },
  {
    pct: 70,
    score: 3,
    noteO: 'Lingkungan aman & pencegahan kuat',
    noteD: 'Ada alarm otomatis / teman memantau',
  },
  {
    pct: 80,
    score: 2,
    noteO: 'Pemicu hampir selalu terhindari',
    noteD: 'Hampir selalu sadar sejak tanda awal',
  },
  {
    pct: 90,
    score: 1,
    noteO: 'Pencegahan maksimal (skor min. 1)',
    noteD: 'Deteksi langsung sejak awal (min. 1)',
  },
];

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
  tempRiskEvents = [],
  onAddTempRiskEvent,
  onDeleteTempRiskEvent,
  onClearTempRiskEventsForDate,
  onSaveLog,
  onUpdateLog,
  onDeleteLog,
  onDeleteLogsByIds,
  onClearAllLogs,
  onGoToHabits,
  onGoToGoals,
  geminiApiKey,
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

  // Pure FMEA inputs (1–10 each) — no n/k counting required
  const [fmeaS, setFmeaS] = useState(7); // Keparahan / Dampak
  const [fmeaO, setFmeaO] = useState(5); // Kemungkinan Terjadi
  const [fmeaD, setFmeaD] = useState(5); // Kesulitan Deteksi

  // Mitigation simulation sliders
  const [oReductionPct, setOReductionPct] = useState(30);
  const [dReductionPct, setDReductionPct] = useState(25);

  // Habit behavior formulas (Fogg B = M × A × P & Lally automaticity A(t))
  const [behaviorLens, setBehaviorLens] = useState<HabitBehaviorLens>('prevent');
  const [foggM, setFoggM] = useState(6);
  const [foggA, setFoggA] = useState(6);
  const [foggP, setFoggP] = useState(6);
  const [habitDays, setHabitDays] = useState(14);

  // Temporary vulnerability boost form state
  const [boostPresetLabel, setBoostPresetLabel] = useState<
    'Keluar rumah' | 'Perjalanan' | 'Sedang sibuk' | 'Kustom'
  >('Keluar rumah');
  const [boostCustomLabel, setBoostCustomLabel] = useState('');
  const [boostIncreasePct, setBoostIncreasePct] = useState(40);
  const [boostDurationMin, setBoostDurationMin] = useState(120);
  const [boostIsCustomDuration, setBoostIsCustomDuration] = useState(false);
  const [boostCustomDurationInput, setBoostCustomDurationInput] = useState('45');
  const [boostCustomUnit, setBoostCustomUnit] = useState<'min' | 'hour'>('min');
  const [boostNowMs, setBoostNowMs] = useState(() => Date.now());
  const [tempWindowMin, setTempWindowMin] = useState<60 | 720 | 1440>(1440);
  const [justSavedEventMsg, setJustSavedEventMsg] = useState<string | null>(null);

  // Snapshot save form (isolated drafts per Tujuan / Kebiasaan)
  const [snapshotLabel, setSnapshotLabel] = useState('');
  const [failureReason, setFailureReason] = useState('');
  const [successReason, setSuccessReason] = useState('');
  const draftsBySourceRef = useRef<
    Record<string, { label: string; failureReason: string; successReason: string }>
  >({});
  const prevSourceKeyRef = useRef<string>('');

  // Educational formula guide modal
  const [showFormulaInfo, setShowFormulaInfo] = useState(false);
  const [formulaTab, setFormulaTab] = useState<'risk' | 'habit' | 'guide'>('risk');

  const openFormulaModal = (tab: 'risk' | 'habit' | 'guide' = 'risk') => {
    setFormulaTab(tab);
    setShowFormulaInfo(true);
  };

  useEffect(() => {
    if (!showFormulaInfo) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setShowFormulaInfo(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [showFormulaInfo]);

  // Audio AI Risk Analysis (supports up to 4 audio clips combined)
  const [isRecordingAudio, setIsRecordingAudio] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [isAnalyzingAudio, setIsAnalyzingAudio] = useState(false);
  const [audioError, setAudioError] = useState<string | null>(null);
  const [audioClips, setAudioClips] = useState<
    Array<{ id: string; name: string; blob: Blob; mimeType: string; previewUrl: string }>
  >([]);
  const [audioAnalysis, setAudioAnalysis] = useState<RiskAudioAnalysis | null>(null);
  const [audioAppliedMsg, setAudioAppliedMsg] = useState<string | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const recordTimerRef = useRef<number | null>(null);
  const cancelRecordingFlagRef = useRef(false);
  const audioFileInputRef = useRef<HTMLInputElement | null>(null);
  const audioClipsRef = useRef<
    Array<{ id: string; name: string; blob: Blob; mimeType: string; previewUrl: string }>
  >([]);

  // Logs filter & inline edit (pure S, O, D) — default to selected Tujuan/Kebiasaan so entries stay isolated
  const [logScope, setLogScope] = useState<'selected' | 'all'>('selected');
  const [editingLogId, setEditingLogId] = useState<string | null>(null);
  const [editLabel, setEditLabel] = useState('');
  const [editS, setEditS] = useState('7');
  const [editO, setEditO] = useState('5');
  const [editD, setEditD] = useState('5');
  const [editSimOReductionPct, setEditSimOReductionPct] = useState(0);
  const [editSimDReductionPct, setEditSimDReductionPct] = useState(0);
  const [editBehaviorLens, setEditBehaviorLens] = useState<HabitBehaviorLens>('prevent');
  const [editFoggM, setEditFoggM] = useState(6);
  const [editFoggA, setEditFoggA] = useState(6);
  const [editFoggP, setEditFoggP] = useState(6);
  const [editHabitDays, setEditHabitDays] = useState(0);
  const [editFailReason, setEditFailReason] = useState('');
  const [editSuccessReason, setEditSuccessReason] = useState('');
  const [confirmClearAll, setConfirmClearAll] = useState(false);

  useEffect(() => {
    if (!justSavedEventMsg) return;
    const id = window.setTimeout(() => setJustSavedEventMsg(null), 3200);
    return () => window.clearTimeout(id);
  }, [justSavedEventMsg]);

  useEffect(() => {
    if (!tempRiskBoost) return;
    setBoostNowMs(Date.now());
    const id = window.setInterval(() => setBoostNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [tempRiskBoost]);

  useEffect(() => {
    audioClipsRef.current = audioClips;
  }, [audioClips]);

  useEffect(() => {
    if (!audioAppliedMsg) return;
    const id = window.setTimeout(() => setAudioAppliedMsg(null), 4000);
    return () => window.clearTimeout(id);
  }, [audioAppliedMsg]);

  useEffect(() => {
    return () => {
      if (recordTimerRef.current !== null) {
        window.clearInterval(recordTimerRef.current);
      }
      cancelRecordingFlagRef.current = true;
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        try {
          mediaRecorderRef.current.stop();
        } catch {
          // ignore
        }
      }
      if (mediaStreamRef.current) {
        mediaStreamRef.current.getTracks().forEach((t) => t.stop());
      }
      audioClipsRef.current.forEach((clip) => URL.revokeObjectURL(clip.previewUrl));
    };
  }, []);

  useEffect(() => {
    if (initialHabitId && habits.some((h) => h.id === initialHabitId)) {
      setSourceMode('habit');
      setSelectedHabitId(initialHabitId);
      onClearInitialHabit?.();
    }
  }, [initialHabitId, habits, onClearInitialHabit]);

  useEffect(() => {
    if (initialGoalId && goals.some((g) => g.id === initialGoalId)) {
      setSourceMode('goal');
      setSelectedGoalId(initialGoalId);
      onClearInitialGoal?.();
    }
  }, [initialGoalId, goals, onClearInitialGoal]);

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

  const habitStats = useMemo(() => {
    if (sourceMode !== 'habit' || !selectedHabit) return null;
    const stats = calculateHabitStats(
      selectedHabit.completedDates,
      new Date(),
      selectedHabit.frequency,
      selectedHabit.scheduledDays
    );
    return { stats, treeStage: getHabitTreeStage(stats.currentStreak) };
  }, [sourceMode, selectedHabit]);

  const boostStatus = getTemporaryRiskBoostStatus(tempRiskBoost, boostNowMs);
  const activeBoostPct = boostStatus.isActive && tempRiskBoost ? tempRiskBoost.increasePct : 0;

  const effectiveORaw = useMemo(
    () => (activeBoostPct > 0 ? applyTempBoostToOccurrence(fmeaO, activeBoostPct) : fmeaO),
    [fmeaO, activeBoostPct]
  );
  const effectiveO = Math.max(1, Math.min(10, Math.round(effectiveORaw)));

  const fmeaNormal = useMemo(
    () => calculateFMEAMetrics({ severity: fmeaS, occurrence: fmeaO, detection: fmeaD }),
    [fmeaS, fmeaO, fmeaD]
  );

  const fmeaEffective = useMemo(
    () => calculateFMEAMetrics({ severity: fmeaS, occurrence: effectiveO, detection: fmeaD }),
    [fmeaS, effectiveO, fmeaD]
  );

  const resolvedBoostDurationMin = useMemo(() => {
    if (!boostIsCustomDuration) return boostDurationMin;
    const raw = Math.max(1, Number(boostCustomDurationInput) || 1);
    return boostCustomUnit === 'hour' ? Math.min(720, raw * 60) : Math.min(720, raw);
  }, [boostIsCustomDuration, boostDurationMin, boostCustomDurationInput, boostCustomUnit]);

  const previewBoostORaw = useMemo(
    () => applyTempBoostToOccurrence(fmeaO, boostIncreasePct),
    [fmeaO, boostIncreasePct]
  );
  const previewBoostFmea = useMemo(
    () =>
      calculateFMEAMetrics({
        severity: fmeaS,
        occurrence: Math.round(previewBoostORaw),
        detection: fmeaD,
      }),
    [fmeaS, previewBoostORaw, fmeaD]
  );

  const activeSourceId = sourceMode === 'goal' ? selectedGoal?.id : selectedHabit?.id;
  const activeSourceKey = getActiveRiskSourceKey(sourceMode, activeSourceId);
  const activeSourceName =
    sourceMode === 'goal'
      ? selectedGoal?.title || 'Tujuan'
      : selectedHabit?.name || 'Kebiasaan';

  // Preserve & isolate text drafts when switching between Tujuan 1, Tujuan 2, or Kebiasaan
  useEffect(() => {
    const prevKey = prevSourceKeyRef.current;
    if (prevKey === activeSourceKey) return;
    if (prevKey) {
      draftsBySourceRef.current[prevKey] = {
        label: snapshotLabel,
        failureReason,
        successReason,
      };
    }
    const nextDraft = draftsBySourceRef.current[activeSourceKey];
    setSnapshotLabel(nextDraft?.label ?? '');
    setFailureReason(nextDraft?.failureReason ?? '');
    setSuccessReason(nextDraft?.successReason ?? '');
    setConfirmClearAll(false);
    setAudioAnalysis(null);
    setAudioAppliedMsg(null);
    setAudioError(null);
    prevSourceKeyRef.current = activeSourceKey;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeSourceKey]);

  const todayTempEvents = useMemo(
    () => filterTempEventsForSource(tempRiskEvents, todayKey, sourceMode, activeSourceId),
    [tempRiskEvents, todayKey, sourceMode, activeSourceId]
  );

  const combinedFmea = useMemo(
    () =>
      computeCombinedFMEAWithTempEvents({
        s: fmeaS,
        oNormal: fmeaO,
        d: fmeaD,
        events: todayTempEvents,
        windowMinutes: tempWindowMin,
      }),
    [fmeaS, fmeaO, fmeaD, todayTempEvents, tempWindowMin]
  );

  const simResult = useMemo(
    () =>
      calculateFMEAMitigation({
        s: fmeaEffective.s,
        o: fmeaEffective.o,
        d: fmeaEffective.d,
        oReductionPct,
        dReductionPct,
      }),
    [fmeaEffective.s, fmeaEffective.o, fmeaEffective.d, oReductionPct, dReductionPct]
  );

  // Sync habitDays from selected habit's current streak whenever the user switches habit
  useEffect(() => {
    if (sourceMode !== 'habit' || !selectedHabit) return;
    const completedDates = Array.isArray(selectedHabit.completedDates)
      ? selectedHabit.completedDates
      : [];
    const stats = calculateHabitStats(
      completedDates,
      new Date(),
      selectedHabit.frequency,
      selectedHabit.scheduledDays
    );
    const suggested = Math.max(
      0,
      Math.min(90, stats.currentStreak > 0 ? stats.currentStreak : completedDates.length)
    );
    setHabitDays(suggested);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sourceMode, selectedHabitId]);

  const foggResult = useMemo(
    () =>
      calculateFoggBehaviorScore({
        motivation: foggM,
        ability: foggA,
        prompt: foggP,
      }),
    [foggM, foggA, foggP]
  );

  const automaticityResult = useMemo(
    () => calculateHabitAutomaticity(habitDays),
    [habitDays]
  );

  const psychInsights = useMemo(
    () =>
      derivePsychologyInsights({
        s: fmeaEffective.s,
        o: fmeaEffective.o,
        d: fmeaEffective.d,
        rpn: fmeaEffective.rpn,
        ap: fmeaEffective.ap,
        m: foggM,
        a: foggA,
        p: foggP,
        foggScore: foggResult.score,
        automaticityPct: automaticityResult.percent,
        days: habitDays,
        lens: behaviorLens,
      }),
    [
      fmeaEffective.s,
      fmeaEffective.o,
      fmeaEffective.d,
      fmeaEffective.rpn,
      fmeaEffective.ap,
      foggM,
      foggA,
      foggP,
      foggResult.score,
      automaticityResult.percent,
      habitDays,
      behaviorLens,
    ]
  );

  const buildCurrentBoostEvent = (): TemporaryRiskEvent => {
    const label =
      boostPresetLabel === 'Kustom'
        ? boostCustomLabel.trim() || 'Situasi Khusus'
        : boostPresetLabel;
    return {
      id: `tevt-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      dateKey: todayKey,
      label,
      increasePct: boostIncreasePct,
      durationMinutes: resolvedBoostDurationMin,
      sourceId: activeSourceKey || undefined,
      sourceName: activeSourceName,
      createdAt: new Date().toISOString(),
    };
  };

  const handleSaveTempEventOnly = () => {
    if (!onAddTempRiskEvent) return;
    const evt = buildCurrentBoostEvent();
    onAddTempRiskEvent(evt);
    setJustSavedEventMsg(
      `Tersimpan: "${evt.label}" (+${evt.increasePct}%, ${formatBoostDurationID(evt.durationMinutes)})`
    );
    if (boostPresetLabel === 'Kustom') {
      setBoostCustomLabel('');
    }
  };

  const handleActivateBoost = () => {
    if (!onActivateTempRiskBoost) return;
    const evt = buildCurrentBoostEvent();
    onAddTempRiskEvent?.(evt);
    const now = new Date();
    const expires = new Date(now.getTime() + evt.durationMinutes * 60_000);
    onActivateTempRiskBoost({
      id: `boost-${Date.now()}`,
      label: evt.label,
      increasePct: evt.increasePct,
      durationMinutes: evt.durationMinutes,
      startedAt: now.toISOString(),
      expiresAt: expires.toISOString(),
    });
    setJustSavedEventMsg(
      `Aktif & tersimpan: "${evt.label}" (+${evt.increasePct}%, ${formatBoostDurationID(evt.durationMinutes)})`
    );
    if (boostPresetLabel === 'Kustom') {
      setBoostCustomLabel('');
    }
  };

  const visibleLogs = useMemo(() => {
    if (logScope === 'selected') {
      return filterRiskLogsForSource(riskLogs, sourceMode, activeSourceId);
    }
    return riskLogs;
  }, [riskLogs, logScope, sourceMode, activeSourceId]);

  const logGroups = useMemo(() => groupRiskLogsBySource(riskLogs), [riskLogs]);

  const trendLogs = useMemo(() => [...visibleLogs].reverse().slice(-10), [visibleLogs]);
  const topFailureReasons = useMemo(
    () => getTopReasons(visibleLogs, 'failureReason', 3),
    [visibleLogs]
  );
  const topSuccessReasons = useMemo(
    () => getTopReasons(visibleLogs, 'successReason', 3),
    [visibleLogs]
  );

  const handleSaveSnapshot = () => {
    const hasTempEvents = todayTempEvents.length > 0;
    const targetFmea = hasTempEvents ? combinedFmea.fmeaFinal : fmeaEffective;
    const approxProb = targetFmea.o / 10;

    const commonFields: Omit<HabitRiskLogEntry, 'id' | 'habitId' | 'habitName' | 'goalId' | 'goalTitle'> = {
      label: snapshotLabel.trim() || undefined,
      date: new Date().toISOString(),
      periodDays: 7,
      k: 0,
      n: 0,
      useLaplace: false,
      m: 1,
      impactD: targetFmea.s,
      pBase: approxProb,
      pLaplace: approxProb,
      pUsed: approxProb,
      pRepeat: approxProb,
      riskScore: Number((targetFmea.rpn / 100).toFixed(2)),
      category: targetFmea.rpnCategory,
      fmeaS: targetFmea.s,
      fmeaO: targetFmea.o,
      fmeaD: targetFmea.d,
      rpn: targetFmea.rpn,
      actionPriority: targetFmea.ap,
      behaviorLens,
      foggM: foggResult.m,
      foggA: foggResult.a,
      foggP: foggResult.p,
      foggScore: foggResult.score,
      habitDays: automaticityResult.days,
      automaticityPct: automaticityResult.percent,
      failureReason: failureReason.trim() || undefined,
      successReason: successReason.trim() || undefined,
      ...(hasTempEvents
        ? {
            tempEventsCount: todayTempEvents.length,
            tempTotalMinutes: combinedFmea.totalEventMinutes,
            tempWindowMinutes: tempWindowMin,
            tempEventsSummary: todayTempEvents
              .map((e) => `${e.label} (+${e.increasePct}%, ${e.durationMinutes} mnt)`)
              .join('; '),
          }
        : {}),
    };

    if (sourceMode === 'goal') {
      if (!selectedGoal) return;
      onSaveLog({
        id: `risk-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        habitId: `goal:${selectedGoal.id}`,
        habitName: selectedGoal.title,
        goalId: selectedGoal.id,
        goalTitle: selectedGoal.title,
        ...commonFields,
      });
    } else {
      if (!selectedHabit) return;
      const taggedGoal = goals.find((g) => g.id === linkedGoalTagId);
      onSaveLog({
        id: `risk-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        habitId: selectedHabit.id,
        habitName: selectedHabit.name,
        goalId: taggedGoal?.id,
        goalTitle: taggedGoal?.title,
        ...commonFields,
      });
    }

    setSnapshotLabel('');
    setFailureReason('');
    setSuccessReason('');
    if (activeSourceKey) {
      delete draftsBySourceRef.current[activeSourceKey];
    }
  };

  const startEditLog = (log: HabitRiskLogEntry) => {
    setEditingLogId(log.id);
    setEditLabel(log.label || '');
    setEditS(String(log.fmeaS ?? log.impactD));
    setEditO(String(log.fmeaO ?? 5));
    setEditD(String(log.fmeaD ?? 5));
    setEditSimOReductionPct(log.simOReductionPct ?? 0);
    setEditSimDReductionPct(log.simDReductionPct ?? 0);
    setEditBehaviorLens(log.behaviorLens ?? behaviorLens);
    setEditFoggM(log.foggM ?? foggM);
    setEditFoggA(log.foggA ?? foggA);
    setEditFoggP(log.foggP ?? foggP);
    setEditHabitDays(log.habitDays ?? habitDays);
    setEditFailReason(log.failureReason || '');
    setEditSuccessReason(log.successReason || '');
  };

  const commitEditLog = (logId: string) => {
    const s = Math.max(1, Math.min(10, Number(editS) || 1));
    const o = Math.max(1, Math.min(10, Number(editO) || 1));
    const d = Math.max(1, Math.min(10, Number(editD) || 1));
    onUpdateLog(logId, {
      label: editLabel,
      impactD: s,
      fmeaS: s,
      fmeaO: o,
      fmeaD: d,
      simOReductionPct: editSimOReductionPct,
      simDReductionPct: editSimDReductionPct,
      behaviorLens: editBehaviorLens,
      foggM: editFoggM,
      foggA: editFoggA,
      foggP: editFoggP,
      habitDays: editHabitDays,
      failureReason: editFailReason,
      successReason: editSuccessReason,
    });
    setEditingLogId(null);
  };

  const stopMediaTracks = () => {
    if (recordTimerRef.current !== null) {
      window.clearInterval(recordTimerRef.current);
      recordTimerRef.current = null;
    }
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((t) => t.stop());
      mediaStreamRef.current = null;
    }
  };

  const MAX_AUDIO_CLIPS = 4;

  const appendAudioClip = (blob: Blob, name: string, rawMime?: string): boolean => {
    if (blob.size === 0) {
      setAudioError('Rekaman audio kosong. Coba rekam ulang dan bicara lebih dekat ke mikrofon.');
      return false;
    }
    if (audioClipsRef.current.length >= MAX_AUDIO_CLIPS) {
      setAudioError(`Maksimal ${MAX_AUDIO_CLIPS} file audio dalam satu kali analisa.`);
      return false;
    }
    const mimeType = normalizeAudioMimeType(rawMime || blob.type);
    const previewUrl = URL.createObjectURL(blob);
    const clip = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      name,
      blob,
      mimeType,
      previewUrl,
    };
    setAudioClips((prev) => [...prev, clip]);
    setAudioAnalysis(null);
    setAudioAppliedMsg(null);
    setAudioError(null);
    return true;
  };

  const removeAudioClip = (clipId: string) => {
    setAudioClips((prev) => {
      const target = prev.find((c) => c.id === clipId);
      if (target) URL.revokeObjectURL(target.previewUrl);
      return prev.filter((c) => c.id !== clipId);
    });
    setAudioError(null);
  };

  const analyzeAudioClips = async (
    targetClips: Array<{ id: string; name: string; blob: Blob; mimeType: string; previewUrl: string }>
  ) => {
    setAudioError(null);
    setAudioAppliedMsg(null);
    if (targetClips.length === 0) {
      setAudioError('Tambahkan minimal 1 rekaman atau file audio terlebih dahulu.');
      return;
    }
    const customApiKey = geminiApiKey?.trim() || '';
    const totalBytes = targetClips.reduce((acc, c) => acc + c.blob.size, 0);
    const maxBytes = customApiKey ? 15 * 1024 * 1024 : 9 * 1024 * 1024;
    const maxMbLabel = customApiKey ? '15 MB' : '9 MB';
    if (totalBytes > maxBytes) {
      const sizeMb = (totalBytes / (1024 * 1024)).toFixed(1).replace('.', ',');
      setAudioError(
        `Total ukuran audio terlalu besar (${sizeMb} MB, maks. ${maxMbLabel}). Hapus sebagian klip atau kompres audionya.`
      );
      return;
    }

    setIsAnalyzingAudio(true);
    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => controller.abort(), 120_000);
    const VERCEL_SAFE_RAW_BYTES = 3_100_000;
    try {
      const totalSizeMb = (totalBytes / (1024 * 1024)).toFixed(1).replace('.', ',');

      const encodeClips = async (
        items: Array<{ name: string; blob: Blob; mimeType: string }>
      ) =>
        Promise.all(
          items.map(async (item) => ({
            name: item.name,
            mimeType: item.mimeType,
            audioBase64: await blobToBase64(item.blob),
          }))
        );

      const runDirectBrowserFallback = async (
        encodedClips: Array<{ name: string; mimeType: string; audioBase64: string }>
      ): Promise<RiskAudioAnalysis> => {
        const contextLabel = sourceMode === 'goal' ? 'Tujuan' : 'Kebiasaan';
        const safeContextName = activeSourceName.trim() || 'Aktivitas / Kebiasaan pengguna';
        const multiNote =
          encodedClips.length > 1
            ? `Pengguna mengirim ${encodedClips.length} file audio berurutan. Dengarkan SEMUA audio, gabungkan menjadi satu analisa risiko FMEA yang utuh, dan pisahkan transkrip dengan label "Audio 1:", "Audio 2:", dst.`
            : '';
        const systemText = `Anda adalah analis risiko perilaku & keselamatan pribadi berbasis FMEA (RPN = S × O × D + AP) yang ramah, objektif, dan berbahasa Indonesia natural.
Dengarkan rekaman audio keluhan atau pengalaman pengguna dengan cermat. ${multiNote}
Transkripsikan ucapan pengguna secara rapi dan ringkas (tanpa mengulang kata-kata jeda), lalu berikan penilaian skala 1–10:
- S (Keparahan/Dampak): 1 = tidak terasa, 5 = sedang, 10 = fatal/maksimal.
- O (Kemungkinan terjadi): 1 = hampir tidak pernah, 5 = kadang-kadang, 10 = hampir pasti.
- D (Kesulitan deteksi): 1 = pasti langsung sadar, 5 = sedang, 10 = sama sekali tidak sadar.
Jika audio hening atau tidak terdengar ucapan jelas, jangan mengarang — isi transcript dengan "Tidak terdengar ucapan yang jelas."
Kembalikan HANYA JSON valid dengan properti: transcript, severity (integer 1-10), occurrence (integer 1-10), detection (integer 1-10), severityReason, occurrenceReason, detectionReason, summary, failureReasons, successReasons, recommendation.`;
        const promptText = `Konteks ${contextLabel}: "${safeContextName}". Transkripsikan dan analisa risiko gabungan dari ${
          encodedClips.length > 1 ? `semua ${encodedClips.length} rekaman audio ini` : 'rekaman audio ini'
        }.`;
        const parts: Array<
          { text: string } | { inline_data: { mime_type: string; data: string } }
        > = [];
        encodedClips.forEach((clip, idx) => {
          if (encodedClips.length > 1) {
            parts.push({ text: `[Audio ${idx + 1}: ${clip.name}]` });
          }
          parts.push({
            inline_data: { mime_type: clip.mimeType, data: clip.audioBase64 },
          });
        });
        parts.push({ text: promptText });

        const models = [
          'gemini-4-hydrogen',
          'gemini-3.5-flash-lite',
          'gemini-3.8-flash',
          'gemini-2.5-flash-lite',
          'gemini-2.5-flash',
        ];
        let lastMsg = 'AI gagal menganalisa rekaman audio.';
        for (const modelName of models) {
          const perModelController = new AbortController();
          const onParentAbort = () => perModelController.abort();
          if (controller.signal.aborted) {
            throw new DOMException('Aborted', 'AbortError');
          }
          controller.signal.addEventListener('abort', onParentAbort, { once: true });
          const perModelTimer = window.setTimeout(
            () => perModelController.abort(),
            modelName === 'gemini-4-hydrogen' ? 45_000 : 25_000
          );
          try {
            const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
              modelName
            )}:generateContent?key=${encodeURIComponent(customApiKey)}`;
            const genConfig: Record<string, unknown> = {
              responseMimeType: 'application/json',
            };
            if (/^gemini-2\.5-flash/i.test(modelName)) {
              genConfig.thinkingConfig = { thinkingBudget: 0 };
            } else if (modelName === 'gemini-3.5-flash-lite') {
              genConfig.thinkingConfig = { thinkingLevel: 'MINIMAL' };
            } else if (modelName === 'gemini-3.8-flash' || modelName === 'gemini-4-hydrogen') {
              genConfig.thinkingConfig = { thinkingLevel: 'LOW' };
            }
            const res = await fetch(url, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              signal: perModelController.signal,
              body: JSON.stringify({
                system_instruction: { parts: [{ text: systemText }] },
                contents: [{ role: 'user', parts }],
                generationConfig: genConfig,
              }),
            });
            const payload = (await res.json().catch(() => null)) as {
              candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
              error?: { message?: string };
            } | null;
            if (!res.ok) {
              lastMsg = payload?.error?.message || `HTTP ${res.status}`;
              if (
                res.status === 401 ||
                res.status === 403 ||
                /API_KEY_INVALID|API key not valid/i.test(lastMsg)
              ) {
                throw new Error('Gemini API Key di Setelan tidak valid atau tidak memiliki izin.');
              }
              continue;
            }
            const textOut =
              payload?.candidates?.[0]?.content?.parts
                ?.map((p) => p.text || '')
                .join('')
                .trim() || '';
            const parsed = parseRiskAudioAnalysis(textOut);
            if (parsed) return parsed;
          } catch (modelErr) {
            if (controller.signal.aborted) {
              throw new DOMException('Aborted', 'AbortError');
            }
            if (modelErr instanceof Error && modelErr.message.includes('API Key')) {
              throw modelErr;
            }
            lastMsg = modelErr instanceof Error ? modelErr.message : lastMsg;
            continue;
          } finally {
            window.clearTimeout(perModelTimer);
            controller.signal.removeEventListener('abort', onParentAbort);
          }
        }
        throw new Error(lastMsg);
      };

      // If total exceeds Vercel's ~4.5 MB body cap and user already has a Gemini API key in Setelan,
      // send directly to Gemini REST API (supports up to ~15 MB inline audio with zero quality loss).
      if (customApiKey && totalBytes > VERCEL_SAFE_RAW_BYTES) {
        const directClips = await encodeClips(targetClips);
        const directAnalysis = await runDirectBrowserFallback(directClips);
        setAudioAnalysis(directAnalysis);
        return;
      }

      // Otherwise automatically compress oversized clips proportionally before uploading.
      const perClipTarget = Math.max(
        600_000,
        Math.floor(VERCEL_SAFE_RAW_BYTES / targetClips.length)
      );
      let anyCompressed = false;
      const preparedClips = await Promise.all(
        targetClips.map(async (clip) => {
          if (totalBytes <= VERCEL_SAFE_RAW_BYTES || clip.blob.size <= perClipTarget) {
            return { name: clip.name, blob: clip.blob, mimeType: clip.mimeType };
          }
          const comp = await compressAudioBlobIfNeeded(clip.blob, perClipTarget, 8000);
          if (comp.wasCompressed) anyCompressed = true;
          return { name: clip.name, blob: comp.blob, mimeType: comp.mimeType };
        })
      );
      const encodedUploadClips = await encodeClips(preparedClips);

      const response = await fetch('/api/ai/risk-audio', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          audioClips: encodedUploadClips,
          contextName: activeSourceName,
          contextType: sourceMode,
          customApiKey: customApiKey || undefined,
        }),
      });
      const rawText = await response.text();
      let data: { analysis?: RiskAudioAnalysis; error?: string } = {};
      if (rawText) {
        try {
          data = JSON.parse(rawText) as { analysis?: RiskAudioAnalysis; error?: string };
        } catch {
          data = {};
        }
      }
      if (!response.ok || !data.analysis) {
        if (
          customApiKey &&
          (response.status === 404 ||
            response.status === 405 ||
            response.status === 413 ||
            response.status === 501 ||
            response.status === 503 ||
            response.status === 504)
        ) {
          const fallbackClips = anyCompressed
            ? await encodeClips(targetClips)
            : encodedUploadClips;
          const directAnalysis = await runDirectBrowserFallback(fallbackClips);
          setAudioAnalysis(directAnalysis);
          return;
        }
        if (data.error) {
          throw new Error(data.error);
        }
        if (response.status === 404) {
          throw new Error(
            'Layanan analisa audio belum tersedia di server ini (HTTP 404). Pastikan versi terbaru sudah aktif atau isi Gemini API Key di tab Setelan.'
          );
        }
        if (response.status === 413) {
          throw new Error(
            `Total ukuran audio (${totalSizeMb} MB) melebihi batas kirim server (HTTP 413, maks. ~3,1 MB). Kirim lebih sedikit atau isi Gemini API Key di tab Setelan agar file hingga 15 MB bisa dikirim langsung.`
          );
        }
        if (response.status === 504 || response.status === 408) {
          throw new Error(
            `Waktu proses habis (HTTP ${response.status}). Coba kirim rekaman yang lebih singkat lalu ulangi.`
          );
        }
        throw new Error(
          `AI gagal menganalisa rekaman audio (HTTP ${response.status}). Coba ulangi sebentar lagi.`
        );
      }
      setAudioAnalysis(data.analysis);
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        setAudioError(
          'Waktu analisa audio habis (lebih dari 120 detik). Periksa kestabilan internet atau coba kirim audio yang lebih singkat.'
        );
      } else {
        const msg = err instanceof Error ? err.message : 'Gagal menghubungi layanan analisa audio AI.';
        setAudioError(msg);
      }
    } finally {
      window.clearTimeout(timeoutId);
      setIsAnalyzingAudio(false);
    }
  };

  const startAudioRecording = async () => {
    setAudioError(null);
    setAudioAppliedMsg(null);
    if (
      typeof window === 'undefined' ||
      !navigator.mediaDevices ||
      typeof navigator.mediaDevices.getUserMedia !== 'function' ||
      typeof MediaRecorder === 'undefined'
    ) {
      setAudioError(
        'Browser ini belum mendukung perekaman suara langsung. Gunakan tombol Unggah Audio sebagai alternatif.'
      );
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      mediaStreamRef.current = stream;
      audioChunksRef.current = [];
      cancelRecordingFlagRef.current = false;

      const preferredTypes = [
        'audio/webm;codecs=opus',
        'audio/webm',
        'audio/mp4',
        'audio/ogg;codecs=opus',
      ];
      const supportedType = preferredTypes.find((t) => MediaRecorder.isTypeSupported(t));
      let recorder: MediaRecorder;
      try {
        recorder = supportedType
          ? new MediaRecorder(stream, { mimeType: supportedType, audioBitsPerSecond: 32_000 })
          : new MediaRecorder(stream, { audioBitsPerSecond: 32_000 });
      } catch {
        recorder = supportedType
          ? new MediaRecorder(stream, { mimeType: supportedType })
          : new MediaRecorder(stream);
      }

      recorder.ondataavailable = (event) => {
        if (event.data && event.data.size > 0) {
          audioChunksRef.current.push(event.data);
        }
      };

      recorder.onstop = () => {
        const mime = recorder.mimeType || supportedType || 'audio/webm';
        stopMediaTracks();
        setIsRecordingAudio(false);
        setRecordingSeconds(0);
        if (cancelRecordingFlagRef.current) {
          audioChunksRef.current = [];
          return;
        }
        const blob = new Blob(audioChunksRef.current, { type: normalizeAudioMimeType(mime) });
        audioChunksRef.current = [];
        const clipNumber = audioClipsRef.current.length + 1;
        appendAudioClip(blob, `Rekaman ${clipNumber}`, mime);
      };

      recorder.onerror = () => {
        stopMediaTracks();
        setIsRecordingAudio(false);
        setRecordingSeconds(0);
        setAudioError('Perekaman terhenti karena gangguan mikrofon. Coba lagi.');
      };

      mediaRecorderRef.current = recorder;
      recorder.start();
      setIsRecordingAudio(true);
      setRecordingSeconds(0);
      recordTimerRef.current = window.setInterval(() => {
        setRecordingSeconds((prev) => {
          const next = prev + 1;
          if (next >= 180) {
            cancelRecordingFlagRef.current = false;
            if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
              mediaRecorderRef.current.stop();
            }
          }
          return next;
        });
      }, 1000);
    } catch {
      stopMediaTracks();
      setIsRecordingAudio(false);
      setAudioError(
        'Izin mikrofon ditolak atau tidak tersedia. Izinkan mikrofon di browser atau gunakan Unggah Audio.'
      );
    }
  };

  const stopAndAnalyzeRecording = () => {
    cancelRecordingFlagRef.current = false;
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    } else {
      stopMediaTracks();
      setIsRecordingAudio(false);
    }
  };

  const cancelAudioRecording = () => {
    cancelRecordingFlagRef.current = true;
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    } else {
      stopMediaTracks();
      setIsRecordingAudio(false);
      setRecordingSeconds(0);
    }
  };

  const handleAudioFileSelected = (e: React.ChangeEvent<HTMLInputElement>) => {
    const fileList = e.target.files;
    if (!fileList || fileList.length === 0) return;
    const files = Array.from(fileList);
    e.target.value = '';

    const remaining = MAX_AUDIO_CLIPS - audioClipsRef.current.length;
    if (remaining <= 0) {
      setAudioError(`Maksimal ${MAX_AUDIO_CLIPS} file audio. Hapus salah satu untuk menambah baru.`);
      return;
    }

    const accepted: Array<{ id: string; name: string; blob: Blob; mimeType: string; previewUrl: string }> = [];
    const rejectedNames: string[] = [];

    for (const file of files.slice(0, remaining)) {
      const inferredMime = inferAudioMimeFromFile(file);
      if (!inferredMime) {
        rejectedNames.push(file.name);
        continue;
      }
      if (file.size === 0) {
        rejectedNames.push(file.name);
        continue;
      }
      accepted.push({
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        name: file.name,
        blob: file,
        mimeType: inferredMime,
        previewUrl: URL.createObjectURL(file),
      });
    }

    if (accepted.length > 0) {
      setAudioClips((prev) => [...prev, ...accepted]);
      setAudioAnalysis(null);
      setAudioAppliedMsg(null);
    }

    if (rejectedNames.length > 0) {
      setAudioError(
        `Format file belum didukung atau kosong: ${rejectedNames.join(', ')}. Pilih .mp3, .m4a, .aac, .wav, .ogg, .webm, .amr, atau .3gp.`
      );
    } else if (files.length > remaining) {
      setAudioError(`Hanya ${remaining} file pertama yang ditambahkan (maks. ${MAX_AUDIO_CLIPS} audio).`);
    } else {
      setAudioError(null);
    }
  };

  const applyAudioAnalysisToEvaluation = () => {
    if (!audioAnalysis) return;
    setFmeaS(audioAnalysis.severity);
    setFmeaO(audioAnalysis.occurrence);
    setFmeaD(audioAnalysis.detection);
    if (audioAnalysis.failureReasons) {
      setFailureReason(audioAnalysis.failureReasons);
    }
    if (audioAnalysis.successReasons) {
      setSuccessReason(audioAnalysis.successReasons);
    }
    setAudioAppliedMsg(
      'Skor S, O, D dan catatan diterapkan! Cek hasil RPN/AP lalu tekan Simpan Snapshot.'
    );
  };

  const clearAudioAnalysis = () => {
    setAudioAnalysis(null);
    setAudioError(null);
    setAudioAppliedMsg(null);
    setAudioClips((prev) => {
      prev.forEach((c) => URL.revokeObjectURL(c.previewUrl));
      return [];
    });
  };

  const handleExportCSV = () => {
    if (visibleLogs.length === 0) return;
    const header = [
      'Tanggal',
      'Sumber',
      'Tujuan',
      'Label',
      'S (Keparahan)',
      'O (Kemungkinan)',
      'D (Deteksi)',
      'RPN (S×O×D)',
      'Kategori RPN',
      'AP (Prioritas)',
      'Kejadian Sementara',
      'Durasi Sementara (mnt)',
      'Ringkasan Kejadian',
      'Alasan Terlewat',
      'Alasan Berhasil',
    ];
    const escape = (v: string | number) => `"${String(v).replace(/"/g, '""')}"`;
    const rows = visibleLogs.map((l) =>
      [
        formatLogDateID(l.date),
        l.habitName,
        l.goalTitle || '',
        l.label || '',
        l.fmeaS ?? l.impactD,
        l.fmeaO ?? '',
        l.fmeaD ?? '',
        l.rpn ?? '',
        l.category,
        l.actionPriority ?? '',
        l.tempEventsCount || 0,
        l.tempTotalMinutes || 0,
        l.tempEventsSummary || '',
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
    const slug =
      logScope === 'selected'
        ? activeSourceName
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, '-')
            .replace(/^-+|-+$/g, '')
            .slice(0, 40)
        : '';
    a.download = slug ? `evaluasi-risiko-${slug}.csv` : 'evaluasi-risiko-rpn-ap.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  if (habits.length === 0 && goals.length === 0) {
    return (
      <div className="rounded-2xl border border-[#E5E7EB] dark:border-[#2E3035] bg-white dark:bg-[#1E1F22] p-8 sm:p-10 text-center space-y-3">
        <div className="w-12 h-12 rounded-2xl bg-[#DE4C3A]/10 text-[#DE4C3A] flex items-center justify-center mx-auto">
          <AlertCircle className="w-6 h-6" />
        </div>
        <h3 className="text-base font-semibold text-[#1F2329] dark:text-[#F3F4F6]">
          Belum Ada Kebiasaan atau Tujuan
        </h3>
        <p className="text-xs sm:text-sm text-[#6B7280] dark:text-[#9CA3AF] max-w-md mx-auto">
          Tambahkan kebiasaan atau tujuan terlebih dahulu agar Anda dapat menilai risikonya dengan
          rumus <strong>RPN + AP</strong>.
        </p>
        <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
          <button
            type="button"
            onClick={onGoToHabits}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#DE4C3A] text-white text-xs font-semibold hover:bg-[#C93F2E] transition-colors cursor-pointer"
          >
            Buka Daftar Kebiasaan
          </button>
          <button
            type="button"
            onClick={onGoToGoals}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-[#E5E7EB] dark:border-[#34363C] text-xs font-semibold text-[#374151] dark:text-[#D1D5DB] hover:bg-[#F5F6F8] dark:hover:bg-[#26282C] transition-colors cursor-pointer"
          >
            Buka Tujuan
          </button>
        </div>
      </div>
    );
  }

  const baseStyle = CATEGORY_STYLE[fmeaEffective.rpnCategory];
  const simStyle = CATEGORY_STYLE[simResult.newFmea.rpnCategory];
  const windowLabel =
    tempWindowMin === 60 ? '1 jam' : tempWindowMin === 720 ? '12 jam' : '24 jam';

  const displayGroups =
    logScope === 'selected'
      ? [
          {
            key: activeSourceKey || 'selected',
            kind: sourceMode,
            sourceId: activeSourceId || '',
            title: activeSourceName,
            logs: visibleLogs,
            trendLogs,
            topFailureReasons,
            topSuccessReasons,
          },
        ]
      : logGroups;

  const renderGroupSummary = (
    groupTrendLogs: HabitRiskLogEntry[],
    groupFailReasons: { label: string; count: number }[],
    groupSuccessReasons: { label: string; count: number }[]
  ) => {
    if (
      groupTrendLogs.length < 2 &&
      groupFailReasons.length === 0 &&
      groupSuccessReasons.length === 0
    ) {
      return null;
    }
    return (
      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,0.8fr)] gap-3">
        {groupTrendLogs.length >= 2 && (
          <div className="rounded-xl border border-[#E5E7EB] dark:border-[#2E3035] bg-[#FAFAFB] dark:bg-[#18191A] p-3.5 space-y-2">
            <p className="text-[11px] font-semibold text-[#374151] dark:text-[#D1D5DB]">
              Tren Skor RPN ({groupTrendLogs.length} snapshot terakhir)
            </p>
            <div className="flex items-end gap-1.5 h-20 pt-2">
              {groupTrendLogs.map((log) => {
                const hasRpn = log.rpn !== undefined;
                const barColor = hasRpn
                  ? log.rpn! >= 200
                    ? 'bg-[#DE4C3A]'
                    : log.rpn! >= 100
                    ? 'bg-amber-500'
                    : 'bg-emerald-500'
                  : CATEGORY_STYLE[log.category].bar;
                const heightPct = hasRpn
                  ? Math.max(10, Math.min(100, (log.rpn! / 1000) * 100))
                  : Math.max(10, Math.min(100, (log.riskScore / 10) * 100));
                return (
                  <div
                    key={log.id}
                    title={
                      hasRpn
                        ? `${log.label || log.habitName}: RPN ${log.rpn} · AP ${log.actionPriority || '-'}`
                        : `${log.label || log.habitName}`
                    }
                    className="flex-1 flex flex-col items-center gap-1 h-full justify-end min-w-0"
                  >
                    <span className="text-[10px] text-[#6B7280] dark:text-[#9CA3AF] tabular-nums leading-none">
                      {hasRpn ? log.rpn : '-'}
                    </span>
                    <div
                      className={`w-full rounded-t-md transition-all ${barColor}`}
                      style={{ height: `${heightPct}%` }}
                    />
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {(groupFailReasons.length > 0 || groupSuccessReasons.length > 0) && (
          <div className="rounded-xl border border-[#E5E7EB] dark:border-[#2E3035] bg-[#FAFAFB] dark:bg-[#18191A] p-3.5 space-y-2.5 text-xs">
            {groupFailReasons.length > 0 && (
              <div>
                <p className="text-[11px] font-semibold text-[#C93F2E] dark:text-[#FCA5A5] mb-1">
                  Alasan terganggu paling sering
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {groupFailReasons.map((r) => (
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
            {groupSuccessReasons.length > 0 && (
              <div>
                <p className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-300 mb-1">
                  Faktor berhasil paling sering
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {groupSuccessReasons.map((r) => (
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
    );
  };

  return (
    <div className="space-y-5">
      {/* 1. Source Selector (Kebiasaan / Tujuan) */}
      <section className="rounded-2xl border border-[#E5E7EB] dark:border-[#2E3035] bg-white dark:bg-[#1E1F22] p-4 sm:p-5 space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <span className="text-xs font-semibold text-[#374151] dark:text-[#D1D5DB]">
            Pilih yang Ingin Dinilai
          </span>
          <div className="inline-flex rounded-xl bg-[#F2F3F5] dark:bg-[#26282C] p-1 gap-0.5">
            <button
              type="button"
              onClick={() => setSourceMode('habit')}
              disabled={habits.length === 0}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer disabled:opacity-40 ${
                sourceMode === 'habit'
                  ? 'bg-white dark:bg-[#1E1F22] text-[#1F2329] dark:text-[#F3F4F6] shadow-xs'
                  : 'text-[#6B7280] dark:text-[#9CA3AF] hover:text-[#1F2329] dark:hover:text-[#F3F4F6]'
              }`}
            >
              <Flame className="w-3.5 h-3.5" />
              <span>Kebiasaan ({habits.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setSourceMode('goal')}
              disabled={goals.length === 0}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer disabled:opacity-40 ${
                sourceMode === 'goal'
                  ? 'bg-white dark:bg-[#1E1F22] text-[#1F2329] dark:text-[#F3F4F6] shadow-xs'
                  : 'text-[#6B7280] dark:text-[#9CA3AF] hover:text-[#1F2329] dark:hover:text-[#F3F4F6]'
              }`}
            >
              <Target className="w-3.5 h-3.5" />
              <span>Tujuan ({goals.length})</span>
            </button>
          </div>
        </div>

        <div className="space-y-1">
          <label
            htmlFor="risk-source-select"
            className="block text-[11px] font-medium text-[#6B7280] dark:text-[#9CA3AF]"
          >
            {sourceMode === 'goal' ? 'Tujuan' : 'Kebiasaan'}
          </label>
          <select
            id="risk-source-select"
            value={sourceMode === 'goal' ? selectedGoalId : selectedHabitId}
            onChange={(e) =>
              sourceMode === 'goal'
                ? setSelectedGoalId(e.target.value)
                : setSelectedHabitId(e.target.value)
            }
            className="w-full px-3 py-2.5 rounded-xl border border-[#E5E7EB] dark:border-[#34363C] bg-[#FAFAFB] dark:bg-[#18191A] text-sm font-medium text-[#1F2329] dark:text-[#F3F4F6] focus:outline-none focus:border-[#DE4C3A]"
          >
            {sourceMode === 'goal'
              ? goals.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.title}
                  </option>
                ))
              : habits.map((h) => (
                  <option key={h.id} value={h.id}>
                    {h.name}
                  </option>
                ))}
          </select>
        </div>

        {/* Compact Status Line (no n/k counting) */}
        {sourceMode === 'goal' && selectedGoal && selectedGoalProgress && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#EAECEF] dark:border-[#2E3035] bg-[#FAFAFB] dark:bg-[#18191A] px-3 py-2 text-xs text-[#4B5563] dark:text-[#D1D5DB]">
            <span className="inline-flex items-center gap-1.5">
              <Target className="w-3.5 h-3.5 text-[#DE4C3A] shrink-0" />
              <span>
                Progres <strong>{selectedGoalProgress.percent}%</strong>
                {selectedGoalProgress.daysRemaining > 0
                  ? ` · ${selectedGoalProgress.daysRemaining} hari tersisa`
                  : ''}
              </span>
            </span>
            <button
              type="button"
              onClick={onGoToGoals}
              className="text-[11px] font-semibold text-[#1E3A5F] dark:text-sky-300 hover:underline cursor-pointer"
            >
              Lihat Tujuan
            </button>
          </div>
        )}

        {sourceMode === 'habit' && habitStats && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#EAECEF] dark:border-[#2E3035] bg-[#FAFAFB] dark:bg-[#18191A] px-3 py-2 text-xs text-[#4B5563] dark:text-[#D1D5DB]">
            <span className="inline-flex items-center gap-1.5">
              <Flame className="w-3.5 h-3.5 text-[#DE4C3A] shrink-0" />
              <span>
                Streak <strong>{habitStats.stats.currentStreak} hari</strong> ·{' '}
                {habitStats.treeStage}
              </span>
            </span>
            {matchingGoalsForHabit.length > 0 && (
              <span className="text-[11px] text-[#6B7280] dark:text-[#9CA3AF]">
                Tujuan: {matchingGoalsForHabit.map((g) => g.title).join(', ')}
              </span>
            )}
          </div>
        )}
      </section>

      {/* 2. Pure FMEA Assessment Card: S × O × D = RPN + AP */}
      <section className="rounded-2xl border border-[#E5E7EB] dark:border-[#2E3035] bg-white dark:bg-[#1E1F22] p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-[#1F2329] dark:text-[#F3F4F6]">
              Penilaian Risiko (RPN + AP)
            </h2>
            <p className="text-xs text-[#6B7280] dark:text-[#9CA3AF] mt-0.5">
              Nilai langsung 3 faktor (skala 1–10) tanpa perlu menghitung percobaan di lapangan.
            </p>
          </div>
          <button
            type="button"
            onClick={() => openFormulaModal('risk')}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-[#E5E7EB] dark:border-[#34363C] bg-[#F8FAFC] dark:bg-[#23252A] text-xs font-medium text-[#1E3A5F] dark:text-sky-300 hover:bg-[#EEF2F7] dark:hover:bg-[#2A2D34] cursor-pointer"
          >
            <BookOpen className="w-3.5 h-3.5" />
            <span>Menu Rumus</span>
          </button>
        </div>

        {/* Voice / Audio AI Risk Analysis */}
        <div className="rounded-xl border border-[#E5E7EB] dark:border-[#2E3035] bg-[#FAFAFB] dark:bg-[#18191A] p-3.5 space-y-3">
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-start gap-2 min-w-0 flex-1">
              <Sparkles className="w-4 h-4 text-[#DE4C3A] shrink-0 mt-0.5" />
              <div className="min-w-0">
                <h3 className="text-xs font-semibold text-[#1F2329] dark:text-[#F3F4F6]">
                  Analisa Cepat dari Suara (AI)
                </h3>
                <p className="text-[11px] text-[#6B7280] dark:text-[#9CA3AF]">
                  Ucapkan keluhan atau pengalamanmu — AI menyalin ucapan, memberi skor{' '}
                  <strong>S, O, D</strong>, dan mengisi pemicunya otomatis.
                </p>
              </div>
            </div>
            {(audioAnalysis || audioClips.length > 0) && !isRecordingAudio && !isAnalyzingAudio && (
              <button
                type="button"
                onClick={clearAudioAnalysis}
                aria-label="Hapus semua audio dan hasil analisa"
                className="p-1 rounded-lg text-[#6B7280] hover:bg-[#EAECEF] dark:hover:bg-[#26282C] cursor-pointer shrink-0"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <input
            ref={audioFileInputRef}
            type="file"
            multiple
            accept="audio/*,.mp3,.wav,.m4a,.mp4,.aac,.ogg,.opus,.webm,.flac,.3gp,.amr"
            onChange={handleAudioFileSelected}
            className="hidden"
          />

          {isRecordingAudio ? (
            <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-xl border border-rose-200 dark:border-rose-800/60 bg-rose-50 dark:bg-rose-950/30 px-3 py-2.5">
              <div className="flex items-center gap-2 text-xs font-semibold text-rose-700 dark:text-rose-300 tabular-nums">
                <span className="w-2.5 h-2.5 rounded-full bg-rose-600 animate-pulse" />
                <span>Merekam… {formatRecordingSeconds(recordingSeconds)}</span>
                <span className="text-[10px] font-normal text-rose-600/80 dark:text-rose-300/75">
                  (maks. 03:00)
                </span>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={cancelAudioRecording}
                  className="px-2.5 py-1.5 rounded-lg border border-rose-200 dark:border-rose-800/60 bg-white dark:bg-[#1E1F22] text-xs font-medium text-[#4B5563] dark:text-[#D1D5DB] cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="button"
                  onClick={stopAndAnalyzeRecording}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#DE4C3A] text-white text-xs font-semibold cursor-pointer hover:bg-[#c84231]"
                >
                  <Square className="w-3 h-3 fill-current" />
                  <span>Selesai Rekam</span>
                </button>
              </div>
            </div>
          ) : isAnalyzingAudio ? (
            <div className="flex items-center gap-2.5 rounded-xl border border-[#E5E7EB] dark:border-[#34363C] bg-white dark:bg-[#1E1F22] px-3 py-2.5 text-xs text-[#374151] dark:text-[#D1D5DB]">
              <Loader2 className="w-4 h-4 text-[#DE4C3A] animate-spin shrink-0" />
              <span>
                AI sedang mendengarkan &amp; menganalisa{' '}
                {audioClips.length > 1 ? `${audioClips.length} audio` : 'keluhanmu'}…
              </span>
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={startAudioRecording}
                disabled={audioClips.length >= MAX_AUDIO_CLIPS}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#DE4C3A] hover:bg-[#c84231] disabled:opacity-50 disabled:cursor-not-allowed text-white text-xs font-semibold cursor-pointer transition-colors"
              >
                <Mic className="w-3.5 h-3.5" />
                <span>{audioClips.length > 0 ? 'Tambah Rekaman' : 'Rekam Suara'}</span>
              </button>
              <button
                type="button"
                onClick={() => audioFileInputRef.current?.click()}
                disabled={audioClips.length >= MAX_AUDIO_CLIPS}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-[#E5E7EB] dark:border-[#34363C] bg-white dark:bg-[#1E1F22] text-[#374151] dark:text-[#D1D5DB] hover:bg-[#F3F4F6] dark:hover:bg-[#26282C] disabled:opacity-50 disabled:cursor-not-allowed text-xs font-medium cursor-pointer transition-colors"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>{audioClips.length > 0 ? 'Tambah Audio' : 'Unggah Audio'}</span>
              </button>
              <span className="text-[10px] text-[#6B7280] dark:text-[#9CA3AF]">
                Maks. {MAX_AUDIO_CLIPS} audio sekaligus
              </span>
            </div>
          )}

          {audioError && (
            <div className="flex items-start gap-2 rounded-lg border border-rose-200 dark:border-rose-900/50 bg-rose-50 dark:bg-rose-950/30 px-3 py-2 text-[11px] text-rose-800 dark:text-rose-200">
              <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
              <span>{audioError}</span>
            </div>
          )}

          {audioAppliedMsg && (
            <div className="flex items-start gap-2 rounded-lg border border-emerald-200 dark:border-emerald-900/50 bg-emerald-50 dark:bg-emerald-950/30 px-3 py-2 text-[11px] text-emerald-800 dark:text-emerald-200">
              <CheckCircle2 className="w-3.5 h-3.5 shrink-0 mt-0.5" />
              <span>{audioAppliedMsg}</span>
            </div>
          )}

          {audioClips.length > 0 && !isRecordingAudio && (
            <div className="space-y-2">
              {audioClips.map((clip, idx) => {
                const sizeMb = (clip.blob.size / (1024 * 1024)).toFixed(2).replace('.', ',');
                return (
                  <div
                    key={clip.id}
                    className="rounded-xl border border-[#E5E7EB] dark:border-[#34363C] bg-white dark:bg-[#1E1F22] p-2.5 space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-medium text-[#1F2329] dark:text-[#F3F4F6] truncate">
                        Audio {idx + 1} · {clip.name}{' '}
                        <span className="text-[#6B7280] dark:text-[#9CA3AF] font-normal tabular-nums">
                          ({sizeMb} MB)
                        </span>
                      </span>
                      {!isAnalyzingAudio && (
                        <button
                          type="button"
                          onClick={() => removeAudioClip(clip.id)}
                          aria-label={`Hapus Audio ${idx + 1}`}
                          className="p-1 rounded-md text-[#6B7280] hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/40 dark:hover:text-rose-300 cursor-pointer shrink-0"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                    <audio controls src={clip.previewUrl} className="w-full h-9" />
                  </div>
                );
              })}

              {!isAnalyzingAudio && !audioAnalysis && (
                <div className="flex items-center justify-between gap-2 pt-0.5">
                  <span className="text-[11px] text-[#6B7280] dark:text-[#9CA3AF] tabular-nums">
                    {audioClips.length} file ·{' '}
                    {(
                      audioClips.reduce((acc, c) => acc + c.blob.size, 0) /
                      (1024 * 1024)
                    )
                      .toFixed(2)
                      .replace('.', ',')}{' '}
                    MB total
                  </span>
                  <button
                    type="button"
                    onClick={() => void analyzeAudioClips(audioClips)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#1F2329] dark:bg-[#DE4C3A] hover:opacity-90 text-white text-xs font-semibold cursor-pointer transition-opacity"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>
                      {audioClips.length > 1
                        ? `Analisa ${audioClips.length} Audio`
                        : 'Analisa Audio'}
                    </span>
                  </button>
                </div>
              )}
            </div>
          )}

          {audioAnalysis && !isRecordingAudio && !isAnalyzingAudio && (() => {
            const aiFmea = calculateFMEAMetrics({
              severity: audioAnalysis.severity,
              occurrence: audioAnalysis.occurrence,
              detection: audioAnalysis.detection,
            });
            const aiApStyle = AP_STYLE[aiFmea.ap];
            return (
              <div className="rounded-xl border border-[#E5E7EB] dark:border-[#34363C] bg-white dark:bg-[#1E1F22] p-3 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold text-[#1F2329] dark:text-[#F3F4F6]">
                    Hasil Analisa AI
                  </span>
                  <span
                    className={`px-2 py-0.5 rounded-md border text-[11px] font-bold tabular-nums ${aiApStyle.badge}`}
                  >
                    RPN {aiFmea.rpn} · AP {aiFmea.ap} ({aiFmea.rpnCategory})
                  </span>
                </div>

                {audioAnalysis.transcript && (
                  <div className="rounded-lg bg-[#F8FAFC] dark:bg-[#18191A] px-2.5 py-2 space-y-0.5">
                    <p className="text-[10px] font-semibold uppercase tracking-wide text-[#6B7280] dark:text-[#9CA3AF]">
                      Transkrip Ucapan
                    </p>
                    <p className="text-xs text-[#374151] dark:text-[#E5E7EB] leading-relaxed">
                      &ldquo;{audioAnalysis.transcript}&rdquo;
                    </p>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <div className="rounded-lg border border-[#EAECEF] dark:border-[#2E3035] p-2 space-y-0.5">
                    <p className="text-[11px] font-bold text-[#1E3A5F] dark:text-sky-300 tabular-nums">
                      S = {audioAnalysis.severity}/10
                    </p>
                    <p className="text-[10px] font-medium text-[#374151] dark:text-[#D1D5DB]">
                      {getSeverityLabelID(audioAnalysis.severity)}
                    </p>
                    {audioAnalysis.severityReason && (
                      <p className="text-[10px] text-[#6B7280] dark:text-[#9CA3AF] leading-snug">
                        {audioAnalysis.severityReason}
                      </p>
                    )}
                  </div>
                  <div className="rounded-lg border border-[#EAECEF] dark:border-[#2E3035] p-2 space-y-0.5">
                    <p className="text-[11px] font-bold text-[#1E3A5F] dark:text-sky-300 tabular-nums">
                      O = {audioAnalysis.occurrence}/10
                    </p>
                    <p className="text-[10px] font-medium text-[#374151] dark:text-[#D1D5DB]">
                      {getOccurrenceLabelID(audioAnalysis.occurrence)}
                    </p>
                    {audioAnalysis.occurrenceReason && (
                      <p className="text-[10px] text-[#6B7280] dark:text-[#9CA3AF] leading-snug">
                        {audioAnalysis.occurrenceReason}
                      </p>
                    )}
                  </div>
                  <div className="rounded-lg border border-[#EAECEF] dark:border-[#2E3035] p-2 space-y-0.5">
                    <p className="text-[11px] font-bold text-[#1E3A5F] dark:text-sky-300 tabular-nums">
                      D = {audioAnalysis.detection}/10
                    </p>
                    <p className="text-[10px] font-medium text-[#374151] dark:text-[#D1D5DB]">
                      {getDetectionLabelID(audioAnalysis.detection)}
                    </p>
                    {audioAnalysis.detectionReason && (
                      <p className="text-[10px] text-[#6B7280] dark:text-[#9CA3AF] leading-snug">
                        {audioAnalysis.detectionReason}
                      </p>
                    )}
                  </div>
                </div>

                {audioAnalysis.summary && (
                  <p className="text-[11px] text-[#374151] dark:text-[#D1D5DB] leading-relaxed">
                    <strong>Analisa:</strong> {audioAnalysis.summary}
                  </p>
                )}

                {(audioAnalysis.failureReasons || audioAnalysis.successReasons) && (
                  <p className="text-[11px] text-[#4B5563] dark:text-[#D1D5DB]">
                    {audioAnalysis.failureReasons ? `Pemicu: ${audioAnalysis.failureReasons}` : ''}
                    {audioAnalysis.failureReasons && audioAnalysis.successReasons ? ' · ' : ''}
                    {audioAnalysis.successReasons ? `Pendukung: ${audioAnalysis.successReasons}` : ''}
                  </p>
                )}

                {audioAnalysis.recommendation && (
                  <p className="text-[11px] text-emerald-800 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/30 rounded-lg px-2.5 py-1.5 leading-relaxed">
                    <strong>Saran:</strong> {audioAnalysis.recommendation}
                  </p>
                )}

                <div className="flex flex-wrap items-center justify-end gap-2 pt-0.5">
                  <button
                    type="button"
                    onClick={applyAudioAnalysisToEvaluation}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#1E3A5F] hover:bg-[#172e4c] dark:bg-sky-500 dark:hover:bg-sky-400 text-white dark:text-[#0F172A] text-xs font-semibold cursor-pointer transition-colors"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>Terapkan ke Penilaian</span>
                  </button>
                </div>
              </div>
            );
          })()}
        </div>

        {/* 3 Direct FMEA Sliders: S, O, D */}
        <div className="space-y-4">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label
                htmlFor="risk-fmea-s-slider"
                className="text-xs font-medium text-[#374151] dark:text-[#D1D5DB]"
              >
                Keparahan / Dampak (S)
              </label>
              <span className="text-xs font-bold text-[#1E3A5F] dark:text-sky-300 tabular-nums">
                {fmeaS} / 10 · {getSeverityLabelID(fmeaS)}
              </span>
            </div>
            <input
              id="risk-fmea-s-slider"
              type="range"
              min={1}
              max={10}
              step={1}
              value={fmeaS}
              onChange={(e) => setFmeaS(Number(e.target.value))}
              className="w-full accent-[#1E3A5F] dark:accent-sky-400 cursor-pointer"
            />
            <div className="flex justify-between text-[10px] text-[#9CA3AF]">
              <span>1 (Tidak terasa)</span>
              <span>5 (Sedang)</span>
              <span>10 (Maksimal)</span>
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label
                htmlFor="risk-fmea-o-slider"
                className="text-xs font-medium text-[#374151] dark:text-[#D1D5DB]"
              >
                Kemungkinan Terjadi (O)
              </label>
              <span className="text-xs font-bold text-[#1E3A5F] dark:text-sky-300 tabular-nums">
                {fmeaO} / 10 · {getOccurrenceLabelID(fmeaO)}
              </span>
            </div>
            <input
              id="risk-fmea-o-slider"
              type="range"
              min={1}
              max={10}
              step={1}
              value={fmeaO}
              onChange={(e) => setFmeaO(Number(e.target.value))}
              className="w-full accent-[#1E3A5F] dark:accent-sky-400 cursor-pointer"
            />
            <div className="flex justify-between text-[10px] text-[#9CA3AF]">
              <span>1 (Hampir tidak pernah)</span>
              <span>5 (Sedang rendah)</span>
              <span>10 (Hampir pasti)</span>
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label
                htmlFor="risk-fmea-d-slider"
                className="text-xs font-medium text-[#374151] dark:text-[#D1D5DB]"
              >
                Kesulitan Deteksi (D)
              </label>
              <span className="text-xs font-bold text-[#1E3A5F] dark:text-sky-300 tabular-nums">
                {fmeaD} / 10 · {getDetectionLabelID(fmeaD)}
              </span>
            </div>
            <input
              id="risk-fmea-d-slider"
              type="range"
              min={1}
              max={10}
              step={1}
              value={fmeaD}
              onChange={(e) => setFmeaD(Number(e.target.value))}
              className="w-full accent-[#1E3A5F] dark:accent-sky-400 cursor-pointer"
            />
            <div className="flex justify-between text-[10px] text-[#9CA3AF]">
              <span>1 (Pasti disadari)</span>
              <span>5 (Sedang)</span>
              <span>10 (Tak terdeteksi)</span>
            </div>
          </div>
        </div>

        {/* Main Result Readout: RPN + AP */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
          <div className={`rounded-xl border p-3.5 space-y-1 ${baseStyle.badge}`}>
            <div className="flex items-center justify-between gap-2">
              <p className="text-[11px] font-medium opacity-85">
                RPN (S × O × D){activeBoostPct > 0 ? ' · Sementara' : ''}
              </p>
              <span className="text-[11px] font-semibold">{fmeaEffective.rpnCategory}</span>
            </div>
            <div className="flex items-baseline gap-1.5 tabular-nums">
              <p className="text-2xl font-bold">{fmeaEffective.rpn}</p>
              <span className="text-xs opacity-75">/ 1.000</span>
            </div>
            <p className="text-[11px] opacity-85 tabular-nums">
              S={fmeaEffective.s} × O={fmeaEffective.o} × D={fmeaEffective.d}
              {activeBoostPct > 0 ? ` · Normal: ${fmeaNormal.rpn} (O=${fmeaNormal.o})` : ''}
            </p>
          </div>

          <div className={`rounded-xl border p-3.5 space-y-1 ${AP_STYLE[fmeaEffective.ap].badge}`}>
            <div className="flex items-center justify-between gap-2">
              <p className="text-[11px] font-medium opacity-85">Prioritas Tindakan (AP)</p>
              <span className="text-xs font-bold">{fmeaEffective.apLabel}</span>
            </div>
            <p className="text-xs leading-relaxed opacity-95">{fmeaEffective.apReason}</p>
          </div>
        </div>
      </section>

      {/* 2b. Rumus Kebiasaan & Kaitan Psikologi Perilaku */}
      <section className="rounded-2xl border border-[#E5E7EB] dark:border-[#2E3035] bg-white dark:bg-[#1E1F22] p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-2.5">
          <div className="flex items-start gap-2">
            <Brain className="w-4 h-4 text-[#1E3A5F] dark:text-sky-300 shrink-0 mt-0.5" />
            <div>
              <h2 className="text-sm font-semibold text-[#1F2329] dark:text-[#F3F4F6]">
                Rumus Kebiasaan &amp; Psikologi Perilaku
              </h2>
              <p className="text-xs text-[#6B7280] dark:text-[#9CA3AF]">
                Gabungkan <strong>Fogg (B = M × A × P)</strong> &amp;{' '}
                <strong>Otomatisasi Lally</strong> dengan skor <strong>S, O, D</strong> saat ini
                untuk membaca pola psikologisnya.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => openFormulaModal('habit')}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-[#E5E7EB] dark:border-[#34363C] bg-[#F8FAFC] dark:bg-[#23252A] text-[11px] font-medium text-[#1E3A5F] dark:text-sky-300 hover:bg-[#EEF2F7] dark:hover:bg-[#2A2D34] cursor-pointer"
            >
              <BookOpen className="w-3.5 h-3.5" />
              <span>Menu Rumus</span>
            </button>

            <div className="inline-flex rounded-xl border border-[#E5E7EB] dark:border-[#2E3035] bg-[#F5F6F8] dark:bg-[#18191A] p-0.5 text-[11px] font-semibold">
              <button
                type="button"
                onClick={() => setBehaviorLens('prevent')}
                className={`px-2.5 py-1 rounded-lg transition-colors cursor-pointer ${
                  behaviorLens === 'prevent'
                    ? 'bg-white dark:bg-[#2A2C31] text-[#1F2329] dark:text-[#F3F4F6] shadow-xs'
                    : 'text-[#6B7280] dark:text-[#9CA3AF] hover:text-[#1F2329] dark:hover:text-[#F3F4F6]'
                }`}
              >
                Cegah Risiko
              </button>
              <button
                type="button"
                onClick={() => setBehaviorLens('build')}
                className={`px-2.5 py-1 rounded-lg transition-colors cursor-pointer ${
                  behaviorLens === 'build'
                    ? 'bg-white dark:bg-[#2A2C31] text-[#1F2329] dark:text-[#F3F4F6] shadow-xs'
                    : 'text-[#6B7280] dark:text-[#9CA3AF] hover:text-[#1F2329] dark:hover:text-[#F3F4F6]'
                }`}
              >
                Bangun Kebiasaan
              </button>
            </div>
          </div>
        </div>

        {/* Interactive sliders: M, A, P + days (t) */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs gap-2">
              <label htmlFor="fogg-m" className="font-medium text-[#1F2329] dark:text-[#F3F4F6]">
                Motivasi / Dorongan (M)
              </label>
              <span className="font-bold text-[#1E3A5F] dark:text-sky-300 tabular-nums">
                {foggM} / 10
              </span>
            </div>
            <input
              id="fogg-m"
              type="range"
              min={1}
              max={10}
              value={foggM}
              onChange={(e) => setFoggM(Number(e.target.value))}
              className="w-full accent-[#1E3A5F] dark:accent-sky-400 cursor-pointer"
            />
            <div className="flex justify-between text-[10px] text-[#6B7280] dark:text-[#9CA3AF]">
              <span>Lemah</span>
              <span>Sedang</span>
              <span>Sangat kuat</span>
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs gap-2">
              <label htmlFor="fogg-a" className="font-medium text-[#1F2329] dark:text-[#F3F4F6]">
                Kemudahan Dilakukan (A)
              </label>
              <span className="font-bold text-[#1E3A5F] dark:text-sky-300 tabular-nums">
                {foggA} / 10
              </span>
            </div>
            <input
              id="fogg-a"
              type="range"
              min={1}
              max={10}
              value={foggA}
              onChange={(e) => setFoggA(Number(e.target.value))}
              className="w-full accent-[#1E3A5F] dark:accent-sky-400 cursor-pointer"
            />
            <div className="flex justify-between text-[10px] text-[#6B7280] dark:text-[#9CA3AF]">
              <span>Sulit / berat</span>
              <span>Biasa</span>
              <span>Sangat mudah</span>
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs gap-2">
              <label htmlFor="fogg-p" className="font-medium text-[#1F2329] dark:text-[#F3F4F6]">
                Kekuatan Pemicu (P)
              </label>
              <span className="font-bold text-[#1E3A5F] dark:text-sky-300 tabular-nums">
                {foggP} / 10
              </span>
            </div>
            <input
              id="fogg-p"
              type="range"
              min={1}
              max={10}
              value={foggP}
              onChange={(e) => setFoggP(Number(e.target.value))}
              className="w-full accent-[#1E3A5F] dark:accent-sky-400 cursor-pointer"
            />
            <div className="flex justify-between text-[10px] text-[#6B7280] dark:text-[#9CA3AF]">
              <span>Jarang muncul</span>
              <span>Sesekali</span>
              <span>Sangat jelas</span>
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs gap-2">
              <label htmlFor="lally-days" className="font-medium text-[#1F2329] dark:text-[#F3F4F6]">
                Hari Berjalan (t)
              </label>
              <span className="font-bold text-[#1E3A5F] dark:text-sky-300 tabular-nums">
                {habitDays} hari
              </span>
            </div>
            <input
              id="lally-days"
              type="range"
              min={0}
              max={90}
              value={habitDays}
              onChange={(e) => setHabitDays(Number(e.target.value))}
              className="w-full accent-[#1E3A5F] dark:accent-sky-400 cursor-pointer"
            />
            <div className="flex justify-between text-[10px] text-[#6B7280] dark:text-[#9CA3AF]">
              <span>0 (Baru)</span>
              <span>22 hari</span>
              <span>66+ (Otomatis)</span>
            </div>
          </div>
        </div>

        {/* Computed formula readouts */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="rounded-xl border border-[#E5E7EB] dark:border-[#2E3035] bg-[#FAFAFB] dark:bg-[#18191A] p-3.5 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <p className="text-[11px] font-medium text-[#6B7280] dark:text-[#9CA3AF]">
                Skor Perilaku Fogg (B = M×A×P)
              </p>
              <span
                className={`text-[11px] font-bold ${
                  foggResult.level === 'Kuat'
                    ? behaviorLens === 'prevent'
                      ? 'text-amber-700 dark:text-amber-300'
                      : 'text-emerald-700 dark:text-emerald-300'
                    : foggResult.level === 'Sedang'
                      ? 'text-sky-700 dark:text-sky-300'
                      : 'text-[#4B5563] dark:text-[#D1D5DB]'
                }`}
              >
                {foggResult.level}
              </span>
            </div>
            <div className="flex items-baseline gap-1.5 tabular-nums">
              <p className="text-2xl font-bold text-[#1F2329] dark:text-[#F3F4F6]">
                {foggResult.score}
              </p>
              <span className="text-xs text-[#6B7280] dark:text-[#9CA3AF]">/ 100</span>
            </div>
            <div className="h-1.5 rounded-full bg-[#E5E7EB] dark:bg-[#2E3035] overflow-hidden">
              <div
                className={`h-full rounded-full transition-all duration-300 ${
                  foggResult.level === 'Kuat'
                    ? behaviorLens === 'prevent'
                      ? 'bg-amber-500'
                      : 'bg-emerald-500'
                    : foggResult.level === 'Sedang'
                      ? 'bg-sky-500'
                      : 'bg-[#6B7280]'
                }`}
                style={{ width: `${Math.min(100, Math.max(2, foggResult.score))}%` }}
              />
            </div>
            <p className="text-[11px] text-[#6B7280] dark:text-[#9CA3AF] tabular-nums">
              ({foggResult.m}×{foggResult.a}×{foggResult.p})÷10 · {foggResult.bottleneckLabel}
            </p>
          </div>

          <div className="rounded-xl border border-[#E5E7EB] dark:border-[#2E3035] bg-[#FAFAFB] dark:bg-[#18191A] p-3.5 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <p className="text-[11px] font-medium text-[#6B7280] dark:text-[#9CA3AF]">
                Otomatisasi Lally (A(t))
              </p>
              <span className="text-[11px] font-bold text-[#1E3A5F] dark:text-sky-300">
                {automaticityResult.stageLabel}
              </span>
            </div>
            <div className="flex items-baseline gap-1.5 tabular-nums">
              <p className="text-2xl font-bold text-[#1F2329] dark:text-[#F3F4F6]">
                {automaticityResult.percent.toFixed(1).replace('.', ',')}%
              </p>
              <span className="text-xs text-[#6B7280] dark:text-[#9CA3AF]">di hari ke-{habitDays}</span>
            </div>
            <div className="h-1.5 rounded-full bg-[#E5E7EB] dark:bg-[#2E3035] overflow-hidden">
              <div
                className="h-full rounded-full bg-[#1E3A5F] dark:bg-sky-400 transition-all duration-300"
                style={{ width: `${Math.min(100, Math.max(2, automaticityResult.percent))}%` }}
              />
            </div>
            <p className="text-[11px] text-[#6B7280] dark:text-[#9CA3AF] tabular-nums">
              {automaticityResult.daysTo95 > 0
                ? `Kurang ~${automaticityResult.daysTo95} hari menuju ~95% otomatis (hari ke-66)`
                : 'Pola sudah masuk tahap otomatis penuh (~95%+)'}
            </p>
          </div>
        </div>

        {/* Dynamic Psychology Insights */}
        <div className="space-y-2.5 pt-1">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-xs font-semibold text-[#1F2329] dark:text-[#F3F4F6]">
              Kaitan Psikologi Perilaku yang Relevan
            </h3>
            <span className="text-[10px] text-[#6B7280] dark:text-[#9CA3AF]">
              Edukasi perilaku · bukan diagnosis medis
            </span>
          </div>

          <div className="grid grid-cols-1 gap-2.5">
            {psychInsights.map((item) => {
              const toneCls =
                item.tone === 'rose'
                  ? 'border-rose-200 dark:border-rose-800/60 bg-rose-50/70 dark:bg-rose-950/20'
                  : item.tone === 'amber'
                    ? 'border-amber-200 dark:border-amber-800/60 bg-amber-50/70 dark:bg-amber-950/20'
                    : item.tone === 'indigo'
                      ? 'border-indigo-200 dark:border-indigo-800/60 bg-indigo-50/70 dark:bg-indigo-950/20'
                      : item.tone === 'emerald'
                        ? 'border-emerald-200 dark:border-emerald-800/60 bg-emerald-50/70 dark:bg-emerald-950/20'
                        : 'border-sky-200 dark:border-sky-800/60 bg-sky-50/70 dark:bg-sky-950/20';

              const tagCls =
                item.tone === 'rose'
                  ? 'text-rose-700 dark:text-rose-300'
                  : item.tone === 'amber'
                    ? 'text-amber-800 dark:text-amber-300'
                    : item.tone === 'indigo'
                      ? 'text-indigo-700 dark:text-indigo-300'
                      : item.tone === 'emerald'
                        ? 'text-emerald-700 dark:text-emerald-300'
                        : 'text-sky-700 dark:text-sky-300';

              return (
                <div key={item.id} className={`rounded-xl border p-3.5 space-y-1.5 ${toneCls}`}>
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <p className="text-xs font-bold text-[#1F2329] dark:text-[#F3F4F6]">
                      {item.title}
                    </p>
                    <span className={`text-[10px] font-semibold tabular-nums ${tagCls}`}>
                      {item.tag}
                    </span>
                  </div>
                  <p className={`text-[10px] font-medium ${tagCls}`}>{item.principle}</p>
                  <p className="text-xs leading-relaxed text-[#374151] dark:text-[#D1D5DB]">
                    {item.why}
                  </p>
                  <p className="text-[11px] leading-relaxed text-[#1F2329] dark:text-[#F3F4F6] pt-0.5">
                    <strong>Langkah praktis:</strong> {item.action}
                  </p>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* 3. Temporary Vulnerability Boost (Situasi Khusus) */}
      {(onActivateTempRiskBoost || onAddTempRiskEvent) && (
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
                  Catat kenaikan kemungkinan (O) selama beberapa menit/jam (mis. keluar rumah),
                  lalu gabungkan ke skor final hari ini.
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
                  style={{
                    width: `${Math.max(0, Math.min(100, 100 - boostStatus.elapsedPercent))}%`,
                  }}
                />
              </div>
              <p className="text-[11px] text-amber-800/85 dark:text-amber-300/85 tabular-nums">
                O naik sementara dari {fmeaO} → <strong>{effectiveO}</strong> (RPN{' '}
                <strong>{fmeaEffective.rpn}</strong>, AP {fmeaEffective.ap}). Otomatis kembali
                normal saat waktu habis.
              </p>
            </div>
          ) : (
            <div className="space-y-3.5">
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
                    placeholder="Mis. Berkendara sore hari"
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
                    Pratinjau: O {fmeaO} →{' '}
                    <strong>{formatDecimalID(previewBoostORaw, 1)}</strong> · RPN{' '}
                    <strong>{previewBoostFmea.rpn}</strong> (AP {previewBoostFmea.ap})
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
                <div className="flex flex-wrap items-center gap-2">
                  {onAddTempRiskEvent && (
                    <button
                      type="button"
                      onClick={handleSaveTempEventOnly}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-amber-400/80 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/35 text-amber-800 dark:text-amber-200 text-xs font-semibold hover:bg-amber-100/80 dark:hover:bg-amber-900/40 transition-colors cursor-pointer"
                    >
                      <BookmarkPlus className="w-3.5 h-3.5" />
                      <span>Simpan Saja</span>
                    </button>
                  )}
                  {onActivateTempRiskBoost && (
                    <button
                      type="button"
                      onClick={handleActivateBoost}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-amber-600 text-white text-xs font-semibold hover:bg-amber-700 transition-colors cursor-pointer"
                    >
                      <Clock className="w-3.5 h-3.5" />
                      <span>
                        Aktifkan &amp; Simpan (+{boostIncreasePct}% ·{' '}
                        {formatBoostDurationID(resolvedBoostDurationMin)})
                      </span>
                    </button>
                  )}
                </div>
              </div>
            </div>
          )}

          {justSavedEventMsg && (
            <p className="text-[11px] font-medium text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/60 rounded-xl px-3 py-2">
              {justSavedEventMsg}
            </p>
          )}

          {todayTempEvents.length > 0 && (
            <div className="pt-3.5 border-t border-[#EAECEF] dark:border-[#2E3035] space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-xs font-semibold text-[#1F2329] dark:text-[#F3F4F6]">
                  Kejadian Sementara Tersimpan Hari Ini ({todayTempEvents.length})
                </h3>
                {(onDeleteTempRiskEvent || onClearTempRiskEventsForDate) && (
                  <button
                    type="button"
                    onClick={() => {
                      if (onDeleteTempRiskEvent) {
                        todayTempEvents.forEach((evt) => onDeleteTempRiskEvent(evt.id));
                      } else if (onClearTempRiskEventsForDate) {
                        onClearTempRiskEventsForDate(todayKey);
                      }
                    }}
                    className="inline-flex items-center gap-1 text-[11px] font-medium text-[#6B7280] dark:text-[#9CA3AF] hover:text-[#C93F2E] dark:hover:text-[#FCA5A5] cursor-pointer"
                  >
                    <Trash2 className="w-3 h-3" />
                    <span>Hapus ({todayTempEvents.length})</span>
                  </button>
                )}
              </div>

              <div className="space-y-1.5">
                {combinedFmea.eventBreakdowns.map((item) => (
                  <div
                    key={item.event.id}
                    className="flex items-center justify-between gap-2 rounded-xl border border-[#EAECEF] dark:border-[#2E3035] bg-[#FAFAFB] dark:bg-[#18191A] px-3 py-2"
                  >
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs">
                        <span className="font-semibold text-[#1F2329] dark:text-[#F3F4F6] truncate">
                          {item.event.label}
                        </span>
                        <span className="text-[11px] font-semibold text-amber-700 dark:text-amber-300 tabular-nums">
                          +{item.event.increasePct}%
                        </span>
                        <span className="text-[11px] text-[#6B7280] dark:text-[#9CA3AF] tabular-nums">
                          · {formatBoostDurationID(item.event.durationMinutes)}
                        </span>
                      </div>
                      <p className="text-[11px] text-[#6B7280] dark:text-[#9CA3AF] tabular-nums">
                        Saat kejadian: O = {item.eventO} · RPN {item.eventFmea.rpn} (AP{' '}
                        {item.eventFmea.ap})
                        {item.event.sourceName ? ` · ${item.event.sourceName}` : ''}
                      </p>
                    </div>
                    {onDeleteTempRiskEvent && (
                      <button
                        type="button"
                        onClick={() => onDeleteTempRiskEvent(item.event.id)}
                        aria-label={`Hapus kejadian ${item.event.label}`}
                        className="p-1.5 rounded-lg text-[#6B7280] hover:text-[#C93F2E] hover:bg-[#FFF3F1] dark:hover:bg-[#2F1D1B] shrink-0 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                ))}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[11px] text-[#6B7280] dark:text-[#9CA3AF]">
                  Bobot waktu perbandingan
                </span>
                <div className="flex items-center gap-1">
                  {(
                    [
                      { min: 60, label: '1 jam' },
                      { min: 720, label: '12 jam' },
                      { min: 1440, label: '24 jam' },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.min}
                      type="button"
                      onClick={() => setTempWindowMin(opt.min)}
                      className={`px-2.5 py-1 rounded-lg border text-[11px] font-medium cursor-pointer transition-colors ${
                        tempWindowMin === opt.min
                          ? 'border-[#1E3A5F] bg-[#F0F4FF] dark:bg-sky-950/40 text-[#1E3A5F] dark:text-sky-200 dark:border-sky-600'
                          : 'border-[#E5E7EB] dark:border-[#34363C] bg-[#FAFAFB] dark:bg-[#18191A] text-[#4B5563] dark:text-[#D1D5DB]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="rounded-xl border border-amber-300/80 dark:border-amber-800/70 bg-amber-50/75 dark:bg-amber-950/25 p-3.5 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-[#1F2329] dark:text-[#F3F4F6]">
                    Skor Final Gabungan Hari Ini
                  </span>
                  <span className="text-[11px] text-amber-800 dark:text-amber-300 tabular-nums">
                    Total {formatBoostDurationID(combinedFmea.totalEventMinutes)} dari {windowLabel}
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <div className="rounded-xl bg-white dark:bg-[#1E1F22] border border-[#EAECEF] dark:border-[#2E3035] p-2.5 space-y-0.5">
                    <span className="block text-[10px] font-medium text-[#6B7280] dark:text-[#9CA3AF]">
                      Normal (tanpa kejadian)
                    </span>
                    <span className="block text-base font-bold text-[#1F2329] dark:text-[#F3F4F6] tabular-nums">
                      RPN {combinedFmea.fmeaNormal.rpn} · AP {combinedFmea.fmeaNormal.ap}
                    </span>
                    <span className="block text-[11px] text-[#6B7280] dark:text-[#9CA3AF] tabular-nums">
                      S={fmeaS} · O={combinedFmea.oNormal} · D={fmeaD}
                    </span>
                  </div>

                  <div className="rounded-xl bg-white dark:bg-[#1E1F22] border border-amber-400/80 dark:border-amber-700/80 p-2.5 space-y-0.5">
                    <span className="block text-[10px] font-medium text-amber-800 dark:text-amber-300">
                      Skor Final (tergabung)
                    </span>
                    <div className="flex flex-wrap items-baseline gap-1.5">
                      <span className="text-base font-bold text-[#1F2329] dark:text-[#F3F4F6] tabular-nums">
                        RPN {combinedFmea.fmeaFinal.rpn} · AP {combinedFmea.fmeaFinal.ap}
                      </span>
                      {combinedFmea.rpnDelta > 0 && (
                        <span className="text-[10px] font-semibold text-amber-700 dark:text-amber-300 tabular-nums">
                          (+{combinedFmea.rpnDelta})
                        </span>
                      )}
                    </div>
                    <span className="block text-[11px] text-[#6B7280] dark:text-[#9CA3AF] tabular-nums">
                      S={fmeaS} · O={formatDecimalID(combinedFmea.oFinalRaw, 2)} (
                      {combinedFmea.oFinalRounded}) · D={fmeaD}
                    </span>
                  </div>
                </div>

                <p className="text-[11px] leading-relaxed text-[#374151] dark:text-[#D1D5DB]">
                  <strong>Kesimpulan hari ini:</strong> Tercatat {todayTempEvents.length} kejadian
                  sementara dengan total {formatBoostDurationID(combinedFmea.totalEventMinutes)}{' '}
                  dibanding jendela waktu {windowLabel}. Kemungkinan rata-rata tertimbang menjadi{' '}
                  <strong>O = {formatDecimalID(combinedFmea.oFinalRaw, 2)}</strong> sehingga hasil
                  final menjadi <strong>RPN {combinedFmea.fmeaFinal.rpn}</strong> (
                  {combinedFmea.fmeaFinal.rpnCategory}) dan{' '}
                  <strong>AP {combinedFmea.fmeaFinal.apLabel}</strong>
                  {combinedFmea.rpnDelta > 0
                    ? `, naik +${combinedFmea.rpnDelta} RPN dari normal ${combinedFmea.fmeaNormal.rpn}.`
                    : `, tetap sama dengan nilai normal RPN ${combinedFmea.fmeaNormal.rpn}.`}{' '}
                  {combinedFmea.rpnDelta === 0 &&
                    tempWindowMin === 1440 &&
                    combinedFmea.totalEventMinutes <= 15 &&
                    'Dampaknya sangat kecil karena durasinya hanya sebentar dalam 24 jam — pilih 1 jam jika ingin membandingkannya dalam rentang waktu lebih pendek.'}
                </p>
              </div>
            </div>
          )}
        </section>
      )}

      {/* 4. Mitigation Simulation: Turunkan RPN */}
      <section className="rounded-2xl border border-[#E5E7EB] dark:border-[#2E3035] bg-white dark:bg-[#1E1F22] p-4 sm:p-5 space-y-4">
        <div className="flex items-center gap-2">
          <SlidersHorizontal className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
          <div>
            <h2 className="text-sm font-semibold text-[#1F2329] dark:text-[#F3F4F6]">
              Simulasi &ldquo;Turunkan Risiko&rdquo;
            </h2>
            <p className="text-xs text-[#6B7280] dark:text-[#9CA3AF]">
              Lihat penurunan RPN &amp; AP jika kemungkinan pemicu dikurangi atau deteksi diperkuat.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <label
                htmlFor="risk-sim-o-slider"
                className="font-medium text-[#374151] dark:text-[#D1D5DB]"
              >
                Pengurangan kemungkinan (O)
              </label>
              <span className="font-semibold text-emerald-700 dark:text-emerald-300 tabular-nums">
                -{oReductionPct}%
              </span>
            </div>
            <input
              id="risk-sim-o-slider"
              type="range"
              min={0}
              max={90}
              step={5}
              value={oReductionPct}
              onChange={(e) => setOReductionPct(Number(e.target.value))}
              className="w-full accent-emerald-600 cursor-pointer"
            />
            <p className="text-[11px] text-[#6B7280] dark:text-[#9CA3AF] tabular-nums">
              O: {simResult.baseFmea.o} → <strong>{simResult.newFmea.o}</strong>
            </p>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <label
                htmlFor="risk-sim-d-slider"
                className="font-medium text-[#374151] dark:text-[#D1D5DB]"
              >
                Perbaikan deteksi / pengingat (D)
              </label>
              <span className="font-semibold text-emerald-700 dark:text-emerald-300 tabular-nums">
                -{dReductionPct}%
              </span>
            </div>
            <input
              id="risk-sim-d-slider"
              type="range"
              min={0}
              max={90}
              step={5}
              value={dReductionPct}
              onChange={(e) => setDReductionPct(Number(e.target.value))}
              className="w-full accent-emerald-600 cursor-pointer"
            />
            <p className="text-[11px] text-[#6B7280] dark:text-[#9CA3AF] tabular-nums">
              D: {simResult.baseFmea.d} → <strong>{simResult.newFmea.d}</strong>
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,0.75fr)] gap-4 pt-1 items-center">
          <div className="overflow-x-auto rounded-xl border border-[#E5E7EB] dark:border-[#2E3035]">
            <table className="w-full text-xs text-left">
              <thead className="bg-[#FAFAFB] dark:bg-[#18191A] text-[#6B7280] dark:text-[#9CA3AF]">
                <tr>
                  <th className="px-3 py-2 font-medium">Faktor</th>
                  <th className="px-3 py-2 font-medium text-right">Sebelum</th>
                  <th className="px-3 py-2 font-medium text-right">Sesudah</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F0F1F4] dark:divide-[#2A2C31] tabular-nums">
                <tr>
                  <td className="px-3 py-2 text-[#4B5563] dark:text-[#D1D5DB]">Kemungkinan (O)</td>
                  <td className="px-3 py-2 text-right font-medium">{simResult.baseFmea.o}</td>
                  <td className="px-3 py-2 text-right font-semibold text-emerald-700 dark:text-emerald-300">
                    {simResult.newFmea.o}
                  </td>
                </tr>
                <tr>
                  <td className="px-3 py-2 text-[#4B5563] dark:text-[#D1D5DB]">Deteksi (D)</td>
                  <td className="px-3 py-2 text-right font-medium">{simResult.baseFmea.d}</td>
                  <td className="px-3 py-2 text-right font-semibold text-emerald-700 dark:text-emerald-300">
                    {simResult.newFmea.d}
                  </td>
                </tr>
                <tr>
                  <td className="px-3 py-2 text-[#1F2329] dark:text-[#F3F4F6] font-semibold">
                    RPN (S×O×D)
                  </td>
                  <td className={`px-3 py-2 text-right font-bold ${baseStyle.text}`}>
                    {simResult.baseFmea.rpn} (AP {simResult.baseFmea.ap})
                  </td>
                  <td className={`px-3 py-2 text-right font-bold ${simStyle.text}`}>
                    {simResult.newFmea.rpn} (AP {simResult.newFmea.ap})
                  </td>
                </tr>
              </tbody>
            </table>
          </div>

          <div className="rounded-xl border border-[#E5E7EB] dark:border-[#2E3035] bg-[#FAFAFB] dark:bg-[#18191A] p-4 space-y-3">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-[#1F2329] dark:text-[#F3F4F6]">
                Perbandingan RPN
              </span>
              {simResult.rpnDelta < 0 && (
                <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300 tabular-nums">
                  <TrendingDown className="w-3.5 h-3.5" />
                  <span>-{simResult.rpnReductionPct}%</span>
                </span>
              )}
            </div>

            <div className="space-y-2.5">
              <div className="space-y-1">
                <div className="flex justify-between text-[11px] tabular-nums">
                  <span className="text-[#6B7280] dark:text-[#9CA3AF]">Sebelum</span>
                  <span className="font-semibold text-[#1F2329] dark:text-[#F3F4F6]">
                    {simResult.baseFmea.rpn} / 1.000
                  </span>
                </div>
                <div className="h-3 rounded-full bg-[#E5E7EB] dark:bg-[#2A2C31] overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all duration-300 ${baseStyle.bar}`}
                    style={{
                      width: `${Math.max(2, Math.min(100, (simResult.baseFmea.rpn / 1000) * 100))}%`,
                    }}
                  />
                </div>
              </div>

              <div className="space-y-1">
                <div className="flex justify-between text-[11px] tabular-nums">
                  <span className="text-[#6B7280] dark:text-[#9CA3AF]">Sesudah simulasi</span>
                  <span className="font-semibold text-emerald-700 dark:text-emerald-300">
                    {simResult.newFmea.rpn} / 1.000
                  </span>
                </div>
                <div className="h-3 rounded-full bg-[#E5E7EB] dark:bg-[#2A2C31] overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all duration-300 ${simStyle.bar}`}
                    style={{
                      width: `${Math.max(2, Math.min(100, (simResult.newFmea.rpn / 1000) * 100))}%`,
                    }}
                  />
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 5. Save Evaluation Snapshot */}
      <section className="rounded-2xl border border-[#E5E7EB] dark:border-[#2E3035] bg-white dark:bg-[#1E1F22] p-4 sm:p-5 space-y-3">
        <div>
          <h2 className="text-sm font-semibold text-[#1F2329] dark:text-[#F3F4F6]">
            Simpan Snapshot Evaluasi
          </h2>
          <p className="text-xs text-[#6B7280] dark:text-[#9CA3AF] mt-0.5">
            Disimpan khusus untuk{' '}
            <strong className="text-[#1F2329] dark:text-[#F3F4F6]">
              {sourceMode === 'goal' ? 'Tujuan' : 'Kebiasaan'}: {activeSourceName}
            </strong>{' '}
            — tidak digabung dengan tujuan atau kebiasaan lain.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          <input
            type="text"
            value={snapshotLabel}
            onChange={(e) => setSnapshotLabel(e.target.value)}
            placeholder="Label opsional (mis. Evaluasi Hari 2)"
            className="px-3 py-2.5 rounded-xl border border-[#E5E7EB] dark:border-[#34363C] bg-[#FAFAFB] dark:bg-[#18191A] text-xs text-[#1F2329] dark:text-[#F3F4F6] placeholder:text-[#9CA3AF] focus:outline-none focus:border-[#DE4C3A]"
          />
          <input
            type="text"
            value={failureReason}
            onChange={(e) => setFailureReason(e.target.value)}
            placeholder="Alasan / pemicu terganggu (pisahkan koma)"
            className="px-3 py-2.5 rounded-xl border border-[#E5E7EB] dark:border-[#34363C] bg-[#FAFAFB] dark:bg-[#18191A] text-xs text-[#1F2329] dark:text-[#F3F4F6] placeholder:text-[#9CA3AF] focus:outline-none focus:border-[#DE4C3A]"
          />
          <input
            type="text"
            value={successReason}
            onChange={(e) => setSuccessReason(e.target.value)}
            placeholder="Faktor pendukung berhasil (pisahkan koma)"
            className="px-3 py-2.5 rounded-xl border border-[#E5E7EB] dark:border-[#34363C] bg-[#FAFAFB] dark:bg-[#18191A] text-xs text-[#1F2329] dark:text-[#F3F4F6] placeholder:text-[#9CA3AF] focus:outline-none focus:border-[#DE4C3A]"
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <span className="text-[11px] text-[#6B7280] dark:text-[#9CA3AF] tabular-nums">
            {todayTempEvents.length > 0 ? (
              <>
                Akan disimpan: {activeSourceName} · S={fmeaS}, O={combinedFmea.oFinalRounded}, D=
                {fmeaD} · RPN final = <strong>{combinedFmea.fmeaFinal.rpn}</strong> (AP{' '}
                {combinedFmea.fmeaFinal.ap}) · +{todayTempEvents.length} kejadian (
                {formatBoostDurationID(combinedFmea.totalEventMinutes)})
              </>
            ) : (
              <>
                Akan disimpan: {activeSourceName} · S={fmeaEffective.s}, O={fmeaEffective.o}, D=
                {fmeaEffective.d} · RPN = <strong>{fmeaEffective.rpn}</strong> (AP{' '}
                {fmeaEffective.ap})
              </>
            )}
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

      {/* 6. Saved Evaluation Logs + Trend & Insights (separated per Tujuan / Kebiasaan) */}
      <section className="rounded-2xl border border-[#E5E7EB] dark:border-[#2E3035] bg-white dark:bg-[#1E1F22] p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="min-w-0">
            <h2 className="text-sm font-semibold text-[#1F2329] dark:text-[#F3F4F6]">
              Riwayat Evaluasi Risiko ({visibleLogs.length})
            </h2>
            <p className="text-xs text-[#6B7280] dark:text-[#9CA3AF] mt-0.5">
              {logScope === 'selected' ? (
                <>
                  Khusus untuk{' '}
                  <strong className="text-[#1F2329] dark:text-[#F3F4F6]">
                    {sourceMode === 'goal' ? 'Tujuan' : 'Kebiasaan'}: {activeSourceName}
                  </strong>
                  . Ketuk ikon pensil untuk mengubah nilai S, O, atau D.
                </>
              ) : (
                <>
                  Dikelompokkan terpisah per tujuan &amp; kebiasaan ({logGroups.length} kelompok)
                  agar catatan dan grafik tidak tergabung.
                </>
              )}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-lg border border-[#E5E7EB] dark:border-[#34363C] bg-[#FAFAFB] dark:bg-[#18191A] p-0.5">
              <button
                type="button"
                onClick={() => {
                  setLogScope('selected');
                  setConfirmClearAll(false);
                }}
                className={`px-2.5 py-1 rounded-md text-[11px] font-medium cursor-pointer ${
                  logScope === 'selected'
                    ? 'bg-white dark:bg-[#26282C] text-[#1F2329] dark:text-[#F3F4F6] shadow-2xs'
                    : 'text-[#6B7280] dark:text-[#9CA3AF]'
                }`}
              >
                Terpilih
              </button>
              <button
                type="button"
                onClick={() => {
                  setLogScope('all');
                  setConfirmClearAll(false);
                }}
                className={`px-2.5 py-1 rounded-md text-[11px] font-medium cursor-pointer ${
                  logScope === 'all'
                    ? 'bg-white dark:bg-[#26282C] text-[#1F2329] dark:text-[#F3F4F6] shadow-2xs'
                    : 'text-[#6B7280] dark:text-[#9CA3AF]'
                }`}
              >
                Semua ({riskLogs.length})
              </button>
            </div>

            {visibleLogs.length > 0 && (
              <>
                <button
                  type="button"
                  onClick={handleExportCSV}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#E5E7EB] dark:border-[#34363C] text-[11px] font-medium text-[#374151] dark:text-[#D1D5DB] hover:bg-[#F5F6F8] dark:hover:bg-[#26282C] cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Ekspor CSV</span>
                </button>
                {confirmClearAll ? (
                  <div className="inline-flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => {
                        if (logScope === 'selected') {
                          if (onDeleteLogsByIds) {
                            onDeleteLogsByIds(
                              visibleLogs.map((l) => l.id),
                              activeSourceName
                            );
                          } else {
                            visibleLogs.forEach((l) => onDeleteLog(l.id));
                          }
                        } else {
                          onClearAllLogs();
                        }
                        setConfirmClearAll(false);
                      }}
                      className="px-2.5 py-1.5 rounded-lg bg-[#DE4C3A] text-white text-[11px] font-semibold cursor-pointer"
                    >
                      {logScope === 'selected' ? 'Ya, Hapus Pilihan' : 'Ya, Hapus Semua'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmClearAll(false)}
                      className="px-2 py-1.5 rounded-lg border border-[#E5E7EB] dark:border-[#34363C] text-[11px] cursor-pointer"
                    >
                      Batal
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmClearAll(true)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#E5E7EB] dark:border-[#34363C] text-[11px] font-medium text-[#6B7280] hover:text-[#C93F2E] hover:border-[#DE4C3A]/40 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>{logScope === 'selected' ? 'Hapus Pilihan' : 'Hapus Semua'}</span>
                  </button>
                )}
              </>
            )}
          </div>
        </div>

        {visibleLogs.length === 0 ? (
          <div className="py-6 text-center space-y-2">
            <p className="text-xs text-[#6B7280] dark:text-[#9CA3AF]">
              {logScope === 'selected' ? (
                <>
                  Belum ada catatan evaluasi untuk{' '}
                  <strong className="text-[#1F2329] dark:text-[#F3F4F6]">{activeSourceName}</strong>.
                  Catatan dari tujuan atau kebiasaan lain tidak digabung di sini.
                </>
              ) : (
                <>
                  Belum ada snapshot evaluasi tersimpan. Tekan <strong>Simpan Snapshot</strong> di
                  atas untuk mulai melacak tren RPN &amp; AP Anda.
                </>
              )}
            </p>
            {logScope === 'selected' && riskLogs.length > 0 && (
              <button
                type="button"
                onClick={() => setLogScope('all')}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-[#E5E7EB] dark:border-[#34363C] text-[11px] font-medium text-[#1E3A5F] dark:text-sky-300 hover:bg-[#F5F6F8] dark:hover:bg-[#26282C] cursor-pointer"
              >
                Lihat {riskLogs.length} catatan di tujuan/kebiasaan lain (terpisah)
              </button>
            )}
          </div>
        ) : (
          <div className="space-y-4">
            {displayGroups.map((group) => (
              <div
                key={group.key}
                className={
                  logScope === 'all'
                    ? 'rounded-2xl border border-[#E5E7EB] dark:border-[#2E3035] bg-[#FAFAFB]/60 dark:bg-[#18191A]/60 p-3.5 sm:p-4 space-y-3'
                    : 'space-y-3'
                }
              >
                {logScope === 'all' && (
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-1">
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-semibold shrink-0 ${
                          group.kind === 'goal'
                            ? 'bg-[#EEF2F7] text-[#1E3A5F] dark:bg-sky-950/50 dark:text-sky-300'
                            : 'bg-[#FFF3F1] text-[#C93F2E] dark:bg-[#2F1D1B] dark:text-[#FCA5A5]'
                        }`}
                      >
                        {group.kind === 'goal' ? (
                          <Target className="w-3 h-3" />
                        ) : (
                          <Flame className="w-3 h-3" />
                        )}
                        <span>{group.kind === 'goal' ? 'Tujuan' : 'Kebiasaan'}</span>
                      </span>
                      <h3 className="text-xs sm:text-sm font-semibold text-[#1F2329] dark:text-[#F3F4F6] truncate">
                        {group.title}
                      </h3>
                      <span className="text-[11px] text-[#6B7280] dark:text-[#9CA3AF] shrink-0 tabular-nums">
                        ({group.logs.length})
                      </span>
                    </div>
                    {((group.kind === 'goal' && goals.some((g) => g.id === group.sourceId)) ||
                      (group.kind === 'habit' && habits.some((h) => h.id === group.sourceId))) && (
                      <button
                        type="button"
                        onClick={() => {
                          setSourceMode(group.kind);
                          if (group.kind === 'goal') {
                            setSelectedGoalId(group.sourceId);
                          } else {
                            setSelectedHabitId(group.sourceId);
                          }
                          setLogScope('selected');
                        }}
                        className="text-[11px] font-semibold text-[#1E3A5F] dark:text-sky-300 hover:underline cursor-pointer shrink-0"
                      >
                        Fokus ke sini
                      </button>
                    )}
                  </div>
                )}

                {renderGroupSummary(
                  group.trendLogs,
                  group.topFailureReasons,
                  group.topSuccessReasons
                )}

                <div className="divide-y divide-[#F0F1F4] dark:divide-[#2A2C31] rounded-xl border border-[#E5E7EB] dark:border-[#2E3035] bg-white dark:bg-[#1E1F22]">
                  {group.logs.map((log) => {
              const isEditing = editingLogId === log.id;

              if (isEditing) {
                const pS = Math.max(1, Math.min(10, Number(editS) || 1));
                const pO = Math.max(1, Math.min(10, Number(editO) || 1));
                const pD = Math.max(1, Math.min(10, Number(editD) || 1));
                const editFmea = calculateFMEAMetrics({
                  severity: pS,
                  occurrence: pO,
                  detection: pD,
                });
                const editSimResult = calculateFMEAMitigation({
                  s: pS,
                  o: pO,
                  d: pD,
                  oReductionPct: editSimOReductionPct,
                  dReductionPct: editSimDReductionPct,
                });
                const editBaseStyle = CATEGORY_STYLE[editSimResult.baseFmea.rpnCategory];
                const editSimStyle = CATEGORY_STYLE[editSimResult.newFmea.rpnCategory];
                const hasEditSimChange =
                  editSimOReductionPct > 0 || editSimDReductionPct > 0;
                const editFoggResult = calculateFoggBehaviorScore({
                  motivation: editFoggM,
                  ability: editFoggA,
                  prompt: editFoggP,
                });
                const editAutoResult = calculateHabitAutomaticity(editHabitDays);
                const editPsychInsights = derivePsychologyInsights({
                  s: editFmea.s,
                  o: editFmea.o,
                  d: editFmea.d,
                  rpn: editFmea.rpn,
                  ap: editFmea.ap,
                  m: editFoggM,
                  a: editFoggA,
                  p: editFoggP,
                  foggScore: editFoggResult.score,
                  automaticityPct: editAutoResult.percent,
                  days: editHabitDays,
                  lens: editBehaviorLens,
                });

                return (
                  <div key={log.id} className="p-3.5 bg-[#FAFAFB] dark:bg-[#18191A] space-y-3">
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

                    <div className="space-y-1">
                      <label className="block text-[11px] font-medium text-[#6B7280] dark:text-[#9CA3AF]">
                        Label Snapshot
                      </label>
                      <input
                        type="text"
                        value={editLabel}
                        onChange={(e) => setEditLabel(e.target.value)}
                        placeholder="Mis. Evaluasi Hari 2"
                        className="w-full px-2.5 py-1.5 rounded-lg border border-[#E5E7EB] dark:border-[#34363C] bg-white dark:bg-[#1E1F22] text-xs"
                      />
                    </div>

                    <div className="grid grid-cols-3 gap-2 items-end">
                      <div className="space-y-1">
                        <label className="block text-[11px] font-medium text-[#6B7280] dark:text-[#9CA3AF]">
                          Keparahan (S)
                        </label>
                        <input
                          type="text"
                          inputMode="numeric"
                          value={editS}
                          onChange={(e) => setEditS(sanitizeNumericInput(e.target.value))}
                          placeholder="1-10"
                          aria-label="Edit keparahan S"
                          className="w-full px-2.5 py-1.5 rounded-lg border border-[#E5E7EB] dark:border-[#34363C] bg-white dark:bg-[#1E1F22] text-xs tabular-nums"
                        />
                      </div>
                      <div className="space-y-1">
                        <label className="block text-[11px] font-medium text-[#6B7280] dark:text-[#9CA3AF]">
                          Kemungkinan (O)
                        </label>
                        <input
                          type="text"
                          inputMode="numeric"
                          value={editO}
                          onChange={(e) => setEditO(sanitizeNumericInput(e.target.value))}
                          placeholder="1-10"
                          aria-label="Edit kemungkinan O"
                          className="w-full px-2.5 py-1.5 rounded-lg border border-[#E5E7EB] dark:border-[#34363C] bg-white dark:bg-[#1E1F22] text-xs tabular-nums"
                        />
                      </div>
                      <div className="space-y-1">
                        <label className="block text-[11px] font-medium text-[#6B7280] dark:text-[#9CA3AF]">
                          Deteksi (D)
                        </label>
                        <input
                          type="text"
                          inputMode="numeric"
                          value={editD}
                          onChange={(e) => setEditD(sanitizeNumericInput(e.target.value))}
                          placeholder="1-10"
                          aria-label="Edit deteksi D"
                          className="w-full px-2.5 py-1.5 rounded-lg border border-[#E5E7EB] dark:border-[#34363C] bg-white dark:bg-[#1E1F22] text-xs tabular-nums"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <div className="space-y-1">
                        <label className="block text-[11px] font-medium text-[#6B7280] dark:text-[#9CA3AF]">
                          Alasan / pemicu terganggu
                        </label>
                        <input
                          type="text"
                          value={editFailReason}
                          onChange={(e) => setEditFailReason(e.target.value)}
                          placeholder="Pisahkan koma"
                          className="w-full px-2.5 py-1.5 rounded-lg border border-[#E5E7EB] dark:border-[#34363C] bg-white dark:bg-[#1E1F22] text-xs"
                        />
                      </div>
                      <div className="space-y-1">
                        <label className="block text-[11px] font-medium text-[#6B7280] dark:text-[#9CA3AF]">
                          Faktor pendukung berhasil
                        </label>
                        <input
                          type="text"
                          value={editSuccessReason}
                          onChange={(e) => setEditSuccessReason(e.target.value)}
                          placeholder="Pisahkan koma"
                          className="w-full px-2.5 py-1.5 rounded-lg border border-[#E5E7EB] dark:border-[#34363C] bg-white dark:bg-[#1E1F22] text-xs"
                        />
                      </div>
                    </div>

                    {/* Inline Simulasi "Turunkan Risiko" inside Edit Snapshot */}
                    <div className="rounded-xl border border-[#E5E7EB] dark:border-[#2E3035] bg-white dark:bg-[#1E1F22] p-3 space-y-3">
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-start gap-2 min-w-0">
                          <SlidersHorizontal className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                          <div className="min-w-0">
                            <p className="text-xs font-semibold text-[#1F2329] dark:text-[#F3F4F6]">
                              Simulasi &ldquo;Turunkan Risiko&rdquo;
                            </p>
                            <p className="text-[11px] text-[#6B7280] dark:text-[#9CA3AF]">
                              Uji penurunan RPN &amp; AP khusus untuk evaluasi ini.
                            </p>
                          </div>
                        </div>
                        {hasEditSimChange && (
                          <button
                            type="button"
                            onClick={() => {
                              setEditSimOReductionPct(0);
                              setEditSimDReductionPct(0);
                            }}
                            className="text-[11px] font-medium text-[#6B7280] hover:text-[#1F2329] dark:hover:text-[#F3F4F6] underline shrink-0 cursor-pointer"
                          >
                            Reset
                          </button>
                        )}
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div className="space-y-1">
                          <div className="flex items-center justify-between text-[11px]">
                            <label
                              htmlFor={`edit-sim-o-${log.id}`}
                              className="font-medium text-[#374151] dark:text-[#D1D5DB]"
                            >
                              Pengurangan kemungkinan (O)
                            </label>
                            <span className="font-semibold text-emerald-700 dark:text-emerald-300 tabular-nums">
                              -{editSimOReductionPct}%
                            </span>
                          </div>
                          <input
                            id={`edit-sim-o-${log.id}`}
                            type="range"
                            min={0}
                            max={90}
                            step={5}
                            value={editSimOReductionPct}
                            onChange={(e) => setEditSimOReductionPct(Number(e.target.value))}
                            className="w-full accent-emerald-600 cursor-pointer"
                          />
                          <p className="text-[11px] text-[#6B7280] dark:text-[#9CA3AF] tabular-nums">
                            O: {editSimResult.baseFmea.o} → <strong>{editSimResult.newFmea.o}</strong>
                          </p>
                        </div>

                        <div className="space-y-1">
                          <div className="flex items-center justify-between text-[11px]">
                            <label
                              htmlFor={`edit-sim-d-${log.id}`}
                              className="font-medium text-[#374151] dark:text-[#D1D5DB]"
                            >
                              Perbaikan deteksi / pengingat (D)
                            </label>
                            <span className="font-semibold text-emerald-700 dark:text-emerald-300 tabular-nums">
                              -{editSimDReductionPct}%
                            </span>
                          </div>
                          <input
                            id={`edit-sim-d-${log.id}`}
                            type="range"
                            min={0}
                            max={90}
                            step={5}
                            value={editSimDReductionPct}
                            onChange={(e) => setEditSimDReductionPct(Number(e.target.value))}
                            className="w-full accent-emerald-600 cursor-pointer"
                          />
                          <p className="text-[11px] text-[#6B7280] dark:text-[#9CA3AF] tabular-nums">
                            D: {editSimResult.baseFmea.d} → <strong>{editSimResult.newFmea.d}</strong>
                          </p>
                        </div>
                      </div>

                      <div className="overflow-x-auto rounded-lg border border-[#E5E7EB] dark:border-[#2E3035]">
                        <table className="w-full text-[11px] text-left">
                          <thead className="bg-[#FAFAFB] dark:bg-[#18191A] text-[#6B7280] dark:text-[#9CA3AF]">
                            <tr>
                              <th className="px-2.5 py-1.5 font-medium">Faktor</th>
                              <th className="px-2.5 py-1.5 font-medium text-right">Sebelum</th>
                              <th className="px-2.5 py-1.5 font-medium text-right">Sesudah</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-[#F0F1F4] dark:divide-[#2A2C31] tabular-nums">
                            <tr>
                              <td className="px-2.5 py-1.5 text-[#4B5563] dark:text-[#D1D5DB]">
                                Kemungkinan (O)
                              </td>
                              <td className="px-2.5 py-1.5 text-right font-medium">
                                {editSimResult.baseFmea.o}
                              </td>
                              <td className="px-2.5 py-1.5 text-right font-semibold text-emerald-700 dark:text-emerald-300">
                                {editSimResult.newFmea.o}
                              </td>
                            </tr>
                            <tr>
                              <td className="px-2.5 py-1.5 text-[#4B5563] dark:text-[#D1D5DB]">
                                Deteksi (D)
                              </td>
                              <td className="px-2.5 py-1.5 text-right font-medium">
                                {editSimResult.baseFmea.d}
                              </td>
                              <td className="px-2.5 py-1.5 text-right font-semibold text-emerald-700 dark:text-emerald-300">
                                {editSimResult.newFmea.d}
                              </td>
                            </tr>
                            <tr>
                              <td className="px-2.5 py-1.5 text-[#1F2329] dark:text-[#F3F4F6] font-semibold">
                                RPN (S×O×D)
                              </td>
                              <td className={`px-2.5 py-1.5 text-right font-bold ${editBaseStyle.text}`}>
                                {editSimResult.baseFmea.rpn} (AP {editSimResult.baseFmea.ap})
                              </td>
                              <td className={`px-2.5 py-1.5 text-right font-bold ${editSimStyle.text}`}>
                                {editSimResult.newFmea.rpn} (AP {editSimResult.newFmea.ap})
                              </td>
                            </tr>
                          </tbody>
                        </table>
                      </div>

                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between text-[11px]">
                          <span className="font-medium text-[#4B5563] dark:text-[#D1D5DB]">
                            Perbandingan RPN
                          </span>
                          {editSimResult.rpnDelta < 0 && (
                            <span className="inline-flex items-center gap-1 font-semibold text-emerald-700 dark:text-emerald-300 tabular-nums">
                              <TrendingDown className="w-3 h-3" />
                              <span>-{editSimResult.rpnReductionPct}%</span>
                            </span>
                          )}
                        </div>
                        <div className="space-y-1">
                          <div className="h-2 rounded-full bg-[#E5E7EB] dark:bg-[#2A2C31] overflow-hidden">
                            <div
                              className={`h-full rounded-full transition-all duration-300 ${editBaseStyle.bar}`}
                              style={{
                                width: `${Math.max(2, Math.min(100, (editSimResult.baseFmea.rpn / 1000) * 100))}%`,
                              }}
                            />
                          </div>
                          <div className="h-2 rounded-full bg-[#E5E7EB] dark:bg-[#2A2C31] overflow-hidden">
                            <div
                              className={`h-full rounded-full transition-all duration-300 ${editSimStyle.bar}`}
                              style={{
                                width: `${Math.max(2, Math.min(100, (editSimResult.newFmea.rpn / 1000) * 100))}%`,
                              }}
                            />
                          </div>
                        </div>
                      </div>

                      {hasEditSimChange && (
                        <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                          <span className="text-[11px] text-[#6B7280] dark:text-[#9CA3AF]">
                            Simpan langsung sebagai target atau terapkan ke O &amp; D.
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              setEditO(String(editSimResult.newFmea.o));
                              setEditD(String(editSimResult.newFmea.d));
                              setEditSimOReductionPct(0);
                              setEditSimDReductionPct(0);
                            }}
                            className="px-2.5 py-1 rounded-lg border border-emerald-300 dark:border-emerald-700/60 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-200 text-[11px] font-semibold hover:bg-emerald-100 dark:hover:bg-emerald-900/50 cursor-pointer"
                          >
                            Terapkan ke O &amp; D
                          </button>
                        </div>
                      )}
                    </div>

                    {/* Inline Rumus Kebiasaan & Psikologi Perilaku inside Edit Snapshot */}
                    <div className="rounded-xl border border-[#E5E7EB] dark:border-[#2E3035] bg-white dark:bg-[#1E1F22] p-3 space-y-3">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="flex items-start gap-2 min-w-0">
                          <Brain className="w-3.5 h-3.5 text-[#1E3A5F] dark:text-sky-300 shrink-0 mt-0.5" />
                          <div className="min-w-0">
                            <p className="text-xs font-semibold text-[#1F2329] dark:text-[#F3F4F6]">
                              Rumus Kebiasaan &amp; Psikologi Perilaku
                            </p>
                            <p className="text-[11px] text-[#6B7280] dark:text-[#9CA3AF]">
                              Gabungkan <strong>Fogg (B = M × A × P)</strong> &amp;{' '}
                              <strong>Otomatisasi Lally</strong> dengan skor <strong>S, O, D</strong>{' '}
                              evaluasi ini.
                            </p>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => openFormulaModal('habit')}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-[#E5E7EB] dark:border-[#34363C] bg-[#F8FAFC] dark:bg-[#23252A] text-[10px] font-medium text-[#1E3A5F] dark:text-sky-300 hover:bg-[#EEF2F7] dark:hover:bg-[#2A2D34] cursor-pointer"
                          >
                            <BookOpen className="w-3 h-3" />
                            <span>Rumus</span>
                          </button>

                          <div className="inline-flex rounded-xl border border-[#E5E7EB] dark:border-[#2E3035] bg-[#F5F6F8] dark:bg-[#18191A] p-0.5 text-[10px] font-semibold">
                            <button
                              type="button"
                              onClick={() => setEditBehaviorLens('prevent')}
                              className={`px-2 py-1 rounded-lg transition-colors cursor-pointer ${
                                editBehaviorLens === 'prevent'
                                  ? 'bg-white dark:bg-[#2A2C31] text-[#1F2329] dark:text-[#F3F4F6] shadow-xs'
                                  : 'text-[#6B7280] dark:text-[#9CA3AF]'
                              }`}
                            >
                              Cegah Risiko
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditBehaviorLens('build')}
                              className={`px-2 py-1 rounded-lg transition-colors cursor-pointer ${
                                editBehaviorLens === 'build'
                                  ? 'bg-white dark:bg-[#2A2C31] text-[#1F2329] dark:text-[#F3F4F6] shadow-xs'
                                  : 'text-[#6B7280] dark:text-[#9CA3AF]'
                              }`}
                            >
                              Bangun Kebiasaan
                            </button>
                          </div>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div className="space-y-1">
                          <div className="flex items-center justify-between text-[11px]">
                            <label
                              htmlFor={`edit-fogg-m-${log.id}`}
                              className="font-medium text-[#1F2329] dark:text-[#F3F4F6]"
                            >
                              Motivasi / Dorongan (M)
                            </label>
                            <span className="font-bold text-[#1E3A5F] dark:text-sky-300 tabular-nums">
                              {editFoggM} / 10
                            </span>
                          </div>
                          <input
                            id={`edit-fogg-m-${log.id}`}
                            type="range"
                            min={1}
                            max={10}
                            value={editFoggM}
                            onChange={(e) => setEditFoggM(Number(e.target.value))}
                            className="w-full accent-[#1E3A5F] dark:accent-sky-400 cursor-pointer"
                          />
                          <div className="flex justify-between text-[10px] text-[#6B7280] dark:text-[#9CA3AF]">
                            <span>Lemah</span>
                            <span>Sedang</span>
                            <span>Sangat kuat</span>
                          </div>
                        </div>

                        <div className="space-y-1">
                          <div className="flex items-center justify-between text-[11px]">
                            <label
                              htmlFor={`edit-fogg-a-${log.id}`}
                              className="font-medium text-[#1F2329] dark:text-[#F3F4F6]"
                            >
                              Kemudahan Dilakukan (A)
                            </label>
                            <span className="font-bold text-[#1E3A5F] dark:text-sky-300 tabular-nums">
                              {editFoggA} / 10
                            </span>
                          </div>
                          <input
                            id={`edit-fogg-a-${log.id}`}
                            type="range"
                            min={1}
                            max={10}
                            value={editFoggA}
                            onChange={(e) => setEditFoggA(Number(e.target.value))}
                            className="w-full accent-[#1E3A5F] dark:accent-sky-400 cursor-pointer"
                          />
                          <div className="flex justify-between text-[10px] text-[#6B7280] dark:text-[#9CA3AF]">
                            <span>Sulit / berat</span>
                            <span>Biasa</span>
                            <span>Sangat mudah</span>
                          </div>
                        </div>

                        <div className="space-y-1">
                          <div className="flex items-center justify-between text-[11px]">
                            <label
                              htmlFor={`edit-fogg-p-${log.id}`}
                              className="font-medium text-[#1F2329] dark:text-[#F3F4F6]"
                            >
                              Kekuatan Pemicu (P)
                            </label>
                            <span className="font-bold text-[#1E3A5F] dark:text-sky-300 tabular-nums">
                              {editFoggP} / 10
                            </span>
                          </div>
                          <input
                            id={`edit-fogg-p-${log.id}`}
                            type="range"
                            min={1}
                            max={10}
                            value={editFoggP}
                            onChange={(e) => setEditFoggP(Number(e.target.value))}
                            className="w-full accent-[#1E3A5F] dark:accent-sky-400 cursor-pointer"
                          />
                          <div className="flex justify-between text-[10px] text-[#6B7280] dark:text-[#9CA3AF]">
                            <span>Jarang muncul</span>
                            <span>Sesekali</span>
                            <span>Sangat jelas</span>
                          </div>
                        </div>

                        <div className="space-y-1">
                          <div className="flex items-center justify-between text-[11px]">
                            <label
                              htmlFor={`edit-lally-days-${log.id}`}
                              className="font-medium text-[#1F2329] dark:text-[#F3F4F6]"
                            >
                              Hari Berjalan (t)
                            </label>
                            <span className="font-bold text-[#1E3A5F] dark:text-sky-300 tabular-nums">
                              {editHabitDays} hari
                            </span>
                          </div>
                          <input
                            id={`edit-lally-days-${log.id}`}
                            type="range"
                            min={0}
                            max={90}
                            value={editHabitDays}
                            onChange={(e) => setEditHabitDays(Number(e.target.value))}
                            className="w-full accent-[#1E3A5F] dark:accent-sky-400 cursor-pointer"
                          />
                          <div className="flex justify-between text-[10px] text-[#6B7280] dark:text-[#9CA3AF]">
                            <span>0 (Baru)</span>
                            <span>22 hari</span>
                            <span>66+ (Otomatis)</span>
                          </div>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        <div className="rounded-xl border border-[#E5E7EB] dark:border-[#2E3035] bg-[#FAFAFB] dark:bg-[#18191A] p-3 space-y-1.5">
                          <div className="flex items-center justify-between gap-2">
                            <p className="text-[11px] font-medium text-[#6B7280] dark:text-[#9CA3AF]">
                              Skor Perilaku Fogg (B = M×A×P)
                            </p>
                            <span
                              className={`text-[11px] font-bold ${
                                editFoggResult.level === 'Kuat'
                                  ? editBehaviorLens === 'prevent'
                                    ? 'text-amber-700 dark:text-amber-300'
                                    : 'text-emerald-700 dark:text-emerald-300'
                                  : editFoggResult.level === 'Sedang'
                                    ? 'text-sky-700 dark:text-sky-300'
                                    : 'text-[#4B5563] dark:text-[#D1D5DB]'
                              }`}
                            >
                              {editFoggResult.level}
                            </span>
                          </div>
                          <div className="flex items-baseline gap-1.5 tabular-nums">
                            <p className="text-xl font-bold text-[#1F2329] dark:text-[#F3F4F6]">
                              {editFoggResult.score}
                            </p>
                            <span className="text-[11px] text-[#6B7280] dark:text-[#9CA3AF]">
                              / 100
                            </span>
                          </div>
                          <div className="h-1.5 rounded-full bg-[#E5E7EB] dark:bg-[#2E3035] overflow-hidden">
                            <div
                              className={`h-full rounded-full transition-all duration-300 ${
                                editFoggResult.level === 'Kuat'
                                  ? editBehaviorLens === 'prevent'
                                    ? 'bg-amber-500'
                                    : 'bg-emerald-500'
                                  : editFoggResult.level === 'Sedang'
                                    ? 'bg-sky-500'
                                    : 'bg-[#6B7280]'
                              }`}
                              style={{ width: `${Math.min(100, Math.max(2, editFoggResult.score))}%` }}
                            />
                          </div>
                          <p className="text-[10px] text-[#6B7280] dark:text-[#9CA3AF] tabular-nums">
                            ({editFoggResult.m}×{editFoggResult.a}×{editFoggResult.p})÷10 ·{' '}
                            {editFoggResult.bottleneckLabel}
                          </p>
                        </div>

                        <div className="rounded-xl border border-[#E5E7EB] dark:border-[#2E3035] bg-[#FAFAFB] dark:bg-[#18191A] p-3 space-y-1.5">
                          <div className="flex items-center justify-between gap-2">
                            <p className="text-[11px] font-medium text-[#6B7280] dark:text-[#9CA3AF]">
                              Otomatisasi Lally (A(t))
                            </p>
                            <span className="text-[11px] font-bold text-[#1E3A5F] dark:text-sky-300">
                              {editAutoResult.stageLabel}
                            </span>
                          </div>
                          <div className="flex items-baseline gap-1.5 tabular-nums">
                            <p className="text-xl font-bold text-[#1F2329] dark:text-[#F3F4F6]">
                              {editAutoResult.percent.toFixed(1).replace('.', ',')}%
                            </p>
                            <span className="text-[11px] text-[#6B7280] dark:text-[#9CA3AF]">
                              di hari ke-{editHabitDays}
                            </span>
                          </div>
                          <div className="h-1.5 rounded-full bg-[#E5E7EB] dark:bg-[#2E3035] overflow-hidden">
                            <div
                              className="h-full rounded-full bg-[#1E3A5F] dark:bg-sky-400 transition-all duration-300"
                              style={{ width: `${Math.min(100, Math.max(2, editAutoResult.percent))}%` }}
                            />
                          </div>
                          <p className="text-[10px] text-[#6B7280] dark:text-[#9CA3AF] tabular-nums">
                            {editAutoResult.daysTo95 > 0
                              ? `Kurang ~${editAutoResult.daysTo95} hari menuju ~95% (hari ke-66)`
                              : 'Sudah masuk tahap otomatis penuh (~95%+)'}
                          </p>
                        </div>
                      </div>

                      <div className="space-y-2">
                        <p className="text-[11px] font-semibold text-[#1F2329] dark:text-[#F3F4F6]">
                          Kaitan Psikologi Perilaku yang Relevan
                        </p>
                        <div className="grid grid-cols-1 gap-2">
                          {editPsychInsights.map((item) => {
                            const toneCls =
                              item.tone === 'rose'
                                ? 'border-rose-200 dark:border-rose-800/60 bg-rose-50/70 dark:bg-rose-950/20'
                                : item.tone === 'amber'
                                  ? 'border-amber-200 dark:border-amber-800/60 bg-amber-50/70 dark:bg-amber-950/20'
                                  : item.tone === 'indigo'
                                    ? 'border-indigo-200 dark:border-indigo-800/60 bg-indigo-50/70 dark:bg-indigo-950/20'
                                    : item.tone === 'emerald'
                                      ? 'border-emerald-200 dark:border-emerald-800/60 bg-emerald-50/70 dark:bg-emerald-950/20'
                                      : 'border-sky-200 dark:border-sky-800/60 bg-sky-50/70 dark:bg-sky-950/20';
                            const tagCls =
                              item.tone === 'rose'
                                ? 'text-rose-700 dark:text-rose-300'
                                : item.tone === 'amber'
                                  ? 'text-amber-800 dark:text-amber-300'
                                  : item.tone === 'indigo'
                                    ? 'text-indigo-700 dark:text-indigo-300'
                                    : item.tone === 'emerald'
                                      ? 'text-emerald-700 dark:text-emerald-300'
                                      : 'text-sky-700 dark:text-sky-300';
                            return (
                              <div
                                key={item.id}
                                className={`rounded-xl border p-2.5 space-y-1 ${toneCls}`}
                              >
                                <div className="flex flex-wrap items-baseline justify-between gap-1.5">
                                  <p className="text-[11px] font-bold text-[#1F2329] dark:text-[#F3F4F6]">
                                    {item.title}
                                  </p>
                                  <span className={`text-[10px] font-semibold tabular-nums ${tagCls}`}>
                                    {item.tag}
                                  </span>
                                </div>
                                <p className={`text-[10px] font-medium ${tagCls}`}>
                                  {item.principle}
                                </p>
                                <p className="text-[11px] leading-relaxed text-[#374151] dark:text-[#D1D5DB]">
                                  {item.why}
                                </p>
                                <p className="text-[10px] leading-relaxed text-[#1F2329] dark:text-[#F3F4F6]">
                                  <strong>Langkah praktis:</strong> {item.action}
                                </p>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    </div>

                    <div
                      className={`rounded-xl border px-3 py-2 text-[11px] tabular-nums flex flex-wrap items-center justify-between gap-2 ${AP_STYLE[editFmea.ap].badge}`}
                    >
                      <span>
                        Pratinjau: {editFmea.s} × {editFmea.o} × {editFmea.d} ({editFmea.rpnCategory})
                      </span>
                      <span className="font-bold">
                        RPN {editFmea.rpn} · AP {editFmea.ap}
                      </span>
                    </div>

                    <div className="flex items-center justify-end gap-1.5">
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
                );
              }

              const savedSimO = log.simOReductionPct ?? 0;
              const savedSimD = log.simDReductionPct ?? 0;
              const savedSim =
                savedSimO > 0 || savedSimD > 0
                  ? calculateFMEAMitigation({
                      s: log.fmeaS ?? log.impactD,
                      o: log.fmeaO ?? 5,
                      d: log.fmeaD ?? 5,
                      oReductionPct: savedSimO,
                      dReductionPct: savedSimD,
                    })
                  : null;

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
                      {log.rpn !== undefined && log.actionPriority ? (
                        <span
                          className={`px-2 py-0.5 rounded-md border text-[11px] font-semibold tabular-nums ${AP_STYLE[log.actionPriority].badge}`}
                        >
                          RPN {log.rpn} · AP {log.actionPriority}
                        </span>
                      ) : (
                        <span className="px-2 py-0.5 rounded-md border text-[11px] font-semibold tabular-nums bg-[#F2F3F5] dark:bg-[#2A2C31] text-[#4B5563] dark:text-[#D1D5DB] border-[#E5E7EB] dark:border-[#34363C]">
                          Snapshot lama (edit untuk hitung RPN)
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-[#6B7280] dark:text-[#9CA3AF] tabular-nums">
                      {formatLogDateID(log.date)} · S={log.fmeaS ?? log.impactD}
                      {log.fmeaO !== undefined && log.fmeaD !== undefined
                        ? ` · O=${log.fmeaO} · D=${log.fmeaD}`
                        : ''}
                    </p>
                    {savedSim && (
                      <p className="text-[11px] text-emerald-700 dark:text-emerald-300 font-medium tabular-nums">
                        Simulasi turun risiko: O -{savedSimO}% · D -{savedSimD}% → RPN{' '}
                        {savedSim.newFmea.rpn} (AP {savedSim.newFmea.ap}
                        {savedSim.rpnDelta < 0 ? `, -${savedSim.rpnReductionPct}%` : ''})
                      </p>
                    )}
                    {log.foggScore !== undefined && (() => {
                      const savedLens: HabitBehaviorLens = log.behaviorLens ?? 'prevent';
                      const savedAuto = log.automaticityPct ?? 0;
                      const savedDays = log.habitDays ?? 0;
                      const savedInsight = derivePsychologyInsights({
                        s: log.fmeaS ?? log.impactD,
                        o: log.fmeaO ?? 5,
                        d: log.fmeaD ?? 5,
                        rpn: log.rpn ?? (log.fmeaS ?? log.impactD) * (log.fmeaO ?? 5) * (log.fmeaD ?? 5),
                        ap: log.actionPriority ?? 'M',
                        m: log.foggM ?? 6,
                        a: log.foggA ?? 6,
                        p: log.foggP ?? 6,
                        foggScore: log.foggScore,
                        automaticityPct: savedAuto,
                        days: savedDays,
                        lens: savedLens,
                      })[0];
                      return (
                        <div className="space-y-0.5 pt-0.5">
                          <p className="text-[11px] text-[#1E3A5F] dark:text-sky-300 font-medium tabular-nums">
                            Kebiasaan ({savedLens === 'prevent' ? 'Cegah Risiko' : 'Bangun Kebiasaan'}):
                            {' '}Fogg B={log.foggScore}/100 (M={log.foggM ?? 6}, A={log.foggA ?? 6}, P={log.foggP ?? 6})
                            {' '}· Otomatisasi {savedAuto.toFixed(1).replace('.', ',')}% (hari ke-{savedDays})
                          </p>
                          {savedInsight && (
                            <p className="text-[11px] text-[#4B5563] dark:text-[#D1D5DB]">
                              Psikologi: <strong>{savedInsight.title}</strong> ({savedInsight.principle})
                            </p>
                          )}
                        </div>
                      );
                    })()}
                    {log.tempEventsCount && log.tempEventsCount > 0 ? (
                      <p className="text-[11px] text-amber-800 dark:text-amber-300 tabular-nums">
                        Termasuk {log.tempEventsCount} kejadian sementara (
                        {formatBoostDurationID(log.tempTotalMinutes || 0)})
                        {log.tempEventsSummary ? ` · ${log.tempEventsSummary}` : ''}
                      </p>
                    ) : null}
                    {(log.failureReason || log.successReason) && (
                      <p className="text-[11px] text-[#4B5563] dark:text-[#D1D5DB]">
                        {log.failureReason ? `Terganggu: ${log.failureReason}` : ''}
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
                      className="p-2 rounded-lg text-[#6B7280] hover:text-[#C93F2E] hover:bg-[#FFF3F1] dark:hover:bg-[#2F1D1B] cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Dedicated Formula Guide Modal / Bottom Sheet */}
      {showFormulaInfo && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-[2px] p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="formula-guide-title"
          onClick={() => setShowFormulaInfo(false)}
        >
          <div
            className="w-full max-w-2xl max-h-[88vh] sm:max-h-[85vh] rounded-t-2xl sm:rounded-2xl bg-white dark:bg-[#1E1F22] border border-[#E5E7EB] dark:border-[#2E3035] shadow-2xl flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal Header */}
            <div className="shrink-0 flex items-center justify-between gap-3 px-4 sm:px-5 py-3.5 border-b border-[#E5E7EB] dark:border-[#2E3035] bg-[#FAFAFB] dark:bg-[#18191A]">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-8 h-8 rounded-xl bg-[#EEF2F7] dark:bg-sky-950/50 text-[#1E3A5F] dark:text-sky-300 flex items-center justify-center shrink-0">
                  <BookOpen className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <h3
                    id="formula-guide-title"
                    className="text-sm font-bold text-[#1F2329] dark:text-[#F3F4F6] truncate"
                  >
                    Menu Rumus &amp; Skala
                  </h3>
                  <p className="text-[11px] text-[#6B7280] dark:text-[#9CA3AF] truncate">
                    Analisis Risiko (S, O, D) · Kebiasaan &amp; Psikologi
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowFormulaInfo(false)}
                aria-label="Tutup menu rumus"
                className="p-1.5 rounded-xl text-[#6B7280] hover:bg-[#EAECEF] dark:hover:bg-[#2A2C31] cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Segmented Tab Switcher */}
            <div className="shrink-0 px-4 sm:px-5 py-2.5 border-b border-[#E5E7EB] dark:border-[#2E3035] bg-white dark:bg-[#1E1F22]">
              <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-[#F5F6F8] dark:bg-[#18191A] text-[11px] sm:text-xs font-semibold">
                <button
                  type="button"
                  onClick={() => setFormulaTab('risk')}
                  className={`py-1.5 px-2 rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
                    formulaTab === 'risk'
                      ? 'bg-white dark:bg-[#2A2C31] text-[#1E3A5F] dark:text-sky-300 shadow-xs'
                      : 'text-[#6B7280] dark:text-[#9CA3AF] hover:text-[#1F2329] dark:hover:text-[#F3F4F6]'
                  }`}
                >
                  Risiko
                </button>
                <button
                  type="button"
                  onClick={() => setFormulaTab('habit')}
                  className={`py-1.5 px-2 rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
                    formulaTab === 'habit'
                      ? 'bg-white dark:bg-[#2A2C31] text-[#1E3A5F] dark:text-sky-300 shadow-xs'
                      : 'text-[#6B7280] dark:text-[#9CA3AF] hover:text-[#1F2329] dark:hover:text-[#F3F4F6]'
                  }`}
                >
                  Kebiasaan
                </button>
                <button
                  type="button"
                  onClick={() => setFormulaTab('guide')}
                  className={`py-1.5 px-2 rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
                    formulaTab === 'guide'
                      ? 'bg-white dark:bg-[#2A2C31] text-[#1E3A5F] dark:text-sky-300 shadow-xs'
                      : 'text-[#6B7280] dark:text-[#9CA3AF] hover:text-[#1F2329] dark:hover:text-[#F3F4F6]'
                  }`}
                >
                  Panduan (%)
                </button>
              </div>
            </div>

            {/* Scrollable Formula Body */}
            <div className="flex-1 overflow-y-auto px-4 sm:px-5 py-4 space-y-3">
              {formulaTab === 'risk' && (
                <AssistantMarkdown
                  content={`### Daftar Simbol
| Simbol | Arti |
| :--- | :--- |
| $S$ | **Severity (Keparahan / Dampak)** jika terjadi ($1\\text{–}10$) |
| $O$ | **Occurrence (Kemungkinan Terjadi)** seberapa sering muncul ($1\\text{–}10$) |
| $D$ | **Detection (Kesulitan Deteksi)** sebelum terjadi ($1\\text{–}10$) |
| $\\text{RPN}$ | **Risk Priority Number** — angka gabungan risiko ($1\\text{–}1.000$) |
| **AP** | **Action Priority** — prioritas tindakan standar AIAG–VDA (**H / M / L**) |

---

### 1. Rumus Utama: RPN + AP
$$\\text{RPN} = S \\times O \\times D$$
Makin **kecil** nilainya, makin aman dan terkendali.

| Kategori RPN | Rentang Nilai | Arti |
| :--- | :--- | :--- |
| **Rendah** | $< 100$ | Terkendali — cukup dipantau rutin |
| **Sedang** | $100 - 199$ | Perlu perhatian & perbaikan pencegahan |
| **Tinggi** | $\\ge 200$ | Risiko besar — prioritaskan tindakan |

---

### 2. Skala Keparahan / Dampak ($S$, $1\\text{–}10$)
| $S$ | Tingkat | Keterangan / Dampak |
| :--- | :--- | :--- |
| $1$ | Tidak terasa | Hampir tidak ada akibat jika terlewat sekali |
| $2$ | Sangat ringan | Sedikit mengganggu ritme, mudah ditutup hari ini |
| $3$ | Ringan | Fokus turun sebentar, target harian tetap aman |
| $4$ | Agak rendah | Mengurangi progres kecil pada target minggu ini |
| $5$ | Sedang | Mulai menghambat konsistensi atau perlu kerja ekstra |
| $6$ | Cukup berat | Progres mundur jelas, risiko mengulang keesokan hari |
| $7$ | Berat | Mengganggu target penting atau merusak *streak* utama |
| $8$ | Sangat berat | Berdampak besar pada tujuan utama minggu ini |
| $9$ | Kritis | Konsekuensi serius pada komitmen / keselamatan |
| $10$ | Maksimal | Dampak paling fatal pada keselamatan atau tujuan utama |

### 3. Skala Kemungkinan Terjadi ($O$, $1\\text{–}10$)
| $O$ | Tingkat | Keterangan |
| :--- | :--- | :--- |
| $1$ | Hampir tidak pernah | Sangat langka terjadi |
| $2$ | Sangat jarang | Sesekali muncul dalam waktu lama |
| $3$ | Jarang | Kadang terjadi tapi tidak berpola |
| $4$ | Agak rendah | Terjadi beberapa kali saat kondisi lelah/ramai |
| $5$ | Sedang rendah | Cukup mungkin terjadi tanpa antisipasi |
| $6$ | Sedang | Lumayan sering muncul dalam rutinitas |
| $7$ | Cukup tinggi | Sering muncul bila fokus terpecah |
| $8$ | Tinggi | Hampir rutin muncul pada situasi tertentu |
| $9$ | Sangat tinggi | Sangat sering terjadi dan sulit dihindari |
| $10$ | Hampir pasti | Hampir selalu terjadi setiap menghadapi situasi ini |

### 4. Skala Kesulitan Deteksi ($D$, $1\\text{–}10$)
| $D$ | Tingkat | Keterangan / Cara Menyadari Pemicu |
| :--- | :--- | :--- |
| $1$ | Hampir pasti disadari | Ada pengingat otomatis, alarm, dan tanda sangat jelas |
| $2$ | Sangat mudah disadari | Tanda pengingat selalu terlihat jelas di depan mata |
| $3$ | Mudah disadari | Rutinitas jelas, mudah tahu kapan mulai lengah |
| $4$ | Cukup mudah disadari | Biasanya sadar lebih awal jika tidak sedang tergesa |
| $5$ | Sedang | Kadang sadar, kadang terlewat saat jadwal padat |
| $6$ | Agak sulit disadari | Sering baru sadar saat situasi sudah berlangsung |
| $7$ | Sulit disadari | Pemicu halus/tersembunyi dan tanda kurang membantu |
| $8$ | Sangat sulit disadari | Hampir selalu terlewat sebelum sadar sudah terdampak |
| $9$ | Hampir tak terlihat | Terjadi spontan tanpa tanda peringatan yang jelas |
| $10$ | Tidak terdeteksi | Sama sekali tidak sadar sampai kejadian sudah terjadi |

### 5. Prioritas Tindakan — AP (Standar AIAG–VDA)
| Level AP | Arti & Saran |
| :--- | :--- |
| **Tinggi (H)** | Wajib segera ditangani (prioritas utama) |
| **Sedang (M)** | Perlu perhatian & perbaikan pencegahan |
| **Rendah (L)** | Terkendali — cukup dipantau rutin |

*Mengapa perlu **AP** selain **RPN**? Karena dampak sangat berat (mis. $S=10,\\; O=2,\\; D=8 \\to \\text{RPN}=160$) tetap berprioritas **Tinggi (H)** agar risiko berbahaya tidak terabaikan.*

---

### 6. Kerentanan Sementara & Skor Final Gabungan
Saat ada situasi khusus (mis. keluar rumah) dengan kenaikan $b\\%$:
$$O_{\\text{kejadian}} = \\min\\!\\left(10,\\; O \\times \\left(1 + \\frac{b}{100}\\right)\\right)$$
Jika kejadian disimpan hari ini, nilai $O$ final dihitung dengan **rata-rata tertimbang durasi** terhadap jendela waktu $T$ ($60$, $720$, atau $1.440$ menit):
$$O_{\\text{final}} = \\frac{t_{\\text{normal}} \\cdot O + \\sum (t_i \\cdot O_i)}{t_{\\text{normal}} + \\sum t_i}$$
- $t_{\\text{normal}} = \\max(0,\\; T - \\sum t_i)$ adalah sisa waktu kondisi normal.
- Kemudian dihitung ulang: $\\text{RPN}_{\\text{final}} = S \\times O_{\\text{final}} \\times D$ dan **AP**.

### 7. Simulasi "Turunkan Risiko"
$$O_{\\text{baru}} = \\max\\!\\left(1,\\; \\text{round}\\!\\left(O \\times \\left(1 - \\frac{r_O}{100}\\right)\\right)\\right), \\quad D_{\\text{baru}} = \\max\\!\\left(1,\\; \\text{round}\\!\\left(D \\times \\left(1 - \\frac{r_D}{100}\\right)\\right)\\right)$$
- **Rumus \`%\` untuk O dan D sama persis**, dan batas minimal skornya **1**.
- **S (Keparahan)** tetap sama karena dampak bahaya dasarnya tidak berubah hanya dengan pencegahan.
- Lihat tabel konversi kelipatan **10%** di tab **Panduan (%)**.

---

### 8. Contoh Hitungan Data Anda Saat Ini
- Nilai dipilih: $S = ${fmeaEffective.s}$, $O = ${fmeaEffective.o}${
                    activeBoostPct > 0 ? ` (normal ${fmeaO}, naik sementara +${activeBoostPct}%)` : ''
                  }$, $D = ${fmeaEffective.d}$.
- Hasil RPN : $${fmeaEffective.s} \\times ${fmeaEffective.o} \\times ${fmeaEffective.d} = \\mathbf{${fmeaEffective.rpn}}$ (**${fmeaEffective.rpnCategory}**) · AP = **${fmeaEffective.apLabel}**.${
                    todayTempEvents.length > 0
                      ? `\n- **Dengan ${todayTempEvents.length} kejadian sementara hari ini** (${windowLabel}): $O_{\\text{final}} = ${formatDecimalID(combinedFmea.oFinalRaw, 2)} \\to ${combinedFmea.oFinalRounded}$, $\\text{RPN}_{\\text{final}} = \\mathbf{${combinedFmea.fmeaFinal.rpn}}$ (**${combinedFmea.fmeaFinal.rpnCategory}**), AP = **${combinedFmea.fmeaFinal.apLabel}**.`
                      : ''
                  }`}
                />
              )}

              {formulaTab === 'habit' && (
                <AssistantMarkdown
                  content={`### Daftar Simbol
| Simbol | Arti |
| :--- | :--- |
| $M$ | **Motivation (Motivasi / Dorongan)** untuk melakukan perilaku ($1\\text{–}10$) |
| $A$ | **Ability (Kemampuan / Kemudahan)** seberapa mudah dilakukan ($1\\text{–}10$) |
| $P$ | **Prompt (Pemicu)** seberapa jelas & sering pengingat/pemicu muncul ($1\\text{–}10$) |
| $B$ | **Behavior Score (Skor Perilaku Fogg)** hasil gabungan ($0\\text{–}100$) |
| $t$ | **Hari Berjalan** jumlah hari pengulangan kebiasaan ($0\\text{–}90+$) |
| $\\tau$ | **Konstanta Laju Kebiasaan** (rata-rata penelitian Lally: $\\tau = 22$ hari) |
| $A(t)$ | **Automaticity (Tingkat Otomatisasi)** seberapa berjalan otomatis ($0\\text{–}100\\%$) |

---

### 1. Rumus Utama: Model Perilaku Fogg
$$B = \\operatorname{round}\\!\\left(\\frac{M \\times A \\times P}{10}\\right)$$
Bila salah satu faktor **sangat rendah**, perilaku sulit terjadi — baik untuk **mencegah risiko** maupun **membangun kebiasaan positif**.

| Kategori | Nilai $B$ | Cegah Risiko | Bangun Kebiasaan |
| :--- | :--- | :--- | :--- |
| **Lemah** | $< 25$ | Risiko terkendali | Masih sulit jalan |
| **Sedang** | $25\\text{–}54$ | Muncul sesekali | Mulai konsisten |
| **Kuat** | $\\ge 55$ | Waspada pemicu | Mudah bertahan |

*Cara membaca singkat: di mode **Bangun Kebiasaan**, kejar nilai $M, A, P$ yang **tinggi**. Di mode **Cegah Risiko**, justru **turunkan** $M, A, P$ agar perilaku berisiko sulit terjadi.*

---

### 2. Skala Motivasi ($M$: 1–10)
Seberapa kuat dorongan, keinginan, atau godaan untuk melakukan perilaku tersebut.

| $M$ | Tingkat | Keterangan / Contoh |
| :--- | :--- | :--- |
| $1$ | Tidak ada | Sama sekali tidak tertarik / tidak tergoda |
| $2$ | Sangat rendah | Hampir tidak ada dorongan, mudah diabaikan |
| $3$ | Rendah | Hanya terpikir sekilas, tidak mendesak |
| $4$ | Agak rendah | Baru tertarik bila benar-benar tidak ada kerjaan |
| $5$ | Sedang | Dorongan naik turun tergantung suasana hati |
| $6$ | Cukup kuat | Lumayan ingin melakukannya hari ini |
| $7$ | Kuat | Dorongan jelas dan sering muncul di pikiran |
| $8$ | Sangat kuat | Sulit menahan diri tanpa strategi/jeda |
| $9$ | Hampir tak tertahan | Dorongan sangat besar hampir sepanjang waktu |
| $10$ | Maksimal | Keinginan/godaan penuh, langsung ingin dilakukan |

### 3. Skala Kemudahan ($A$: 1–10)
Seberapa mudah dilakukan sekarang (memperhitungkan waktu, tenaga, biaya, dan akses).

| $A$ | Tingkat | Keterangan / Contoh |
| :--- | :--- | :--- |
| $1$ | Sangat sulit | Butuh usaha besar, banyak syarat & hambatan |
| $2$ | Sulit | Rumit, menyita waktu/tenaga cukup banyak |
| $3$ | Agak sulit | Perlu persiapan khusus sebelum mulai |
| $4$ | Cukup berat | Terasa agak repot bila sedang lelah |
| $5$ | Sedang | Bisa dilakukan dengan sedikit usaha ekstra |
| $6$ | Cukup mudah | Alat/akses tersedia, hanya perlu 1–2 langkah |
| $7$ | Mudah | Cepat dimulai, hambatan sangat minim |
| $8$ | Sangat mudah | Tinggal jangkau atau buka aplikasi sekali ketuk |
| $9$ | Praktis otomatis | Hampir tanpa tenaga, langsung berjalan |
| $10$ | Tanpa hambatan | Sangat gampang dilakukan kapan saja & di mana saja |

### 4. Skala Pemicu ($P$: 1–10)
Seberapa jelas dan sering tanda, situasi, atau pengingat muncul untuk memulai aksi.

| $P$ | Tingkat | Keterangan / Contoh |
| :--- | :--- | :--- |
| $1$ | Tidak ada | Tidak ada tanda, situasi, atau pengingat sama sekali |
| $2$ | Sangat jarang | Tanda hampir tidak pernah muncul |
| $3$ | Jarang | Sesekali muncul tapi mudah terlewat |
| $4$ | Lemah | Ada niat/pengingat, tetapi waktunya tidak pasti |
| $5$ | Sedang | Muncul pada waktu tertentu, kadang diabaikan |
| $6$ | Cukup jelas | Pemicu lumayan terasa di situasi tertentu |
| $7$ | Jelas | Ada jadwal, lokasi, atau tanda visual yang jelas |
| $8$ | Sangat jelas | Pengingat rutin berulang & langsung terlihat |
| $9$ | Hampir pasti memicu | Setiap situasi terjadi, langsung teringat untuk bertindak |
| $10$ | Otomatis memicu | Tanda begitu kuat sehingga aksi langsung berjalan spontan |

---

### 5. Kurva Otomatisasi Kebiasaan Lally
$$A(t) = \\left(1 - e^{-t / \\tau}\\right) \\times 100\\%, \\quad \\tau = 22$$
Mengukur seberapa otomatis sebuah pola berjalan tanpa perlu banyak berpikir sadar (rata-rata mencapai $\\approx 95\\%$ di hari ke-$66$).

| Hari Berjalan ($t$) | Tahap Otomatisasi | Perkiraan $A(t)$ |
| :--- | :--- | :--- |
| $0$ | Belum Mulai | $0\\%$ |
| $1 - 9$ | Adaptasi Awal | $4\\% - 34\\%$ |
| $10 - 21$ | Mulai Terbentuk | $36\\% - 62\\%$ |
| $22 - 44$ | Menuju Otomatis | $63\\% - 86\\%$ |
| $45 - 65$ | Hampir Otomatis | $87\\% - 95\\%$ |
| $\\ge 66$ | Sudah Otomatis | $\\ge 95\\%$ |

---

### 6. Kaitan dengan $S, O, D$ & Psikologi Perilaku
| Kombinasi Skor | Konsep Psikologi | Makna Praktis |
| :--- | :--- | :--- |
| $S \\ge 7$ dan $O \\ge 5$ (atau **AP H**) | *Amygdala Hijack & Negativity Bias* | Dampak berat memicu respons emosional cepat; beri jeda 10 detik |
| Mode Cegah + ($B \\ge 50$ atau $O,P \\ge 6$) | *Habit Loop (Cue → Routine → Reward)* | Pemicu jelas membuat kebiasaan risiko berjalan mulus; jauhkan pemicu |
| $D \\ge 7$ (atau $S \\ge 7, D \\ge 6$) | *Hypervigilance & Confirmation Bias* | Tanda awal sulit terlihat; pakai checklist fakta agar otak tenang |
| $M \\ge 6$ dan $P \\le 4$ | *Intention–Behavior Gap* | Niat ada tetapi pengingat lemah; pasang pemicu spesifik |
| $A(t) \\ge 60\\%$ | *Dual-Process (System 1 Autopilot)* | Pola mulai berjalan otomatis tanpa banyak sadar |
| $M \\le 4$ atau $A \\le 4$ | *Present Bias & Cognitive Friction* | Otak memilih kenyamanan instan; perkecil langkah jadi 2 menit |
| Mode Bangun + $B \\ge 50$ | *Positive Reinforcement* | Beri apresiasi kecil agar jalur saraf kebiasaan positif makin kuat |

*Catatan: seluruh kaitan psikologi di sini bersifat **edukatif** untuk memahami pola kebiasaan, bukan diagnosis medis.*

---

### 7. Contoh Hitungan Data Kebiasaan Anda Saat Ini
- Mode aktif: **${behaviorLens === 'prevent' ? 'Cegah Risiko' : 'Bangun Kebiasaan'}**.
- Nilai dipilih: $M = ${foggResult.m}$, $A = ${foggResult.a}$, $P = ${foggResult.p}$, $t = ${automaticityResult.days}$ hari.
- **Skor Fogg ($B$)**:
$$B = \\operatorname{round}\\!\\left(\\frac{${foggResult.m} \\times ${foggResult.a} \\times ${foggResult.p}}{10}\\right) = \\mathbf{${foggResult.score}} \\quad (\\text{${foggResult.level}})$$
- **Otomatisasi Lally ($A(t)$)**:
$$A(${automaticityResult.days}) = \\left(1 - e^{-${automaticityResult.days}/22}\\right) \\times 100\\% = \\mathbf{${formatDecimalID(automaticityResult.percent, 1)}\\%} \\quad (\\text{${automaticityResult.stageLabel}})$$
- Faktor paling rendah saat ini: **${foggResult.bottleneckLabel}**.`}
                />
              )}

              {formulaTab === 'guide' && (
                <div className="space-y-3">
                  <div>
                    <h4 className="text-sm font-bold text-[#1F2329] dark:text-[#F3F4F6]">
                      Panduan Angka Pasti Pengurangan (Patokan Nilai Awal 10)
                    </h4>
                    <p className="text-xs text-[#6B7280] dark:text-[#9CA3AF] mt-0.5 leading-relaxed">
                      Gunakan angka bulat kelipatan <strong>10%</strong> agar mudah dihitung. Persentase{' '}
                      <strong>O (cegah)</strong> dan <strong>D (deteksi)</strong> boleh diisi berbeda
                      sesuai tindakan yang kamu lakukan.
                    </p>
                  </div>

                  <div className="overflow-x-auto rounded-xl border border-[#E5E7EB] dark:border-[#2E3035] bg-white dark:bg-[#18191A]">
                    <table className="w-full text-xs text-left">
                      <thead className="bg-[#F5F6F8] dark:bg-[#23252A] text-[#4B5563] dark:text-[#D1D5DB]">
                        <tr>
                          <th className="px-3 py-2.5 font-semibold whitespace-nowrap">%</th>
                          <th className="px-3 py-2.5 font-semibold whitespace-nowrap text-center">
                            Skor
                          </th>
                          <th className="px-3 py-2.5 font-semibold">Contoh untuk O (cegah)</th>
                          <th className="px-3 py-2.5 font-semibold">Contoh untuk D (deteksi)</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#F0F1F4] dark:divide-[#2A2C31] tabular-nums">
                        {BASE_10_REDUCTION_GUIDE.map((row) => (
                          <tr key={row.pct}>
                            <td className="px-3 py-2.5 font-bold text-[#1E3A5F] dark:text-sky-300 whitespace-nowrap">
                              {row.pct}%
                            </td>
                            <td className="px-3 py-2.5 font-bold text-center text-[#1F2329] dark:text-[#F3F4F6] whitespace-nowrap">
                              {row.score}
                            </td>
                            <td className="px-3 py-2.5 text-[#4B5563] dark:text-[#D1D5DB]">
                              {row.noteO}
                            </td>
                            <td className="px-3 py-2.5 text-[#4B5563] dark:text-[#D1D5DB]">
                              {row.noteD}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>

            {/* Modal Footer */}
            <div className="shrink-0 flex items-center justify-between gap-3 px-4 sm:px-5 py-3 border-t border-[#E5E7EB] dark:border-[#2E3035] bg-[#FAFAFB] dark:bg-[#18191A]">
              <p className="text-[11px] text-[#6B7280] dark:text-[#9CA3AF]">
                Contoh angka mengikuti data yang sedang dipilih.
              </p>
              <button
                type="button"
                onClick={() => setShowFormulaInfo(false)}
                className="px-3.5 py-1.5 rounded-xl bg-[#1E3A5F] dark:bg-sky-600 text-white text-xs font-semibold hover:opacity-95 cursor-pointer shrink-0"
              >
                Tutup
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
