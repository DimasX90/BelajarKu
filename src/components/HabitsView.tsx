import React, { useMemo, useState } from 'react';
import {
  Bell,
  BookOpen,
  Brain,
  CalendarPlus,
  Check,
  Clock,
  Code2,
  Download,
  Droplets,
  Dumbbell,
  Edit3,
  ExternalLink,
  FileSpreadsheet,
  Flame,
  Heart,
  LayoutList,
  Minus,
  Moon,
  PenTool,
  Play,
  Plus,
  Sparkles,
  Table,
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
  HabitIconName,
  HabitItem,
  HabitReminderTime,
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

interface HabitsViewProps {
  habits: HabitItem[];
  onToggleDate: (habitId: string, dateKey: string) => void;
  onToggleSlot: (habitId: string, dateKey: string, slotId: string) => void;
  onStepCount: (habitId: string, dateKey: string, delta: 1 | -1) => void;
  onOpenNewHabit: () => void;
  onQuickAddSholat5?: () => void;
  onEditHabit: (habit: HabitItem) => void;
  onDeleteHabit: (habitId: string) => void;
  onStartPomodoroForHabit: (habit: HabitItem) => void;
  onNotify?: (title: string, message: string, variant?: 'success' | 'info' | 'warning') => void;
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
  onToggleDate,
  onToggleSlot,
  onStepCount,
  onOpenNewHabit,
  onQuickAddSholat5,
  onEditHabit,
  onDeleteHabit,
  onStartPomodoroForHabit,
  onNotify,
}) => {
  const [reminderFilter, setReminderFilter] = useState<'ALL' | HabitReminderTime>('ALL');
  const [calendarSyncHabit, setCalendarSyncHabit] = useState<HabitItem | null>(null);
  const [sheetMobileView, setSheetMobileView] = useState<'vertical' | 'table'>('vertical');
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
            Habit Tracker &amp; Konsistensi Belajar
          </h1>
          <p className="text-sm text-[#6B7280] dark:text-[#9CA3AF] mt-1 max-w-xl">
            Catat rutinitas belajar maupun ibadah beberapa kali sehari, pantau progres langsung, dan sinkronkan ke Google Calendar.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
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
        </div>
      </div>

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

      {/* Live Sheet Progress Table (HabitLog) + Single CSV Export */}
      <section
        aria-label="Sheet Progres Live (HabitLog)"
        className="rounded-2xl border border-[#E5E7EB] dark:border-[#2E3035] bg-white dark:bg-[#1E1F22] overflow-hidden"
      >
        <div className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-b border-[#E5E7EB] dark:border-[#2E3035]">
          <div className="min-w-0">
            <h2 className="text-base font-semibold text-[#1F2329] dark:text-[#F3F4F6]">
              Sheet Progres Live (HabitLog)
            </h2>
            <p className="text-xs text-[#6B7280] dark:text-[#9CA3AF] mt-0.5">
              Gunakan <strong>Ekspor Excel / Sheets (.xlsx)</strong> agar kolom lebar otomatis, teks tidak terpotong, dan ikon rapi.
            </p>
          </div>

          <div className="flex flex-wrap items-center justify-between sm:justify-end gap-2 shrink-0">
            <div className="flex flex-wrap items-center gap-2">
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

            {liveSheetRows.length > 0 && (
              <div
                role="tablist"
                aria-label="Mode tampilan tabel di HP"
                className="md:hidden inline-flex items-center rounded-xl bg-[#F0F1F4] dark:bg-[#26282C] p-1"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={sheetMobileView === 'vertical'}
                  onClick={() => setSheetMobileView('vertical')}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer min-h-[34px] ${
                    sheetMobileView === 'vertical'
                      ? 'bg-white dark:bg-[#1E1F22] text-[#1F2329] dark:text-[#F3F4F6] shadow-xs'
                      : 'text-[#6B7280] dark:text-[#9CA3AF]'
                  }`}
                >
                  <LayoutList className="w-3.5 h-3.5" />
                  <span>Vertikal</span>
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={sheetMobileView === 'table'}
                  onClick={() => setSheetMobileView('table')}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer min-h-[34px] ${
                    sheetMobileView === 'table'
                      ? 'bg-white dark:bg-[#1E1F22] text-[#1F2329] dark:text-[#F3F4F6] shadow-xs'
                      : 'text-[#6B7280] dark:text-[#9CA3AF]'
                  }`}
                >
                  <Table className="w-3.5 h-3.5" />
                  <span>Lebar</span>
                </button>
              </div>
            )}
          </div>
        </div>

        {liveSheetRows.length === 0 ? (
          <div className="p-8 text-center text-xs text-[#6B7280] dark:text-[#9CA3AF]">
            Belum ada baris kebiasaan untuk ditampilkan di lembar progres.
          </div>
        ) : (
          <>
            {/* Mobile Vertical Tables (one clean bordered table per habit, unified typography & straight alignment) */}
            {sheetMobileView === 'vertical' && (
              <div className="md:hidden p-3 space-y-3 bg-[#F6F8F7] dark:bg-[#17181A]">
                {liveSheetRows.map((row, idx) => {
                  const sourceHabit = visibleHabits[idx];
                  const isDone = row.status === 'Selesai';
                  const labelCellClass =
                    'px-3 py-2 text-[12px] font-medium text-[#6B7280] dark:text-[#9CA3AF] bg-[#FAFBFC] dark:bg-[#222428] border-r border-t border-[#E5E7EB] dark:border-[#2E3035] align-top break-words';
                  const valueCellClass =
                    'px-3 py-2 text-[13px] font-normal leading-[1.45] text-[#1F2329] dark:text-[#F3F4F6] border-t border-[#E5E7EB] dark:border-[#2E3035] align-top break-words';

                  return (
                    <div
                      key={row.habitId}
                      className="rounded-xl border border-[#DCE3DF] dark:border-[#2E3035] bg-white dark:bg-[#1E1F22] overflow-hidden"
                    >
                      <table className="w-full table-fixed border-collapse text-left">
                        <colgroup>
                          <col className="w-[34%]" />
                          <col className="w-[66%]" />
                        </colgroup>
                        <thead>
                          <tr className="bg-[#1B4332] text-white">
                            <th colSpan={2} className="px-3 py-2.5 font-semibold">
                              <div className="flex items-center justify-between gap-2.5">
                                <span className="text-[13px] font-semibold leading-snug break-words min-w-0">
                                  {idx + 1}. {row.nama_kebiasaan}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => sourceHabit && onToggleDate(sourceHabit.id, todayKey)}
                                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[12px] font-medium transition-colors cursor-pointer shrink-0 min-h-[28px] tabular-nums ${
                                    isDone
                                      ? 'bg-emerald-500 text-white hover:bg-emerald-600'
                                      : 'bg-white/95 text-[#1F2329] hover:bg-white'
                                  }`}
                                >
                                  {isDone && <Check className="w-3 h-3" />}
                                  <span>
                                    {sourceHabit?.targetType === 'count' && !isDone
                                      ? `${getHabitDailyProgress(sourceHabit, todayKey).count}/${getHabitDailyProgress(sourceHabit, todayKey).target}`
                                      : row.status}
                                  </span>
                                </button>
                              </div>
                            </th>
                          </tr>
                        </thead>
                        <tbody>
                          <tr>
                            <th scope="row" className={labelCellClass}>
                              Tanggal
                            </th>
                            <td className={`${valueCellClass} tabular-nums`}>{row.tanggal}</td>
                          </tr>
                          <tr>
                            <th scope="row" className={labelCellClass}>
                              Kategori
                            </th>
                            <td className={valueCellClass}>{row.kategori}</td>
                          </tr>
                          <tr>
                            <th scope="row" className={labelCellClass}>
                              Jadwal
                            </th>
                            <td
                              className={`${valueCellClass} font-medium ${
                                row.terjadwal
                                  ? 'text-emerald-700 dark:text-emerald-400'
                                  : 'text-[#6B7280] dark:text-[#9CA3AF]'
                              }`}
                            >
                              {row.jadwal}
                            </td>
                          </tr>
                          <tr>
                            <th scope="row" className={labelCellClass}>
                              Target
                            </th>
                            <td className={valueCellClass}>{row.durasi_target}</td>
                          </tr>
                          <tr>
                            <th scope="row" className={labelCellClass}>
                              Streak
                            </th>
                            <td className={valueCellClass}>
                              <div className="flex items-center justify-between gap-2 tabular-nums">
                                <span className="font-medium text-[#1F2329] dark:text-[#F3F4F6]">
                                  {row.streak} hari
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
                                <span className="leading-snug">{row.progres}</span>
                                <MiniProgressRing percent={row.progres_persen} />
                              </div>
                            </td>
                          </tr>
                          <tr>
                            <th scope="row" className={labelCellClass}>
                              Catatan
                            </th>
                            <td className={`${valueCellClass} text-[#4B5563] dark:text-[#D1D5DB]`}>
                              {row.catatan || '-'}
                            </td>
                          </tr>
                        </tbody>
                      </table>
                    </div>
                  );
                })}
              </div>
            )}

            {/* Desktop Table (and optional mobile wide table view) */}
            <div className={`overflow-x-auto ${sheetMobileView === 'vertical' ? 'hidden md:block' : 'block'}`}>
              <table className="w-full min-w-[920px] text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-[#1B4332] text-white">
                    <th className="px-3.5 py-2.5 font-semibold whitespace-nowrap">Tanggal</th>
                    <th className="px-3.5 py-2.5 font-semibold whitespace-nowrap">Nama Kebiasaan</th>
                    <th className="px-3.5 py-2.5 font-semibold whitespace-nowrap">Kategori</th>
                    <th className="px-3.5 py-2.5 font-semibold whitespace-nowrap">Jadwal</th>
                    <th className="px-3.5 py-2.5 font-semibold whitespace-nowrap text-center">Status</th>
                    <th className="px-3.5 py-2.5 font-semibold whitespace-nowrap">Durasi/Target</th>
                    <th className="px-3.5 py-2.5 font-semibold whitespace-nowrap text-center">Streak</th>
                    <th className="px-3.5 py-2.5 font-semibold whitespace-nowrap">Progres</th>
                    <th className="px-3.5 py-2.5 font-semibold min-w-[240px]">Catatan</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E5E7EB] dark:divide-[#2A2C31]">
                  {liveSheetRows.map((row, idx) => {
                    const sourceHabit = visibleHabits[idx];
                    const isDone = row.status === 'Selesai';
                    return (
                      <tr
                        key={row.habitId}
                        className={
                          idx % 2 === 0
                            ? 'bg-[#F8FBF9] dark:bg-[#1E2220]'
                            : 'bg-white dark:bg-[#1E1F22]'
                        }
                      >
                        <td className="px-3.5 py-2.5 tabular-nums whitespace-nowrap text-[#4B5563] dark:text-[#D1D5DB]">
                          {row.tanggal}
                        </td>
                        <td className="px-3.5 py-2.5 font-medium text-[#1F2329] dark:text-[#F3F4F6] whitespace-nowrap">
                          {row.nama_kebiasaan}
                        </td>
                        <td className="px-3.5 py-2.5 text-[#4B5563] dark:text-[#D1D5DB] whitespace-nowrap">
                          {row.kategori}
                        </td>
                        <td className="px-3.5 py-2.5 whitespace-nowrap">
                          <span
                            className={`inline-block px-2 py-0.5 rounded-md font-medium ${
                              row.terjadwal
                                ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300'
                                : 'bg-[#F3F4F6] text-[#6B7280] dark:bg-[#2A2C31] dark:text-[#9CA3AF]'
                            }`}
                          >
                            {row.jadwal}
                          </span>
                        </td>
                        <td className="px-3.5 py-2.5 text-center whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => sourceHabit && onToggleDate(sourceHabit.id, todayKey)}
                            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md font-semibold transition-colors cursor-pointer ${
                              isDone
                                ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                                : 'bg-[#F3F4F6] text-[#4B5563] hover:bg-[#E5E7EB] dark:bg-[#2A2C31] dark:text-[#D1D5DB] dark:hover:bg-[#34363C]'
                            }`}
                          >
                            {isDone && <Check className="w-3 h-3" />}
                            <span>{row.status}</span>
                          </button>
                        </td>
                        <td className="px-3.5 py-2.5 text-[#4B5563] dark:text-[#D1D5DB] whitespace-nowrap">
                          {row.durasi_target}
                        </td>
                        <td className="px-3.5 py-2.5 text-center font-semibold tabular-nums text-[#1F2329] dark:text-[#F3F4F6]">
                          {row.streak}
                        </td>
                        <td className="px-3.5 py-2.5 whitespace-nowrap">
                          <div className="flex items-center gap-2 tabular-nums">
                            <MiniProgressRing percent={row.progres_persen} />
                            <span className="font-medium text-[#1F2329] dark:text-[#F3F4F6]">
                              {row.progres}
                            </span>
                          </div>
                        </td>
                        <td className="px-3.5 py-2.5 text-[#6B7280] dark:text-[#9CA3AF] min-w-[240px] max-w-[300px]">
                          {row.catatan}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}
      </section>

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
                        Jam {formatHabitTimeDot(evt.timeStr)} · Pengingat tepat waktu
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
