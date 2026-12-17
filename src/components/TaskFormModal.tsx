import React, { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import type { Priority, TaskCategory, TaskItem } from '../types/planner';
import { getLocalDateKey, sanitizeNumericInput } from '../utils/plannerLogic';

interface TaskFormModalProps {
  isOpen: boolean;
  editingTask: TaskItem | null;
  onClose: () => void;
  onSave: (payload: {
    title: string;
    category: TaskCategory;
    priority: Priority;
    durationMinutes: number;
    dueDateTime: string;
    reminderMinutesBefore: number;
    notes: string;
  }) => void;
}

const CATEGORIES: TaskCategory[] = [
  'Matematika',
  'IPA / Sains',
  'Bahasa',
  'Pemrograman',
  'Sejarah',
  'Umum',
];

export const TaskFormModal: React.FC<TaskFormModalProps> = ({
  isOpen,
  editingTask,
  onClose,
  onSave,
}) => {
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<TaskCategory>('Matematika');
  const [priority, setPriority] = useState<Priority>('Medium');
  const [durationInput, setDurationInput] = useState('');
  const [dueDateTime, setDueDateTime] = useState(`${getLocalDateKey()}T19:00`);
  const [reminderMinutesBefore, setReminderMinutesBefore] = useState<number>(0);
  const [notes, setNotes] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    if (!isOpen) return;
    setError('');
    if (editingTask) {
      setTitle(editingTask.title);
      setCategory(editingTask.category);
      setPriority(editingTask.priority);
      setDurationInput(editingTask.durationMinutes > 0 ? String(editingTask.durationMinutes) : '');
      setDueDateTime(editingTask.dueDateTime || `${getLocalDateKey()}T19:00`);
      setReminderMinutesBefore(editingTask.reminderMinutesBefore ?? 0);
      setNotes(editingTask.notes || '');
    } else {
      setTitle('');
      setCategory('Matematika');
      setPriority('Medium');
      setDurationInput('');
      setDueDateTime(`${getLocalDateKey()}T19:00`);
      setReminderMinutesBefore(0);
      setNotes('');
    }
  }, [isOpen, editingTask]);

  if (!isOpen) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      setError('Judul tugas tidak boleh kosong.');
      return;
    }
    const parsedDuration = parseInt(durationInput, 10);
    const durationMinutes =
      Number.isFinite(parsedDuration) && parsedDuration > 0
        ? Math.max(5, Math.min(240, parsedDuration))
        : 0;
    onSave({
      title: title.trim(),
      category,
      priority,
      durationMinutes,
      dueDateTime,
      reminderMinutesBefore,
      notes: notes.trim(),
    });
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="task-modal-title"
    >
      <div className="w-full max-w-lg rounded-2xl border border-[#E5E7EB] dark:border-[#2E3035] bg-white dark:bg-[#1E1F22] p-6 shadow-xl max-h-[90dvh] overflow-y-auto">
        <div className="flex items-center justify-between gap-4 pb-4 border-b border-[#E5E7EB] dark:border-[#2E3035]">
          <h2 id="task-modal-title" className="text-lg font-semibold text-[#1F2329] dark:text-[#F3F4F6]">
            {editingTask ? 'Edit Tugas Belajar' : 'Tambah Tugas Baru'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup modal tugas"
            className="p-2 rounded-lg text-[#6B7280] hover:bg-[#F5F6F8] dark:hover:bg-[#2C2E33] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-4 space-y-4">
          <div>
            <label htmlFor="task-title" className="block text-xs font-medium text-[#4B5563] dark:text-[#D1D5DB] mb-1.5">
              Nama Tugas
            </label>
            <input
              id="task-title"
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Contoh: Kerjakan 10 soal Integral Tentu"
              className="w-full rounded-xl border border-[#E5E7EB] dark:border-[#34363C] bg-[#F9FAFB] dark:bg-[#24262B] px-3.5 py-2.5 text-sm text-[#1F2329] dark:text-[#F3F4F6] focus:outline-none focus:ring-2 focus:ring-[#DE4C3A]"
            />
            {error && <p className="mt-1 text-xs text-red-600 dark:text-red-400">{error}</p>}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="task-category" className="block text-xs font-medium text-[#4B5563] dark:text-[#D1D5DB] mb-1.5">
                Mata Pelajaran / Kategori
              </label>
              <select
                id="task-category"
                value={category}
                onChange={(e) => setCategory(e.target.value as TaskCategory)}
                className="w-full rounded-xl border border-[#E5E7EB] dark:border-[#34363C] bg-[#F9FAFB] dark:bg-[#24262B] px-3.5 py-2.5 text-sm text-[#1F2329] dark:text-[#F3F4F6] focus:outline-none focus:ring-2 focus:ring-[#DE4C3A]"
              >
                {CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="task-priority" className="block text-xs font-medium text-[#4B5563] dark:text-[#D1D5DB] mb-1.5">
                Prioritas
              </label>
              <select
                id="task-priority"
                value={priority}
                onChange={(e) => setPriority(e.target.value as Priority)}
                className="w-full rounded-xl border border-[#E5E7EB] dark:border-[#34363C] bg-[#F9FAFB] dark:bg-[#24262B] px-3.5 py-2.5 text-sm text-[#1F2329] dark:text-[#F3F4F6] focus:outline-none focus:ring-2 focus:ring-[#DE4C3A]"
              >
                <option value="High">Tinggi (High)</option>
                <option value="Medium">Sedang (Medium)</option>
                <option value="Low">Rendah (Low)</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="task-duration" className="block text-xs font-medium text-[#4B5563] dark:text-[#D1D5DB] mb-1.5">
                Estimasi Durasi (menit, opsional)
              </label>
              <input
                id="task-duration"
                type="text"
                inputMode="numeric"
                placeholder="Opsional (mis. 30)"
                value={durationInput}
                onChange={(e) => setDurationInput(sanitizeNumericInput(e.target.value))}
                onBlur={() => {
                  if (!durationInput) return;
                  const parsed = parseInt(durationInput, 10);
                  if (Number.isFinite(parsed) && parsed > 0) {
                    setDurationInput(String(Math.max(5, Math.min(240, parsed))));
                  }
                }}
                className="w-full rounded-xl border border-[#E5E7EB] dark:border-[#34363C] bg-[#F9FAFB] dark:bg-[#24262B] px-3.5 py-2.5 text-sm tabular-nums text-[#1F2329] dark:text-[#F3F4F6] focus:outline-none focus:ring-2 focus:ring-[#DE4C3A]"
              />
            </div>

            <div>
              <label htmlFor="task-due" className="block text-xs font-medium text-[#4B5563] dark:text-[#D1D5DB] mb-1.5">
                Waktu Mulai / Tenggat
              </label>
              <input
                id="task-due"
                type="datetime-local"
                value={dueDateTime}
                onChange={(e) => setDueDateTime(e.target.value)}
                className="w-full rounded-xl border border-[#E5E7EB] dark:border-[#34363C] bg-[#F9FAFB] dark:bg-[#24262B] px-3.5 py-2.5 text-sm tabular-nums text-[#1F2329] dark:text-[#F3F4F6] focus:outline-none focus:ring-2 focus:ring-[#DE4C3A]"
              />
            </div>
          </div>

          <div>
            <label htmlFor="task-reminder" className="block text-xs font-medium text-[#4B5563] dark:text-[#D1D5DB] mb-1.5">
              Pengingat Notifikasi (BelajarKu &amp; Ekspor .ICS)
            </label>
            <select
              id="task-reminder"
              value={reminderMinutesBefore}
              onChange={(e) => setReminderMinutesBefore(Number(e.target.value))}
              className="w-full rounded-xl border border-[#E5E7EB] dark:border-[#34363C] bg-[#F9FAFB] dark:bg-[#24262B] px-3.5 py-2.5 text-sm text-[#1F2329] dark:text-[#F3F4F6] focus:outline-none focus:ring-2 focus:ring-[#DE4C3A]"
            >
              <option value={0}>Tepat saat jam mulai (mis. jam 10.00)</option>
              <option value={5}>5 menit sebelum mulai</option>
              <option value={10}>10 menit sebelum mulai</option>
              <option value={15}>15 menit sebelum mulai</option>
              <option value={30}>30 menit sebelum mulai</option>
              <option value={-1}>Tanpa pengingat</option>
            </select>
          </div>

          <div>
            <label htmlFor="task-notes" className="block text-xs font-medium text-[#4B5563] dark:text-[#D1D5DB] mb-1.5">
              Catatan Belajar (Opsional)
            </label>
            <textarea
              id="task-notes"
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Halaman buku, link referensi, atau target khusus..."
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
              {editingTask ? 'Simpan Perubahan' : 'Simpan Tugas'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
