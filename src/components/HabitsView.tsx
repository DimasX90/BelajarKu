import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Bell,
  BookOpen,
  Brain,
  CalendarPlus,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Clock,
  Code2,
  Download,
  Droplets,
  Dumbbell,
  Edit3,
  ExternalLink,
  Eye,
  FileSpreadsheet,
  Flame,
  Heart,
  Minus,
  Moon,
  PenTool,
  Play,
  Plus,
  ShieldAlert,
  Sparkles,
  Target,
  Trash2,
  X,
} from 'lucide-react';
import {
  type AppNotificationPermission,
  getNotificationPermissionState,
  requestAppNotificationPermission,
  sendSystemNotification,
} from '../utils/notifications';
import type {
  DayOfWeek,
  HabitColor,
  HabitGoalItem,
  HabitIconName,
  HabitItem,
  HabitReminderTime,
  HabitRiskLogEntry,
  TemporaryRiskBoost,
  TemporaryRiskEvent,
} from '../types/planner';
import {
  buildHabitLogRows,
  calculateDailyHabitLoadingProgress,
  calculateHabitStats,
  formatHabitDayTimesSummary,
  formatHabitFrequencyLabel,
  formatHabitSlotsSummary,
  formatHabitTimeDot,
  generateHabitICSContent,
  generateHabitLogsCSV,
  getHabitCalendarEvents,
  getHabitCircleProgress,
  getHabitDailyProgress,
  getHabitTreeStage,
  getLocalDateKey,
  isHabitScheduledOnDate,
} from '../utils/plannerLogic';
import { generateHabitLogsXLSX } from '../utils/spreadsheetExport';
import {
  computeHabitRiskSummary,
  formatPercentID,
  formatScoreID,
  getTemporaryRiskBoostStatus,
} from '../utils/habitRiskLogic';
import { GoalsView } from './GoalsView';
import { HabitRiskView } from './HabitRiskView';

interface HabitsViewProps {
  habits: HabitItem[];
  goals: HabitGoalItem[];
  riskLogs: HabitRiskLogEntry[];
  onToggleDate: (habitId: string, dateKey: string) => void;
  onToggleSlot: (habitId: string, dateKey: string, slotId: string) => void;
  onStepCount: (habitId: string, dateKey: string, delta: 1 | -1) => void;
  onOpenNewHabit: () => void;
  onQuickAddSholat5?: () => void;
  onEditHabit: (habit: HabitItem) => void;
  onDeleteHabit: (habitId: string) => void;
  onOpenNewGoal: () => void;
  onEditGoal: (goal: HabitGoalItem) => void;
  onDeleteGoal: (goalId: string) => void;
  onToggleGoalCompleted: (goalId: string) => void;
  onToggleGoalMilestone: (goalId: string, milestoneId: string) => void;
  onAddGoalNote?: (goalId: string, text: string) => void;
  onDeleteGoalNote?: (goalId: string, noteId: string) => void;
  onConvertMilestoneToNote?: (goalId: string, milestoneId: string) => void;
  onSaveRiskLog: (entry: HabitRiskLogEntry) => void;
  onUpdateRiskLog: (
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
  onDeleteRiskLog: (logId: string) => void;
  onDeleteRiskLogsByIds?: (logIds: string[], scopeLabel?: string) => void;
  onClearAllRiskLogs: () => void;
  tempRiskBoost?: TemporaryRiskBoost | null;
  onActivateTempRiskBoost?: (boost: TemporaryRiskBoost) => void;
  onClearTempRiskBoost?: () => void;
  tempRiskEvents?: TemporaryRiskEvent[];
  onAddTempRiskEvent?: (evt: TemporaryRiskEvent) => void;
  onDeleteTempRiskEvent?: (eventId: string) => void;
  onClearTempRiskEventsForDate?: (dateKey: string) => void;
  onStartPomodoroForHabit: (habit: HabitItem) => void;
  onNotify?: (title: string, message: string, variant?: 'success' | 'info' | 'warning') => void;
  geminiApiKey?: string;
}

const PASTEL_ICON_BG: Record<HabitColor, string> = {
  rose: 'bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300',
  amber: 'bg-amber-100 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300',
  emerald: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300',
  sky: 'bg-sky-100 text-sky-700 dark:bg-sky-950/60 dark:text-sky-300',
  violet: 'bg-violet-100 text-violet-700 dark:bg-violet-950/60 dark:text-violet-300',
  orange: 'bg-orange-100 text-orange-700 dark:bg-orange-950/60 dark:text-orange-300',
};

const PASTEL_CHECK_BG: Record<HabitColor, string> = {
  rose: 'bg-rose-500 border-rose-500 text-white',
  amber: 'bg-amber-500 border-amber-500 text-white',
  emerald: 'bg-emerald-500 border-emerald-500 text-white',
  sky: 'bg-sky-500 border-sky-500 text-white',
  violet: 'bg-violet-500 border-violet-500 text-white',
  orange: 'bg-orange-500 border-orange-500 text-white',
};

const HABIT_RISK_BADGE_STYLE = {
  Rendah: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800/60',
  Sedang: 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800/60',
  Tinggi: 'bg-[#FFF3F1] text-[#C93F2E] border-[#DE4C3A]/35 dark:bg-[#2F1D1B] dark:text-[#FCA5A5] dark:border-[#DE4C3A]/40',
} as const;

const DAY_NAMES_SHORT_ID = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'];
const MONTH_NAMES_SHORT_ID = [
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

function formatReadableToday(dateKey: string): string {
  const [y, m, d] = dateKey.split('-').map(Number);
  if (!y || !m || !d) return dateKey;
  const date = new Date(y, m - 1, d, 12, 0, 0);
  const dayName = DAY_NAMES_SHORT_ID[date.getDay()] || '';
  const monthName = MONTH_NAMES_SHORT_ID[m - 1] || '';
  return `${dayName}, ${d} ${monthName} ${y}`;
}

function doesHabitMatchReminderFilter(
  habit: HabitItem,
  filter: 'ALL' | HabitReminderTime
): boolean {
  if (filter === 'ALL') return true;
  if (habit.targetType === 'count' && habit.dailySlots && habit.dailySlots.length > 0) {
    return habit.dailySlots.some((slot) => {
      const m = slot.time?.trim().match(/^(\d{1,2})[:.](\d{2})$/);
      if (!m) return habit.reminderTime === filter;
      const hour = parseInt(m[1], 10);
      if (filter === 'Pagi') return hour < 11;
      if (filter === 'Siang') return hour >= 11 && hour < 18;
      return hour >= 18;
    });
  }
  return habit.reminderTime === filter;
}

function getNextPendingSlotInfo(
  habit: HabitItem,
  completedSlotIds: string[]
): { label: string; timeDot: string } | null {
  const slots = habit.dailySlots;
  if (!slots || slots.length === 0) return null;
  const pending = slots.filter((s) => !completedSlotIds.includes(s.id));
  if (pending.length === 0) return null;

  const now = new Date();
  const nowMinutes = now.getHours() * 60 + now.getMinutes();

  for (const slot of pending) {
    const m = slot.time?.trim().match(/^(\d{1,2})[:.](\d{2})$/);
    if (!m) continue;
    const slotMin = parseInt(m[1], 10) * 60 + parseInt(m[2], 10);
    if (slotMin >= nowMinutes) {
      return {
        label: slot.label,
        timeDot: formatHabitTimeDot(slot.time),
      };
    }
  }

  const firstPending = pending[0];
  return {
    label: firstPending.label,
    timeDot: formatHabitTimeDot(firstPending.time),
  };
}

function renderHabitIcon(name: HabitIconName) {
  const cls = 'w-5 h-5';
  switch (name) {
    case 'moon':
      return <Moon className={cls} />;
    case 'heart':
      return <Heart className={cls} />;
    case 'book':
      return <BookOpen className={cls} />;
    case 'brain':
      return <Brain className={cls} />;
    case 'droplets':
      return <Droplets className={cls} />;
    case 'code':
      return <Code2 className={cls} />;
    case 'dumbbell':
      return <Dumbbell className={cls} />;
    case 'pen':
      return <PenTool className={cls} />;
    case 'clock':
      return <Clock className={cls} />;
    default:
      return <Sparkles className={cls} />;
  }
}

const LiveProgressBarSvg: React.FC<{
  percent: number;
  isComplete?: boolean;
  label: string;
}> = ({ percent, isComplete = false, label }) => {
  const clamped = Math.max(0, Math.min(100, percent));
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={clamped}
      className="w-full h-2.5 rounded-full overflow-hidden bg-[#EAECEF] dark:bg-[#2A2C31]"
    >
      <svg
        viewBox="0 0 100 10"
        preserveAspectRatio="none"
        aria-hidden="true"
        className="block w-full h-full"
      >
        <rect
          x="0"
          y="0"
          width={clamped}
          height="10"
          className={`transition-all duration-500 ease-out ${
            isComplete ? 'fill-emerald-500' : 'fill-[#DE4C3A]'
          }`}
        />
      </svg>
    </div>
  );
};

const MiniProgressRing: React.FC<{ percent: number }> = ({ percent }) => {
  const clamped = Math.max(0, Math.min(100, percent));
  const r = 8;
  const c = 2 * Math.PI * r;
  const offset = c * (1 - clamped / 100);
  return (
    <svg className="w-5 h-5 -rotate-90 shrink-0" viewBox="0 0 20 20" aria-hidden="true">
      <circle
        cx="10"
        cy="10"
        r={r}
        fill="none"
        strokeWidth="2.5"
        className="stroke-[#E5E7EB] dark:stroke-[#34363C]"
      />
      <circle
        cx="10"
        cy="10"
        r={r}
        fill="none"
        strokeWidth="2.5"
        strokeLinecap="round"
        strokeDasharray={c}
        strokeDashoffset={offset}
        className={`transition-all duration-500 ease-out ${
          clamped >= 100 ? 'stroke-emerald-500' : clamped >= 50 ? 'stroke-[#DE4C3A]' : 'stroke-amber-500'
        }`}
      />
    </svg>
  );
};

export const HabitsView: React.FC<HabitsViewProps> = ({
  habits,
  goals,
  riskLogs,
  onToggleDate,
  onToggleSlot,
  onStepCount,
  onOpenNewHabit,
  onQuickAddSholat5,
  onEditHabit,
  onDeleteHabit,
  onOpenNewGoal,
  onEditGoal,
  onDeleteGoal,
  onToggleGoalCompleted,
  onToggleGoalMilestone,
  onAddGoalNote,
  onDeleteGoalNote,
  onConvertMilestoneToNote,
  onSaveRiskLog,
  onUpdateRiskLog,
  onDeleteRiskLog,
  onDeleteRiskLogsByIds,
  onClearAllRiskLogs,
  tempRiskBoost = null,
  onActivateTempRiskBoost,
  onClearTempRiskBoost,
  tempRiskEvents = [],
  onAddTempRiskEvent,
  onDeleteTempRiskEvent,
  onClearTempRiskEventsForDate,
  onStartPomodoroForHabit,
  onNotify,
  geminiApiKey,
}) => {
  const [activeSubTab, setActiveSubTab] = useState<'habits' | 'goals' | 'risk'>('habits');
  const [boostNowMs, setBoostNowMs] = useState(() => Date.now());
  useEffect(() => {
    if (!tempRiskBoost) return;
    setBoostNowMs(Date.now());
    const id = window.setInterval(() => setBoostNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [tempRiskBoost]);
  const boostStatus = getTemporaryRiskBoostStatus(tempRiskBoost, boostNowMs);
  const activeBoostPct = boostStatus.isActive && tempRiskBoost ? tempRiskBoost.increasePct : 0;
  const [riskInitialGoalId, setRiskInitialGoalId] = useState<string | null>(null);
  const [riskInitialHabitId, setRiskInitialHabitId] = useState<string | null>(null);
  const [reminderFilter, setReminderFilter] = useState<'ALL' | HabitReminderTime>('ALL');
  const [calendarSyncHabit, setCalendarSyncHabit] = useState<HabitItem | null>(null);
  const [showHabitProgressPanel, setShowHabitProgressPanel] = useState(false);
  const [selectedProgressHabitId, setSelectedProgressHabitId] = useState<string | null>(null);
  const progressScrollContainerRef = useRef<HTMLDivElement | null>(null);
  const scrollProgressPane = (target: 'list' | 'card') => {
    const container = progressScrollContainerRef.current;
    if (!container) return;
    if (target === 'list') {
      container.scrollTo({ left: 0, behavior: 'smooth' });
      return;
    }
    const maxScroll = Math.max(0, container.scrollWidth - container.clientWidth);
    if (maxScroll > 0) {
      container.scrollTo({ left: maxScroll, behavior: 'smooth' });
    }
  };
  const [notifPerm, setNotifPerm] = useState<AppNotificationPermission>(() =>
    getNotificationPermissionState()
  );
  const todayKey = getLocalDateKey();
  const todayDayOfWeek = useMemo(() => {
    const [y, m, d] = todayKey.split('-').map(Number);
    if (!y || !m || !d) return new Date().getDay() as DayOfWeek;
    return new Date(y, m - 1, d, 12, 0, 0).getDay() as DayOfWeek;
  }, [todayKey]);

  const hasWorship5Habit = useMemo(
    () =>
      habits.some(
        (h) =>
          h.targetType === 'count' &&
          (h.dailySlots?.length || h.dailyTargetCount || 0) >= 5 &&
          (h.category.toLowerCase().includes('ibadah') ||
            h.name.toLowerCase().includes('sholat'))
      ),
    [habits]
  );

  const handleEnableHabitNotifications = async () => {
    const current = getNotificationPermissionState();
    if (current === 'unsupported') {
      onNotify?.(
        'Notifikasi Tidak Didukung',
        'Browser ini tidak mendukung notifikasi sistem. Gunakan Sinkron Kalender (.ICS) untuk alarm Google Calendar.',
        'warning'
      );
      return;
    }
    if (current === 'denied') {
      onNotify?.(
        'Izin Notifikasi Diblokir',
        'Aktifkan izin Notifikasi di setelan situs browser agar pengingat ibadah 5 waktu muncul otomatis.',
        'warning'
      );
      return;
    }
    const perm = await requestAppNotificationPermission();
    setNotifPerm(perm);
    if (perm === 'granted') {
      await sendSystemNotification({
        title: 'Pengingat Kebiasaan & Ibadah Aktif',
        body: 'Notifikasi BelajarKu siap mengingatkan jadwal ibadah dan kebiasaan harian Anda tepat waktu.',
        tag: 'belajarku-habit-notif-enabled',
      });
      onNotify?.(
        'Notifikasi Pengingat Aktif',
        'Pengingat jadwal kebiasaan & ibadah 5 waktu kini aktif di perangkat Anda.',
        'success'
      );
    }
  };

  const statsSummary = useMemo(() => {
    const completedToday = habits.filter((h) => getHabitDailyProgress(h, todayKey).isDone).length;
    const allStats = habits.map((h) =>
      calculateHabitStats(h.completedDates, new Date(), h.frequency, h.scheduledDays)
    );
    const avgConsistency =
      allStats.length > 0
        ? Math.round(allStats.reduce((sum, s) => sum + s.consistency7d, 0) / allStats.length)
        : 0;
    const topBestStreak =
      allStats.length > 0 ? Math.max(...allStats.map((s) => s.bestStreak)) : 0;

    return {
      completedToday,
      total: habits.length,
      avgConsistency,
      topBestStreak,
    };
  }, [habits, todayKey]);

  const dailyLoading = useMemo(
    () => calculateDailyHabitLoadingProgress(habits, todayKey),
    [habits, todayKey]
  );

  const visibleHabits = useMemo(
    () => habits.filter((h) => doesHabitMatchReminderFilter(h, reminderFilter)),
    [habits, reminderFilter]
  );

  const liveSheetRows = useMemo(
    () => buildHabitLogRows(visibleHabits, todayKey),
    [visibleHabits, todayKey]
  );

  const downloadHabitsICS = (targetHabits: HabitItem[], filename: string) => {
    if (targetHabits.length === 0) return 0;
    const ics = generateHabitICSContent(targetHabits);
    const eventCount = targetHabits.reduce(
      (sum, h) => sum + getHabitCalendarEvents(h).length,
      0
    );
    const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
    return eventCount;
  };

  const handleOneClickSyncHabit = (habit: HabitItem) => {
    const slug = habit.name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || habit.id;
    const count = downloadHabitsICS([habit], `kalender-${slug}.ics`);
    setCalendarSyncHabit(habit);
    onNotify?.(
      'File Kalender Siap Diimpor',
      `${count} jadwal pengingat untuk "${habit.name}" dikemas dalam 1 file .ICS.`,
      'success'
    );
  };

  const handleBulkExportHabitICS = () => {
    const count = downloadHabitsICS(habits, `jadwal-kebiasaan-${todayKey}.ics`);
    if (count > 0) {
      onNotify?.(
        'Semua Kebiasaan Diekspor',
        `${count} jadwal pengingat (termasuk ibadah multi-waktu) tersimpan dalam file .ICS.`,
        'success'
      );
    }
  };

  const handleExportXLSX = () => {
    const bytes = generateHabitLogsXLSX(habits, todayKey);
    const blob = new Blob([new Uint8Array(bytes)], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `log-kebiasaan-${todayKey}.xlsx`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleExportCSV = () => {
    const csv = generateHabitLogsCSV(habits, todayKey);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `log-kebiasaan-${todayKey}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const calendarEventsForModal = useMemo(
    () => (calendarSyncHabit ? getHabitCalendarEvents(calendarSyncHabit) : []),
    [calendarSyncHabit]
  );

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="min-w-0">
          <h1 className="text-2xl font-bold tracking-tight text-[#1F2329] dark:text-[#F3F4F6]">
            {activeSubTab === 'goals'
              ? 'Tujuan & Target Jangka Panjang'
              : activeSubTab === 'risk'
                ? 'Analisis Peluang & Risiko Kebiasaan'
                : 'Habit Tracker & Konsistensi Belajar'}
          </h1>
          <p className="text-sm text-[#6B7280] dark:text-[#9CA3AF] mt-1 max-w-xl">
            {activeSubTab === 'goals'
              ? 'Tetapkan target mingguan atau bulanan yang terhubung langsung dengan kebiasaan harian Anda.'
              : activeSubTab === 'risk'
                ? 'Ukur peluang terlewat dari riwayat nyata kebiasaan Anda, simulasi langkah perbaikan, dan simpan log evaluasi.'
                : 'Catat rutinitas belajar maupun ibadah beberapa kali sehari, pantau progres langsung, dan sinkronkan ke Google Calendar.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {activeSubTab === 'habits' ? (
            <>
              {!hasWorship5Habit && onQuickAddSholat5 && (
                <button
                  type="button"
                  onClick={onQuickAddSholat5}
                  className="inline-flex items-center gap-2 px-3.5 py-2.5 rounded-xl border border-emerald-500/40 bg-emerald-50 dark:bg-emerald-950/30 text-sm font-medium text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-950/50 transition-colors whitespace-nowrap shrink-0 cursor-pointer min-h-[44px]"
                >
                  <Moon className="w-4 h-4 shrink-0" />
                  <span>+ Sholat 5 Waktu</span>
                </button>
              )}

              <button
                type="button"
                onClick={handleBulkExportHabitICS}
                disabled={habits.length === 0}
                className="inline-flex items-center gap-2 px-3.5 py-2.5 rounded-xl border border-[#E5E7EB] dark:border-[#2E3035] bg-white dark:bg-[#1E1F22] text-sm font-medium text-[#1F2329] dark:text-[#F3F4F6] hover:bg-[#F5F6F8] dark:hover:bg-[#26282C] disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer min-h-[44px]"
              >
                <CalendarPlus className="w-4 h-4 text-[#DE4C3A] shrink-0" />
                <span>Sinkron Semua (.ICS)</span>
              </button>

              <button
                type="button"
                onClick={onOpenNewHabit}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#DE4C3A] text-white text-sm font-medium hover:bg-[#C93F2E] transition-colors whitespace-nowrap shrink-0 cursor-pointer min-h-[44px]"
              >
                <Plus className="w-4 h-4 shrink-0" />
                <span>Kebiasaan Baru</span>
              </button>
            </>
          ) : activeSubTab === 'goals' ? (
            <button
              type="button"
              onClick={onOpenNewGoal}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#DE4C3A] text-white text-sm font-medium hover:bg-[#C93F2E] transition-colors whitespace-nowrap shrink-0 cursor-pointer min-h-[44px]"
            >
              <Plus className="w-4 h-4 shrink-0" />
              <span>Tujuan Baru</span>
            </button>
          ) : null}
        </div>
      </div>

      {/* Dedicated Sub-Menu Switcher: Kebiasaan vs Tujuan (Goals) vs Analisis Risiko */}
      <div
        role="tablist"
        aria-label="Sub-menu kebiasaan, tujuan, dan analisis risiko"
        className="grid grid-cols-3 sm:inline-flex items-center gap-1 p-1 rounded-xl bg-[#EAECEF] dark:bg-[#24262B] w-full sm:w-auto"
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeSubTab === 'habits'}
          onClick={() => setActiveSubTab('habits')}
          className={`inline-flex flex-col sm:flex-row items-center justify-center gap-1 sm:gap-2 px-2 sm:px-4 py-2 sm:py-2.5 rounded-lg text-xs sm:text-sm font-medium transition-colors cursor-pointer min-h-[46px] sm:min-h-[40px] min-w-0 ${
            activeSubTab === 'habits'
              ? 'bg-white dark:bg-[#1E1F22] text-[#1F2329] dark:text-[#F3F4F6] shadow-xs'
              : 'text-[#6B7280] dark:text-[#9CA3AF] hover:text-[#1F2329] dark:hover:text-[#F3F4F6]'
          }`}
        >
          <Flame className={`w-4 h-4 shrink-0 ${activeSubTab === 'habits' ? 'text-[#DE4C3A]' : ''}`} />
          <span className="truncate">Kebiasaan</span>
          <span className="hidden sm:inline text-xs text-[#6B7280] dark:text-[#9CA3AF] tabular-nums">
            ({habits.length})
          </span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeSubTab === 'goals'}
          onClick={() => setActiveSubTab('goals')}
          className={`inline-flex flex-col sm:flex-row items-center justify-center gap-1 sm:gap-2 px-2 sm:px-4 py-2 sm:py-2.5 rounded-lg text-xs sm:text-sm font-medium transition-colors cursor-pointer min-h-[46px] sm:min-h-[40px] min-w-0 ${
            activeSubTab === 'goals'
              ? 'bg-white dark:bg-[#1E1F22] text-[#1F2329] dark:text-[#F3F4F6] shadow-xs'
              : 'text-[#6B7280] dark:text-[#9CA3AF] hover:text-[#1F2329] dark:hover:text-[#F3F4F6]'
          }`}
        >
          <Target className={`w-4 h-4 shrink-0 ${activeSubTab === 'goals' ? 'text-[#DE4C3A]' : ''}`} />
          <span className="sm:hidden truncate">Tujuan</span>
          <span className="hidden sm:inline whitespace-nowrap">Tujuan (Goals)</span>
          <span className="hidden sm:inline text-xs text-[#6B7280] dark:text-[#9CA3AF] tabular-nums">
            ({goals.length})
          </span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeSubTab === 'risk'}
          onClick={() => setActiveSubTab('risk')}
          className={`inline-flex flex-col sm:flex-row items-center justify-center gap-1 sm:gap-2 px-2 sm:px-4 py-2 sm:py-2.5 rounded-lg text-xs sm:text-sm font-medium transition-colors cursor-pointer min-h-[46px] sm:min-h-[40px] min-w-0 ${
            activeSubTab === 'risk'
              ? 'bg-white dark:bg-[#1E1F22] text-[#1F2329] dark:text-[#F3F4F6] shadow-xs'
              : 'text-[#6B7280] dark:text-[#9CA3AF] hover:text-[#1F2329] dark:hover:text-[#F3F4F6]'
          }`}
        >
          <ShieldAlert className={`w-4 h-4 shrink-0 ${activeSubTab === 'risk' ? 'text-[#DE4C3A]' : ''}`} />
          <span className="sm:hidden truncate">Risiko</span>
          <span className="hidden sm:inline whitespace-nowrap">Analisis Risiko</span>
          {riskLogs.length > 0 && (
            <span className="hidden sm:inline text-xs text-[#6B7280] dark:text-[#9CA3AF] tabular-nums">
              ({riskLogs.length})
            </span>
          )}
        </button>
      </div>

      {activeSubTab !== 'risk' && boostStatus.isActive && tempRiskBoost && (
        <div className="rounded-xl border border-amber-300/80 dark:border-amber-700/60 bg-amber-50/90 dark:bg-amber-950/35 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-amber-900 dark:text-amber-200 tabular-nums">
            <ShieldAlert className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
            <span className="font-semibold">
              {tempRiskBoost.label} (+{tempRiskBoost.increasePct}%)
            </span>
            <span className="opacity-80">· Sisa {boostStatus.remainingLabel}</span>
          </div>
          {onClearTempRiskBoost && (
            <button
              type="button"
              onClick={onClearTempRiskBoost}
              className="px-2.5 py-1 rounded-lg bg-white dark:bg-[#1E1F22] border border-amber-300 dark:border-amber-700 text-[11px] font-semibold text-amber-800 dark:text-amber-200 hover:bg-amber-100/60 dark:hover:bg-amber-900/30 cursor-pointer"
            >
              Kembali Normal
            </button>
          )}
        </div>
      )}

      {activeSubTab === 'goals' ? (
        <GoalsView
          goals={goals}
          habits={habits}
          onOpenNewGoal={onOpenNewGoal}
          onEditGoal={onEditGoal}
          onDeleteGoal={onDeleteGoal}
          onToggleGoalCompleted={onToggleGoalCompleted}
          onToggleMilestone={onToggleGoalMilestone}
          onAddGoalNote={onAddGoalNote}
          onDeleteGoalNote={onDeleteGoalNote}
          onConvertMilestoneToNote={onConvertMilestoneToNote}
          onToggleHabitToday={onToggleDate}
          onGoToHabits={() => setActiveSubTab('habits')}
          tempRiskBoostPct={activeBoostPct}
          onAnalyzeGoalRisk={(goalId) => {
            setRiskInitialHabitId(null);
            setRiskInitialGoalId(goalId);
            setActiveSubTab('risk');
          }}
        />
      ) : activeSubTab === 'risk' ? (
        <HabitRiskView
          habits={habits}
          goals={goals}
          initialHabitId={riskInitialHabitId}
          onClearInitialHabit={() => setRiskInitialHabitId(null)}
          initialGoalId={riskInitialGoalId}
          onClearInitialGoal={() => setRiskInitialGoalId(null)}
          riskLogs={riskLogs}
          tempRiskBoost={tempRiskBoost}
          onActivateTempRiskBoost={onActivateTempRiskBoost}
          onClearTempRiskBoost={onClearTempRiskBoost}
          tempRiskEvents={tempRiskEvents}
          onAddTempRiskEvent={onAddTempRiskEvent}
          onDeleteTempRiskEvent={onDeleteTempRiskEvent}
          onClearTempRiskEventsForDate={onClearTempRiskEventsForDate}
          onSaveLog={onSaveRiskLog}
          onUpdateLog={onUpdateRiskLog}
          onDeleteLog={onDeleteRiskLog}
          onDeleteLogsByIds={onDeleteRiskLogsByIds}
          onClearAllLogs={onClearAllRiskLogs}
          onGoToHabits={() => setActiveSubTab('habits')}
          onGoToGoals={() => setActiveSubTab('goals')}
          geminiApiKey={geminiApiKey}
        />
      ) : (
        <>
      {/* Live Daily Schedule Loading Progress */}
      <section
        aria-label="Loading Progres Jadwal Hari Ini"
        className="rounded-2xl border border-[#E5E7EB] dark:border-[#2E3035] bg-white dark:bg-[#1E1F22] p-5 space-y-3"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-sm font-semibold text-[#1F2329] dark:text-[#F3F4F6]">
                Progres Jadwal Hari Ini (Live)
              </h2>
              <span className="text-xs text-[#6B7280] dark:text-[#9CA3AF]">
                · {formatReadableToday(todayKey)}
              </span>
            </div>
            <p className="text-xs text-[#6B7280] dark:text-[#9CA3AF] mt-0.5">
              {dailyLoading.statusLabel}
              {dailyLoading.extraCompletedCount > 0 && dailyLoading.scheduledCount > 0
                ? ` (+${dailyLoading.extraCompletedCount} kebiasaan di luar jadwal)`
                : ''}
            </p>
          </div>

          <div className="flex items-baseline gap-2 tabular-nums">
            <span className="text-xs font-medium text-[#6B7280] dark:text-[#9CA3AF]">
              {dailyLoading.scheduledCount > 0
                ? `${dailyLoading.completedScheduledCount}/${dailyLoading.scheduledCount} terjadwal`
                : `${dailyLoading.completedTotalCount}/${dailyLoading.totalCount} total`}
            </span>
            <span
              data-testid="daily-loading-percent"
              className={`text-xl font-bold ${
                dailyLoading.percent >= 100 && dailyLoading.totalCount > 0
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : 'text-[#DE4C3A]'
              }`}
            >
              {dailyLoading.percent}%
            </span>
          </div>
        </div>

        <LiveProgressBarSvg
          percent={dailyLoading.percent}
          isComplete={dailyLoading.percent >= 100 && dailyLoading.totalCount > 0}
          label="Loading progres jadwal kebiasaan hari ini"
        />
      </section>

      {/* 3-Column Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="rounded-2xl border border-[#E5E7EB] dark:border-[#2E3035] bg-white dark:bg-[#1E1F22] p-4">
          <p className="text-xs text-[#6B7280] dark:text-[#9CA3AF]">Ceklis Hari Ini</p>
          <p className="text-2xl font-bold text-[#1F2329] dark:text-[#F3F4F6] mt-1 tabular-nums">
            {statsSummary.completedToday}/{statsSummary.total}
          </p>
        </div>
        <div className="rounded-2xl border border-[#E5E7EB] dark:border-[#2E3035] bg-white dark:bg-[#1E1F22] p-4">
          <p className="text-xs text-[#6B7280] dark:text-[#9CA3AF]">Konsistensi 7 Hari</p>
          <p className="text-2xl font-bold text-[#1F2329] dark:text-[#F3F4F6] mt-1 tabular-nums">
            {statsSummary.avgConsistency}%
          </p>
        </div>
        <div className="rounded-2xl border border-[#E5E7EB] dark:border-[#2E3035] bg-white dark:bg-[#1E1F22] p-4">
          <p className="text-xs text-[#6B7280] dark:text-[#9CA3AF]">Rekor Streak Terbaik</p>
          <p className="text-2xl font-bold text-[#DE4C3A] mt-1 tabular-nums">
            {statsSummary.topBestStreak} hari
          </p>
        </div>
      </div>

      {/* Filter by reminder time + Notification permission button */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div
          className="inline-flex items-center gap-1 p-1 rounded-xl bg-[#EAECEF] dark:bg-[#24262B]"
          role="tablist"
          aria-label="Filter waktu pengingat kebiasaan"
        >
          {(['ALL', 'Pagi', 'Siang', 'Malam'] as const).map((slot) => (
            <button
              key={slot}
              type="button"
              role="tab"
              aria-selected={reminderFilter === slot}
              onClick={() => setReminderFilter(slot)}
              className={`px-3.5 py-2 rounded-lg text-xs font-medium transition-colors whitespace-nowrap cursor-pointer min-h-[36px] ${
                reminderFilter === slot
                  ? 'bg-white dark:bg-[#1E1F22] text-[#1F2329] dark:text-[#F3F4F6] shadow-xs'
                  : 'text-[#6B7280] dark:text-[#9CA3AF] hover:text-[#1F2329] dark:hover:text-[#F3F4F6]'
              }`}
            >
              {slot === 'ALL' ? 'Semua Waktu' : slot}
            </button>
          ))}
        </div>

        {notifPerm !== 'unsupported' && (
          <button
            type="button"
            onClick={handleEnableHabitNotifications}
            className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border text-xs font-medium transition-colors whitespace-nowrap cursor-pointer min-h-[38px] ${
              notifPerm === 'granted'
                ? 'border-emerald-500/35 bg-emerald-50/80 dark:bg-emerald-950/30 text-emerald-700 dark:text-emerald-300'
                : 'border-[#E5E7EB] dark:border-[#34363C] bg-white dark:bg-[#1E1F22] text-[#1F2329] dark:text-[#F3F4F6] hover:bg-[#F5F6F8] dark:hover:bg-[#26282C]'
            }`}
          >
            <Bell className={`w-3.5 h-3.5 shrink-0 ${notifPerm === 'granted' ? 'text-emerald-600 dark:text-emerald-400' : 'text-[#DE4C3A]'}`} />
            <span>
              {notifPerm === 'granted'
                ? 'Notif Jadwal Aktif'
                : notifPerm === 'denied'
                ? 'Cek Izin Notif'
                : 'Aktifkan Notif Pengingat'}
            </span>
          </button>
        )}
      </div>

      {/* Habit Cards */}
      {visibleHabits.length === 0 ? (
        <div className="rounded-2xl border border-[#E5E7EB] dark:border-[#2E3035] bg-white dark:bg-[#1E1F22] p-10 text-center">
          <p className="text-sm font-medium text-[#1F2329] dark:text-[#F3F4F6]">
            Belum ada kebiasaan pada filter ini
          </p>
          <button
            type="button"
            onClick={onOpenNewHabit}
            className="mt-4 inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#DE4C3A] text-white text-xs font-medium hover:bg-[#C93F2E] cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Tambah Kebiasaan</span>
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {visibleHabits.map((habit) => {
            const stats = calculateHabitStats(
              habit.completedDates,
              new Date(),
              habit.frequency,
              habit.scheduledDays
            );
            const dailyProg = getHabitDailyProgress(habit, todayKey);
            const doneToday = dailyProg.isDone;
            const scheduledToday = isHabitScheduledOnDate(
              habit.frequency,
              todayKey,
              habit.scheduledDays
            );
            const todayScheduledTime = scheduledToday
              ? formatHabitTimeDot(habit.dayTimes?.[todayDayOfWeek])
              : '';
            const treeStage = getHabitTreeStage(stats.currentStreak);
            const circleProgress = getHabitCircleProgress(
              doneToday,
              stats.currentStreak,
              habit.targetType === 'count' ? dailyProg.ratio : undefined
            );
            const dayTimesSummary = formatHabitDayTimesSummary(
              habit.frequency,
              habit.scheduledDays,
              habit.dayTimes
            );
            const slotsSummary = formatHabitSlotsSummary(habit);
            const hasAnyDayTime = stats.completedLast7.some(
              (day) =>
                day.scheduled !== false && Boolean(formatHabitTimeDot(habit.dayTimes?.[day.dayOfWeek]))
            );
            const isCountHabit = habit.targetType === 'count';
            const calendarEventsCount =
              isCountHabit ? Math.max(1, habit.dailySlots?.length || dailyProg.target) : 1;
            const habitRisk = computeHabitRiskSummary(
              habit,
              7,
              new Date(),
              7,
              7,
              activeBoostPct
            );

            return (
              <div
                key={habit.id}
                className="rounded-2xl border border-[#E5E7EB] dark:border-[#2E3035] bg-white dark:bg-[#1E1F22] p-5 flex flex-col justify-between gap-4"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-3.5 min-w-0">
                    <div
                      className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 ${PASTEL_ICON_BG[habit.color]}`}
                    >
                      {renderHabitIcon(habit.icon)}
                    </div>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-base font-semibold text-[#1F2329] dark:text-[#F3F4F6] truncate">
                          {habit.name}
                        </h3>
                        <span
                          className={`text-[11px] font-medium px-2 py-0.5 rounded-md ${
                            scheduledToday
                              ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300'
                              : 'bg-[#F3F4F6] text-[#6B7280] dark:bg-[#2A2C31] dark:text-[#9CA3AF]'
                          }`}
                        >
                          {scheduledToday
                            ? isCountHabit
                              ? `${dailyProg.count}/${dailyProg.target} hari ini`
                              : todayScheduledTime
                              ? `Terjadwal · ${todayScheduledTime}`
                              : 'Terjadwal Hari Ini'
                            : 'Di luar jadwal'}
                        </span>
                      </div>
                      <div className="mt-0.5 overflow-hidden text-xs leading-snug text-[#6B7280] dark:text-[#9CA3AF]">
                        <div className="flex flex-wrap items-baseline gap-y-0.5 -ml-3">
                          <span className="inline-flex items-center ml-3">{habit.category}</span>
                          <span className="inline-flex items-baseline ml-3">
                            <span aria-hidden="true" className="w-3 text-center -ml-3 select-none">
                              ·
                            </span>
                            {formatHabitFrequencyLabel(habit.frequency, habit.scheduledDays)}
                          </span>
                          {!isCountHabit && (
                            <span className="inline-flex items-center ml-3 whitespace-nowrap">
                              <span aria-hidden="true" className="w-3 text-center -ml-3 select-none">
                                ·
                              </span>
                              {habit.reminderTime}
                            </span>
                          )}
                          <span className="inline-flex items-center ml-3 whitespace-nowrap">
                            <span aria-hidden="true" className="w-3 text-center -ml-3 select-none">
                              ·
                            </span>
                            {habit.targetType === 'duration'
                              ? `${habit.targetMinutes || 20} menit`
                              : isCountHabit
                              ? `${dailyProg.target}x sehari`
                              : 'Ceklis harian'}
                          </span>
                        </div>
                      </div>
                      {(dayTimesSummary || slotsSummary) && (
                        <p className="mt-1 inline-flex items-center gap-1 text-[11px] font-medium text-[#DE4C3A] dark:text-[#F87171]">
                          <Clock className="w-3 h-3 shrink-0" />
                          <span>{isCountHabit ? slotsSummary : dayTimesSummary}</span>
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => onEditHabit(habit)}
                      aria-label={`Edit kebiasaan "${habit.name}"`}
                      className="p-2 rounded-lg text-[#6B7280] hover:bg-[#F5F6F8] dark:hover:bg-[#2C2E33] cursor-pointer"
                    >
                      <Edit3 className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteHabit(habit.id)}
                      aria-label={`Hapus kebiasaan "${habit.name}"`}
                      className="p-2 rounded-lg text-[#6B7280] hover:bg-red-50 dark:hover:bg-red-950/40 hover:text-red-600 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                {/* Multi-count / Worship Slot Tracker */}
                {isCountHabit && (() => {
                  const nextPendingSlot = getNextPendingSlotInfo(
                    habit,
                    dailyProg.completedSlotIds
                  );
                  return (
                    <div className="rounded-xl border border-[#E5E7EB] dark:border-[#2E3035] bg-[#F9FAFB] dark:bg-[#24262B] p-3 space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="min-w-0">
                          <span className="text-xs font-medium text-[#1F2329] dark:text-[#F3F4F6] tabular-nums">
                            Catatan Hari Ini: <strong>{dailyProg.count}/{dailyProg.target}</strong> kali
                          </span>
                          {nextPendingSlot && (
                            <p className="text-[11px] text-emerald-700 dark:text-emerald-400 mt-0.5 tabular-nums">
                              Berikutnya: <strong>{nextPendingSlot.label}</strong>
                              {nextPendingSlot.timeDot ? ` · ${nextPendingSlot.timeDot}` : ''}
                            </p>
                          )}
                        </div>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => onStepCount(habit.id, todayKey, -1)}
                            disabled={dailyProg.count <= 0}
                            aria-label={`Kurangi hitungan "${habit.name}"`}
                            className="w-8 h-8 rounded-lg border border-[#E5E7EB] dark:border-[#34363C] bg-white dark:bg-[#1E1F22] flex items-center justify-center text-[#1F2329] dark:text-[#F3F4F6] hover:bg-[#F0F1F4] dark:hover:bg-[#2C2E33] disabled:opacity-40 cursor-pointer"
                          >
                            <Minus className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onStepCount(habit.id, todayKey, 1)}
                            disabled={dailyProg.count >= dailyProg.target}
                            aria-label={`Tambah hitungan "${habit.name}"`}
                            className="w-8 h-8 rounded-lg border border-[#E5E7EB] dark:border-[#34363C] bg-white dark:bg-[#1E1F22] flex items-center justify-center text-[#1F2329] dark:text-[#F3F4F6] hover:bg-[#F0F1F4] dark:hover:bg-[#2C2E33] disabled:opacity-40 cursor-pointer"
                          >
                            <Plus className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                    {habit.dailySlots && habit.dailySlots.length > 0 && (
                      <div className="flex flex-wrap gap-1.5">
                        {habit.dailySlots.map((slot) => {
                          const checked = dailyProg.completedSlotIds.includes(slot.id);
                          const timeLabel = formatHabitTimeDot(slot.time);
                          return (
                            <button
                              key={slot.id}
                              type="button"
                              onClick={() => onToggleSlot(habit.id, todayKey, slot.id)}
                              aria-pressed={checked}
                              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium border transition-colors cursor-pointer min-h-[36px] ${
                                checked
                                  ? `${PASTEL_CHECK_BG[habit.color]} border-transparent`
                                  : 'bg-white dark:bg-[#1E1F22] border-[#E5E7EB] dark:border-[#34363C] text-[#1F2329] dark:text-[#F3F4F6] hover:bg-[#F0F1F4] dark:hover:bg-[#2C2E33]'
                              }`}
                            >
                              <span
                                className={`w-4 h-4 rounded flex items-center justify-center shrink-0 ${
                                  checked
                                    ? 'bg-white/25 text-white'
                                    : 'border border-[#C7CCD4] dark:border-[#4B505C]'
                                }`}
                              >
                                {checked && <Check className="w-3 h-3 stroke-[3]" />}
                              </span>
                              <span>{slot.label}</span>
                              {timeLabel && (
                                <span
                                  className={`text-[11px] tabular-nums ${
                                    checked ? 'text-white/90' : 'text-[#6B7280] dark:text-[#9CA3AF]'
                                  }`}
                                >
                                  {timeLabel}
                                </span>
                              )}
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                  );
                })()}

                {/* Per-habit Live Loading & Tree Stage */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-[11px] tabular-nums">
                    <span className="font-medium text-[#4B5563] dark:text-[#D1D5DB]">
                      {treeStage}
                    </span>
                    <span
                      className={`font-semibold ${
                        doneToday
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : 'text-[#6B7280] dark:text-[#9CA3AF]'
                      }`}
                    >
                      {circleProgress.label}
                    </span>
                  </div>
                  <LiveProgressBarSvg
                    percent={circleProgress.percent}
                    isComplete={doneToday}
                    label={`Progres kebiasaan ${habit.name}`}
                  />
                  {habitRisk && (
                    <div
                      className={`mt-2 rounded-xl border px-3 py-1.5 flex flex-wrap items-center justify-between gap-2 text-[11px] tabular-nums ${HABIT_RISK_BADGE_STYLE[habitRisk.category]}`}
                    >
                      <span className="inline-flex items-center gap-1.5 min-w-0">
                        <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
                        <span className="font-semibold">Risiko {habitRisk.category}</span>
                        <span className="opacity-85">· R = {formatScoreID(habitRisk.riskScore)}</span>
                        <span className="hidden sm:inline opacity-80">
                          · Aman 7h: {formatPercentID(habitRisk.streakSurvival, 0)}
                        </span>
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setRiskInitialGoalId(null);
                          setRiskInitialHabitId(habit.id);
                          setActiveSubTab('risk');
                        }}
                        className="font-semibold underline underline-offset-2 hover:opacity-80 cursor-pointer shrink-0"
                      >
                        Cek Risiko
                      </button>
                    </div>
                  )}
                </div>

                {/* 7-Day Weekly Grid */}
                <div>
                  <div className="grid grid-cols-7 gap-1.5">
                    {stats.completedLast7.map((day) => {
                      const isScheduled = day.scheduled !== false;
                      const formattedTime = isScheduled
                        ? formatHabitTimeDot(habit.dayTimes?.[day.dayOfWeek])
                        : '';
                      return (
                        <button
                          key={day.dateKey}
                          type="button"
                          onClick={() => onToggleDate(habit.id, day.dateKey)}
                          aria-label={`${habit.name} tanggal ${day.dateKey}: ${day.done ? 'Selesai' : 'Belum'}${
                            habit.frequency !== 'Harian' ? (isScheduled ? ' (Terjadwal)' : ' (Di luar jadwal)') : ''
                          }${formattedTime ? `, jam ${formattedTime}` : ''}`}
                          className="flex flex-col items-center gap-1 py-1.5 rounded-xl hover:bg-[#F5F6F8] dark:hover:bg-[#24262B] transition-colors cursor-pointer"
                        >
                          <span
                            className={`text-[11px] ${
                              isScheduled
                                ? 'font-medium text-[#1F2329] dark:text-[#E5E7EB]'
                                : 'text-[#9CA3AF] dark:text-[#6B7280]'
                            }`}
                          >
                            {day.label}
                          </span>
                          <span
                            className={`w-7 h-7 rounded-lg border flex items-center justify-center transition-colors ${
                              day.done
                                ? PASTEL_CHECK_BG[habit.color]
                                : isScheduled
                                ? 'border-[#C7CCD4] dark:border-[#4B505C] bg-transparent'
                                : 'border-dashed border-[#E5E7EB] dark:border-[#2E3035] bg-transparent opacity-55'
                            }`}
                          >
                            {day.done && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                          </span>
                          {hasAnyDayTime && (
                            <span
                              className={`text-[10px] leading-none tabular-nums min-h-[12px] ${
                                formattedTime
                                  ? 'font-medium text-[#DE4C3A] dark:text-[#F87171]'
                                  : 'text-transparent select-none'
                              }`}
                            >
                              {formattedTime || '00.00'}
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Streak metrics & Action Row */}
                <div className="pt-3 border-t border-[#F0F1F4] dark:border-[#2A2C31] flex flex-wrap items-center justify-between gap-3">
                  <div className="overflow-hidden text-xs text-[#6B7280] dark:text-[#9CA3AF] tabular-nums">
                    <div className="flex flex-wrap items-center gap-y-0.5 -ml-3">
                      <span className="inline-flex items-center gap-1 ml-3 font-medium text-[#1F2329] dark:text-[#F3F4F6]">
                        <Flame className="w-3.5 h-3.5 text-[#DE4C3A]" />
                        Streak: {stats.currentStreak} hari
                      </span>
                      <span className="inline-flex items-center ml-3">
                        <span aria-hidden="true" className="w-3 text-center -ml-3 select-none">
                          ·
                        </span>
                        Terbaik: {stats.bestStreak} hari
                      </span>
                      <span className="inline-flex items-center ml-3">
                        <span aria-hidden="true" className="w-3 text-center -ml-3 select-none">
                          ·
                        </span>
                        {stats.consistency7d}%
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleOneClickSyncHabit(habit)}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-[#E5E7EB] dark:border-[#34363C] text-xs font-medium text-[#1F2329] dark:text-[#F3F4F6] hover:bg-[#F5F6F8] dark:hover:bg-[#26282C] cursor-pointer min-h-[38px]"
                    >
                      <CalendarPlus className="w-3.5 h-3.5 text-[#DE4C3A]" />
                      <span>
                        {isCountHabit
                          ? `Sinkron ${calendarEventsCount} Waktu`
                          : 'Sinkron Kalender'}
                      </span>
                    </button>

                    {habit.targetType === 'duration' && (
                      <button
                        type="button"
                        onClick={() => onStartPomodoroForHabit(habit)}
                        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-[#E5E7EB] dark:border-[#34363C] text-xs font-medium text-[#1F2329] dark:text-[#F3F4F6] hover:bg-[#F5F6F8] dark:hover:bg-[#26282C] cursor-pointer min-h-[38px]"
                      >
                        <Play className="w-3.5 h-3.5 text-[#DE4C3A]" />
                        <span>Fokus {habit.targetMinutes || 20}m</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => onToggleDate(habit.id, todayKey)}
                      className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-medium transition-colors cursor-pointer min-h-[38px] ${
                        doneToday
                          ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                          : 'bg-[#DE4C3A] text-white hover:bg-[#C93F2E]'
                      }`}
                    >
                      <Check className="w-3.5 h-3.5" />
                      <span>
                        {isCountHabit
                          ? doneToday
                            ? `Tuntas ${dailyProg.target}/${dailyProg.target}`
                            : 'Tandai Semua'
                          : doneToday
                          ? 'Selesai Hari Ini'
                          : 'Ceklis Hari Ini'}
                      </span>
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Live Sheet Progress (HabitLog) + Progres Habit Toggle + Export */}
      <section
        aria-label="Sheet Progres Live (HabitLog)"
        className="rounded-2xl border border-[#E5E7EB] dark:border-[#2E3035] bg-white dark:bg-[#1E1F22] overflow-hidden"
      >
        <div
          className={`p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 ${
            showHabitProgressPanel ? 'border-b border-[#E5E7EB] dark:border-[#2E3035]' : ''
          }`}
        >
          <div className="min-w-0">
            <h2 className="text-base font-semibold text-[#1F2329] dark:text-[#F3F4F6]">
              Sheet Progres Live (HabitLog)
            </h2>
            <p className="text-xs text-[#6B7280] dark:text-[#9CA3AF] mt-0.5">
              Tekan <strong>Progres Habit</strong> untuk memilih kartu progres satuan, atau ekspor ke Excel/Sheets (.xlsx).
            </p>
          </div>

          <div className="flex flex-wrap items-center sm:justify-end gap-2 shrink-0">
            <button
              type="button"
              onClick={() =>
                setShowHabitProgressPanel((prev) => {
                  const next = !prev;
                  if (next && !liveSheetRows.some((r) => r.habitId === selectedProgressHabitId)) {
                    setSelectedProgressHabitId(liveSheetRows[0]?.habitId ?? null);
                  }
                  return next;
                })
              }
              disabled={liveSheetRows.length === 0}
              aria-expanded={showHabitProgressPanel}
              className={`inline-flex items-center justify-center gap-2 px-3.5 py-2.5 rounded-xl border text-sm font-medium transition-colors disabled:opacity-50 cursor-pointer whitespace-nowrap shrink-0 min-h-[42px] ${
                showHabitProgressPanel
                  ? 'border-[#DE4C3A] bg-[#DE4C3A]/10 text-[#DE4C3A] dark:bg-[#DE4C3A]/20 dark:text-[#F87171]'
                  : 'border-[#E5E7EB] dark:border-[#34363C] bg-white dark:bg-[#24262B] text-[#1F2329] dark:text-[#F3F4F6] hover:bg-[#F5F6F8] dark:hover:bg-[#2C2E33]'
              }`}
            >
              <Eye className="w-4 h-4 shrink-0" />
              <span>Progres Habit</span>
              {showHabitProgressPanel ? (
                <ChevronUp className="w-4 h-4 shrink-0" />
              ) : (
                <ChevronDown className="w-4 h-4 shrink-0" />
              )}
            </button>

            <button
              type="button"
              onClick={handleExportXLSX}
              disabled={habits.length === 0}
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-600 text-white text-sm font-medium hover:bg-emerald-700 disabled:opacity-50 cursor-pointer whitespace-nowrap shrink-0 min-h-[42px]"
            >
              <FileSpreadsheet className="w-4 h-4 shrink-0" />
              <span>Ekspor Sheets (.xlsx)</span>
            </button>

            <button
              type="button"
              onClick={handleExportCSV}
              disabled={habits.length === 0}
              className="inline-flex items-center justify-center gap-2 px-3.5 py-2.5 rounded-xl border border-[#E5E7EB] dark:border-[#34363C] bg-white dark:bg-[#24262B] text-sm font-medium text-[#1F2329] dark:text-[#F3F4F6] hover:bg-[#F5F6F8] dark:hover:bg-[#2C2E33] disabled:opacity-50 cursor-pointer whitespace-nowrap shrink-0 min-h-[42px]"
            >
              <span>CSV</span>
            </button>
          </div>
        </div>

        {showHabitProgressPanel && (
          <div className="p-3 sm:p-4 bg-[#F6F8F7] dark:bg-[#17181A]">
            {liveSheetRows.length === 0 ? (
              <div className="p-6 text-center text-xs text-[#6B7280] dark:text-[#9CA3AF]">
                Belum ada kebiasaan pada filter ini untuk ditampilkan.
              </div>
            ) : (() => {
              const rawSelectedIdx = liveSheetRows.findIndex(
                (r) => r.habitId === selectedProgressHabitId
              );
              const selectedIdx = rawSelectedIdx >= 0 ? rawSelectedIdx : 0;
              const selectedRow = liveSheetRows[selectedIdx];
              const selectedHabit = visibleHabits[selectedIdx];
              const labelCellClass =
                'px-3 py-2 text-[12px] font-medium text-[#6B7280] dark:text-[#9CA3AF] bg-[#FAFBFC] dark:bg-[#222428] border-r border-t border-[#E5E7EB] dark:border-[#2E3035] align-top break-words';
              const valueCellClass =
                'px-3 py-2 text-[13px] font-normal leading-[1.45] text-[#1F2329] dark:text-[#F3F4F6] border-t border-[#E5E7EB] dark:border-[#2E3035] align-top break-words';

              return (
                <div
                  ref={progressScrollContainerRef}
                  className="flex flex-nowrap overflow-x-auto snap-x snap-mandatory gap-3 pb-1 no-scrollbar items-start md:grid md:grid-cols-[minmax(0,0.9fr)_minmax(0,1.25fr)] md:gap-4 md:overflow-visible md:snap-none md:pb-0"
                >
                  {/* Left Pane: Habit Selector List */}
                  <div className="w-[88%] sm:w-[76%] md:w-auto shrink-0 snap-start space-y-2">
                    <div className="flex items-center justify-between gap-2 min-h-[24px]">
                      <p className="text-xs font-medium text-[#4B5563] dark:text-[#D1D5DB] truncate">
                        Pilih kebiasaan ({liveSheetRows.length}):
                      </p>
                      <button
                        type="button"
                        onClick={() => scrollProgressPane('card')}
                        className="md:hidden inline-flex items-center gap-0.5 text-xs font-medium text-[#DE4C3A] dark:text-[#F87171] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <span>Geser ke kartu</span>
                        <ChevronRight className="w-3.5 h-3.5 shrink-0" />
                      </button>
                    </div>
                    <div className="space-y-2">
                      {liveSheetRows.map((row, idx) => {
                        const sourceHabit = visibleHabits[idx];
                        const isSelected = selectedRow.habitId === row.habitId;
                        const isDone = row.status === 'Selesai';
                        const badgeText =
                          sourceHabit?.targetType === 'count' && !isDone
                            ? `${getHabitDailyProgress(sourceHabit, todayKey).count}/${getHabitDailyProgress(sourceHabit, todayKey).target}`
                            : row.status;

                        return (
                          <button
                            key={row.habitId}
                            type="button"
                            onClick={() => {
                              setSelectedProgressHabitId(row.habitId);
                              requestAnimationFrame(() => scrollProgressPane('card'));
                            }}
                            aria-pressed={isSelected}
                            className={`w-full text-left px-3.5 py-2.5 rounded-xl border transition-colors cursor-pointer flex items-center justify-between gap-2.5 min-h-[46px] ${
                              isSelected
                                ? 'border-[#1B4332] bg-[#1B4332] text-white shadow-xs dark:border-emerald-500 dark:bg-emerald-900/70'
                                : 'border-[#DCE3DF] dark:border-[#2E3035] bg-white dark:bg-[#1E1F22] text-[#1F2329] dark:text-[#F3F4F6] hover:bg-[#FAFBFC] dark:hover:bg-[#24262B]'
                            }`}
                          >
                            <span className="text-xs font-medium truncate min-w-0">
                              {idx + 1}. {row.nama_kebiasaan}
                            </span>
                            <span className="inline-flex items-center gap-1.5 shrink-0">
                              <span
                                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-medium tabular-nums ${
                                  isSelected
                                    ? 'bg-white/20 text-white'
                                    : isDone
                                    ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                                    : 'bg-[#F3F4F6] text-[#4B5563] dark:bg-[#2A2C31] dark:text-[#D1D5DB]'
                                }`}
                              >
                                {badgeText}
                              </span>
                              <ChevronRight
                                className={`w-3.5 h-3.5 shrink-0 ${
                                  isSelected
                                    ? 'text-white/90'
                                    : 'text-[#9CA3AF] dark:text-[#6B7280]'
                                }`}
                              />
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Right Pane: Selected Habit Progress Card */}
                  <div className="w-[92%] sm:w-[82%] md:w-auto shrink-0 snap-end space-y-2 md:sticky md:top-4">
                    <div className="flex items-center justify-between gap-2 min-h-[24px]">
                      <button
                        type="button"
                        onClick={() => scrollProgressPane('list')}
                        className="md:hidden inline-flex items-center gap-0.5 text-xs font-medium text-[#DE4C3A] dark:text-[#F87171] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <ChevronLeft className="w-3.5 h-3.5 shrink-0" />
                        <span>Daftar kebiasaan</span>
                      </button>
                      <p className="hidden md:block text-xs font-medium text-[#4B5563] dark:text-[#D1D5DB]">
                        Kartu progres terpilih:
                      </p>
                      <span className="text-[11px] font-medium text-[#6B7280] dark:text-[#9CA3AF] tabular-nums shrink-0">
                        {selectedIdx + 1} / {liveSheetRows.length}
                      </span>
                    </div>

                    <div className="rounded-xl border border-[#DCE3DF] dark:border-[#2E3035] bg-white dark:bg-[#1E1F22] overflow-hidden shadow-xs">
                      <table className="w-full table-fixed border-collapse text-left">
                        <colgroup>
                          <col className="w-[34%]" />
                          <col className="w-[66%]" />
                        </colgroup>
                        <thead>
                          <tr className="bg-[#1B4332] text-white">
                            <th colSpan={2} className="px-3 py-2.5 font-semibold">
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-[13px] font-semibold leading-snug break-words min-w-0">
                                  {selectedIdx + 1}. {selectedRow.nama_kebiasaan}
                                </span>
                                <div className="flex items-center gap-1.5 shrink-0">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      selectedHabit && onToggleDate(selectedHabit.id, todayKey)
                                    }
                                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[12px] font-medium transition-colors cursor-pointer min-h-[28px] tabular-nums ${
                                      selectedRow.status === 'Selesai'
                                        ? 'bg-emerald-500 text-white hover:bg-emerald-600'
                                        : 'bg-white/95 text-[#1F2329] hover:bg-white'
                                    }`}
                                  >
                                    {selectedRow.status === 'Selesai' && (
                                      <Check className="w-3 h-3" />
                                    )}
                                    <span>
                                      {selectedHabit?.targetType === 'count' &&
                                      selectedRow.status !== 'Selesai'
                                        ? `${getHabitDailyProgress(selectedHabit, todayKey).count}/${getHabitDailyProgress(selectedHabit, todayKey).target}`
                                        : selectedRow.status}
                                    </span>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setShowHabitProgressPanel(false)}
                                    aria-label="Tutup panel progres habit"
                                    className="p-1 rounded-md text-white/80 hover:text-white hover:bg-white/15 cursor-pointer"
                                  >
                                    <X className="w-4 h-4" />
                                  </button>
                                </div>
                              </div>
                            </th>
                          </tr>
                        </thead>
                        <tbody>
                          <tr>
                            <th scope="row" className={labelCellClass}>
                              Tanggal
                            </th>
                            <td className={`${valueCellClass} tabular-nums`}>
                              {selectedRow.tanggal}
                            </td>
                          </tr>
                          <tr>
                            <th scope="row" className={labelCellClass}>
                              Kategori
                            </th>
                            <td className={valueCellClass}>{selectedRow.kategori}</td>
                          </tr>
                          <tr>
                            <th scope="row" className={labelCellClass}>
                              Jadwal
                            </th>
                            <td
                              className={`${valueCellClass} font-medium ${
                                selectedRow.terjadwal
                                  ? 'text-emerald-700 dark:text-emerald-400'
                                  : 'text-[#6B7280] dark:text-[#9CA3AF]'
                              }`}
                            >
                              {selectedRow.jadwal}
                            </td>
                          </tr>
                          <tr>
                            <th scope="row" className={labelCellClass}>
                              Target
                            </th>
                            <td className={valueCellClass}>{selectedRow.durasi_target}</td>
                          </tr>
                          <tr>
                            <th scope="row" className={labelCellClass}>
                              Streak
                            </th>
                            <td className={valueCellClass}>
                              <div className="flex items-center justify-between gap-2 tabular-nums">
                                <span className="font-medium text-[#1F2329] dark:text-[#F3F4F6]">
                                  {selectedRow.streak} hari
                                </span>
                                <Flame className="w-3.5 h-3.5 text-[#DE4C3A] shrink-0" />
                              </div>
                            </td>
                          </tr>
                          <tr>
                            <th scope="row" className={labelCellClass}>
                              Progres
                            </th>
                            <td className={valueCellClass}>
                              <div className="flex items-center justify-between gap-2 tabular-nums">
                                <span className="leading-snug">{selectedRow.progres}</span>
                                <MiniProgressRing percent={selectedRow.progres_persen} />
                              </div>
                            </td>
                          </tr>
                          <tr>
                            <th scope="row" className={labelCellClass}>
                              Catatan
                            </th>
                            <td
                              className={`${valueCellClass} text-[#4B5563] dark:text-[#D1D5DB]`}
                            >
                              {selectedRow.catatan || '-'}
                            </td>
                          </tr>
                        </tbody>
                      </table>

                      {liveSheetRows.length > 1 && (
                        <div className="px-3 py-2 border-t border-[#E5E7EB] dark:border-[#2E3035] bg-[#FAFBFC] dark:bg-[#222428] flex items-center justify-between gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              const prevIdx =
                                (selectedIdx - 1 + liveSheetRows.length) % liveSheetRows.length;
                              setSelectedProgressHabitId(liveSheetRows[prevIdx].habitId);
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#E5E7EB] dark:border-[#34363C] bg-white dark:bg-[#1E1F22] text-xs font-medium text-[#1F2329] dark:text-[#F3F4F6] hover:bg-[#F5F6F8] dark:hover:bg-[#2C2E33] cursor-pointer"
                          >
                            <ChevronLeft className="w-3.5 h-3.5" />
                            <span>Sebelumnya</span>
                          </button>
                          <span className="text-[11px] text-[#6B7280] dark:text-[#9CA3AF] tabular-nums">
                            {selectedIdx + 1} / {liveSheetRows.length}
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              const nextIdx = (selectedIdx + 1) % liveSheetRows.length;
                              setSelectedProgressHabitId(liveSheetRows[nextIdx].habitId);
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#E5E7EB] dark:border-[#34363C] bg-white dark:bg-[#1E1F22] text-xs font-medium text-[#1F2329] dark:text-[#F3F4F6] hover:bg-[#F5F6F8] dark:hover:bg-[#2C2E33] cursor-pointer"
                          >
                            <span>Berikutnya</span>
                            <ChevronRight className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              );
            })()}
          </div>
        )}
      </section>
        </>
      )}

      {/* One-Click Calendar Sync Modal */}
      {calendarSyncHabit && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-labelledby="habit-calendar-sync-title"
        >
          <div className="w-full max-w-md max-h-[90vh] overflow-y-auto rounded-2xl border border-[#E5E7EB] dark:border-[#2E3035] bg-white dark:bg-[#1E1F22] p-5 sm:p-6 shadow-xl space-y-4">
            <div className="flex items-start justify-between gap-3 pb-3 border-b border-[#E5E7EB] dark:border-[#2E3035]">
              <div>
                <h2
                  id="habit-calendar-sync-title"
                  className="text-base font-semibold text-[#1F2329] dark:text-[#F3F4F6]"
                >
                  Sinkron Google Calendar: {calendarSyncHabit.name}
                </h2>
                <p className="text-xs text-[#6B7280] dark:text-[#9CA3AF] mt-0.5">
                  Semua {calendarEventsForModal.length} jadwal pengingat sudah dikemas dalam 1 file kalender (.ICS).
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCalendarSyncHabit(null)}
                aria-label="Tutup modal sinkronisasi kalender"
                className="p-2 rounded-lg text-[#6B7280] hover:bg-[#F5F6F8] dark:hover:bg-[#2C2E33] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="rounded-xl border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/80 dark:bg-emerald-950/30 p-3.5 space-y-2.5">
              <p className="text-xs text-[#1F2329] dark:text-[#F3F4F6] leading-relaxed">
                File <strong>.ICS</strong> baru saja terunduh dengan <strong>{calendarEventsForModal.length} notifikasi sekaligus</strong>. Di HP Android cukup buka file tersebut, atau tekan tombol di bawah untuk impor ke Google Calendar sekaligus:
              </p>

              <div className="flex flex-wrap items-center gap-2">
                <a
                  href="https://calendar.google.com/calendar/r/settings/export"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 text-white text-xs font-medium hover:bg-emerald-700 transition-colors min-h-[38px]"
                >
                  <CalendarPlus className="w-3.5 h-3.5 shrink-0" />
                  <span>Impor Semua ke Google Calendar</span>
                  <ExternalLink className="w-3 h-3 shrink-0" />
                </a>

                <button
                  type="button"
                  onClick={() => handleOneClickSyncHabit(calendarSyncHabit)}
                  className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl border border-[#E5E7EB] dark:border-[#34363C] bg-white dark:bg-[#1E1F22] text-xs font-medium text-[#1F2329] dark:text-[#F3F4F6] hover:bg-[#F5F6F8] dark:hover:bg-[#2C2E33] cursor-pointer min-h-[38px]"
                >
                  <Download className="w-3.5 h-3.5 shrink-0" />
                  <span>Unduh Ulang .ICS</span>
                </button>
              </div>

              <p className="text-[11px] text-[#4B5563] dark:text-[#D1D5DB] leading-relaxed">
                <strong>Catatan pengingat:</strong> Di layar pratinjau <em>File ICS</em> Android memang tidak ada pilihan jam notif—Google Calendar memakai notifikasi bawaan kalender (10–30 menit sebelumnya). Setelah tekan <strong>Tambahkan Semua</strong>, buka tiap jadwal → ikon <strong>Edit (pensil)</strong> → bagian lonceng ubah ke <strong>Saat acara dimulai (0 menit)</strong> → pilih <strong>Semua acara</strong> (atau atur di Google Calendar: <em>Setelan → Acara → Notifikasi default</em>).
              </p>
            </div>

            <div className="space-y-2">
              <p className="text-xs font-medium text-[#4B5563] dark:text-[#D1D5DB]">
                Atau buka link Google Calendar per waktu ({calendarEventsForModal.length} jadwal):
              </p>
              <div className="divide-y divide-[#F0F1F4] dark:divide-[#2A2C31] rounded-xl border border-[#E5E7EB] dark:border-[#2E3035] overflow-hidden">
                {calendarEventsForModal.map((evt) => (
                  <div
                    key={evt.uid}
                    className="px-3 py-2.5 flex items-center justify-between gap-3 bg-white dark:bg-[#1E1F22]"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-medium text-[#1F2329] dark:text-[#F3F4F6] truncate">
                        {evt.summary}
                      </p>
                      <p className="text-[11px] text-[#6B7280] dark:text-[#9CA3AF] tabular-nums">
                        Jam {formatHabitTimeDot(evt.timeStr)} · Ubah notif GCAL ke 0 mnt
                      </p>
                    </div>
                    <a
                      href={evt.googleCalendarUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#E5E7EB] dark:border-[#34363C] text-[11px] font-medium text-[#1F2329] dark:text-[#F3F4F6] hover:bg-[#F5F6F8] dark:hover:bg-[#26282C] shrink-0"
                    >
                      <span>Tambah</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
