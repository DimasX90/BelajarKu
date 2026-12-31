import React, { useEffect, useMemo, useState } from 'react';
import { Calendar, Check, Plus, StickyNote, Target, Trash2, X } from 'lucide-react';
import type {
  GoalDurationUnit,
  GoalMilestone,
  GoalNote,
  HabitColor,
  HabitGoalItem,
  HabitItem,
} from '../types/planner';
import {
  formatHabitFrequencyLabel,
  getLocalDateKey,
  sanitizeNumericInput,
} from '../utils/plannerLogic';
import {
  computeGoalTargetDate,
  countDaysBetweenInclusive,
  countScheduledCheckInsInRange,
  createGoalNote,
  formatGoalDateIndo,
  formatGoalDurationLabel,
} from '../utils/goalsLogic';

interface GoalFormModalProps {
  isOpen: boolean;
  editingGoal: HabitGoalItem | null;
  habits: HabitItem[];
  onClose: () => void;
  onSave: (payload: Omit<HabitGoalItem, 'id' | 'createdAt'>) => void;
}

const COLOR_OPTIONS: { id: HabitColor; label: string; dotClass: string }[] = [
  { id: 'emerald', label: 'Hijau Daun', dotClass: 'bg-emerald-500' },
  { id: 'rose', label: 'Mawar', dotClass: 'bg-rose-500' },
  { id: 'amber', label: 'Kuning Hangat', dotClass: 'bg-amber-500' },
  { id: 'sky', label: 'Biru Langit', dotClass: 'bg-sky-500' },
  { id: 'violet', label: 'Lavender', dotClass: 'bg-violet-500' },
  { id: 'orange', label: 'Persik', dotClass: 'bg-orange-500' },
];

const CATEGORY_PRESETS = ['Belajar', 'Akademik', 'Ibadah', 'Kesehatan', 'Kebugaran', 'Pribadi'];

const DURATION_PRESETS: { label: string; value: number; unit: GoalDurationUnit }[] = [
  { label: '2 mgg', value: 2, unit: 'weeks' },
  { label: '4 mgg', value: 4, unit: 'weeks' },
  { label: '1 bln', value: 1, unit: 'months' },
  { label: '3 bln', value: 3, unit: 'months' },
  { label: '6 bln', value: 6, unit: 'months' },
];

export const GoalFormModal: React.FC<GoalFormModalProps> = ({
  isOpen,
  editingGoal,
  habits,
  onClose,
  onSave,
}) => {
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState('Belajar');
  const [color, setColor] = useState<HabitColor>('emerald');
  const [durationInput, setDurationInput] = useState('4');
  const [durationUnit, setDurationUnit] = useState<GoalDurationUnit>('weeks');
  const [startDate, setStartDate] = useState(() => getLocalDateKey());
  const [linkedHabitIds, setLinkedHabitIds] = useState<string[]>([]);
  const [targetCheckInsInput, setTargetCheckInsInput] = useState('');
  const [milestones, setMilestones] = useState<GoalMilestone[]>([]);
  const [newMilestoneTitle, setNewMilestoneTitle] = useState('');
  const [notes, setNotes] = useState<GoalNote[]>([]);
  const [newNoteText, setNewNoteText] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    if (!isOpen) return;
    setError('');
    setNewMilestoneTitle('');
    setNewNoteText('');
    if (editingGoal) {
      setTitle(editingGoal.title);
      setDescription(editingGoal.description || '');
      setCategory(editingGoal.category);
      setColor(editingGoal.color);
      setDurationInput(String(editingGoal.durationValue));
      setDurationUnit(editingGoal.durationUnit);
      setStartDate(editingGoal.startDate);
      setLinkedHabitIds(editingGoal.linkedHabitIds);
      setTargetCheckInsInput(
        editingGoal.targetCheckIns && editingGoal.targetCheckIns > 0
          ? String(editingGoal.targetCheckIns)
          : ''
      );
      setMilestones(editingGoal.milestones ? editingGoal.milestones.map((m) => ({ ...m })) : []);
      setNotes(editingGoal.notes ? editingGoal.notes.map((n) => ({ ...n })) : []);
    } else {
      setTitle('');
      setDescription('');
      setCategory('Belajar');
      setColor('emerald');
      setDurationInput('4');
      setDurationUnit('weeks');
      setStartDate(getLocalDateKey());
      setLinkedHabitIds([]);
      setTargetCheckInsInput('');
      setMilestones([]);
      setNotes([]);
    }
  }, [isOpen, editingGoal]);

  const parsedDuration = Math.max(1, parseInt(durationInput, 10) || 1);
  const safeStartDate = startDate || getLocalDateKey();
  const computedTargetDate = useMemo(
    () => computeGoalTargetDate(safeStartDate, parsedDuration, durationUnit),
    [safeStartDate, parsedDuration, durationUnit]
  );
  const totalDays = useMemo(
    () => countDaysBetweenInclusive(safeStartDate, computedTargetDate),
    [safeStartDate, computedTargetDate]
  );

  const estimatedCheckIns = useMemo(() => {
    const idSet = new Set(linkedHabitIds);
    return habits
      .filter((h) => idSet.has(h.id))
      .reduce((sum, h) => sum + countScheduledCheckInsInRange(h, safeStartDate, computedTargetDate), 0);
  }, [habits, linkedHabitIds, safeStartDate, computedTargetDate]);

  if (!isOpen) return null;

  const toggleLinkedHabit = (habitId: string) => {
    setLinkedHabitIds((prev) =>
      prev.includes(habitId) ? prev.filter((id) => id !== habitId) : [...prev, habitId]
    );
  };

  const handleAddMilestone = () => {
    const trimmed = newMilestoneTitle.trim();
    if (!trimmed) return;
    setMilestones((prev) => [
      ...prev,
      {
        id: `ms-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
        title: trimmed,
        completed: false,
      },
    ]);
    setNewMilestoneTitle('');
  };

  const handleRemoveMilestone = (milestoneId: string) => {
    setMilestones((prev) => prev.filter((m) => m.id !== milestoneId));
  };

  const handleMoveMilestoneToNote = (milestone: GoalMilestone) => {
    const trimmed = milestone.title.trim();
    if (trimmed) {
      setNotes((prev) => [...prev, createGoalNote(trimmed)]);
    }
    setMilestones((prev) => prev.filter((m) => m.id !== milestone.id));
  };

  const handleAddNote = () => {
    const trimmed = newNoteText.trim();
    if (!trimmed) return;
    setNotes((prev) => [...prev, createGoalNote(trimmed)]);
    setNewNoteText('');
  };

  const handleRemoveNote = (noteId: string) => {
    setNotes((prev) => prev.filter((n) => n.id !== noteId));
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedTitle = title.trim();
    if (!trimmedTitle) {
      setError('Judul tujuan wajib diisi.');
      return;
    }
    const durVal = parseInt(durationInput, 10);
    if (!durVal || durVal < 1) {
      setError('Durasi target minimal 1 minggu atau 1 bulan.');
      return;
    }
    const maxAllowed = durationUnit === 'weeks' ? 52 : 24;
    if (durVal > maxAllowed) {
      setError(
        durationUnit === 'weeks'
          ? 'Durasi maksimal 52 minggu (gunakan satuan bulan untuk target lebih panjang).'
          : 'Durasi maksimal 24 bulan.'
      );
      return;
    }

    const validHabitIds = linkedHabitIds.filter((id) => habits.some((h) => h.id === id));
    const parsedOverride = parseInt(targetCheckInsInput, 10);
    const cleanedMilestones = milestones
      .map((m) => ({ ...m, title: m.title.trim() }))
      .filter((m) => m.title.length > 0);
    const cleanedNotes = notes
      .map((n) => ({ ...n, text: n.text.trim() }))
      .filter((n) => n.text.length > 0);

    onSave({
      title: trimmedTitle,
      description: description.trim() || undefined,
      category: category.trim() || 'Belajar',
      color,
      durationValue: durVal,
      durationUnit,
      startDate: safeStartDate,
      targetDate: computeGoalTargetDate(safeStartDate, durVal, durationUnit),
      linkedHabitIds: validHabitIds,
      targetCheckIns:
        parsedOverride && parsedOverride > 0 ? parsedOverride : undefined,
      milestones: cleanedMilestones.length > 0 ? cleanedMilestones : undefined,
      notes: cleanedNotes.length > 0 ? cleanedNotes : undefined,
      manualCompleted: editingGoal?.manualCompleted,
    });
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-3 sm:p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="goal-form-modal-title"
    >
      <div className="w-full max-w-lg max-h-[92vh] overflow-y-auto rounded-2xl border border-[#E5E7EB] dark:border-[#2E3035] bg-white dark:bg-[#1E1F22] shadow-xl">
        <div className="sticky top-0 z-10 px-5 py-4 bg-white dark:bg-[#1E1F22] border-b border-[#E5E7EB] dark:border-[#2E3035] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-[#DE4C3A]/10 text-[#DE4C3A] flex items-center justify-center shrink-0">
              <Target className="w-4 h-4" />
            </div>
            <h2
              id="goal-form-modal-title"
              className="text-base font-semibold text-[#1F2329] dark:text-[#F3F4F6] truncate"
            >
              {editingGoal ? 'Edit Tujuan (Goal)' : 'Tujuan (Goal) Baru'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup form tujuan"
            className="p-2 rounded-lg text-[#6B7280] hover:bg-[#F5F6F8] dark:hover:bg-[#2C2E33] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-5">
          {error && (
            <div
              role="alert"
              className="px-3.5 py-2.5 rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/40 text-xs font-medium text-red-700 dark:text-red-300"
            >
              {error}
            </div>
          )}

          {/* Title */}
          <div className="space-y-1.5">
            <label
              htmlFor="goal-title-input"
              className="block text-xs font-medium text-[#374151] dark:text-[#D1D5DB]"
            >
              Judul Tujuan <span className="text-[#DE4C3A]">*</span>
            </label>
            <input
              id="goal-title-input"
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Contoh: Rutin latihan soal UTBK 2 bulan"
              className="w-full px-3.5 py-2.5 rounded-xl border border-[#E5E7EB] dark:border-[#34363C] bg-[#FAFBFC] dark:bg-[#24262B] text-sm text-[#1F2329] dark:text-[#F3F4F6] placeholder:text-[#9CA3AF] focus:outline-none focus:ring-2 focus:ring-[#DE4C3A]/30 focus:border-[#DE4C3A]"
            />
          </div>

          {/* Description */}
          <div className="space-y-1.5">
            <label
              htmlFor="goal-desc-input"
              className="block text-xs font-medium text-[#374151] dark:text-[#D1D5DB]"
            >
              Alasan / Catatan Singkat (Opsional)
            </label>
            <textarea
              id="goal-desc-input"
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Contoh: Menjaga konsistensi belajar 30 menit setiap hari."
              className="w-full px-3.5 py-2 rounded-xl border border-[#E5E7EB] dark:border-[#34363C] bg-[#FAFBFC] dark:bg-[#24262B] text-sm text-[#1F2329] dark:text-[#F3F4F6] placeholder:text-[#9CA3AF] focus:outline-none focus:ring-2 focus:ring-[#DE4C3A]/30 focus:border-[#DE4C3A] resize-none"
            />
          </div>

          {/* Category + Color */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label
                htmlFor="goal-category-input"
                className="block text-xs font-medium text-[#374151] dark:text-[#D1D5DB]"
              >
                Kategori
              </label>
              <input
                id="goal-category-input"
                type="text"
                list="goal-category-presets"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                placeholder="Belajar"
                className="w-full px-3.5 py-2 rounded-xl border border-[#E5E7EB] dark:border-[#34363C] bg-[#FAFBFC] dark:bg-[#24262B] text-sm text-[#1F2329] dark:text-[#F3F4F6] focus:outline-none focus:ring-2 focus:ring-[#DE4C3A]/30 focus:border-[#DE4C3A]"
              />
              <datalist id="goal-category-presets">
                {CATEGORY_PRESETS.map((preset) => (
                  <option key={preset} value={preset} />
                ))}
              </datalist>
            </div>

            <div className="space-y-1.5">
              <span className="block text-xs font-medium text-[#374151] dark:text-[#D1D5DB]">
                Warna Aksen
              </span>
              <div className="flex items-center gap-2 pt-1.5 flex-wrap">
                {COLOR_OPTIONS.map((opt) => {
                  const active = color === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setColor(opt.id)}
                      aria-label={opt.label}
                      aria-pressed={active}
                      className={`w-7 h-7 rounded-full ${opt.dotClass} flex items-center justify-center transition-transform cursor-pointer ${
                        active ? 'ring-2 ring-offset-2 ring-[#1F2329] dark:ring-white dark:ring-offset-[#1E1F22] scale-105' : 'opacity-75 hover:opacity-100'
                      }`}
                    >
                      {active && <Check className="w-3.5 h-3.5 text-white stroke-[3]" />}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Duration (Weeks / Months) + Start Date */}
          <div className="rounded-xl border border-[#E5E7EB] dark:border-[#2E3035] bg-[#F9FAFB] dark:bg-[#24262B] p-3.5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-[#1F2329] dark:text-[#F3F4F6]">
                Target Jangka Waktu
              </span>
              <span className="text-[11px] font-medium text-[#DE4C3A] dark:text-[#F87171] tabular-nums">
                {formatGoalDurationLabel(parsedDuration, durationUnit)} ({totalDays} hari)
              </span>
            </div>

            {/* Quick Duration Presets */}
            <div className="flex flex-wrap gap-1.5">
              {DURATION_PRESETS.map((preset) => {
                const isSelected =
                  parsedDuration === preset.value && durationUnit === preset.unit;
                return (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() => {
                      setDurationInput(String(preset.value));
                      setDurationUnit(preset.unit);
                    }}
                    className={`px-2.5 py-1.5 rounded-lg text-xs font-medium border transition-colors cursor-pointer min-h-[34px] ${
                      isSelected
                        ? 'border-[#DE4C3A] bg-[#DE4C3A] text-white'
                        : 'border-[#E5E7EB] dark:border-[#34363C] bg-white dark:bg-[#1E1F22] text-[#374151] dark:text-[#D1D5DB] hover:bg-[#F3F4F6] dark:hover:bg-[#2C2E33]'
                    }`}
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  inputMode="numeric"
                  aria-label="Jumlah durasi target"
                  value={durationInput}
                  onChange={(e) => setDurationInput(sanitizeNumericInput(e.target.value))}
                  className="w-20 px-3 py-2 rounded-xl border border-[#E5E7EB] dark:border-[#34363C] bg-white dark:bg-[#1E1F22] text-sm font-medium text-[#1F2329] dark:text-[#F3F4F6] tabular-nums text-center focus:outline-none focus:ring-2 focus:ring-[#DE4C3A]/30 focus:border-[#DE4C3A]"
                />
                <div className="flex-1 grid grid-cols-2 p-1 rounded-xl bg-[#EAECEF] dark:bg-[#1E1F22]">
                  {(['weeks', 'months'] as const).map((unit) => (
                    <button
                      key={unit}
                      type="button"
                      onClick={() => setDurationUnit(unit)}
                      className={`py-1.5 px-2 rounded-lg text-xs font-medium transition-colors cursor-pointer min-h-[32px] ${
                        durationUnit === unit
                          ? 'bg-white dark:bg-[#2C2E33] text-[#1F2329] dark:text-[#F3F4F6] shadow-xs'
                          : 'text-[#6B7280] dark:text-[#9CA3AF]'
                      }`}
                    >
                      {unit === 'weeks' ? 'Minggu' : 'Bulan'}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex items-center gap-2">
                <label
                  htmlFor="goal-start-date"
                  className="text-xs text-[#6B7280] dark:text-[#9CA3AF] shrink-0"
                >
                  Mulai
                </label>
                <input
                  id="goal-start-date"
                  type="date"
                  value={safeStartDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  className="flex-1 min-w-0 px-3 py-2 rounded-xl border border-[#E5E7EB] dark:border-[#34363C] bg-white dark:bg-[#1E1F22] text-xs font-medium text-[#1F2329] dark:text-[#F3F4F6] tabular-nums focus:outline-none focus:ring-2 focus:ring-[#DE4C3A]/30 focus:border-[#DE4C3A]"
                />
              </div>
            </div>

            <div className="flex items-center gap-1.5 text-[11px] text-[#4B5563] dark:text-[#D1D5DB] tabular-nums">
              <Calendar className="w-3.5 h-3.5 text-[#DE4C3A] shrink-0" />
              <span>
                Periode: <strong>{formatGoalDateIndo(safeStartDate)}</strong> –{' '}
                <strong>{formatGoalDateIndo(computedTargetDate)}</strong>
              </span>
            </div>
          </div>

          {/* Linked Habits */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-[#1F2329] dark:text-[#F3F4F6]">
                Hubungkan ke Kebiasaan ({linkedHabitIds.length})
              </span>
              {linkedHabitIds.length > 0 && (
                <span className="text-[11px] text-emerald-700 dark:text-emerald-400 font-medium tabular-nums">
                  Estimasi: {estimatedCheckIns} ceklis
                </span>
              )}
            </div>

            {habits.length === 0 ? (
              <p className="text-xs text-[#6B7280] dark:text-[#9CA3AF] rounded-xl border border-dashed border-[#D1D5DB] dark:border-[#34363C] p-3">
                Belum ada kebiasaan. Anda tetap bisa membuat tujuan sekarang, lalu menghubungkannya nanti.
              </p>
            ) : (
              <div className="max-h-44 overflow-y-auto space-y-1.5 pr-1">
                {habits.map((habit) => {
                  const checked = linkedHabitIds.includes(habit.id);
                  const expected = countScheduledCheckInsInRange(
                    habit,
                    safeStartDate,
                    computedTargetDate
                  );
                  return (
                    <button
                      key={habit.id}
                      type="button"
                      onClick={() => toggleLinkedHabit(habit.id)}
                      aria-pressed={checked}
                      className={`w-full text-left px-3 py-2.5 rounded-xl border transition-colors cursor-pointer flex items-center justify-between gap-2.5 min-h-[44px] ${
                        checked
                          ? 'border-emerald-500/60 bg-emerald-50/80 dark:bg-emerald-950/30 text-[#1F2329] dark:text-[#F3F4F6]'
                          : 'border-[#E5E7EB] dark:border-[#2E3035] bg-white dark:bg-[#24262B] text-[#1F2329] dark:text-[#F3F4F6] hover:bg-[#F5F6F8] dark:hover:bg-[#2C2E33]'
                      }`}
                    >
                      <span className="flex items-center gap-2.5 min-w-0">
                        <span
                          className={`w-4 h-4 rounded border flex items-center justify-center shrink-0 ${
                            checked
                              ? 'bg-emerald-600 border-emerald-600 text-white'
                              : 'border-[#C7CCD4] dark:border-[#4B505C]'
                          }`}
                        >
                          {checked && <Check className="w-3 h-3 stroke-[3]" />}
                        </span>
                        <span className="min-w-0">
                          <span className="block text-xs font-medium truncate">
                            {habit.name}
                          </span>
                          <span className="block text-[11px] text-[#6B7280] dark:text-[#9CA3AF]">
                            {habit.category} · {formatHabitFrequencyLabel(habit.frequency, habit.scheduledDays)}
                          </span>
                        </span>
                      </span>
                      <span className="text-[11px] font-medium text-[#6B7280] dark:text-[#9CA3AF] shrink-0 tabular-nums">
                        ~{expected}x
                      </span>
                    </button>
                  );
                })}
              </div>
            )}

            {linkedHabitIds.length > 0 && (
              <div className="flex flex-wrap items-center gap-2 pt-1">
                <label
                  htmlFor="goal-target-override"
                  className="text-[11px] text-[#6B7280] dark:text-[#9CA3AF]"
                >
                  Target total ceklis kustom (opsional):
                </label>
                <input
                  id="goal-target-override"
                  type="text"
                  inputMode="numeric"
                  value={targetCheckInsInput}
                  onChange={(e) => setTargetCheckInsInput(sanitizeNumericInput(e.target.value))}
                  placeholder={String(estimatedCheckIns)}
                  className="w-20 px-2.5 py-1 rounded-lg border border-[#E5E7EB] dark:border-[#34363C] bg-white dark:bg-[#24262B] text-xs text-[#1F2329] dark:text-[#F3F4F6] tabular-nums text-center focus:outline-none focus:ring-2 focus:ring-[#DE4C3A]/30 focus:border-[#DE4C3A]"
                />
              </div>
            )}
          </div>

          {/* Milestones (Optional) */}
          <div className="space-y-2">
            <span className="block text-xs font-semibold text-[#1F2329] dark:text-[#F3F4F6]">
              Tahapan / Milestone (Opsional)
            </span>
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={newMilestoneTitle}
                onChange={(e) => setNewMilestoneTitle(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleAddMilestone();
                  }
                }}
                placeholder="Tambah tonggak capaian, mis. Selesai Bab 1–3"
                className="flex-1 min-w-0 px-3 py-2 rounded-xl border border-[#E5E7EB] dark:border-[#34363C] bg-[#FAFBFC] dark:bg-[#24262B] text-xs text-[#1F2329] dark:text-[#F3F4F6] placeholder:text-[#9CA3AF] focus:outline-none focus:ring-2 focus:ring-[#DE4C3A]/30 focus:border-[#DE4C3A]"
              />
              <button
                type="button"
                onClick={handleAddMilestone}
                disabled={!newMilestoneTitle.trim()}
                className="inline-flex items-center gap-1 px-3 py-2 rounded-xl border border-[#E5E7EB] dark:border-[#34363C] bg-white dark:bg-[#24262B] text-xs font-medium text-[#1F2329] dark:text-[#F3F4F6] hover:bg-[#F5F6F8] dark:hover:bg-[#2C2E33] disabled:opacity-40 cursor-pointer min-h-[38px] shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Tambah</span>
              </button>
            </div>

            {milestones.length > 0 && (
              <div className="space-y-1.5">
                {milestones.map((ms) => (
                  <div
                    key={ms.id}
                    className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-[#F5F6F8] dark:bg-[#24262B]"
                  >
                    <span className="text-xs text-[#1F2329] dark:text-[#F3F4F6] min-w-0 flex-1 break-words">
                      {ms.title}
                    </span>
                    <div className="flex items-center gap-0.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleMoveMilestoneToNote(ms)}
                        title="Pindahkan ke Catatan (tanpa centang)"
                        aria-label={`Pindahkan tahapan "${ms.title}" ke catatan`}
                        className="p-1 rounded text-[#6B7280] hover:text-amber-700 dark:hover:text-amber-300 hover:bg-amber-50 dark:hover:bg-amber-950/40 cursor-pointer"
                      >
                        <StickyNote className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleRemoveMilestone(ms.id)}
                        aria-label={`Hapus tahapan ${ms.title}`}
                        className="p-1 rounded text-[#6B7280] hover:text-red-600 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Non-Milestone Notes / Reminders (Optional) */}
          <div className="space-y-2">
            <div>
              <span className="flex items-center gap-1.5 text-xs font-semibold text-[#1F2329] dark:text-[#F3F4F6]">
                <StickyNote className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                <span>Catatan / Pengingat (Bukan Tahapan)</span>
              </span>
              <p className="text-[11px] text-[#6B7280] dark:text-[#9CA3AF] mt-0.5">
                Tanpa kotak centang dan tidak memengaruhi persentase progres tujuan.
              </p>
            </div>
            <div className="flex flex-col sm:flex-row sm:items-end gap-2">
              <textarea
                rows={2}
                value={newNoteText}
                onChange={(e) => setNewNoteText(e.target.value)}
                placeholder="Tulis pengingat, prinsip, atau alasan penting untuk tujuan ini..."
                className="flex-1 min-w-0 px-3 py-2 rounded-xl border border-[#E5E7EB] dark:border-[#34363C] bg-[#FAFBFC] dark:bg-[#24262B] text-xs text-[#1F2329] dark:text-[#F3F4F6] placeholder:text-[#9CA3AF] focus:outline-none focus:ring-2 focus:ring-[#DE4C3A]/30 focus:border-[#DE4C3A] resize-none"
              />
              <button
                type="button"
                onClick={handleAddNote}
                disabled={!newNoteText.trim()}
                className="inline-flex items-center justify-center gap-1 px-3 py-2 rounded-xl border border-amber-300/80 dark:border-amber-800/70 bg-amber-50/70 dark:bg-amber-950/30 text-xs font-medium text-amber-900 dark:text-amber-200 hover:bg-amber-100/80 dark:hover:bg-amber-900/40 disabled:opacity-40 cursor-pointer min-h-[38px] shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Tambah</span>
              </button>
            </div>

            {notes.length > 0 && (
              <div className="space-y-1.5">
                {notes.map((note) => (
                  <div
                    key={note.id}
                    className="flex items-start justify-between gap-2 px-3 py-2 rounded-lg border border-amber-200/80 dark:border-amber-800/50 bg-amber-50/60 dark:bg-amber-950/20"
                  >
                    <p className="text-xs text-[#1F2329] dark:text-[#F3F4F6] whitespace-pre-wrap break-words leading-relaxed min-w-0 flex-1">
                      {note.text}
                    </p>
                    <button
                      type="button"
                      onClick={() => handleRemoveNote(note.id)}
                      aria-label="Hapus catatan tujuan"
                      className="p-1 rounded text-[#6B7280] hover:text-red-600 cursor-pointer shrink-0"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Actions */}
          <div className="pt-2 border-t border-[#E5E7EB] dark:border-[#2E3035] flex items-center justify-end gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2.5 rounded-xl border border-[#E5E7EB] dark:border-[#34363C] text-sm font-medium text-[#374151] dark:text-[#D1D5DB] hover:bg-[#F5F6F8] dark:hover:bg-[#26282C] cursor-pointer min-h-[42px]"
            >
              Batal
            </button>
            <button
              type="submit"
              className="px-5 py-2.5 rounded-xl bg-[#DE4C3A] text-white text-sm font-medium hover:bg-[#C93F2E] cursor-pointer min-h-[42px]"
            >
              {editingGoal ? 'Simpan Perubahan' : 'Buat Tujuan'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
