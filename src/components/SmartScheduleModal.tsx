import React from 'react';
import { CalendarClock, Check, Flame, Timer, X } from 'lucide-react';
import type { SmartScheduleItem } from '../types/planner';
import { formatIndonesianDateTime } from '../utils/plannerLogic';

interface SmartScheduleModalProps {
  isOpen: boolean;
  items: SmartScheduleItem[];
  source: 'groq' | 'simulasi';
  fallbackReason?: string;
  onCancel: () => void;
  onApply: () => void;
}

export const SmartScheduleModal: React.FC<SmartScheduleModalProps> = ({
  isOpen,
  items,
  source,
  fallbackReason,
  onCancel,
  onApply,
}) => {
  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="smart-schedule-title"
    >
      <div className="w-full max-w-2xl max-h-[88vh] flex flex-col rounded-2xl border border-[#E5E7EB] dark:border-[#2E3035] bg-white dark:bg-[#1E1F22] shadow-xl">
        <div className="flex items-start justify-between gap-4 p-6 pb-4 border-b border-[#E5E7EB] dark:border-[#2E3035]">
          <div>
            <h2 id="smart-schedule-title" className="text-lg font-semibold text-[#1F2329] dark:text-[#F3F4F6]">
              Pratinjau Jadwal &amp; Rencana Pomodoro AI
            </h2>
            <p className="text-xs text-[#6B7280] dark:text-[#9CA3AF] mt-1">
              Urutan eksekusi disusun berdasarkan prioritas, urgensi tenggat, dan durasi belajar ({source === 'groq' ? 'Groq AI' : 'Mode Simulasi Otomatis'}).
            </p>
            {source === 'simulasi' && fallbackReason && (
              <p className="text-xs text-amber-700 dark:text-amber-300 mt-1">
                Info Mode Simulasi: {fallbackReason}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onCancel}
            aria-label="Tutup pratinjau jadwal"
            className="p-2 rounded-lg text-[#6B7280] hover:bg-[#F5F6F8] dark:hover:bg-[#2C2E33] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-6 space-y-3">
          {items.length === 0 ? (
            <p className="text-sm text-[#6B7280] dark:text-[#9CA3AF] text-center py-8">
              Semua tugas sudah selesai. Tambahkan tugas baru terlebih dahulu untuk menyusun jadwal.
            </p>
          ) : (
            items.map((item) => (
              <div
                key={item.taskId}
                className={`rounded-xl border p-4 transition-colors ${
                  item.isCurrentFocus
                    ? 'border-[#DE4C3A]/50 bg-[#DE4C3A]/[0.04] dark:bg-[#DE4C3A]/10'
                    : 'border-[#E5E7EB] dark:border-[#2E3035] bg-[#F9FAFB] dark:bg-[#24262B]'
                }`}
              >
                <div className="flex items-start gap-3">
                  <div
                    className={`w-7 h-7 rounded-lg flex items-center justify-center text-xs font-bold tabular-nums shrink-0 ${
                      item.isCurrentFocus
                        ? 'bg-[#DE4C3A] text-white'
                        : 'bg-[#E5E7EB] dark:bg-[#34363C] text-[#1F2329] dark:text-[#F3F4F6]'
                    }`}
                  >
                    {item.order}
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                      <span className="text-sm font-semibold text-[#1F2329] dark:text-[#F3F4F6]">
                        {item.title}
                      </span>
                      {item.isCurrentFocus && (
                        <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#DE4C3A]">
                          <Flame className="w-3.5 h-3.5" />
                          Fokus Saat Ini
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-[#4B5563] dark:text-[#D1D5DB] mt-1 leading-relaxed">
                      {item.reason}
                    </p>
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 mt-2 text-xs text-[#6B7280] dark:text-[#9CA3AF] tabular-nums">
                      <span>{item.category}</span>
                      <span aria-hidden="true">·</span>
                      <span>Prioritas {item.priority}</span>
                      <span aria-hidden="true">·</span>
                      <span className="inline-flex items-center gap-1">
                        <CalendarClock className="w-3.5 h-3.5" />
                        {formatIndonesianDateTime(item.dueDateTime)}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="inline-flex items-center gap-1 text-[#1F2329] dark:text-[#E5E7EB] font-medium">
                        <Timer className="w-3.5 h-3.5 text-[#DE4C3A]" />
                        {item.pomodoroPlan.summary} ({item.pomodoroPlan.label})
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            ))
          )}
        </div>

        <div className="flex items-center justify-end gap-3 p-6 pt-4 border-t border-[#E5E7EB] dark:border-[#2E3035]">
          <button
            type="button"
            onClick={onCancel}
            className="px-4 py-2.5 rounded-xl border border-[#E5E7EB] dark:border-[#34363C] text-sm font-medium text-[#4B5563] dark:text-[#D1D5DB] hover:bg-[#F5F6F8] dark:hover:bg-[#2C2E33] cursor-pointer"
          >
            Batal
          </button>
          {items.length > 0 && (
            <button
              type="button"
              onClick={onApply}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#DE4C3A] text-white text-sm font-medium hover:bg-[#C93F2E] transition-colors cursor-pointer"
            >
              <Check className="w-4 h-4" />
              <span>Terapkan Jadwal</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
