import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Clock,
  Plus,
  Search,
  X,
} from 'lucide-react';
import type { Priority, TaskCategory, TaskFocusBlock, TaskItem } from '../types/planner';
import {
  addMinutesToTime,
  calculateBlockDurationMinutes,
  detectOverlappingBlocks,
  formatBlockDurationLabel,
  formatBlockTimeRange,
  getSuggestedDefaultBlockTimes,
} from '../utils/focusBlocksLogic';
import { formatIndonesianDateTime, sanitizeNumericInput } from '../utils/plannerLogic';

export interface FocusBlockSavePayload {
  title: string;
  date: string;
  startTime: string;
  endTime: string;
  linkedTaskIds: string[];
  notes: string;
  reminderMinutesBefore: number;
}

export interface InlineNewTaskPayload {
  title: string;
  category: TaskCategory;
  priority: Priority;
  durationMinutes: number;
  dueDateTime: string;
  reminderMinutesBefore: number;
  notes: string;
}

interface FocusBlockFormModalProps {
  isOpen: boolean;
  editingBlock: TaskFocusBlock | null;
  existingBlocks: TaskFocusBlock[];
  tasks: TaskItem[];
  openInlineTaskByDefault?: boolean;
  onClose: () => void;
  onSaveBlock: (payload: FocusBlockSavePayload) => void;
  onCreateInlineTask: (payload: InlineNewTaskPayload) => TaskItem;
}

const CATEGORIES: TaskCategory[] = [
  'Matematika',
  'IPA / Sains',
  'Bahasa',
  'Pemrograman',
  'Sejarah',
  'Umum',
];

const QUICK_DURATIONS = [
  { label: '30 mnt', minutes: 30 },
  { label: '1 jam', minutes: 60 },
  { label: '1,5 jam', minutes: 90 },
  { label: '2 jam', minutes: 120 },
];

export const FocusBlockFormModal: React.FC<FocusBlockFormModalProps> = ({
  isOpen,
  editingBlock,
  existingBlocks,
  tasks,
  openInlineTaskByDefault = false,
  onClose,
  onSaveBlock,
  onCreateInlineTask,
}) => {
  const [title, setTitle] = useState('');
  const [date, setDate] = useState('');
  const [startTime, setStartTime] = useState('19:00');
  const [endTime, setEndTime] = useState('20:00');
  const [linkedTaskIds, setLinkedTaskIds] = useState<string[]>([]);
  const [notes, setNotes] = useState('');
  const [reminderMinutesBefore, setReminderMinutesBefore] = useState(0);
  const [taskSearch, setTaskSearch] = useState('');
  const [error, setError] = useState('');

  // Inline new task creator inside the modal
  const [showInlineTask, setShowInlineTask] = useState(false);
  const [newTaskTitle, setNewTaskTitle] = useState('');
  const [newTaskCategory, setNewTaskCategory] = useState<TaskCategory>('Umum');
  const [newTaskPriority, setNewTaskPriority] = useState<Priority>('Medium');
  const [newTaskDuration, setNewTaskDuration] = useState('30');
  const [inlineError, setInlineError] = useState('');

  useEffect(() => {
    if (!isOpen) return;
    if (editingBlock) {
      setTitle(editingBlock.title);
      setDate(editingBlock.date);
      setStartTime(editingBlock.startTime);
      setEndTime(editingBlock.endTime);
      setLinkedTaskIds([...editingBlock.linkedTaskIds]);
      setNotes(editingBlock.notes || '');
      setReminderMinutesBefore(editingBlock.reminderMinutesBefore ?? 0);
    } else {
      const defaults = getSuggestedDefaultBlockTimes();
      setTitle('');
      setDate(defaults.date);
      setStartTime(defaults.startTime);
      setEndTime(defaults.endTime);
      setLinkedTaskIds([]);
      setNotes('');
      setReminderMinutesBefore(0);
    }
    setTaskSearch('');
    setError('');
    setShowInlineTask(openInlineTaskByDefault);
    setNewTaskTitle('');
    setNewTaskCategory('Umum');
    setNewTaskPriority('Medium');
    setNewTaskDuration('30');
    setInlineError('');
  }, [isOpen, editingBlock, openInlineTaskByDefault]);

  const durationMinutes = useMemo(
    () => calculateBlockDurationMinutes(startTime, endTime),
    [startTime, endTime]
  );

  const overlappingBlocks = useMemo(() => {
    if (!date || durationMinutes <= 0) return [];
    return detectOverlappingBlocks(existingBlocks, {
      id: editingBlock?.id,
      date,
      startTime,
      endTime,
    });
  }, [existingBlocks, editingBlock, date, startTime, endTime, durationMinutes]);

  const selectableTasks = useMemo(() => {
    const q = taskSearch.trim().toLowerCase();
    const list = tasks.filter((t) => {
      // Always show linked tasks even if completed; otherwise show active tasks
      if (t.completed && !linkedTaskIds.includes(t.id)) return false;
      if (!q) return true;
      return (
        t.title.toLowerCase().includes(q) ||
        t.category.toLowerCase().includes(q)
      );
    });
    return [...list].sort((a, b) => {
      const aLinked = linkedTaskIds.includes(a.id) ? 0 : 1;
      const bLinked = linkedTaskIds.includes(b.id) ? 0 : 1;
      if (aLinked !== bLinked) return aLinked - bLinked;
      if (a.completed !== b.completed) return a.completed ? 1 : -1;
      return (a.dueDateTime || '').localeCompare(b.dueDateTime || '');
    });
  }, [tasks, taskSearch, linkedTaskIds]);

  const totalLinkedMinutes = useMemo(() => {
    const taskMap = new Map(tasks.map((t) => [t.id, t]));
    return linkedTaskIds.reduce((sum, id) => sum + (taskMap.get(id)?.durationMinutes || 0), 0);
  }, [tasks, linkedTaskIds]);

  if (!isOpen) return null;

  const toggleTask = (taskId: string) => {
    setLinkedTaskIds((prev) =>
      prev.includes(taskId) ? prev.filter((id) => id !== taskId) : [...prev, taskId]
    );
    if (error) setError('');
  };

  const handleApplyQuickDuration = (minutes: number) => {
    const nextEnd = addMinutesToTime(startTime, minutes);
    setEndTime(nextEnd);
    if (error) setError('');
  };

  const handleAddInlineTask = () => {
    const clean = newTaskTitle.trim();
    if (!clean) {
      setInlineError('Isi judul tugas terlebih dahulu.');
      return;
    }
    const parsedDur = Math.max(5, Math.min(480, Number(newTaskDuration) || 30));
    const created = onCreateInlineTask({
      title: clean,
      category: newTaskCategory,
      priority: newTaskPriority,
      durationMinutes: parsedDur,
      dueDateTime: date ? `${date}T${startTime}` : `${new Date().toISOString().slice(0, 10)}T${startTime}`,
      reminderMinutesBefore: -1, // Focus block itself already handles reminder
      notes: '',
    });
    setLinkedTaskIds((prev) => (prev.includes(created.id) ? prev : [...prev, created.id]));
    if (!title.trim()) {
      setTitle(clean);
    }
    setNewTaskTitle('');
    setNewTaskDuration('30');
    setInlineError('');
    setShowInlineTask(false);
    if (error) setError('');
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!date) {
      setError('Pilih tanggal fokus terlebih dahulu.');
      return;
    }
    if (durationMinutes <= 0) {
      setError('Jam selesai harus lebih lambat dari jam mulai.');
      return;
    }
    const firstLinkedTitle = tasks.find((t) => linkedTaskIds.includes(t.id))?.title || '';
    const finalTitle = title.trim() || firstLinkedTitle;
    if (!finalTitle) {
      setError('Isi judul blok fokus atau kaitkan minimal 1 tugas.');
      return;
    }
    onSaveBlock({
      title: finalTitle,
      date,
      startTime,
      endTime,
      linkedTaskIds,
      notes: notes.trim(),
      reminderMinutesBefore,
    });
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-[2px] p-3 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="focus-block-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-lg max-h-[90dvh] flex flex-col rounded-2xl border border-[#E5E7EB] dark:border-[#2E3035] bg-white dark:bg-[#1E1F22] shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="shrink-0 px-5 py-4 border-b border-[#F0F1F4] dark:border-[#2A2C31] flex items-center justify-between gap-3">
          <div className="min-w-0">
            <h2
              id="focus-block-modal-title"
              className="text-base font-bold text-[#1F2329] dark:text-[#F3F4F6] truncate"
            >
              {editingBlock ? 'Edit Blok Fokus Tugas' : 'Buat Blok Fokus Tugas'}
            </h2>
            <p className="text-xs text-[#6B7280] dark:text-[#9CA3AF] mt-0.5">
              Tentukan jam fokus lalu kaitkan tugas yang ada atau buat tugas baru di sini.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup dialog blok fokus"
            className="p-2 rounded-xl text-[#6B7280] hover:bg-[#F5F6F8] dark:hover:bg-[#26282C] cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="flex-1 min-h-0 overflow-y-auto px-5 py-4 space-y-4">
          {error && (
            <div className="rounded-xl border border-[#DE4C3A]/35 bg-[#FFF5F3] dark:bg-[#2F1D1B] px-3.5 py-2.5 text-xs text-[#991B1B] dark:text-[#FCA5A5]">
              {error}
            </div>
          )}

          {/* Time Schedule Section */}
          <div className="rounded-xl border border-[#E5E7EB] dark:border-[#2E3035] bg-[#FAFAFB] dark:bg-[#18191A] p-3.5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#1F2329] dark:text-[#F3F4F6]">
                <Clock className="w-3.5 h-3.5 text-[#DE4C3A]" />
                <span>Jadwal Jam Fokus</span>
              </span>
              {durationMinutes > 0 && (
                <span className="text-xs font-semibold text-[#DE4C3A] tabular-nums">
                  {formatBlockDurationLabel(durationMinutes)}
                </span>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <div className="space-y-1">
                <label
                  htmlFor="focus-block-date"
                  className="block text-[11px] font-medium text-[#4B5563] dark:text-[#D1D5DB]"
                >
                  Tanggal
                </label>
                <input
                  id="focus-block-date"
                  type="date"
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  className="w-full px-2.5 py-2 rounded-lg border border-[#E5E7EB] dark:border-[#34363C] bg-white dark:bg-[#1E1F22] text-sm sm:text-xs text-[#1F2329] dark:text-[#F3F4F6] focus:outline-none focus:border-[#DE4C3A]"
                />
              </div>

              <div className="space-y-1">
                <label
                  htmlFor="focus-block-start"
                  className="block text-[11px] font-medium text-[#4B5563] dark:text-[#D1D5DB]"
                >
                  Jam Mulai
                </label>
                <input
                  id="focus-block-start"
                  type="time"
                  value={startTime}
                  onChange={(e) => {
                    const nextStart = e.target.value;
                    setStartTime(nextStart);
                    if (calculateBlockDurationMinutes(nextStart, endTime) <= 0 && nextStart) {
                      setEndTime(addMinutesToTime(nextStart, 60));
                    }
                    if (error) setError('');
                  }}
                  className="w-full px-2.5 py-2 rounded-lg border border-[#E5E7EB] dark:border-[#34363C] bg-white dark:bg-[#1E1F22] text-sm sm:text-xs text-[#1F2329] dark:text-[#F3F4F6] focus:outline-none focus:border-[#DE4C3A]"
                />
              </div>

              <div className="space-y-1">
                <label
                  htmlFor="focus-block-end"
                  className="block text-[11px] font-medium text-[#4B5563] dark:text-[#D1D5DB]"
                >
                  Jam Selesai
                </label>
                <input
                  id="focus-block-end"
                  type="time"
                  value={endTime}
                  onChange={(e) => {
                    setEndTime(e.target.value);
                    if (error) setError('');
                  }}
                  className="w-full px-2.5 py-2 rounded-lg border border-[#E5E7EB] dark:border-[#34363C] bg-white dark:bg-[#1E1F22] text-sm sm:text-xs text-[#1F2329] dark:text-[#F3F4F6] focus:outline-none focus:border-[#DE4C3A]"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] text-[#6B7280] dark:text-[#9CA3AF] mr-1">Cepat:</span>
              {QUICK_DURATIONS.map((preset) => {
                const active = durationMinutes === preset.minutes;
                return (
                  <button
                    key={preset.minutes}
                    type="button"
                    onClick={() => handleApplyQuickDuration(preset.minutes)}
                    className={`px-2.5 py-1 rounded-lg border text-[11px] font-medium cursor-pointer transition-colors ${
                      active
                        ? 'border-[#DE4C3A] bg-[#DE4C3A]/10 text-[#DE4C3A]'
                        : 'border-[#E5E7EB] dark:border-[#34363C] bg-white dark:bg-[#1E1F22] text-[#4B5563] dark:text-[#D1D5DB] hover:border-[#DE4C3A]/50'
                    }`}
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>

            {overlappingBlocks.length > 0 && (
              <div className="rounded-lg border border-amber-300 dark:border-amber-700/50 bg-amber-50 dark:bg-amber-950/30 px-3 py-2 flex items-start gap-2 text-[11px] text-amber-900 dark:text-amber-100">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
                <span>
                  Bertumpuk dengan{' '}
                  <strong>
                    {overlappingBlocks[0].title} ({formatBlockTimeRange(overlappingBlocks[0].startTime, overlappingBlocks[0].endTime)})
                  </strong>
                  . Anda tetap bisa menyimpannya jika disengaja.
                </span>
              </div>
            )}
          </div>

          {/* Title */}
          <div className="space-y-1">
            <label
              htmlFor="focus-block-title"
              className="block text-xs font-medium text-[#374151] dark:text-[#D1D5DB]"
            >
              Judul Blok Fokus
            </label>
            <input
              id="focus-block-title"
              type="text"
              value={title}
              onChange={(e) => {
                setTitle(e.target.value);
                if (error) setError('');
              }}
              placeholder="Mis. Sesi Fokus Ujian Matematika (kosong = ikut judul tugas)"
              className="w-full px-3.5 py-2.5 rounded-xl border border-[#E5E7EB] dark:border-[#34363C] bg-white dark:bg-[#18191A] text-sm text-[#1F2329] dark:text-[#F3F4F6] placeholder:text-[#9CA3AF] focus:outline-none focus:border-[#DE4C3A]"
            />
          </div>

          {/* Linked Tasks & Inline Create */}
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="space-y-0.5">
                <p className="text-xs font-semibold text-[#1F2329] dark:text-[#F3F4F6]">
                  Kaitkan Tugas ({linkedTaskIds.length})
                </p>
                {totalLinkedMinutes > 0 && durationMinutes > 0 && (
                  <p className="text-[11px] text-[#6B7280] dark:text-[#9CA3AF] tabular-nums">
                    Total estimasi tugas: {formatBlockDurationLabel(totalLinkedMinutes)}
                    {totalLinkedMinutes > durationMinutes ? ' (melebihi durasi blok)' : ''}
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => {
                  setShowInlineTask((v) => !v);
                  setInlineError('');
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#DE4C3A]/45 bg-[#DE4C3A]/8 text-[#DE4C3A] text-xs font-semibold hover:bg-[#DE4C3A]/15 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{showInlineTask ? 'Tutup Form Tugas' : 'Buat Tugas Baru'}</span>
              </button>
            </div>

            {/* Inline Task Creator */}
            {showInlineTask && (
              <div className="rounded-xl border border-[#DE4C3A]/35 bg-[#FFF8F6] dark:bg-[#2A1E1C] p-3.5 space-y-2.5">
                <p className="text-[11px] font-semibold text-[#DE4C3A]">
                  Buat tugas baru langsung &amp; kaitkan ke blok fokus ini
                </p>
                <input
                  type="text"
                  value={newTaskTitle}
                  onChange={(e) => {
                    setNewTaskTitle(e.target.value);
                    if (inlineError) setInlineError('');
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleAddInlineTask();
                    }
                  }}
                  placeholder="Judul tugas, mis. Kerjakan latihan Bab 3"
                  className="w-full px-3 py-2 rounded-lg border border-[#E5E7EB] dark:border-[#3A3C42] bg-white dark:bg-[#1E1F22] text-sm sm:text-xs text-[#1F2329] dark:text-[#F3F4F6] placeholder:text-[#9CA3AF] focus:outline-none focus:border-[#DE4C3A]"
                />
                <div className="grid grid-cols-3 gap-2">
                  <select
                    aria-label="Kategori tugas baru"
                    value={newTaskCategory}
                    onChange={(e) => setNewTaskCategory(e.target.value as TaskCategory)}
                    className="px-2 py-1.5 rounded-lg border border-[#E5E7EB] dark:border-[#3A3C42] bg-white dark:bg-[#1E1F22] text-xs text-[#1F2329] dark:text-[#F3F4F6] focus:outline-none focus:border-[#DE4C3A]"
                  >
                    {CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                  <select
                    aria-label="Prioritas tugas baru"
                    value={newTaskPriority}
                    onChange={(e) => setNewTaskPriority(e.target.value as Priority)}
                    className="px-2 py-1.5 rounded-lg border border-[#E5E7EB] dark:border-[#3A3C42] bg-white dark:bg-[#1E1F22] text-xs text-[#1F2329] dark:text-[#F3F4F6] focus:outline-none focus:border-[#DE4C3A]"
                  >
                    <option value="High">Tinggi</option>
                    <option value="Medium">Sedang</option>
                    <option value="Low">Rendah</option>
                  </select>
                  <input
                    type="text"
                    inputMode="numeric"
                    aria-label="Durasi tugas baru (menit)"
                    value={newTaskDuration}
                    onChange={(e) => setNewTaskDuration(sanitizeNumericInput(e.target.value))}
                    placeholder="30 mnt"
                    className="px-2.5 py-1.5 rounded-lg border border-[#E5E7EB] dark:border-[#3A3C42] bg-white dark:bg-[#1E1F22] text-xs text-[#1F2329] dark:text-[#F3F4F6] placeholder:text-[#9CA3AF] focus:outline-none focus:border-[#DE4C3A] tabular-nums"
                  />
                </div>
                {inlineError && <p className="text-[11px] text-[#DE4C3A]">{inlineError}</p>}
                <div className="flex items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setShowInlineTask(false)}
                    className="px-2.5 py-1.5 rounded-lg text-xs font-medium text-[#6B7280] hover:bg-white/70 dark:hover:bg-[#1E1F22] cursor-pointer"
                  >
                    Batal
                  </button>
                  <button
                    type="button"
                    onClick={handleAddInlineTask}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#DE4C3A] text-white text-xs font-semibold hover:bg-[#C93F2E] cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Tambahkan &amp; Kaitkan</span>
                  </button>
                </div>
              </div>
            )}

            {/* Task search */}
            {tasks.length > 4 && (
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-[#9CA3AF] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="search"
                  value={taskSearch}
                  onChange={(e) => setTaskSearch(e.target.value)}
                  placeholder="Cari tugas yang sudah dibuat..."
                  className="w-full pl-8 pr-3 py-2 rounded-xl border border-[#E5E7EB] dark:border-[#34363C] bg-white dark:bg-[#18191A] text-xs text-[#1F2329] dark:text-[#F3F4F6] placeholder:text-[#9CA3AF] focus:outline-none focus:border-[#DE4C3A]"
                />
              </div>
            )}

            {/* Selectable task list */}
            <div className="max-h-48 overflow-y-auto rounded-xl border border-[#E5E7EB] dark:border-[#2E3035] divide-y divide-[#F0F1F4] dark:divide-[#2A2C31]">
              {selectableTasks.length === 0 ? (
                <div className="p-4 text-center text-xs text-[#6B7280] dark:text-[#9CA3AF]">
                  Belum ada tugas aktif yang cocok. Klik <strong>Buat Tugas Baru</strong> di atas
                  untuk menambah tugas langsung.
                </div>
              ) : (
                selectableTasks.map((task) => {
                  const checked = linkedTaskIds.includes(task.id);
                  return (
                    <button
                      key={task.id}
                      type="button"
                      onClick={() => toggleTask(task.id)}
                      className={`w-full px-3 py-2.5 flex items-start gap-2.5 text-left transition-colors cursor-pointer ${
                        checked
                          ? 'bg-[#DE4C3A]/[0.06] dark:bg-[#DE4C3A]/12'
                          : 'hover:bg-[#FAFAFB] dark:hover:bg-[#24262B]'
                      }`}
                    >
                      <span
                        className={`mt-0.5 w-4 h-4 rounded-md border flex items-center justify-center shrink-0 ${
                          checked
                            ? 'bg-[#DE4C3A] border-[#DE4C3A] text-white'
                            : 'border-[#D1D5DB] dark:border-[#4B5563]'
                        }`}
                      >
                        {checked && <Check className="w-3 h-3 stroke-[3]" />}
                      </span>
                      <div className="min-w-0 flex-1">
                        <p
                          className={`text-xs font-medium truncate ${
                            task.completed
                              ? 'line-through text-[#9CA3AF]'
                              : 'text-[#1F2329] dark:text-[#F3F4F6]'
                          }`}
                        >
                          {task.title}
                        </p>
                        <p className="text-[11px] text-[#6B7280] dark:text-[#9CA3AF] truncate tabular-nums">
                          {task.category} · {task.durationMinutes} mnt
                          {task.dueDateTime ? ` · ${formatIndonesianDateTime(task.dueDateTime)}` : ''}
                        </p>
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </div>

          {/* Reminder & Notes */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <label
                htmlFor="focus-block-reminder"
                className="block text-xs font-medium text-[#374151] dark:text-[#D1D5DB]"
              >
                Pengingat
              </label>
              <select
                id="focus-block-reminder"
                value={reminderMinutesBefore}
                onChange={(e) => setReminderMinutesBefore(Number(e.target.value))}
                className="w-full px-3 py-2 rounded-xl border border-[#E5E7EB] dark:border-[#34363C] bg-white dark:bg-[#18191A] text-xs text-[#1F2329] dark:text-[#F3F4F6] focus:outline-none focus:border-[#DE4C3A]"
              >
                <option value={0}>Tepat saat jam mulai</option>
                <option value={5}>5 menit sebelum</option>
                <option value={10}>10 menit sebelum</option>
                <option value={15}>15 menit sebelum</option>
                <option value={-1}>Nonaktif</option>
              </select>
            </div>

            <div className="space-y-1">
              <label
                htmlFor="focus-block-notes"
                className="block text-xs font-medium text-[#374151] dark:text-[#D1D5DB]"
              >
                Catatan (opsional)
              </label>
              <input
                id="focus-block-notes"
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Mis. HP mode senyap"
                className="w-full px-3 py-2 rounded-xl border border-[#E5E7EB] dark:border-[#34363C] bg-white dark:bg-[#18191A] text-xs text-[#1F2329] dark:text-[#F3F4F6] placeholder:text-[#9CA3AF] focus:outline-none focus:border-[#DE4C3A]"
              />
            </div>
          </div>

          {/* Actions */}
          <div className="pt-2 flex items-center justify-end gap-2 border-t border-[#F0F1F4] dark:border-[#2A2C31]">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2.5 rounded-xl border border-[#E5E7EB] dark:border-[#34363C] text-xs font-medium text-[#4B5563] dark:text-[#D1D5DB] hover:bg-[#F5F6F8] dark:hover:bg-[#26282C] cursor-pointer"
            >
              Batal
            </button>
            <button
              type="submit"
              className="px-5 py-2.5 rounded-xl bg-[#DE4C3A] text-white text-xs font-semibold hover:bg-[#C93F2E] transition-colors cursor-pointer"
            >
              {editingBlock ? 'Simpan Perubahan' : 'Simpan Blok Fokus'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
