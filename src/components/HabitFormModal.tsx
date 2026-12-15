import React, { useEffect, useState } from 'react';
import { Clock, Minus, Moon, Plus, Sparkles, X } from 'lucide-react';
import type {
  DayOfWeek,
  HabitColor,
  HabitDailySlot,
  HabitFrequency,
  HabitIconName,
  HabitItem,
  HabitReminderTime,
  HabitTargetType,
} from '../types/planner';
import {
  createSholat5WaktuSlots,
  getScheduledDaysForHabit,
  inferFrequencyFromDays,
  ORDERED_WEEK_DAYS,
  sanitizeNumericInput,
} from '../utils/plannerLogic';

interface HabitFormModalProps {
  isOpen: boolean;
  editingHabit: HabitItem | null;
  onClose: () => void;
  onSave: (payload: Omit<HabitItem, 'id' | 'completedDates'>) => void;
}

const COLOR_OPTIONS: { id: HabitColor; label: string; dotClass: string }[] = [
  { id: 'rose', label: 'Mawar', dotClass: 'bg-rose-400' },
  { id: 'amber', label: 'Kuning Hangat', dotClass: 'bg-amber-400' },
  { id: 'emerald', label: 'Hijau Daun', dotClass: 'bg-emerald-400' },
  { id: 'sky', label: 'Biru Langit', dotClass: 'bg-sky-400' },
  { id: 'violet', label: 'Lavender', dotClass: 'bg-violet-400' },
  { id: 'orange', label: 'Persik', dotClass: 'bg-orange-400' },
];

const ICON_OPTIONS: { id: HabitIconName; label: string }[] = [
  { id: 'moon', label: 'Ibadah / Spiritual' },
  { id: 'heart', label: 'Kebaikan / Hati' },
  { id: 'book', label: 'Buku / Bacaan' },
  { id: 'brain', label: 'Latihan Otak' },
  { id: 'code', label: 'Koding' },
  { id: 'pen', label: 'Menulis / Catatan' },
  { id: 'droplets', label: 'Minum Air' },
  { id: 'dumbbell', label: 'Olahraga' },
  { id: 'clock', label: 'Fokus Waktu' },
  { id: 'sparkles', label: 'Kebiasaan Baik' },
];

function resizeDailySlots(current: HabitDailySlot[], nextCount: number): HabitDailySlot[] {
  const safeCount = Math.max(1, Math.min(12, nextCount));
  const result: HabitDailySlot[] = [];
  for (let i = 0; i < safeCount; i++) {
    const existing = current[i];
    if (existing) {
      result.push(existing);
    } else {
      result.push({
        id: `slot-${i + 1}-${Date.now().toString(36).slice(-3)}`,
        label: `Waktu ${i + 1}`,
        time: '',
      });
    }
  }
  return result;
}

export const HabitFormModal: React.FC<HabitFormModalProps> = ({
  isOpen,
  editingHabit,
  onClose,
  onSave,
}) => {
  const [name, setName] = useState('');
  const [category, setCategory] = useState('Belajar');
  const [icon, setIcon] = useState<HabitIconName>('book');
  const [color, setColor] = useState<HabitColor>('amber');
  const [frequency, setFrequency] = useState<HabitFrequency>('Harian');
  const [selectedDays, setSelectedDays] = useState<DayOfWeek[]>([1, 2, 3, 4, 5, 6, 0]);
  const [dayTimes, setDayTimes] = useState<Partial<Record<DayOfWeek, string>>>({});
  const [bulkTime, setBulkTime] = useState('');
  const [reminderTime, setReminderTime] = useState<HabitReminderTime>('Pagi');
  const [targetType, setTargetType] = useState<HabitTargetType>('checkbox');
  const [targetMinutesInput, setTargetMinutesInput] = useState('20');
  const [dailyCountInput, setDailyCountInput] = useState('5');
  const [dailySlots, setDailySlots] = useState<HabitDailySlot[]>(() => createSholat5WaktuSlots());
  const [linkedToPomodoro, setLinkedToPomodoro] = useState(false);
  const [notes, setNotes] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    if (!isOpen) return;
    setError('');
    if (editingHabit) {
      setName(editingHabit.name);
      setCategory(editingHabit.category);
      setIcon(editingHabit.icon);
      setColor(editingHabit.color);
      setFrequency(editingHabit.frequency);
      setSelectedDays(
        getScheduledDaysForHabit(editingHabit.frequency, editingHabit.scheduledDays)
      );
      setDayTimes(editingHabit.dayTimes ? { ...editingHabit.dayTimes } : {});
      setBulkTime('');
      setReminderTime(editingHabit.reminderTime);
      setTargetType(editingHabit.targetType);
      setTargetMinutesInput(String(editingHabit.targetMinutes || 20));
      const existingSlots =
        editingHabit.dailySlots && editingHabit.dailySlots.length > 0
          ? editingHabit.dailySlots.map((s) => ({ ...s }))
          : resizeDailySlots([], editingHabit.dailyTargetCount || 5);
      setDailySlots(existingSlots);
      setDailyCountInput(String(editingHabit.dailyTargetCount || existingSlots.length || 5));
      setLinkedToPomodoro(editingHabit.linkedToPomodoro);
      setNotes(editingHabit.notes || '');
    } else {
      setName('');
      setCategory('Belajar');
      setIcon('book');
      setColor('amber');
      setFrequency('Harian');
      setSelectedDays([1, 2, 3, 4, 5, 6, 0]);
      setDayTimes({});
      setBulkTime('');
      setReminderTime('Pagi');
      setTargetType('checkbox');
      setTargetMinutesInput('20');
      setDailyCountInput('5');
      setDailySlots(createSholat5WaktuSlots());
      setLinkedToPomodoro(false);
      setNotes('');
    }
  }, [isOpen, editingHabit]);

  if (!isOpen) return null;

  const applySholat5Template = () => {
    setName('Sholat 5 Waktu');
    setCategory('Ibadah');
    setIcon('moon');
    setColor('emerald');
    setFrequency('Harian');
    setSelectedDays([1, 2, 3, 4, 5, 6, 0]);
    setDayTimes({});
    setReminderTime('Pagi');
    setTargetType('count');
    setDailyCountInput('5');
    setDailySlots(createSholat5WaktuSlots());
    setLinkedToPomodoro(false);
    setNotes('Sholat wajib 5 waktu harian');
    setError('');
  };

  const handleDailyCountUpdate = (nextCount: number) => {
    const clamped = Math.max(1, Math.min(12, nextCount));
    setDailyCountInput(String(clamped));
    setDailySlots((prev) => resizeDailySlots(prev, clamped));
  };

  const handleTargetTypeChange = (nextType: HabitTargetType) => {
    setTargetType(nextType);
    if (nextType === 'count' && dailySlots.length === 0) {
      const parsed = parseInt(dailyCountInput, 10);
      const count = Number.isFinite(parsed) && parsed > 0 ? Math.min(12, parsed) : 5;
      setDailySlots(resizeDailySlots([], count));
    }
  };

  const handleSlotChange = (index: number, patch: Partial<HabitDailySlot>) => {
    setDailySlots((prev) =>
      prev.map((slot, idx) => (idx === index ? { ...slot, ...patch } : slot))
    );
  };

  const handleFrequencyChange = (nextFreq: HabitFrequency) => {
    setFrequency(nextFreq);
    if (nextFreq !== 'Kustom') {
      setSelectedDays(getScheduledDaysForHabit(nextFreq));
    }
  };

  const handleToggleDay = (day: DayOfWeek) => {
    const isActive = selectedDays.includes(day);
    if (isActive && selectedDays.length <= 1) {
      return; // Keep at least 1 scheduled day selected
    }
    const nextRaw = isActive
      ? selectedDays.filter((d) => d !== day)
      : [...selectedDays, day];
    const orderedNext = ORDERED_WEEK_DAYS.map((w) => w.day).filter((d) => nextRaw.includes(d));
    setSelectedDays(orderedNext);
    setFrequency(inferFrequencyFromDays(orderedNext));
  };

  const handleDayTimeChange = (day: DayOfWeek, value: string) => {
    setDayTimes((prev) => {
      const next = { ...prev };
      if (value.trim()) {
        next[day] = value.trim();
      } else {
        delete next[day];
      }
      return next;
    });
  };

  const handleApplyBulkTime = () => {
    if (!bulkTime.trim()) return;
    setDayTimes((prev) => {
      const next = { ...prev };
      for (const d of selectedDays) {
        next[d] = bulkTime.trim();
      }
      return next;
    });
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setError('Nama kebiasaan wajib diisi.');
      return;
    }
    const parsedMinutes = parseInt(targetMinutesInput, 10);
    const cleanedDayTimes: Partial<Record<DayOfWeek, string>> = {};
    if (targetType !== 'count') {
      for (const day of selectedDays) {
        const val = dayTimes[day]?.trim();
        if (val) {
          cleanedDayTimes[day] = val;
        }
      }
    }

    const parsedDailyCount = parseInt(dailyCountInput, 10);
    const finalDailyCount =
      targetType === 'count'
        ? Math.max(1, Math.min(12, Number.isFinite(parsedDailyCount) && parsedDailyCount > 0 ? parsedDailyCount : dailySlots.length || 5))
        : undefined;

    const cleanedSlots =
      targetType === 'count'
        ? resizeDailySlots(dailySlots, finalDailyCount || 5).map((slot, idx) => ({
            id: slot.id || `slot-${idx + 1}`,
            label: slot.label.trim() || `Waktu ${idx + 1}`,
            time: slot.time?.trim() || undefined,
          }))
        : undefined;

    onSave({
      name: name.trim(),
      category: category.trim() || 'Umum',
      icon,
      color,
      frequency,
      scheduledDays: frequency === 'Kustom' ? selectedDays : undefined,
      dayTimes: Object.keys(cleanedDayTimes).length > 0 ? cleanedDayTimes : undefined,
      reminderTime,
      targetType,
      targetMinutes:
        targetType === 'duration'
          ? Math.max(5, Math.min(180, Number.isFinite(parsedMinutes) && parsedMinutes > 0 ? parsedMinutes : 20))
          : undefined,
      dailyTargetCount: finalDailyCount,
      dailySlots: cleanedSlots,
      linkedToPomodoro: targetType === 'duration' ? linkedToPomodoro : false,
      notes: notes.trim() || undefined,
    });
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="habit-modal-title"
    >
      <div className="w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-2xl border border-[#E5E7EB] dark:border-[#2E3035] bg-white dark:bg-[#1E1F22] p-6 shadow-xl">
        <div className="flex items-center justify-between gap-4 pb-4 border-b border-[#E5E7EB] dark:border-[#2E3035]">
          <h2 id="habit-modal-title" className="text-lg font-semibold text-[#1F2329] dark:text-[#F3F4F6]">
            {editingHabit ? 'Edit Kebiasaan' : 'Tambah Kebiasaan Baru'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup modal kebiasaan"
            className="p-2 rounded-lg text-[#6B7280] hover:bg-[#F5F6F8] dark:hover:bg-[#2C2E33] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-4 space-y-4">
          {!editingHabit && (
            <div className="rounded-xl border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/70 dark:bg-emerald-950/30 p-3 flex flex-wrap items-center justify-between gap-2.5">
              <div className="flex items-center gap-2 min-w-0">
                <Moon className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-[#1F2329] dark:text-[#F3F4F6]">
                    Ingin catat ibadah beberapa kali sehari?
                  </p>
                  <p className="text-[11px] text-[#4B5563] dark:text-[#9CA3AF]">
                    Isi cepat 5 waktu sholat lengkap dengan jam &amp; sinkron kalender.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={applySholat5Template}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-medium hover:bg-emerald-700 transition-colors cursor-pointer shrink-0"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>Template Sholat 5 Waktu</span>
              </button>
            </div>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="habit-name" className="block text-xs font-medium text-[#4B5563] dark:text-[#D1D5DB] mb-1.5">
                Nama Kebiasaan
              </label>
              <input
                id="habit-name"
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Contoh: Membaca Materi Sains"
                className="w-full rounded-xl border border-[#E5E7EB] dark:border-[#34363C] bg-[#F9FAFB] dark:bg-[#24262B] px-3.5 py-2.5 text-sm text-[#1F2329] dark:text-[#F3F4F6] focus:outline-none focus:ring-2 focus:ring-[#DE4C3A]"
              />
              {error && <p className="mt-1 text-xs text-red-600 dark:text-red-400">{error}</p>}
            </div>

            <div>
              <label htmlFor="habit-category" className="block text-xs font-medium text-[#4B5563] dark:text-[#D1D5DB] mb-1.5">
                Kategori
              </label>
              <input
                id="habit-category"
                type="text"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                placeholder="Belajar / Kesehatan"
                className="w-full rounded-xl border border-[#E5E7EB] dark:border-[#34363C] bg-[#F9FAFB] dark:bg-[#24262B] px-3.5 py-2.5 text-sm text-[#1F2329] dark:text-[#F3F4F6] focus:outline-none focus:ring-2 focus:ring-[#DE4C3A]"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="habit-icon" className="block text-xs font-medium text-[#4B5563] dark:text-[#D1D5DB] mb-1.5">
                Ikon Kebiasaan
              </label>
              <select
                id="habit-icon"
                value={icon}
                onChange={(e) => setIcon(e.target.value as HabitIconName)}
                className="w-full rounded-xl border border-[#E5E7EB] dark:border-[#34363C] bg-[#F9FAFB] dark:bg-[#24262B] px-3.5 py-2.5 text-sm text-[#1F2329] dark:text-[#F3F4F6] focus:outline-none focus:ring-2 focus:ring-[#DE4C3A]"
              >
                {ICON_OPTIONS.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <span className="block text-xs font-medium text-[#4B5563] dark:text-[#D1D5DB] mb-1.5">
                Warna Pastel
              </span>
              <div className="flex items-center gap-2 pt-1">
                {COLOR_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setColor(opt.id)}
                    aria-label={`Pilih warna ${opt.label}`}
                    aria-pressed={color === opt.id}
                    className={`w-8 h-8 rounded-full ${opt.dotClass} flex items-center justify-center transition-transform cursor-pointer ${
                      color === opt.id ? 'ring-2 ring-offset-2 ring-[#DE4C3A] scale-105 dark:ring-offset-[#1E1F22]' : 'opacity-80 hover:opacity-100'
                    }`}
                  />
                ))}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="habit-frequency" className="block text-xs font-medium text-[#4B5563] dark:text-[#D1D5DB] mb-1.5">
                Frekuensi
              </label>
              <select
                id="habit-frequency"
                value={frequency}
                onChange={(e) => handleFrequencyChange(e.target.value as HabitFrequency)}
                className="w-full rounded-xl border border-[#E5E7EB] dark:border-[#34363C] bg-[#F9FAFB] dark:bg-[#24262B] px-3.5 py-2.5 text-sm text-[#1F2329] dark:text-[#F3F4F6] focus:outline-none focus:ring-2 focus:ring-[#DE4C3A]"
              >
                <option value="Harian">Harian (Setiap Hari)</option>
                <option value="Hari Kerja">Hari Kerja (Sen–Jum)</option>
                <option value="Akhir Pekan">Akhir Pekan (Sab–Min)</option>
                <option value="Sabtu">Akhir Pekan (Sabtu)</option>
                <option value="Minggu">Akhir Pekan (Minggu)</option>
                <option value="Kustom">Kustom (Pilih Hari)</option>
              </select>
            </div>

            <div>
              <label htmlFor="habit-reminder" className="block text-xs font-medium text-[#4B5563] dark:text-[#D1D5DB] mb-1.5">
                Waktu Pengingat
              </label>
              <select
                id="habit-reminder"
                value={reminderTime}
                onChange={(e) => setReminderTime(e.target.value as HabitReminderTime)}
                className="w-full rounded-xl border border-[#E5E7EB] dark:border-[#34363C] bg-[#F9FAFB] dark:bg-[#24262B] px-3.5 py-2.5 text-sm text-[#1F2329] dark:text-[#F3F4F6] focus:outline-none focus:ring-2 focus:ring-[#DE4C3A]"
              >
                <option value="Pagi">Pagi</option>
                <option value="Siang">Siang</option>
                <option value="Malam">Malam</option>
              </select>
            </div>
          </div>

          <div className="rounded-xl border border-[#E5E7EB] dark:border-[#2E3035] bg-[#F9FAFB] dark:bg-[#24262B] p-3.5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-medium text-[#4B5563] dark:text-[#D1D5DB]">
                Pilih Hari &amp; Jam Spesifik
              </span>
              <span className="text-[11px] text-[#6B7280] dark:text-[#9CA3AF]">
                {selectedDays.length} hari aktif
              </span>
            </div>

            <div className="grid grid-cols-7 gap-1.5" role="group" aria-label="Pilih hari kebiasaan">
              {ORDERED_WEEK_DAYS.map((item) => {
                const active = selectedDays.includes(item.day);
                return (
                  <button
                    key={item.day}
                    type="button"
                    onClick={() => handleToggleDay(item.day)}
                    aria-label={`Hari ${item.full}`}
                    aria-pressed={active}
                    className={`py-2 rounded-lg text-xs font-medium border transition-colors cursor-pointer min-h-[38px] ${
                      active
                        ? 'bg-[#DE4C3A] border-[#DE4C3A] text-white'
                        : 'bg-white dark:bg-[#1E1F22] border-[#E5E7EB] dark:border-[#34363C] text-[#4B5563] dark:text-[#D1D5DB] hover:bg-[#F5F6F8] dark:hover:bg-[#2C2E33]'
                    }`}
                  >
                    {item.short}
                  </button>
                );
              })}
            </div>

            {targetType !== 'count' && (
              <>
                {selectedDays.length > 1 && (
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#E5E7EB] dark:border-[#2E3035]">
                    <label htmlFor="habit-bulk-time" className="text-[11px] text-[#6B7280] dark:text-[#9CA3AF]">
                      Samakan jam semua hari terpilih
                    </label>
                    <div className="flex items-center gap-1.5">
                      <input
                        id="habit-bulk-time"
                        type="time"
                        value={bulkTime}
                        onChange={(e) => setBulkTime(e.target.value)}
                        className="rounded-lg border border-[#E5E7EB] dark:border-[#34363C] bg-white dark:bg-[#1E1F22] px-2.5 py-1.5 text-xs tabular-nums text-[#1F2329] dark:text-[#F3F4F6] focus:outline-none focus:ring-2 focus:ring-[#DE4C3A]"
                      />
                      <button
                        type="button"
                        onClick={handleApplyBulkTime}
                        disabled={!bulkTime}
                        className="px-2.5 py-1.5 rounded-lg border border-[#E5E7EB] dark:border-[#34363C] bg-white dark:bg-[#1E1F22] text-xs font-medium text-[#1F2329] dark:text-[#F3F4F6] hover:bg-[#F5F6F8] dark:hover:bg-[#2C2E33] disabled:opacity-45 cursor-pointer"
                      >
                        Terapkan
                      </button>
                    </div>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                  {ORDERED_WEEK_DAYS.filter((item) => selectedDays.includes(item.day)).map((item) => {
                    const currentTime = dayTimes[item.day] || '';
                    return (
                      <div
                        key={item.day}
                        className="flex items-center justify-between gap-2 rounded-lg bg-white dark:bg-[#1E1F22] border border-[#E5E7EB] dark:border-[#34363C] px-2.5 py-1.5"
                      >
                        <label
                          htmlFor={`habit-day-time-${item.day}`}
                          className="inline-flex items-center gap-1.5 text-xs font-medium text-[#1F2329] dark:text-[#F3F4F6]"
                        >
                          <Clock className="w-3.5 h-3.5 text-[#DE4C3A] shrink-0" />
                          <span>{item.full}</span>
                        </label>

                        <div className="flex items-center gap-1">
                          <input
                            id={`habit-day-time-${item.day}`}
                            type="time"
                            aria-label={`Jam untuk ${item.full}`}
                            value={currentTime}
                            onChange={(e) => handleDayTimeChange(item.day, e.target.value)}
                            className="rounded-lg border border-[#E5E7EB] dark:border-[#34363C] bg-[#F9FAFB] dark:bg-[#24262B] px-2 py-1 text-xs tabular-nums text-[#1F2329] dark:text-[#F3F4F6] focus:outline-none focus:ring-2 focus:ring-[#DE4C3A]"
                          />
                          {currentTime && (
                            <button
                              type="button"
                              onClick={() => handleDayTimeChange(item.day, '')}
                              aria-label={`Hapus jam ${item.full}`}
                              className="p-1 rounded-md text-[#6B7280] hover:text-red-600 hover:bg-[#F5F6F8] dark:hover:bg-[#2C2E33] cursor-pointer"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="habit-target-type" className="block text-xs font-medium text-[#4B5563] dark:text-[#D1D5DB] mb-1.5">
                Target Harian
              </label>
              <select
                id="habit-target-type"
                value={targetType}
                onChange={(e) => handleTargetTypeChange(e.target.value as HabitTargetType)}
                className="w-full rounded-xl border border-[#E5E7EB] dark:border-[#34363C] bg-[#F9FAFB] dark:bg-[#24262B] px-3.5 py-2.5 text-sm text-[#1F2329] dark:text-[#F3F4F6] focus:outline-none focus:ring-2 focus:ring-[#DE4C3A]"
              >
                <option value="checkbox">Ceklis Sederhana (1x / hari)</option>
                <option value="duration">Target Durasi (Menit)</option>
                <option value="count">Beberapa Kali Sehari (Ibadah / Hitungan)</option>
              </select>
            </div>

            {targetType === 'duration' && (
              <div>
                <label htmlFor="habit-minutes" className="block text-xs font-medium text-[#4B5563] dark:text-[#D1D5DB] mb-1.5">
                  Durasi Target (menit)
                </label>
                <input
                  id="habit-minutes"
                  type="text"
                  inputMode="numeric"
                  placeholder="0"
                  value={targetMinutesInput}
                  onChange={(e) => setTargetMinutesInput(sanitizeNumericInput(e.target.value))}
                  onBlur={() => {
                    if (!targetMinutesInput) return;
                    const parsed = parseInt(targetMinutesInput, 10);
                    if (Number.isFinite(parsed) && parsed > 0) {
                      setTargetMinutesInput(String(Math.max(5, Math.min(180, parsed))));
                    }
                  }}
                  className="w-full rounded-xl border border-[#E5E7EB] dark:border-[#34363C] bg-[#F9FAFB] dark:bg-[#24262B] px-3.5 py-2.5 text-sm tabular-nums text-[#1F2329] dark:text-[#F3F4F6] focus:outline-none focus:ring-2 focus:ring-[#DE4C3A]"
                />
              </div>
            )}

            {targetType === 'count' && (
              <div>
                <label htmlFor="habit-daily-count" className="block text-xs font-medium text-[#4B5563] dark:text-[#D1D5DB] mb-1.5">
                  Berapa Kali dalam Sehari
                </label>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleDailyCountUpdate((parseInt(dailyCountInput, 10) || 1) - 1)}
                    aria-label="Kurangi jumlah harian"
                    className="w-10 h-10 rounded-xl border border-[#E5E7EB] dark:border-[#34363C] bg-[#F9FAFB] dark:bg-[#24262B] flex items-center justify-center text-[#1F2329] dark:text-[#F3F4F6] hover:bg-[#F0F1F4] dark:hover:bg-[#2C2E33] cursor-pointer"
                  >
                    <Minus className="w-4 h-4" />
                  </button>
                  <input
                    id="habit-daily-count"
                    type="text"
                    inputMode="numeric"
                    value={dailyCountInput}
                    onChange={(e) => {
                      const clean = sanitizeNumericInput(e.target.value);
                      setDailyCountInput(clean);
                      const parsed = parseInt(clean, 10);
                      if (Number.isFinite(parsed) && parsed >= 1 && parsed <= 12) {
                        setDailySlots((prev) => resizeDailySlots(prev, parsed));
                      }
                    }}
                    onBlur={() => {
                      const parsed = parseInt(dailyCountInput, 10);
                      handleDailyCountUpdate(Number.isFinite(parsed) && parsed > 0 ? parsed : 5);
                    }}
                    className="w-full rounded-xl border border-[#E5E7EB] dark:border-[#34363C] bg-[#F9FAFB] dark:bg-[#24262B] px-3 py-2 text-center text-sm font-semibold tabular-nums text-[#1F2329] dark:text-[#F3F4F6] focus:outline-none focus:ring-2 focus:ring-[#DE4C3A]"
                  />
                  <button
                    type="button"
                    onClick={() => handleDailyCountUpdate((parseInt(dailyCountInput, 10) || 1) + 1)}
                    aria-label="Tambah jumlah harian"
                    className="w-10 h-10 rounded-xl border border-[#E5E7EB] dark:border-[#34363C] bg-[#F9FAFB] dark:bg-[#24262B] flex items-center justify-center text-[#1F2329] dark:text-[#F3F4F6] hover:bg-[#F0F1F4] dark:hover:bg-[#2C2E33] cursor-pointer"
                  >
                    <Plus className="w-4 h-4" />
                  </button>
                </div>
              </div>
            )}
          </div>

          {targetType === 'count' && (
            <div className="rounded-xl border border-[#E5E7EB] dark:border-[#2E3035] bg-[#F9FAFB] dark:bg-[#24262B] p-3.5 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-medium text-[#1F2329] dark:text-[#F3F4F6]">
                  Rincian Waktu Harian ({dailySlots.length} kali)
                </span>
                <button
                  type="button"
                  onClick={applySholat5Template}
                  className="text-[11px] font-medium text-emerald-700 dark:text-emerald-400 hover:underline cursor-pointer"
                >
                  Isi Sholat 5 Waktu
                </button>
              </div>
              <p className="text-[11px] text-[#6B7280] dark:text-[#9CA3AF]">
                Isi nama &amp; jam masing-masing waktu. Semua jadwal ini akan terkirim sekaligus saat sinkronisasi ke Google Calendar.
              </p>

              <div className="space-y-2">
                {dailySlots.map((slot, idx) => (
                  <div key={slot.id} className="flex items-center gap-2">
                    <span className="w-5 text-[11px] font-semibold text-[#6B7280] dark:text-[#9CA3AF] tabular-nums text-center shrink-0">
                      {idx + 1}.
                    </span>
                    <input
                      type="text"
                      value={slot.label}
                      onChange={(e) => handleSlotChange(idx, { label: e.target.value })}
                      placeholder={`Waktu ${idx + 1}`}
                      aria-label={`Nama waktu ke-${idx + 1}`}
                      className="flex-1 min-w-0 rounded-lg border border-[#E5E7EB] dark:border-[#34363C] bg-white dark:bg-[#1E1F22] px-2.5 py-1.5 text-xs text-[#1F2329] dark:text-[#F3F4F6] focus:outline-none focus:ring-2 focus:ring-[#DE4C3A]"
                    />
                    <input
                      type="time"
                      value={slot.time || ''}
                      onChange={(e) => handleSlotChange(idx, { time: e.target.value })}
                      aria-label={`Jam waktu ke-${idx + 1}`}
                      className="rounded-lg border border-[#E5E7EB] dark:border-[#34363C] bg-white dark:bg-[#1E1F22] px-2 py-1.5 text-xs tabular-nums text-[#1F2329] dark:text-[#F3F4F6] focus:outline-none focus:ring-2 focus:ring-[#DE4C3A] shrink-0"
                    />
                  </div>
                ))}
              </div>
            </div>
          )}

          {targetType === 'duration' && (
            <label className="flex items-start gap-3 rounded-xl border border-[#E5E7EB] dark:border-[#2E3035] bg-[#F9FAFB] dark:bg-[#24262B] p-3 cursor-pointer">
              <input
                type="checkbox"
                checked={linkedToPomodoro}
                onChange={(e) => setLinkedToPomodoro(e.target.checked)}
                className="mt-0.5 w-4 h-4 accent-[#DE4C3A]"
              />
              <span className="text-xs text-[#4B5563] dark:text-[#D1D5DB] leading-relaxed">
                <strong className="text-[#1F2329] dark:text-[#F3F4F6]">Tautkan ke Pomodoro Timer</strong> — kebiasaan ini otomatis tercentang setelah sesi fokus Pomodoro selesai.
              </span>
            </label>
          )}

          <div>
            <label htmlFor="habit-notes" className="block text-xs font-medium text-[#4B5563] dark:text-[#D1D5DB] mb-1.5">
              Catatan (Opsional)
            </label>
            <input
              id="habit-notes"
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Detail kecil untuk menjaga konsistensi..."
              className="w-full rounded-xl border border-[#E5E7EB] dark:border-[#34363C] bg-[#F9FAFB] dark:bg-[#24262B] px-3.5 py-2.5 text-sm text-[#1F2329] dark:text-[#F3F4F6] focus:outline-none focus:ring-2 focus:ring-[#DE4C3A]"
            />
          </div>

          <div className="flex items-center justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2.5 rounded-xl border border-[#E5E7EB] dark:border-[#34363C] text-sm font-medium text-[#4B5563] dark:text-[#D1D5DB] hover:bg-[#F5F6F8] dark:hover:bg-[#2C2E33] cursor-pointer"
            >
              Batal
            </button>
            <button
              type="submit"
              className="px-5 py-2.5 rounded-xl bg-[#DE4C3A] text-white text-sm font-medium hover:bg-[#C93F2E] transition-colors cursor-pointer"
            >
              {editingHabit ? 'Simpan Perubahan' : 'Simpan Kebiasaan'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
