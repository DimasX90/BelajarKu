import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  Clock,
  Edit3,
  Flame,
  Play,
  Plus,
  Trash2,
} from 'lucide-react';
import type { TaskFocusBlock, TaskItem } from '../types/planner';
import {
  calculateBlockDurationMinutes,
  filterFocusBlocks,
  formatBlockDateLabel,
  formatBlockDurationLabel,
  formatBlockTimeRange,
  getFocusBlockElapsedPercent,
  getFocusBlockStatus,
  getFocusBlockTaskProgress,
  getFocusBlockTimingLabel,
  type FocusBlockFilter,
  type FocusBlockStatus,
} from '../utils/focusBlocksLogic';
import { getLocalDateKey } from '../utils/plannerLogic';

interface FocusBlocksViewProps {
  focusBlocks: TaskFocusBlock[];
  tasks: TaskItem[];
  onOpenNewBlock: () => void;
  onEditBlock: (block: TaskFocusBlock, openInlineTask?: boolean) => void;
  onDeleteBlock: (blockId: string) => void;
  onToggleBlockComplete: (blockId: string) => void;
  onToggleTaskComplete: (taskId: string) => void;
  onStartPomodoroForBlock: (block: TaskFocusBlock, specificTask?: TaskItem) => void;
}

const STATUS_STYLES: Record<FocusBlockStatus, { label: string; textClass: string; dotClass: string }> = {
  active: {
    label: 'Berlangsung',
    textClass: 'text-[#DE4C3A] font-semibold',
    dotClass: 'bg-[#DE4C3A] animate-pulse',
  },
  upcoming: {
    label: 'Akan Datang',
    textClass: 'text-sky-600 dark:text-sky-400 font-medium',
    dotClass: 'bg-sky-500',
  },
  missed: {
    label: 'Waktu Lewat',
    textClass: 'text-amber-600 dark:text-amber-400 font-medium',
    dotClass: 'bg-amber-500',
  },
  completed: {
    label: 'Selesai',
    textClass: 'text-emerald-600 dark:text-emerald-400 font-medium',
    dotClass: 'bg-emerald-500',
  },
};

export const FocusBlocksView: React.FC<FocusBlocksViewProps> = ({
  focusBlocks,
  tasks,
  onOpenNewBlock,
  onEditBlock,
  onDeleteBlock,
  onToggleBlockComplete,
  onToggleTaskComplete,
  onStartPomodoroForBlock,
}) => {
  const [filter, setFilter] = useState<FocusBlockFilter>('today');
  const [nowTick, setNowTick] = useState(() => new Date());

  // Refresh live countdown & active status every 30s
  useEffect(() => {
    const id = window.setInterval(() => setNowTick(new Date()), 30_000);
    return () => window.clearInterval(id);
  }, []);

  const activeBlock = useMemo(
    () => focusBlocks.find((b) => getFocusBlockStatus(b, nowTick) === 'active') || null,
    [focusBlocks, nowTick]
  );

  const summary = useMemo(() => {
    const todayKey = getLocalDateKey(nowTick);
    const todayBlocks = focusBlocks.filter((b) => b.date === todayKey);
    const totalTodayMinutes = todayBlocks.reduce(
      (sum, b) => sum + calculateBlockDurationMinutes(b.startTime, b.endTime),
      0
    );
    const completedCount = focusBlocks.filter((b) => b.completed).length;
    const activeCount = focusBlocks.filter((b) => getFocusBlockStatus(b, nowTick) === 'active').length;
    return {
      activeCount,
      todayCount: todayBlocks.length,
      totalTodayMinutes,
      completedCount,
    };
  }, [focusBlocks, nowTick]);

  const visibleBlocks = useMemo(
    () => filterFocusBlocks(focusBlocks, filter, nowTick),
    [focusBlocks, filter, nowTick]
  );

  return (
    <div className="space-y-5">
      {/* Compact Summary Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
        <div className="rounded-2xl border border-[#E5E7EB] dark:border-[#2E3035] bg-white dark:bg-[#1E1F22] p-3.5">
          <p className="text-[11px] text-[#6B7280] dark:text-[#9CA3AF]">Sedang Berlangsung</p>
          <p className="text-xl font-bold text-[#DE4C3A] tabular-nums mt-0.5">
            {summary.activeCount}
          </p>
        </div>
        <div className="rounded-2xl border border-[#E5E7EB] dark:border-[#2E3035] bg-white dark:bg-[#1E1F22] p-3.5">
          <p className="text-[11px] text-[#6B7280] dark:text-[#9CA3AF]">Blok Hari Ini</p>
          <p className="text-xl font-bold text-[#1F2329] dark:text-[#F3F4F6] tabular-nums mt-0.5">
            {summary.todayCount}
          </p>
        </div>
        <div className="rounded-2xl border border-[#E5E7EB] dark:border-[#2E3035] bg-white dark:bg-[#1E1F22] p-3.5">
          <p className="text-[11px] text-[#6B7280] dark:text-[#9CA3AF]">Total Jam Hari Ini</p>
          <p className="text-xl font-bold text-[#1F2329] dark:text-[#F3F4F6] tabular-nums mt-0.5">
            {summary.totalTodayMinutes > 0 ? formatBlockDurationLabel(summary.totalTodayMinutes) : '0 mnt'}
          </p>
        </div>
        <div className="rounded-2xl border border-[#E5E7EB] dark:border-[#2E3035] bg-white dark:bg-[#1E1F22] p-3.5">
          <p className="text-[11px] text-[#6B7280] dark:text-[#9CA3AF]">Selesai</p>
          <p className="text-xl font-bold text-emerald-600 dark:text-emerald-400 tabular-nums mt-0.5">
            {summary.completedCount}
          </p>
        </div>
      </div>

      {/* Live Active Block Banner */}
      {activeBlock && (
        <div className="rounded-2xl border border-[#DE4C3A]/40 bg-[#DE4C3A]/[0.06] dark:bg-[#DE4C3A]/12 p-4 sm:p-5 space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="flex items-center gap-2 text-xs font-semibold text-[#DE4C3A]">
                <Flame className="w-4 h-4 shrink-0" />
                <span>Sedang Fokus Sekarang</span>
                <span>·</span>
                <span className="tabular-nums">
                  {formatBlockTimeRange(activeBlock.startTime, activeBlock.endTime)}
                </span>
              </div>
              <h2 className="text-base font-bold text-[#1F2329] dark:text-[#F3F4F6] mt-1">
                {activeBlock.title}
              </h2>
              <p className="text-xs text-[#4B5563] dark:text-[#D1D5DB] mt-0.5 tabular-nums">
                {getFocusBlockTimingLabel(activeBlock, nowTick)}
              </p>
            </div>
            <button
              type="button"
              onClick={() => onStartPomodoroForBlock(activeBlock)}
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#DE4C3A] text-white text-sm font-medium hover:bg-[#C93F2E] transition-colors whitespace-nowrap shrink-0 cursor-pointer min-h-[42px]"
            >
              <Play className="w-4 h-4 shrink-0" />
              <span>Buka Timer Fokus</span>
            </button>
          </div>
          <div className="h-2 rounded-full bg-white/80 dark:bg-[#1E1F22] overflow-hidden">
            <div
              className="h-full bg-[#DE4C3A] rounded-full transition-all duration-500"
              style={{ width: `${getFocusBlockElapsedPercent(activeBlock, nowTick)}%` }}
            />
          </div>
        </div>
      )}

      {/* Filter Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div
          className="inline-flex items-center gap-1 p-1 rounded-xl bg-[#EAECEF] dark:bg-[#24262B] overflow-x-auto max-w-full"
          role="tablist"
          aria-label="Filter blok fokus"
        >
          {(
            [
              { id: 'today', label: 'Hari Ini' },
              { id: 'upcoming', label: 'Mendatang' },
              { id: 'all', label: 'Semua' },
              { id: 'completed', label: 'Selesai' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={filter === tab.id}
              onClick={() => setFilter(tab.id)}
              className={`px-3.5 py-2 rounded-lg text-xs font-medium transition-colors whitespace-nowrap cursor-pointer min-h-[36px] ${
                filter === tab.id
                  ? 'bg-white dark:bg-[#1E1F22] text-[#1F2329] dark:text-[#F3F4F6] shadow-xs'
                  : 'text-[#6B7280] dark:text-[#9CA3AF] hover:text-[#1F2329] dark:hover:text-[#F3F4F6]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Blocks List */}
      {visibleBlocks.length === 0 ? (
        <div className="rounded-2xl border border-[#E5E7EB] dark:border-[#2E3035] bg-white dark:bg-[#1E1F22] p-8 sm:p-10 text-center space-y-3">
          <div className="w-12 h-12 rounded-2xl bg-[#DE4C3A]/10 text-[#DE4C3A] flex items-center justify-center mx-auto">
            <Clock className="w-6 h-6" />
          </div>
          <div className="space-y-1">
            <h3 className="text-sm font-semibold text-[#1F2329] dark:text-[#F3F4F6]">
              {focusBlocks.length === 0
                ? 'Belum ada jadwal blok fokus'
                : 'Tidak ada blok fokus pada filter ini'}
            </h3>
            <p className="text-xs text-[#6B7280] dark:text-[#9CA3AF] max-w-md mx-auto leading-relaxed">
              Tentukan rentang jam tertentu (misalnya 19:00 – 21:00) lalu kaitkan tugas yang sudah
              ada atau buat tugas baru langsung di dalamnya.
            </p>
          </div>
          <button
            type="button"
            onClick={onOpenNewBlock}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#DE4C3A] text-white text-xs sm:text-sm font-semibold hover:bg-[#C93F2E] cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Buat Blok Fokus Pertama</span>
          </button>
        </div>
      ) : (
        <div className="space-y-3">
          {visibleBlocks.map((block) => {
            const status = getFocusBlockStatus(block, nowTick);
            const statusStyle = STATUS_STYLES[status];
            const durationMin = calculateBlockDurationMinutes(block.startTime, block.endTime);
            const progress = getFocusBlockTaskProgress(block, tasks);
            const timingLabel = getFocusBlockTimingLabel(block, nowTick);

            return (
              <article
                key={block.id}
                className={`rounded-2xl border bg-white dark:bg-[#1E1F22] overflow-hidden transition-colors ${
                  status === 'active'
                    ? 'border-[#DE4C3A]/60 ring-1 ring-[#DE4C3A]/20'
                    : 'border-[#E5E7EB] dark:border-[#2E3035]'
                }`}
              >
                <div className="p-4 space-y-3">
                  {/* Top Row: Time window + status + actions */}
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2.5">
                    <div className="flex items-start gap-3 min-w-0 flex-1">
                      <button
                        type="button"
                        onClick={() => onToggleBlockComplete(block.id)}
                        aria-label={
                          block.completed
                            ? `Batalkan selesai blok "${block.title}"`
                            : `Tandai selesai blok "${block.title}"`
                        }
                        className={`mt-0.5 w-6 h-6 rounded-full border-2 flex items-center justify-center shrink-0 transition-colors cursor-pointer ${
                          block.completed
                            ? 'bg-emerald-500 border-emerald-500 text-white'
                            : 'border-[#DE4C3A] hover:bg-[#DE4C3A]/10'
                        }`}
                      >
                        {block.completed && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                      </button>

                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs tabular-nums">
                          <span className="font-bold text-[#1F2329] dark:text-[#F3F4F6]">
                            {formatBlockTimeRange(block.startTime, block.endTime)}
                          </span>
                          <span className="text-[#D1D5DB] dark:text-[#4B5563]">·</span>
                          <span className="text-[#6B7280] dark:text-[#9CA3AF]">
                            {formatBlockDateLabel(block.date, nowTick)}
                          </span>
                          <span className="text-[#D1D5DB] dark:text-[#4B5563]">·</span>
                          <span className="text-[#6B7280] dark:text-[#9CA3AF]">
                            {formatBlockDurationLabel(durationMin)}
                          </span>
                          <span className="text-[#D1D5DB] dark:text-[#4B5563]">·</span>
                          <span className={`inline-flex items-center gap-1 ${statusStyle.textClass}`}>
                            <span className={`w-1.5 h-1.5 rounded-full ${statusStyle.dotClass}`} />
                            <span>
                              {status === 'active' || status === 'upcoming'
                                ? timingLabel
                                : statusStyle.label}
                            </span>
                          </span>
                        </div>

                        <h3
                          className={`text-[15px] font-semibold mt-1 break-words ${
                            block.completed
                              ? 'line-through text-[#9CA3AF] dark:text-[#6B7280]'
                              : 'text-[#1F2329] dark:text-[#F3F4F6]'
                          }`}
                        >
                          {block.title}
                        </h3>

                        {block.notes && (
                          <p className="text-xs text-[#6B7280] dark:text-[#9CA3AF] mt-0.5 break-words">
                            {block.notes}
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center justify-end gap-1 shrink-0 self-end sm:self-start">
                      {!block.completed && (
                        <button
                          type="button"
                          onClick={() => onStartPomodoroForBlock(block)}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium text-[#DE4C3A] hover:bg-[#DE4C3A]/10 cursor-pointer min-h-[36px]"
                        >
                          <Play className="w-3.5 h-3.5" />
                          <span>Mulai</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => onEditBlock(block, true)}
                        title="Tambah atau kaitkan tugas"
                        aria-label={`Tambah tugas ke "${block.title}"`}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#E5E7EB] dark:border-[#34363C] text-xs font-medium text-[#374151] dark:text-[#D1D5DB] hover:border-[#DE4C3A]/50 hover:text-[#DE4C3A] cursor-pointer min-h-[36px]"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>Tugas</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onEditBlock(block, false)}
                        aria-label={`Edit blok "${block.title}"`}
                        title="Edit blok fokus"
                        className="p-2 rounded-lg text-[#6B7280] hover:bg-[#F0F1F4] dark:hover:bg-[#2C2E33] cursor-pointer min-h-[36px] min-w-[36px] flex items-center justify-center"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteBlock(block.id)}
                        aria-label={`Hapus blok "${block.title}"`}
                        title="Hapus blok fokus"
                        className="p-2 rounded-lg text-[#6B7280] hover:bg-red-50 dark:hover:bg-red-950/40 hover:text-red-600 dark:hover:text-red-400 cursor-pointer min-h-[36px] min-w-[36px] flex items-center justify-center"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  {/* Linked Tasks Progress & Checklist */}
                  {progress.totalTasks > 0 && (
                    <div className="pt-3 border-t border-[#F0F1F4] dark:border-[#2A2C31] space-y-2">
                      <div className="flex items-center justify-between gap-2 text-[11px] text-[#6B7280] dark:text-[#9CA3AF] tabular-nums">
                        <span>
                          Tugas terkait: {progress.completedTasks}/{progress.totalTasks} selesai
                        </span>
                        <span>{progress.percent}%</span>
                      </div>
                      <div className="h-1.5 rounded-full bg-[#EAECEF] dark:bg-[#2A2C31] overflow-hidden">
                        <div
                          className="h-full bg-emerald-500 rounded-full transition-all duration-300"
                          style={{ width: `${progress.percent}%` }}
                        />
                      </div>

                      <div className="space-y-1 pt-1">
                        {progress.linkedTasks.map((task) => (
                          <div
                            key={task.id}
                            className="flex items-center justify-between gap-2 rounded-xl bg-[#FAFAFB] dark:bg-[#18191A] px-3 py-2"
                          >
                            <button
                              type="button"
                              onClick={() => onToggleTaskComplete(task.id)}
                              className="flex items-center gap-2.5 min-w-0 flex-1 text-left cursor-pointer"
                            >
                              <span
                                className={`w-4 h-4 rounded-full border flex items-center justify-center shrink-0 ${
                                  task.completed
                                    ? 'bg-[#DE4C3A] border-[#DE4C3A] text-white'
                                    : 'border-[#9CA3AF]'
                                }`}
                              >
                                {task.completed && <Check className="w-2.5 h-2.5 stroke-[3]" />}
                              </span>
                              <span
                                className={`text-xs truncate ${
                                  task.completed
                                    ? 'line-through text-[#9CA3AF]'
                                    : 'text-[#1F2329] dark:text-[#F3F4F6] font-medium'
                                }`}
                              >
                                {task.title}
                              </span>
                              <span className="text-[11px] text-[#9CA3AF] shrink-0 hidden sm:inline tabular-nums">
                                {task.durationMinutes} mnt
                              </span>
                            </button>

                            {!task.completed && (
                              <button
                                type="button"
                                onClick={() => onStartPomodoroForBlock(block, task)}
                                title={`Fokus Pomodoro: ${task.title}`}
                                aria-label={`Fokus Pomodoro: ${task.title}`}
                                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-medium text-[#DE4C3A] hover:bg-[#DE4C3A]/10 cursor-pointer shrink-0"
                              >
                                <Play className="w-3 h-3" />
                                <span className="hidden sm:inline">Fokus</span>
                              </button>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
};
