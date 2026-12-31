import React, { useMemo, useState } from 'react';
import {
  Calendar,
  Check,
  Edit3,
  Flame,
  Plus,
  RotateCcw,
  ShieldAlert,
  StickyNote,
  Target,
  Trash2,
} from 'lucide-react';
import type { HabitColor, HabitGoalItem, HabitItem, HabitRiskCategory } from '../types/planner';
import { getLocalDateKey } from '../utils/plannerLogic';
import {
  calculateGoalProgress,
  formatGoalDateIndo,
  formatGoalDurationLabel,
  type GoalStatus,
} from '../utils/goalsLogic';
import { computeGoalRiskSummary, formatScoreID } from '../utils/habitRiskLogic';

interface GoalsViewProps {
  goals: HabitGoalItem[];
  habits: HabitItem[];
  onOpenNewGoal: () => void;
  onEditGoal: (goal: HabitGoalItem) => void;
  onDeleteGoal: (goalId: string) => void;
  onToggleGoalCompleted: (goalId: string) => void;
  onToggleMilestone: (goalId: string, milestoneId: string) => void;
  onAddGoalNote?: (goalId: string, text: string) => void;
  onDeleteGoalNote?: (goalId: string, noteId: string) => void;
  onConvertMilestoneToNote?: (goalId: string, milestoneId: string) => void;
  onToggleHabitToday: (habitId: string, dateKey: string) => void;
  onGoToHabits: () => void;
  onAnalyzeGoalRisk?: (goalId: string) => void;
  tempRiskBoostPct?: number;
}

const PASTEL_ICON_BG: Record<HabitColor, string> = {
  rose: 'bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300',
  amber: 'bg-amber-100 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300',
  emerald: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300',
  sky: 'bg-sky-100 text-sky-700 dark:bg-sky-950/60 dark:text-sky-300',
  violet: 'bg-violet-100 text-violet-700 dark:bg-violet-950/60 dark:text-violet-300',
  orange: 'bg-orange-100 text-orange-700 dark:bg-orange-950/60 dark:text-orange-300',
};

const BAR_FILL: Record<HabitColor, string> = {
  rose: 'fill-rose-500',
  amber: 'fill-amber-500',
  emerald: 'fill-emerald-500',
  sky: 'fill-sky-500',
  violet: 'fill-violet-500',
  orange: 'fill-orange-500',
};

const STATUS_BADGE_STYLE: Record<GoalStatus, string> = {
  completed: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300',
  on_track: 'bg-[#F3F4F6] text-[#374151] dark:bg-[#2A2C31] dark:text-[#E5E7EB]',
  behind: 'bg-amber-50 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300',
  overdue: 'bg-red-50 text-red-700 dark:bg-red-950/50 dark:text-red-300',
  upcoming: 'bg-sky-50 text-sky-700 dark:bg-sky-950/50 dark:text-sky-300',
};

const RISK_BADGE_STYLE: Record<HabitRiskCategory, string> = {
  Rendah: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800/60',
  Sedang: 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800/60',
  Tinggi: 'bg-[#FFF3F1] text-[#C93F2E] border-[#DE4C3A]/35 dark:bg-[#2F1D1B] dark:text-[#FCA5A5] dark:border-[#DE4C3A]/40',
};

const GoalProgressBar: React.FC<{
  percent: number;
  fillClass: string;
  label: string;
}> = ({ percent, fillClass, label }) => {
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
          className={`transition-all duration-500 ease-out ${fillClass}`}
        />
      </svg>
    </div>
  );
};

export const GoalsView: React.FC<GoalsViewProps> = ({
  goals,
  habits,
  onOpenNewGoal,
  onEditGoal,
  onDeleteGoal,
  onToggleGoalCompleted,
  onToggleMilestone,
  onAddGoalNote,
  onDeleteGoalNote,
  onConvertMilestoneToNote,
  onToggleHabitToday,
  onGoToHabits,
  onAnalyzeGoalRisk,
  tempRiskBoostPct = 0,
}) => {
  const [filterMode, setFilterMode] = useState<'all' | 'active' | 'completed'>('all');
  const [addingNoteGoalId, setAddingNoteGoalId] = useState<string | null>(null);
  const [draftNoteText, setDraftNoteText] = useState('');
  const todayKey = getLocalDateKey();

  const enrichedGoals = useMemo(
    () =>
      goals.map((goal) => {
        const progress = calculateGoalProgress(goal, habits, todayKey);
        const riskSummary =
          !progress.isCompleted && progress.linkedHabits.length > 0
            ? computeGoalRiskSummary(
                goal,
                habits,
                14,
                new Date(),
                7,
                Math.max(1, Math.min(7, progress.daysRemaining || 7)),
                tempRiskBoostPct
              )
            : null;
        return { goal, progress, riskSummary };
      }),
    [goals, habits, todayKey, tempRiskBoostPct]
  );

  const summary = useMemo(() => {
    const completedCount = enrichedGoals.filter((e) => e.progress.isCompleted).length;
    const activeCount = enrichedGoals.length - completedCount;
    const avgPercent =
      enrichedGoals.length > 0
        ? Math.round(
            enrichedGoals.reduce((sum, e) => sum + e.progress.percent, 0) /
              enrichedGoals.length
          )
        : 0;
    return { activeCount, completedCount, avgPercent };
  }, [enrichedGoals]);

  const visibleGoals = useMemo(() => {
    if (filterMode === 'active') return enrichedGoals.filter((e) => !e.progress.isCompleted);
    if (filterMode === 'completed') return enrichedGoals.filter((e) => e.progress.isCompleted);
    return enrichedGoals;
  }, [enrichedGoals, filterMode]);

  return (
    <div className="space-y-6">
      {/* 3-Column Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="rounded-2xl border border-[#E5E7EB] dark:border-[#2E3035] bg-white dark:bg-[#1E1F22] p-4">
          <p className="text-xs text-[#6B7280] dark:text-[#9CA3AF]">Tujuan Aktif</p>
          <p className="text-2xl font-bold text-[#1F2329] dark:text-[#F3F4F6] mt-1 tabular-nums">
            {summary.activeCount}
          </p>
        </div>
        <div className="rounded-2xl border border-[#E5E7EB] dark:border-[#2E3035] bg-white dark:bg-[#1E1F22] p-4">
          <p className="text-xs text-[#6B7280] dark:text-[#9CA3AF]">Rata-rata Progres</p>
          <p className="text-2xl font-bold text-[#DE4C3A] mt-1 tabular-nums">
            {summary.avgPercent}%
          </p>
        </div>
        <div className="rounded-2xl border border-[#E5E7EB] dark:border-[#2E3035] bg-white dark:bg-[#1E1F22] p-4">
          <p className="text-xs text-[#6B7280] dark:text-[#9CA3AF]">Tujuan Tercapai</p>
          <p className="text-2xl font-bold text-emerald-600 dark:text-emerald-400 mt-1 tabular-nums">
            {summary.completedCount}/{goals.length}
          </p>
        </div>
      </div>

      {/* Filter Tabs */}
      {goals.length > 0 && (
        <div
          className="inline-flex items-center gap-1 p-1 rounded-xl bg-[#EAECEF] dark:bg-[#24262B]"
          role="tablist"
          aria-label="Filter status tujuan"
        >
          {([
            { id: 'all', label: `Semua (${goals.length})` },
            { id: 'active', label: `Aktif (${summary.activeCount})` },
            { id: 'completed', label: `Tercapai (${summary.completedCount})` },
          ] as const).map((tab) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={filterMode === tab.id}
              onClick={() => setFilterMode(tab.id)}
              className={`px-3.5 py-2 rounded-lg text-xs font-medium transition-colors whitespace-nowrap cursor-pointer min-h-[36px] ${
                filterMode === tab.id
                  ? 'bg-white dark:bg-[#1E1F22] text-[#1F2329] dark:text-[#F3F4F6] shadow-xs'
                  : 'text-[#6B7280] dark:text-[#9CA3AF] hover:text-[#1F2329] dark:hover:text-[#F3F4F6]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      )}

      {/* Goal Cards / Empty State */}
      {goals.length === 0 ? (
        <div className="rounded-2xl border border-[#E5E7EB] dark:border-[#2E3035] bg-white dark:bg-[#1E1F22] p-8 sm:p-10 text-center space-y-3">
          <div className="w-12 h-12 rounded-2xl bg-[#DE4C3A]/10 text-[#DE4C3A] flex items-center justify-center mx-auto">
            <Target className="w-6 h-6" />
          </div>
          <h2 className="text-base font-semibold text-[#1F2329] dark:text-[#F3F4F6]">
            Belum ada tujuan jangka panjang
          </h2>
          <p className="text-xs sm:text-sm text-[#6B7280] dark:text-[#9CA3AF] max-w-md mx-auto leading-relaxed">
            Buat target mingguan atau bulanan (misalnya 4 minggu atau 3 bulan), lalu hubungkan dengan kebiasaan harian Anda agar progresnya terhitung otomatis.
          </p>
          <div className="pt-2 flex flex-wrap items-center justify-center gap-2.5">
            <button
              type="button"
              onClick={onOpenNewGoal}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#DE4C3A] text-white text-sm font-medium hover:bg-[#C93F2E] cursor-pointer min-h-[42px]"
            >
              <Plus className="w-4 h-4" />
              <span>Buat Tujuan Pertama</span>
            </button>
            <button
              type="button"
              onClick={onGoToHabits}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-[#E5E7EB] dark:border-[#34363C] bg-white dark:bg-[#1E1F22] text-sm font-medium text-[#1F2329] dark:text-[#F3F4F6] hover:bg-[#F5F6F8] dark:hover:bg-[#26282C] cursor-pointer min-h-[42px]"
            >
              <Flame className="w-4 h-4 text-[#DE4C3A]" />
              <span>Lihat Kebiasaan</span>
            </button>
          </div>
        </div>
      ) : visibleGoals.length === 0 ? (
        <div className="rounded-2xl border border-[#E5E7EB] dark:border-[#2E3035] bg-white dark:bg-[#1E1F22] p-8 text-center">
          <p className="text-sm font-medium text-[#1F2329] dark:text-[#F3F4F6]">
            Tidak ada tujuan pada filter ini.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {visibleGoals.map(({ goal, progress, riskSummary }) => {
            const barClass = progress.isCompleted ? 'fill-emerald-500' : BAR_FILL[goal.color];
            return (
              <article
                key={goal.id}
                className="rounded-2xl border border-[#E5E7EB] dark:border-[#2E3035] bg-white dark:bg-[#1E1F22] p-5 flex flex-col justify-between gap-4"
              >
                {/* Card Header */}
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-3.5 min-w-0">
                    <div
                      className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 ${PASTEL_ICON_BG[goal.color]}`}
                    >
                      <Target className="w-5 h-5" />
                    </div>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-base font-semibold text-[#1F2329] dark:text-[#F3F4F6] break-words">
                          {goal.title}
                        </h3>
                        <span
                          className={`text-[11px] font-medium px-2 py-0.5 rounded-md ${STATUS_BADGE_STYLE[progress.status]}`}
                        >
                          {progress.statusLabel}
                        </span>
                      </div>
                      {goal.description && (
                        <p className="text-xs text-[#6B7280] dark:text-[#9CA3AF] mt-1 leading-relaxed">
                          {goal.description}
                        </p>
                      )}
                      <div className="mt-1.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[11px] text-[#6B7280] dark:text-[#9CA3AF] tabular-nums">
                        <span>{goal.category}</span>
                        <span>·</span>
                        <span className="font-medium text-[#1F2329] dark:text-[#E5E7EB]">
                          {formatGoalDurationLabel(goal.durationValue, goal.durationUnit)}
                        </span>
                        <span>·</span>
                        <span className="inline-flex items-center gap-1">
                          <Calendar className="w-3 h-3 shrink-0" />
                          {formatGoalDateIndo(goal.startDate)} – {formatGoalDateIndo(goal.targetDate)}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => onEditGoal(goal)}
                      aria-label={`Edit tujuan "${goal.title}"`}
                      className="p-2 rounded-lg text-[#6B7280] hover:bg-[#F5F6F8] dark:hover:bg-[#2C2E33] cursor-pointer"
                    >
                      <Edit3 className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteGoal(goal.id)}
                      aria-label={`Hapus tujuan "${goal.title}"`}
                      className="p-2 rounded-lg text-[#6B7280] hover:bg-red-50 dark:hover:bg-red-950/40 hover:text-red-600 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                {/* Overall Progress */}
                <div className="space-y-2">
                  <div className="flex items-baseline justify-between gap-2 tabular-nums">
                    <div className="text-xs text-[#6B7280] dark:text-[#9CA3AF]">
                      {progress.targetCheckIns > 0
                        ? `${progress.completedCheckIns}/${progress.targetCheckIns} ceklis kebiasaan`
                        : progress.milestonesTotal > 0
                        ? `${progress.milestonesDone}/${progress.milestonesTotal} tahapan selesai`
                        : 'Progres manual'}
                    </div>
                    <span
                      className={`text-lg font-bold ${
                        progress.isCompleted
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : 'text-[#1F2329] dark:text-[#F3F4F6]'
                      }`}
                    >
                      {progress.percent}%
                    </span>
                  </div>
                  <GoalProgressBar
                    percent={progress.percent}
                    fillClass={barClass}
                    label={`Progres tujuan ${goal.title}`}
                  />
                  <div className="flex items-center justify-between text-[11px] text-[#6B7280] dark:text-[#9CA3AF] tabular-nums">
                    <span>
                      Hari ke-{progress.daysElapsed} dari {progress.totalDays}
                    </span>
                    <span>
                      {progress.status === 'upcoming'
                        ? 'Belum dimulai'
                        : progress.daysRemaining > 0
                        ? `${progress.daysRemaining} hari tersisa`
                        : 'Periode selesai'}
                    </span>
                  </div>

                  {riskSummary && (
                    <div
                      className={`mt-1.5 rounded-xl border px-3 py-2 flex flex-wrap items-center justify-between gap-2 ${RISK_BADGE_STYLE[riskSummary.category]}`}
                    >
                      <div className="flex items-center gap-1.5 text-[11px] min-w-0 tabular-nums">
                        <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
                        <span className="font-semibold">
                          Risiko {riskSummary.category}
                        </span>
                        <span className="opacity-85">
                          · R = {formatScoreID(riskSummary.riskScore)}
                        </span>
                      </div>
                      {onAnalyzeGoalRisk && (
                        <button
                          type="button"
                          onClick={() => onAnalyzeGoalRisk(goal.id)}
                          className="text-[11px] font-semibold underline underline-offset-2 hover:opacity-80 cursor-pointer shrink-0"
                        >
                          Cek Risiko
                        </button>
                      )}
                    </div>
                  )}
                </div>

                {/* Linked Habits */}
                <div className="space-y-2">
                  <p className="text-xs font-medium text-[#4B5563] dark:text-[#D1D5DB]">
                    Kebiasaan Terhubung ({progress.habitBreakdown.length})
                  </p>
                  {progress.habitBreakdown.length === 0 ? (
                    <button
                      type="button"
                      onClick={() => onEditGoal(goal)}
                      className="w-full text-left px-3 py-2.5 rounded-xl border border-dashed border-[#D1D5DB] dark:border-[#34363C] text-xs text-[#6B7280] dark:text-[#9CA3AF] hover:bg-[#F9FAFB] dark:hover:bg-[#24262B] cursor-pointer"
                    >
                      Belum ada kebiasaan terhubung — ketuk untuk memilih kebiasaan.
                    </button>
                  ) : (
                    <div className="space-y-1.5">
                      {progress.habitBreakdown.map((item) => (
                        <div
                          key={item.habit.id}
                          className="px-3 py-2 rounded-xl bg-[#F9FAFB] dark:bg-[#24262B] border border-[#F0F1F4] dark:border-[#2E3035] flex items-center justify-between gap-2"
                        >
                          <div className="min-w-0">
                            <p className="text-xs font-medium text-[#1F2329] dark:text-[#F3F4F6] truncate">
                              {item.habit.name}
                            </p>
                            <p className="text-[11px] text-[#6B7280] dark:text-[#9CA3AF] tabular-nums">
                              {item.completedCount}/{item.targetCount} hari · {item.percent}%
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => onToggleHabitToday(item.habit.id, todayKey)}
                            className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-medium transition-colors shrink-0 cursor-pointer min-h-[32px] ${
                              item.doneToday
                                ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                                : 'border border-[#E5E7EB] dark:border-[#34363C] bg-white dark:bg-[#1E1F22] text-[#1F2329] dark:text-[#F3F4F6] hover:bg-[#F3F4F6] dark:hover:bg-[#2C2E33]'
                            }`}
                          >
                            <Check className="w-3 h-3" />
                            <span>{item.doneToday ? 'Selesai' : 'Ceklis'}</span>
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Optional Milestones */}
                {goal.milestones && goal.milestones.length > 0 && (
                  <div className="space-y-1.5">
                    <p className="text-xs font-medium text-[#4B5563] dark:text-[#D1D5DB] tabular-nums">
                      Tahapan ({progress.milestonesDone}/{progress.milestonesTotal})
                    </p>
                    <div className="space-y-1.5">
                      {goal.milestones.map((ms) => (
                        <div
                          key={ms.id}
                          className="rounded-xl border border-[#E5E7EB] dark:border-[#2E3035] bg-white dark:bg-[#24262B] hover:bg-[#F9FAFB] dark:hover:bg-[#2C2E33] flex items-center gap-1 pr-1.5"
                        >
                          <button
                            type="button"
                            onClick={() => onToggleMilestone(goal.id, ms.id)}
                            aria-pressed={ms.completed}
                            className="flex-1 min-w-0 text-left px-3 py-2 flex items-center gap-2.5 cursor-pointer min-h-[38px]"
                          >
                            <span
                              className={`w-4 h-4 rounded border flex items-center justify-center shrink-0 ${
                                ms.completed
                                  ? 'bg-emerald-600 border-emerald-600 text-white'
                                  : 'border-[#C7CCD4] dark:border-[#4B505C]'
                              }`}
                            >
                              {ms.completed && <Check className="w-3 h-3 stroke-[3]" />}
                            </span>
                            <span
                              className={`text-xs leading-snug break-words ${
                                ms.completed
                                  ? 'line-through text-[#9CA3AF] dark:text-[#6B7280]'
                                  : 'text-[#1F2329] dark:text-[#F3F4F6]'
                              }`}
                            >
                              {ms.title}
                            </span>
                          </button>
                          {onConvertMilestoneToNote && (
                            <button
                              type="button"
                              onClick={() => onConvertMilestoneToNote(goal.id, ms.id)}
                              title="Ubah jadi Catatan (bukan tahapan)"
                              aria-label={`Pindahkan "${ms.title}" ke catatan non-tahapan`}
                              className="p-1.5 rounded-lg text-[#6B7280] hover:text-amber-700 dark:hover:text-amber-300 hover:bg-amber-50 dark:hover:bg-amber-950/40 shrink-0 cursor-pointer"
                            >
                              <StickyNote className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Non-Milestone Notes / Reminders */}
                {((goal.notes && goal.notes.length > 0) || onAddGoalNote) && (
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <p className="inline-flex items-center gap-1.5 text-xs font-medium text-[#4B5563] dark:text-[#D1D5DB] tabular-nums">
                        <StickyNote className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                        <span>
                          Catatan{goal.notes && goal.notes.length > 0 ? ` (${goal.notes.length})` : ''}
                        </span>
                      </p>
                      {onAddGoalNote && addingNoteGoalId !== goal.id && (
                        <button
                          type="button"
                          onClick={() => {
                            setAddingNoteGoalId(goal.id);
                            setDraftNoteText('');
                          }}
                          className="inline-flex items-center gap-1 text-[11px] font-medium text-amber-700 dark:text-amber-300 hover:underline cursor-pointer"
                        >
                          <Plus className="w-3 h-3" />
                          <span>Tambah Catatan</span>
                        </button>
                      )}
                    </div>

                    {goal.notes && goal.notes.length > 0 && (
                      <div className="space-y-1.5">
                        {goal.notes.map((note) => (
                          <div
                            key={note.id}
                            className="px-3 py-2.5 rounded-xl border border-amber-200/80 dark:border-amber-800/50 bg-amber-50/65 dark:bg-amber-950/20 flex items-start justify-between gap-2"
                          >
                            <p className="text-xs text-[#1F2329] dark:text-[#F3F4F6] whitespace-pre-wrap break-words leading-relaxed min-w-0 flex-1">
                              {note.text}
                            </p>
                            {onDeleteGoalNote && (
                              <button
                                type="button"
                                onClick={() => onDeleteGoalNote(goal.id, note.id)}
                                aria-label="Hapus catatan tujuan"
                                className="p-1 rounded-md text-[#6B7280] hover:text-red-600 hover:bg-white/70 dark:hover:bg-[#2C2E33] shrink-0 cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        ))}
                      </div>
                    )}

                    {onAddGoalNote && addingNoteGoalId === goal.id && (
                      <div className="rounded-xl border border-amber-300/80 dark:border-amber-800/60 bg-amber-50/50 dark:bg-amber-950/20 p-2.5 space-y-2">
                        <textarea
                          rows={2}
                          autoFocus
                          value={draftNoteText}
                          onChange={(e) => setDraftNoteText(e.target.value)}
                          placeholder="Tulis catatan atau pengingat (tanpa kotak centang & tidak memengaruhi progres %)..."
                          className="w-full px-2.5 py-2 rounded-lg border border-[#E5E7EB] dark:border-[#34363C] bg-white dark:bg-[#1E1F22] text-xs text-[#1F2329] dark:text-[#F3F4F6] placeholder:text-[#9CA3AF] focus:outline-none focus:ring-2 focus:ring-amber-400/40 resize-none"
                        />
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              setAddingNoteGoalId(null);
                              setDraftNoteText('');
                            }}
                            className="px-2.5 py-1 rounded-lg border border-[#E5E7EB] dark:border-[#34363C] bg-white dark:bg-[#1E1F22] text-[11px] font-medium text-[#4B5563] dark:text-[#D1D5DB] cursor-pointer"
                          >
                            Batal
                          </button>
                          <button
                            type="button"
                            disabled={!draftNoteText.trim()}
                            onClick={() => {
                              onAddGoalNote(goal.id, draftNoteText);
                              setDraftNoteText('');
                              setAddingNoteGoalId(null);
                            }}
                            className="px-3 py-1 rounded-lg bg-[#DE4C3A] text-white text-[11px] font-semibold hover:bg-[#C93F2E] disabled:opacity-40 cursor-pointer"
                          >
                            Simpan Catatan
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {/* Footer Actions */}
                <div className="pt-3 border-t border-[#F0F1F4] dark:border-[#2A2C31] flex flex-wrap items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => onEditGoal(goal)}
                    className="text-xs font-medium text-[#6B7280] dark:text-[#9CA3AF] hover:text-[#1F2329] dark:hover:text-[#F3F4F6] cursor-pointer min-h-[36px] px-1"
                  >
                    Atur Detail &amp; Kebiasaan
                  </button>
                  <button
                    type="button"
                    onClick={() => onToggleGoalCompleted(goal.id)}
                    className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-medium transition-colors cursor-pointer min-h-[38px] ${
                      goal.manualCompleted
                        ? 'border border-[#E5E7EB] dark:border-[#34363C] bg-white dark:bg-[#24262B] text-[#1F2329] dark:text-[#F3F4F6] hover:bg-[#F5F6F8] dark:hover:bg-[#2C2E33]'
                        : 'bg-[#DE4C3A] text-white hover:bg-[#C93F2E]'
                    }`}
                  >
                    {goal.manualCompleted ? (
                      <>
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>Buka Lagi</span>
                      </>
                    ) : (
                      <>
                        <Check className="w-3.5 h-3.5" />
                        <span>Tandai Tercapai</span>
                      </>
                    )}
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
};
