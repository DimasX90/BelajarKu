import React, { useMemo, useState } from 'react';
import {
  CalendarPlus,
  Check,
  Clock,
  Download,
  Edit3,
  ExternalLink,
  Flame,
  ListTodo,
  Play,
  Plus,
  Search,
  Sparkles,
  Trash2,
  Wand2,
} from 'lucide-react';
import type {
  Priority,
  TaskCategory,
  TaskFilterView,
  TaskFocusBlock,
  TaskItem,
} from '../types/planner';
import { getTaskActiveFocusBlockLabel } from '../utils/focusBlocksLogic';
import { FocusBlocksView } from './FocusBlocksView';
import {
  buildGoogleCalendarUrl,
  formatIndonesianDateTime,
  generateICSContent,
  isTaskDueToday,
  isTaskOverdue,
  isTaskUpcoming,
} from '../utils/plannerLogic';

interface TasksViewProps {
  tasks: TaskItem[];
  focusBlocks: TaskFocusBlock[];
  onQuickAddAI: (text: string) => Promise<void>;
  onOpenNewTask: () => void;
  onEditTask: (task: TaskItem) => void;
  onDeleteTask: (taskId: string) => void;
  onToggleComplete: (taskId: string) => void;
  onStartPomodoroForTask: (task: TaskItem) => void;
  onOpenNewFocusBlock: () => void;
  onEditFocusBlock: (block: TaskFocusBlock, openInlineTask?: boolean) => void;
  onDeleteFocusBlock: (blockId: string) => void;
  onToggleFocusBlockComplete: (blockId: string) => void;
  onStartPomodoroForBlock: (block: TaskFocusBlock, specificTask?: TaskItem) => void;
  onRequestSmartSchedule: () => Promise<void>;
  isScheduling: boolean;
  isParsingQuickAdd: boolean;
}

const CATEGORY_TEXT_COLORS: Record<TaskCategory, string> = {
  Matematika: 'text-rose-600 dark:text-rose-300',
  'IPA / Sains': 'text-emerald-600 dark:text-emerald-300',
  Bahasa: 'text-sky-600 dark:text-sky-300',
  Pemrograman: 'text-violet-600 dark:text-violet-300',
  Sejarah: 'text-amber-600 dark:text-amber-300',
  Umum: 'text-[#6B7280] dark:text-[#9CA3AF]',
};

const PRIORITY_RING_COLORS: Record<Priority, string> = {
  High: 'border-[#DE4C3A] hover:bg-[#DE4C3A]/10',
  Medium: 'border-amber-500 hover:bg-amber-500/10',
  Low: 'border-sky-500 hover:bg-sky-500/10',
};

export const TasksView: React.FC<TasksViewProps> = ({
  tasks,
  focusBlocks,
  onQuickAddAI,
  onOpenNewTask,
  onEditTask,
  onDeleteTask,
  onToggleComplete,
  onStartPomodoroForTask,
  onOpenNewFocusBlock,
  onEditFocusBlock,
  onDeleteFocusBlock,
  onToggleFocusBlockComplete,
  onStartPomodoroForBlock,
  onRequestSmartSchedule,
  isScheduling,
  isParsingQuickAdd,
}) => {
  const [activeSubTab, setActiveSubTab] = useState<'tasks' | 'focusBlocks'>('tasks');
  const [filterView, setFilterView] = useState<TaskFilterView>('today');
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<string>('ALL');
  const [quickInput, setQuickInput] = useState('');

  const currentFocusTask = useMemo(
    () => tasks.find((t) => !t.completed && t.isCurrentFocus),
    [tasks]
  );

  const filteredTasks = useMemo(() => {
    const now = new Date();
    const list = tasks.filter((task) => {
      if (categoryFilter !== 'ALL' && task.category !== categoryFilter) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.trim().toLowerCase();
        const match =
          task.title.toLowerCase().includes(q) ||
          task.category.toLowerCase().includes(q) ||
          (task.notes || '').toLowerCase().includes(q);
        if (!match) return false;
      }

      if (filterView === 'today') {
        return isTaskDueToday(task, now) || isTaskOverdue(task, now) || task.isCurrentFocus;
      }
      if (filterView === 'upcoming') {
        return isTaskUpcoming(task, now);
      }
      return true;
    });

    return [...list].sort((a, b) => {
      if (a.completed !== b.completed) return a.completed ? 1 : -1;
      const oa = a.focusOrder ?? 999;
      const ob = b.focusOrder ?? 999;
      if (oa !== ob) return oa - ob;
      return (a.dueDateTime || '').localeCompare(b.dueDateTime || '');
    });
  }, [tasks, filterView, searchQuery, categoryFilter]);

  const activeCount = useMemo(() => tasks.filter((t) => !t.completed).length, [tasks]);
  const completedCount = useMemo(() => tasks.filter((t) => t.completed).length, [tasks]);

  const handleQuickSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!quickInput.trim() || isParsingQuickAdd) return;
    await onQuickAddAI(quickInput.trim());
    setQuickInput('');
  };

  const handleDownloadICS = (targetTasks: TaskItem[], filename: string) => {
    const valid = targetTasks.filter((t) => !t.completed);
    const listToExport = valid.length > 0 ? valid : targetTasks;
    if (listToExport.length === 0) return;
    const ics = generateICSContent(listToExport);
    const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      {/* Header & Primary Controls */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#1F2329] dark:text-[#F3F4F6]">
            {activeSubTab === 'focusBlocks'
              ? 'Blok Fokus Tugas'
              : 'Daftar Tugas & Rencana Belajar'}
          </h1>
          <p className="text-sm text-[#6B7280] dark:text-[#9CA3AF] mt-1 tabular-nums">
            {activeSubTab === 'focusBlocks'
              ? `${focusBlocks.filter((b) => !b.completed).length} blok aktif · Fokus tugas pada jam tertentu`
              : `${activeCount} tugas aktif · ${completedCount} selesai`}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {activeSubTab === 'focusBlocks' ? (
            <button
              type="button"
              onClick={onOpenNewFocusBlock}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#DE4C3A] text-white text-sm font-medium hover:bg-[#C93F2E] transition-colors whitespace-nowrap shrink-0 cursor-pointer min-h-[44px]"
            >
              <Plus className="w-4 h-4 shrink-0" />
              <span>Blok Fokus Baru</span>
            </button>
          ) : (
            <>
              <button
                type="button"
                onClick={onRequestSmartSchedule}
                disabled={isScheduling || activeCount === 0}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#DE4C3A] text-white text-sm font-medium hover:bg-[#C93F2E] disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer min-h-[44px]"
              >
                <Wand2 className="w-4 h-4 shrink-0" />
                <span>{isScheduling ? 'Menyusun...' : 'Susun Jadwal Otomatis'}</span>
              </button>

              <button
                type="button"
                onClick={() => handleDownloadICS(tasks, 'jadwal-belajar-belajarku.ics')}
                disabled={tasks.length === 0}
                className="inline-flex items-center gap-2 px-3.5 py-2.5 rounded-xl border border-[#E5E7EB] dark:border-[#2E3035] bg-white dark:bg-[#1E1F22] text-sm font-medium text-[#1F2329] dark:text-[#F3F4F6] hover:bg-[#F5F6F8] dark:hover:bg-[#26282C] disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer min-h-[44px]"
              >
                <Download className="w-4 h-4 text-[#DE4C3A] shrink-0" />
                <span>Ekspor .ICS</span>
              </button>

              <button
                type="button"
                onClick={onOpenNewTask}
                className="inline-flex items-center gap-2 px-3.5 py-2.5 rounded-xl border border-[#E5E7EB] dark:border-[#2E3035] bg-white dark:bg-[#1E1F22] text-sm font-medium text-[#1F2329] dark:text-[#F3F4F6] hover:bg-[#F5F6F8] dark:hover:bg-[#26282C] transition-colors whitespace-nowrap shrink-0 cursor-pointer min-h-[44px]"
              >
                <Plus className="w-4 h-4 shrink-0" />
                <span>Tugas Manual</span>
              </button>
            </>
          )}
        </div>
      </div>

      {/* Dedicated Sub-Menu Switcher: Daftar Tugas vs Blok Fokus */}
      <div
        role="tablist"
        aria-label="Sub-menu tugas dan blok fokus"
        className="inline-flex items-center gap-1 p-1 rounded-xl bg-[#EAECEF] dark:bg-[#24262B] w-full sm:w-auto"
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeSubTab === 'tasks'}
          onClick={() => setActiveSubTab('tasks')}
          className={`flex-1 sm:flex-initial inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap cursor-pointer min-h-[40px] ${
            activeSubTab === 'tasks'
              ? 'bg-white dark:bg-[#1E1F22] text-[#1F2329] dark:text-[#F3F4F6] shadow-xs'
              : 'text-[#6B7280] dark:text-[#9CA3AF] hover:text-[#1F2329] dark:hover:text-[#F3F4F6]'
          }`}
        >
          <ListTodo className={`w-4 h-4 shrink-0 ${activeSubTab === 'tasks' ? 'text-[#DE4C3A]' : ''}`} />
          <span>Daftar Tugas</span>
          <span className="text-xs text-[#6B7280] dark:text-[#9CA3AF] tabular-nums">
            ({activeCount})
          </span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeSubTab === 'focusBlocks'}
          onClick={() => setActiveSubTab('focusBlocks')}
          className={`flex-1 sm:flex-initial inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap cursor-pointer min-h-[40px] ${
            activeSubTab === 'focusBlocks'
              ? 'bg-white dark:bg-[#1E1F22] text-[#1F2329] dark:text-[#F3F4F6] shadow-xs'
              : 'text-[#6B7280] dark:text-[#9CA3AF] hover:text-[#1F2329] dark:hover:text-[#F3F4F6]'
          }`}
        >
          <Clock className={`w-4 h-4 shrink-0 ${activeSubTab === 'focusBlocks' ? 'text-[#DE4C3A]' : ''}`} />
          <span>Blok Fokus</span>
          <span className="text-xs text-[#6B7280] dark:text-[#9CA3AF] tabular-nums">
            ({focusBlocks.filter((b) => !b.completed).length})
          </span>
        </button>
      </div>

      {activeSubTab === 'focusBlocks' ? (
        <FocusBlocksView
          focusBlocks={focusBlocks}
          tasks={tasks}
          onOpenNewBlock={onOpenNewFocusBlock}
          onEditBlock={onEditFocusBlock}
          onDeleteBlock={onDeleteFocusBlock}
          onToggleBlockComplete={onToggleFocusBlockComplete}
          onToggleTaskComplete={onToggleComplete}
          onStartPomodoroForBlock={onStartPomodoroForBlock}
        />
      ) : (
        <>

      {/* Quick Add AI Bar */}
      <form
        onSubmit={handleQuickSubmit}
        className="rounded-2xl border border-[#E5E7EB] dark:border-[#2E3035] bg-white dark:bg-[#1E1F22] p-3 flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5"
      >
        <div className="flex items-center gap-2.5 flex-1 min-w-0 px-2">
          <Sparkles className="w-4 h-4 text-[#DE4C3A] shrink-0" />
          <label htmlFor="quick-add-ai-input" className="sr-only">
            Tambah tugas cepat dengan AI
          </label>
          <input
            id="quick-add-ai-input"
            type="text"
            value={quickInput}
            onChange={(e) => setQuickInput(e.target.value)}
            placeholder='Quick Add AI: mis. "Matematika 45 mnt besok jam 19:00"'
            className="w-full bg-transparent text-base sm:text-sm text-[#1F2329] dark:text-[#F3F4F6] placeholder-[#9CA3AF] focus:outline-none py-1.5"
          />
        </div>
        <button
          type="submit"
          disabled={!quickInput.trim() || isParsingQuickAdd}
          className="px-4 py-2.5 sm:py-2 rounded-xl bg-[#1F2329] dark:bg-[#F3F4F6] text-white dark:text-[#18191A] text-sm font-medium hover:opacity-90 disabled:opacity-40 transition-opacity whitespace-nowrap shrink-0 cursor-pointer min-h-[42px] sm:min-h-[40px]"
        >
          {isParsingQuickAdd ? 'Memproses...' : 'Tambah Cepat AI'}
        </button>
      </form>

      {/* Current Focus Highlight Banner */}
      {currentFocusTask && (
        <div className="rounded-2xl border border-[#DE4C3A]/35 bg-[#DE4C3A]/[0.05] dark:bg-[#DE4C3A]/10 p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-[13px] sm:text-xs font-semibold text-[#DE4C3A]">
              <Flame className="w-4 h-4 shrink-0" />
              <span>Fokus Saat Ini (Urutan #1)</span>
            </div>
            <h2 className="text-[17px] sm:text-base font-semibold text-[#1F2329] dark:text-[#F3F4F6] mt-1 leading-snug">
              {currentFocusTask.title}
            </h2>
            <p className="text-sm sm:text-xs text-[#4B5563] dark:text-[#D1D5DB] mt-1.5 leading-relaxed">
              {currentFocusTask.focusReason || 'Prioritas utama dari jadwal cerdas Anda.'}
              {currentFocusTask.pomodoroPlan ? ` · ${currentFocusTask.pomodoroPlan.summary}` : ''}
            </p>
          </div>
          <button
            type="button"
            onClick={() => onStartPomodoroForTask(currentFocusTask)}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#DE4C3A] text-white text-sm font-medium hover:bg-[#C93F2E] transition-colors whitespace-nowrap shrink-0 cursor-pointer min-h-[44px]"
          >
            <Play className="w-4 h-4 shrink-0" />
            <span>Mulai Fokus Sekarang</span>
          </button>
        </div>
      )}

      {/* Segmented View Tabs + Search & Category Filter */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div
          className="inline-flex items-center gap-1 p-1 rounded-xl bg-[#EAECEF] dark:bg-[#24262B] self-start"
          role="tablist"
          aria-label="Filter tampilan waktu tugas"
        >
          {(
            [
              { id: 'today', label: 'Hari Ini' },
              { id: 'upcoming', label: 'Mendatang' },
              { id: 'all', label: 'Semua Tugas' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={filterView === tab.id}
              onClick={() => setFilterView(tab.id)}
              className={`px-3.5 py-2 rounded-lg text-[13px] sm:text-xs font-medium transition-colors whitespace-nowrap cursor-pointer min-h-[38px] sm:min-h-[36px] ${
                filterView === tab.id
                  ? 'bg-white dark:bg-[#1E1F22] text-[#1F2329] dark:text-[#F3F4F6] shadow-xs'
                  : 'text-[#6B7280] dark:text-[#9CA3AF] hover:text-[#1F2329] dark:hover:text-[#F3F4F6]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
          <div className="relative flex-1 sm:w-56">
            <Search className="w-4 h-4 text-[#9CA3AF] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <label htmlFor="task-search-input" className="sr-only">
              Cari tugas
            </label>
            <input
              id="task-search-input"
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari tugas atau catatan..."
              className="w-full rounded-xl border border-[#E5E7EB] dark:border-[#2E3035] bg-white dark:bg-[#1E1F22] pl-9 pr-3 py-2.5 sm:py-2 text-base sm:text-sm text-[#1F2329] dark:text-[#F3F4F6] placeholder-[#9CA3AF] focus:outline-none focus:ring-2 focus:ring-[#DE4C3A]"
            />
          </div>

          <label htmlFor="task-category-filter" className="sr-only">
            Filter mata pelajaran
          </label>
          <select
            id="task-category-filter"
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="rounded-xl border border-[#E5E7EB] dark:border-[#2E3035] bg-white dark:bg-[#1E1F22] px-3 py-2.5 sm:py-2 text-base sm:text-sm text-[#1F2329] dark:text-[#F3F4F6] focus:outline-none focus:ring-2 focus:ring-[#DE4C3A]"
          >
            <option value="ALL">Semua Kategori</option>
            <option value="Matematika">Matematika</option>
            <option value="IPA / Sains">IPA / Sains</option>
            <option value="Bahasa">Bahasa</option>
            <option value="Pemrograman">Pemrograman</option>
            <option value="Sejarah">Sejarah</option>
            <option value="Umum">Umum</option>
          </select>
        </div>
      </div>

      {/* Task List */}
      <div className="rounded-2xl border border-[#E5E7EB] dark:border-[#2E3035] bg-white dark:bg-[#1E1F22] divide-y divide-[#F0F1F4] dark:divide-[#2A2C31]">
        {filteredTasks.length === 0 ? (
          <div className="px-4 py-6 sm:p-8 text-center">
            <p className="text-[15px] sm:text-sm font-semibold text-[#1F2329] dark:text-[#F3F4F6]">
              Belum ada tugas pada tampilan ini
            </p>
            <p className="text-[13px] sm:text-xs text-[#6B7280] dark:text-[#9CA3AF] mt-1.5 leading-relaxed max-w-md mx-auto">
              {filterView === 'upcoming'
                ? 'Tab Mendatang menampilkan tugas yang belum lewat waktunya (nanti hari ini atau hari berikutnya).'
                : 'Gunakan Quick Add AI di atas atau tambahkan tugas manual untuk mulai merencanakan belajar.'}
            </p>
            <div
              className={`mt-4 grid gap-2 sm:inline-flex sm:items-center sm:justify-center ${
                filterView !== 'all' && tasks.length > 0 ? 'grid-cols-2' : 'grid-cols-1 max-w-[220px] mx-auto sm:max-w-none'
              }`}
            >
              {filterView !== 'all' && tasks.length > 0 && (
                <button
                  type="button"
                  onClick={() => setFilterView('all')}
                  className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl border border-[#E5E7EB] dark:border-[#34363C] bg-white dark:bg-[#1E1F22] text-[13px] sm:text-xs font-medium text-[#1F2329] dark:text-[#F3F4F6] hover:bg-[#F5F6F8] dark:hover:bg-[#26282C] cursor-pointer min-h-[40px] sm:min-h-[38px] whitespace-nowrap truncate"
                >
                  <span className="truncate">Semua Tugas ({tasks.length})</span>
                </button>
              )}
              <button
                type="button"
                onClick={onOpenNewTask}
                className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#DE4C3A] text-white text-[13px] sm:text-xs font-medium hover:bg-[#C93F2E] cursor-pointer min-h-[40px] sm:min-h-[38px] whitespace-nowrap"
              >
                <Plus className="w-4 h-4 sm:w-3.5 sm:h-3.5 shrink-0" />
                <span>Buat Tugas Baru</span>
              </button>
            </div>
          </div>
        ) : (
          filteredTasks.map((task) => {
            const overdue = isTaskOverdue(task);
            return (
              <div
                key={task.id}
                className="p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2 sm:gap-3.5 hover:bg-[#F9FAFB] dark:hover:bg-[#24262B]/60 transition-colors"
              >
                <div className="flex items-start gap-3 sm:gap-3.5 min-w-0 flex-1">
                  <button
                    type="button"
                    onClick={() => onToggleComplete(task.id)}
                    aria-label={
                      task.completed
                        ? `Batalkan selesai "${task.title}"`
                        : `Tandai selesai "${task.title}"`
                    }
                    className={`mt-0.5 w-6 h-6 rounded-full border-2 flex items-center justify-center shrink-0 transition-colors cursor-pointer ${
                      task.completed
                        ? 'bg-[#DE4C3A] border-[#DE4C3A] text-white'
                        : PRIORITY_RING_COLORS[task.priority]
                    }`}
                  >
                    {task.completed && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                  </button>

                  <div className="min-w-0 flex-1">
                    {!task.completed && task.focusOrder && (
                      <div className="flex items-center gap-1.5 mb-0.5">
                        <span
                          className={`text-[13px] sm:text-xs font-bold tabular-nums ${
                            task.isCurrentFocus
                              ? 'text-[#DE4C3A]'
                              : 'text-[#6B7280] dark:text-[#9CA3AF]'
                          }`}
                        >
                          #{task.focusOrder}
                        </span>
                        {task.isCurrentFocus && (
                          <span className="text-[13px] sm:text-xs font-semibold text-[#DE4C3A]">
                            · Fokus Saat Ini
                          </span>
                        )}
                      </div>
                    )}

                    <h3
                      className={`text-[16px] leading-snug sm:text-[15px] font-semibold sm:font-medium ${
                        task.completed
                          ? 'line-through text-[#9CA3AF] dark:text-[#6B7280]'
                          : 'text-[#1F2329] dark:text-[#F3F4F6]'
                      }`}
                    >
                      {task.title}
                    </h3>

                    {/* Zero-pill 2-line compact metadata */}
                    <div className="mt-1 flex flex-col gap-0.5 text-[12.5px] sm:text-xs leading-snug text-[#6B7280] dark:text-[#9CA3AF] tabular-nums">
                      <div className="overflow-hidden">
                        <div className="flex flex-wrap items-center gap-y-0.5 -ml-3">
                          <span className={`inline-flex items-center ml-3 font-medium ${CATEGORY_TEXT_COLORS[task.category]}`}>
                            {task.category}
                          </span>
                          <span className="inline-flex items-center ml-3">
                            <span aria-hidden="true" className="w-3 text-center -ml-3 select-none">
                              ·
                            </span>
                            Prioritas {task.priority}
                          </span>
                          {task.durationMinutes > 0 && (
                            <span className="inline-flex items-center ml-3">
                              <span aria-hidden="true" className="w-3 text-center -ml-3 select-none">
                                ·
                              </span>
                              {task.durationMinutes} mnt
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="overflow-hidden">
                        <div className="flex flex-wrap items-center gap-y-0.5 -ml-3">
                          <span className={`inline-flex items-center ml-3 ${overdue ? 'text-[#DE4C3A] font-medium' : ''}`}>
                            {overdue ? 'Terlambat: ' : ''}
                            {formatIndonesianDateTime(task.dueDateTime)}
                          </span>
                          {task.pomodoroPlan && (
                            <span className="inline-flex items-center ml-3">
                              <span aria-hidden="true" className="w-3 text-center -ml-3 select-none">
                                ·
                              </span>
                              {task.pomodoroPlan.summary}
                            </span>
                          )}
                          {(task.reminderMinutesBefore ?? 0) >= 0 && (
                            <span className="inline-flex items-center ml-3">
                              <span aria-hidden="true" className="w-3 text-center -ml-3 select-none">
                                ·
                              </span>
                              {(task.reminderMinutesBefore ?? 0) === 0
                                ? 'Notif tepat jam mulai'
                                : `Notif ${task.reminderMinutesBefore} mnt sblm`}
                            </span>
                          )}
                          {(() => {
                            const blockLabel = !task.completed
                              ? getTaskActiveFocusBlockLabel(task.id, focusBlocks)
                              : null;
                            return blockLabel ? (
                              <span className="inline-flex items-center ml-3 font-medium text-[#DE4C3A]">
                                <span aria-hidden="true" className="w-3 text-center -ml-3 select-none text-[#6B7280] dark:text-[#9CA3AF]">
                                  ·
                                </span>
                                {blockLabel}
                              </span>
                            ) : null;
                          })()}
                        </div>
                      </div>
                    </div>

                    {task.notes && !task.focusReason && (
                      <p className="text-[12.5px] sm:text-xs leading-snug text-[#6B7280] dark:text-[#9CA3AF] mt-1 line-clamp-2 sm:line-clamp-1">
                        {task.notes}
                      </p>
                    )}
                  </div>
                </div>

                {/* Action buttons */}
                <div className="flex items-center justify-end gap-1.5 sm:gap-1 self-end sm:self-center shrink-0">
                  {!task.completed && (
                    <button
                      type="button"
                      onClick={() => onStartPomodoroForTask(task)}
                      aria-label={`Mulai Pomodoro untuk "${task.title}"`}
                      title="Mulai Pomodoro"
                      className="inline-flex items-center gap-1.5 px-3 sm:px-2.5 py-1.5 rounded-lg text-[13px] sm:text-xs font-medium text-[#DE4C3A] hover:bg-[#DE4C3A]/10 transition-colors cursor-pointer min-h-[40px]"
                    >
                      <Play className="w-4 h-4 sm:w-3.5 sm:h-3.5" />
                      <span>Fokus</span>
                    </button>
                  )}

                  <a
                    href={buildGoogleCalendarUrl(task)}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label={`Tambah "${task.title}" ke Google Calendar`}
                    title="Tambah ke Google Calendar"
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium text-[#6B7280] dark:text-[#9CA3AF] hover:bg-[#F0F1F4] dark:hover:bg-[#2C2E33] hover:text-[#1F2329] dark:hover:text-[#F3F4F6] transition-colors min-h-[40px] min-w-[40px] justify-center"
                  >
                    <CalendarPlus className="w-4 h-4 sm:w-3.5 sm:h-3.5" />
                    <ExternalLink className="w-3 h-3 hidden lg:inline" />
                  </a>

                  <button
                    type="button"
                    onClick={() =>
                      handleDownloadICS([task], `tugas-${task.id}.ics`)
                    }
                    aria-label={`Unduh file kalender ICS untuk "${task.title}"`}
                    title="Unduh file .ICS"
                    className="p-2 rounded-lg text-[#6B7280] dark:text-[#9CA3AF] hover:bg-[#F0F1F4] dark:hover:bg-[#2C2E33] hover:text-[#1F2329] dark:hover:text-[#F3F4F6] transition-colors cursor-pointer min-h-[40px] min-w-[40px] flex items-center justify-center"
                  >
                    <Download className="w-4 h-4 sm:w-3.5 sm:h-3.5" />
                  </button>

                  <button
                    type="button"
                    onClick={() => onEditTask(task)}
                    aria-label={`Edit tugas "${task.title}"`}
                    title="Edit tugas"
                    className="p-2 rounded-lg text-[#6B7280] dark:text-[#9CA3AF] hover:bg-[#F0F1F4] dark:hover:bg-[#2C2E33] hover:text-[#1F2329] dark:hover:text-[#F3F4F6] transition-colors cursor-pointer min-h-[40px] min-w-[40px] flex items-center justify-center"
                  >
                    <Edit3 className="w-4 h-4 sm:w-3.5 sm:h-3.5" />
                  </button>

                  <button
                    type="button"
                    onClick={() => onDeleteTask(task.id)}
                    aria-label={`Hapus tugas "${task.title}"`}
                    title="Hapus tugas"
                    className="p-2 rounded-lg text-[#6B7280] dark:text-[#9CA3AF] hover:bg-red-50 dark:hover:bg-red-950/40 hover:text-red-600 dark:hover:text-red-400 transition-colors cursor-pointer min-h-[40px] min-w-[40px] flex items-center justify-center"
                  >
                    <Trash2 className="w-4 h-4 sm:w-3.5 sm:h-3.5" />
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>
        </>
      )}
    </div>
  );
};
