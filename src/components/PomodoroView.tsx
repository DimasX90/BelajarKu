import React, { useEffect, useMemo, useState } from 'react';
import {
  Bell,
  BellOff,
  BellRing,
  CheckCircle2,
  Pause,
  Play,
  RotateCcw,
  SkipForward,
  Sparkles,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type { HabitItem, PomodoroPacket, TaskItem } from '../types/planner';
import type { PomodoroPhase, PomodoroTarget } from '../hooks/usePomodoroTimer';
import type { AppNotificationPermission } from '../utils/notifications';
import { sanitizeNumericInput } from '../utils/plannerLogic';

export type { PomodoroTarget };

interface PomodoroViewProps {
  tasks: TaskItem[];
  habits: HabitItem[];
  target: PomodoroTarget;
  selectedTask: TaskItem | null;
  selectedHabit: HabitItem | null;
  adaptivePlan: PomodoroPacket;
  focusMinutes: number;
  breakMinutes: number;
  phase: PomodoroPhase;
  secondsLeft: number;
  isRunning: boolean;
  endTime: number | null;
  autoTransition: boolean;
  isMuted: boolean;
  completedSessions: number;
  ringingPhase: PomodoroPhase | null;
  notificationPermission: AppNotificationPermission;
  wakeLockSupported?: boolean;
  keepScreenAwake?: boolean;
  onSetKeepScreenAwake?: (enabled: boolean) => void;
  onChangeTarget: (target: PomodoroTarget) => void;
  onSwitchPhase: (phase: PomodoroPhase) => void;
  onToggleRun: () => void;
  onResetTimer: () => void;
  onFinishPhaseNow: () => void;
  onApplyManualDurations: (focusMinutes: number, breakMinutes: number) => void;
  onSetAutoTransition: (enabled: boolean) => void;
  onToggleMuted: () => void;
  onTestAlarm: () => void;
  onDismissAlarm: () => void;
  onRequestBackgroundNotifications: () => void;
}

export const PomodoroView: React.FC<PomodoroViewProps> = ({
  tasks,
  habits,
  target,
  selectedTask,
  selectedHabit,
  adaptivePlan,
  focusMinutes,
  breakMinutes,
  phase,
  secondsLeft,
  isRunning,
  endTime,
  autoTransition,
  isMuted,
  completedSessions,
  ringingPhase,
  notificationPermission,
  wakeLockSupported = false,
  keepScreenAwake = false,
  onSetKeepScreenAwake,
  onChangeTarget,
  onSwitchPhase,
  onToggleRun,
  onResetTimer,
  onFinishPhaseNow,
  onApplyManualDurations,
  onSetAutoTransition,
  onToggleMuted,
  onTestAlarm,
  onDismissAlarm,
  onRequestBackgroundNotifications,
}) => {
  const activeTasks = useMemo(() => tasks.filter((t) => !t.completed), [tasks]);
  const timedHabits = useMemo(
    () => habits.filter((h) => h.targetType === 'duration'),
    [habits]
  );

  const [focusInput, setFocusInput] = useState<string>(String(focusMinutes));
  const [breakInput, setBreakInput] = useState<string>(String(breakMinutes));

  useEffect(() => {
    setFocusInput(String(focusMinutes));
  }, [focusMinutes]);

  useEffect(() => {
    setBreakInput(String(breakMinutes));
  }, [breakMinutes]);

  const totalPhaseSeconds = (phase === 'focus' ? focusMinutes : breakMinutes) * 60;
  const progress = totalPhaseSeconds > 0 ? 1 - secondsLeft / totalPhaseSeconds : 0;
  const radius = 112;
  const circumference = 2 * Math.PI * radius;
  const strokeDashoffset = circumference * (1 - Math.min(1, Math.max(0, progress)));

  const mm = String(Math.floor(secondsLeft / 60)).padStart(2, '0');
  const ss = String(secondsLeft % 60).padStart(2, '0');

  const estimatedEndLabel = useMemo(() => {
    if (!isRunning || !endTime) return null;
    const d = new Date(endTime);
    return `${String(d.getHours()).padStart(2, '0')}.${String(d.getMinutes()).padStart(2, '0')}`;
  }, [isRunning, endTime]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#1F2329] dark:text-[#F3F4F6]">
            Pomodoro Timer Adaptif
          </h1>
          <p className="text-sm text-[#6B7280] dark:text-[#9CA3AF] mt-1">
            Fokus bertahap dengan alarm latar belakang, rekomendasi durasi AI, dan mode senyap.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onToggleMuted}
            aria-pressed={isMuted}
            className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border text-sm font-medium transition-colors whitespace-nowrap cursor-pointer min-h-[44px] ${
              isMuted
                ? 'border-amber-500/40 bg-amber-50 dark:bg-amber-950/30 text-amber-700 dark:text-amber-300'
                : 'border-[#E5E7EB] dark:border-[#2E3035] bg-white dark:bg-[#1E1F22] text-[#1F2329] dark:text-[#F3F4F6]'
            }`}
          >
            {isMuted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4 text-[#DE4C3A]" />}
            <span>{isMuted ? 'Alarm Senyap' : 'Alarm Pomodoro Aktif'}</span>
          </button>

          <button
            type="button"
            onClick={onTestAlarm}
            className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl border border-[#E5E7EB] dark:border-[#2E3035] bg-white dark:bg-[#1E1F22] text-sm font-medium text-[#1F2329] dark:text-[#F3F4F6] hover:bg-[#F5F6F8] dark:hover:bg-[#26282C] transition-colors whitespace-nowrap cursor-pointer min-h-[44px]"
          >
            <BellRing className="w-4 h-4 text-[#DE4C3A]" />
            <span>Tes Alarm</span>
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Main Circular Timer Card */}
        <div className="lg:col-span-7 rounded-2xl border border-[#E5E7EB] dark:border-[#2E3035] bg-white dark:bg-[#1E1F22] p-6 sm:p-8 flex flex-col items-center">
          {ringingPhase && (
            <div
              role="alert"
              className="w-full mb-5 rounded-xl border border-[#DE4C3A]/35 bg-[#FFF5F3] dark:bg-[#2F1D1B] p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
            >
              <div className="flex items-center gap-2.5">
                <BellRing className="w-5 h-5 text-[#DE4C3A] shrink-0 animate-bounce" />
                <div>
                  <p className="text-sm font-semibold text-[#1F2329] dark:text-[#F3F4F6]">
                    {ringingPhase === 'focus'
                      ? 'Waktu Fokus Selesai!'
                      : 'Waktu Istirahat Selesai!'}
                  </p>
                  <p className="text-xs text-[#6B7280] dark:text-[#D1D5DB]">
                    {ringingPhase === 'focus'
                      ? 'Alarm Pomodoro berdering — waktunya istirahat sejenak.'
                      : 'Alarm Pomodoro berdering — siap lanjut ke sesi fokus.'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onDismissAlarm}
                className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#DE4C3A] text-white text-xs font-semibold hover:bg-[#C93F2E] cursor-pointer shrink-0 min-h-[38px]"
              >
                <BellOff className="w-3.5 h-3.5" />
                <span>Matikan Alarm</span>
              </button>
            </div>
          )}

          <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-[#EAECEF] dark:bg-[#24262B]">
            <button
              type="button"
              onClick={() => onSwitchPhase('focus')}
              className={`px-4 py-1.5 rounded-lg text-xs font-medium cursor-pointer transition-colors ${
                phase === 'focus'
                  ? 'bg-white dark:bg-[#1E1F22] text-[#DE4C3A] shadow-xs'
                  : 'text-[#6B7280] dark:text-[#9CA3AF]'
              }`}
            >
              Sesi Fokus ({focusMinutes}m)
            </button>
            <button
              type="button"
              onClick={() => onSwitchPhase('break')}
              className={`px-4 py-1.5 rounded-lg text-xs font-medium cursor-pointer transition-colors ${
                phase === 'break'
                  ? 'bg-white dark:bg-[#1E1F22] text-emerald-600 dark:text-emerald-400 shadow-xs'
                  : 'text-[#6B7280] dark:text-[#9CA3AF]'
              }`}
            >
              Jeda Istirahat ({breakMinutes}m)
            </button>
          </div>

          {/* Circular Progress SVG */}
          <div className="relative my-8 w-64 h-64 flex items-center justify-center">
            <svg className="w-full h-full -rotate-90" viewBox="0 0 256 256" aria-hidden="true">
              <circle
                cx="128"
                cy="128"
                r={radius}
                fill="none"
                stroke="currentColor"
                strokeWidth="12"
                className="text-[#EAECEF] dark:text-[#2A2C31]"
              />
              <circle
                cx="128"
                cy="128"
                r={radius}
                fill="none"
                stroke={phase === 'focus' ? '#DE4C3A' : '#10B981'}
                strokeWidth="12"
                strokeLinecap="round"
                strokeDasharray={circumference}
                strokeDashoffset={strokeDashoffset}
                className="transition-[stroke-dashoffset] duration-500 ease-linear"
              />
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center text-center px-6">
              <span className="text-xs font-medium text-[#6B7280] dark:text-[#9CA3AF]">
                {phase === 'focus' ? 'Fokus Belajar' : 'Istirahat Sejenak'}
              </span>
              <span
                data-testid="pomodoro-clock"
                className="text-5xl font-bold tracking-tight text-[#1F2329] dark:text-[#F3F4F6] font-mono-tabular mt-1"
              >
                {mm}:{ss}
              </span>
              <span className="text-xs text-[#6B7280] dark:text-[#9CA3AF] mt-2 line-clamp-1 max-w-[180px]">
                {selectedTask
                  ? selectedTask.title
                  : selectedHabit
                  ? selectedHabit.name
                  : 'Fokus Bebas'}
              </span>
            </div>
          </div>

          {/* Timer Action Controls */}
          <div className="flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={onToggleRun}
              className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-[#DE4C3A] text-white text-sm font-semibold hover:bg-[#C93F2E] transition-colors cursor-pointer min-h-[46px]"
            >
              {isRunning ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
              <span>{isRunning ? 'Jeda' : 'Mulai Timer'}</span>
            </button>

            <button
              type="button"
              onClick={onResetTimer}
              aria-label="Reset timer"
              className="inline-flex items-center gap-2 px-4 py-3 rounded-xl border border-[#E5E7EB] dark:border-[#34363C] text-sm font-medium text-[#1F2329] dark:text-[#F3F4F6] hover:bg-[#F5F6F8] dark:hover:bg-[#26282C] cursor-pointer min-h-[46px]"
            >
              <RotateCcw className="w-4 h-4" />
              <span>Reset</span>
            </button>

            <button
              type="button"
              onClick={onFinishPhaseNow}
              aria-label="Selesaikan sesi sekarang"
              className="inline-flex items-center gap-2 px-4 py-3 rounded-xl border border-[#E5E7EB] dark:border-[#34363C] text-sm font-medium text-[#1F2329] dark:text-[#F3F4F6] hover:bg-[#F5F6F8] dark:hover:bg-[#26282C] cursor-pointer min-h-[46px]"
            >
              <SkipForward className="w-4 h-4" />
              <span>Selesaikan Sesi</span>
            </button>
          </div>

          <p className="mt-4 text-xs text-[#6B7280] dark:text-[#9CA3AF] tabular-nums">
            Total sesi fokus tuntas hari ini: <strong className="text-[#1F2329] dark:text-[#F3F4F6]">{completedSessions}</strong>
          </p>

          {/* Background execution & notification status bar */}
          <div className="mt-3 w-full max-w-md rounded-xl border border-[#E5E7EB] dark:border-[#2E3035] bg-[#F9FAFB] dark:bg-[#24262B] px-3.5 py-2.5 space-y-2 text-xs">
            <div className="flex items-center justify-between gap-3">
              <div className="text-[#4B5563] dark:text-[#D1D5DB] leading-snug">
                {isRunning && estimatedEndLabel ? (
                  <span>
                    Aktif di latar belakang · alarm pukul{' '}
                    <strong className="text-[#1F2329] dark:text-[#F3F4F6]">
                      {estimatedEndLabel}
                    </strong>
                    . Biarkan tetap di daftar aplikasi terbaru (jangan diusap tutup).
                  </span>
                ) : notificationPermission === 'granted' ? (
                  <span>
                    Alarm &amp; notifikasi latar belakang siap. Jangan usap tutup aplikasi dari
                    daftar terbaru saat timer berjalan.
                  </span>
                ) : (
                  <span>
                    Timer tetap berjalan di latar belakang; izinkan notifikasi agar alarm muncul di
                    luar aplikasi.
                  </span>
                )}
              </div>

              {notificationPermission !== 'granted' && notificationPermission !== 'unsupported' && (
                <button
                  type="button"
                  onClick={onRequestBackgroundNotifications}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#DE4C3A]/10 text-[#DE4C3A] font-semibold hover:bg-[#DE4C3A]/15 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Bell className="w-3.5 h-3.5" />
                  <span>{notificationPermission === 'denied' ? 'Cek Izin' : 'Izinkan Notif'}</span>
                </button>
              )}
            </div>
            <p className="text-[11px] text-[#6B7280] dark:text-[#9CA3AF] leading-relaxed">
              Membuka aplikasi lain (termasuk yang memutar audio) tidak menjeda timer. Tips Android:
              atur baterai <strong>BelajarKu / Chrome</strong> ke <strong>Tidak Dibatasi</strong>{' '}
              dan jangan diusap tutup agar alarm tetap berbunyi.
            </p>
          </div>
        </div>

        {/* Right Side: Target Connection, Adaptive AI & Manual Controls */}
        <div className="lg:col-span-5 space-y-4">
          {/* Target Picker */}
          <div className="rounded-2xl border border-[#E5E7EB] dark:border-[#2E3035] bg-white dark:bg-[#1E1F22] p-5 space-y-3">
            <label
              htmlFor="pomodoro-target-select"
              className="block text-sm font-semibold text-[#1F2329] dark:text-[#F3F4F6]"
            >
              Hubungkan dengan Tugas atau Kebiasaan
            </label>
            <select
              id="pomodoro-target-select"
              value={
                target.kind === 'task'
                  ? `task:${target.taskId}`
                  : target.kind === 'habit'
                  ? `habit:${target.habitId}`
                  : 'free'
              }
              onChange={(e) => {
                const val = e.target.value;
                if (val.startsWith('task:')) {
                  onChangeTarget({ kind: 'task', taskId: val.slice(5) });
                } else if (val.startsWith('habit:')) {
                  onChangeTarget({ kind: 'habit', habitId: val.slice(6) });
                } else {
                  onChangeTarget({ kind: 'free' });
                }
              }}
              className="w-full rounded-xl border border-[#E5E7EB] dark:border-[#34363C] bg-[#F9FAFB] dark:bg-[#24262B] px-3.5 py-2.5 text-sm text-[#1F2329] dark:text-[#F3F4F6] focus:outline-none focus:ring-2 focus:ring-[#DE4C3A]"
            >
              <option value="free">Fokus Bebas (Tanpa Tautan)</option>
              {activeTasks.length > 0 && (
                <optgroup label="Tugas Aktif">
                  {activeTasks.map((t) => (
                    <option key={t.id} value={`task:${t.id}`}>
                      {t.isCurrentFocus ? '★ ' : ''}
                      {t.title}{t.durationMinutes > 0 ? ` (${t.durationMinutes} mnt)` : ''}
                    </option>
                  ))}
                </optgroup>
              )}
              {timedHabits.length > 0 && (
                <optgroup label="Kebiasaan Berdurasi">
                  {timedHabits.map((h) => (
                    <option key={h.id} value={`habit:${h.id}`}>
                      {h.name} ({h.targetMinutes || 20} mnt)
                    </option>
                  ))}
                </optgroup>
              )}
            </select>

            {selectedHabit?.linkedToPomodoro && (
              <p className="text-xs text-emerald-600 dark:text-emerald-400 flex items-center gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                <span>Kebiasaan ini otomatis tercentang saat sesi fokus berakhir.</span>
              </p>
            )}
          </div>

          {/* Adaptive AI Recommendation */}
          <div className="rounded-2xl border border-[#E5E7EB] dark:border-[#2E3035] bg-white dark:bg-[#1E1F22] p-5 space-y-3">
            <div className="flex items-center gap-2 text-sm font-semibold text-[#1F2329] dark:text-[#F3F4F6]">
              <Sparkles className="w-4 h-4 text-[#DE4C3A]" />
              <span>Rekomendasi Durasi Adaptif AI</span>
            </div>
            <p className="text-xs text-[#4B5563] dark:text-[#D1D5DB] leading-relaxed">
              Paket disarankan: <strong>{adaptivePlan.label}</strong> ({adaptivePlan.summary}).
            </p>
            <button
              type="button"
              onClick={() =>
                onApplyManualDurations(adaptivePlan.focusMinutes, adaptivePlan.breakMinutes)
              }
              className="w-full px-4 py-2.5 rounded-xl border border-[#DE4C3A]/40 text-xs font-semibold text-[#DE4C3A] hover:bg-[#DE4C3A]/10 transition-colors cursor-pointer"
            >
              Terapkan Paket {adaptivePlan.focusMinutes}/{adaptivePlan.breakMinutes} Menit
            </button>
          </div>

          {/* Manual Duration & Transition Options */}
          <div className="rounded-2xl border border-[#E5E7EB] dark:border-[#2E3035] bg-white dark:bg-[#1E1F22] p-5 space-y-4">
            <h2 className="text-sm font-semibold text-[#1F2329] dark:text-[#F3F4F6]">
              Pengaturan Timer Manual
            </h2>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="manual-focus-min"
                  className="block text-xs text-[#6B7280] dark:text-[#9CA3AF] mb-1"
                >
                  Fokus (menit)
                </label>
                <input
                  id="manual-focus-min"
                  type="text"
                  inputMode="numeric"
                  placeholder="0"
                  value={focusInput}
                  onChange={(e) => {
                    const cleaned = sanitizeNumericInput(e.target.value);
                    setFocusInput(cleaned);
                    const parsed = parseInt(cleaned, 10);
                    if (Number.isFinite(parsed) && parsed > 0) {
                      onApplyManualDurations(parsed, breakMinutes);
                    }
                  }}
                  onBlur={() => setFocusInput(String(focusMinutes))}
                  className="w-full rounded-xl border border-[#E5E7EB] dark:border-[#34363C] bg-[#F9FAFB] dark:bg-[#24262B] px-3 py-2 text-sm tabular-nums text-[#1F2329] dark:text-[#F3F4F6]"
                />
              </div>
              <div>
                <label
                  htmlFor="manual-break-min"
                  className="block text-xs text-[#6B7280] dark:text-[#9CA3AF] mb-1"
                >
                  Istirahat (menit)
                </label>
                <input
                  id="manual-break-min"
                  type="text"
                  inputMode="numeric"
                  placeholder="0"
                  value={breakInput}
                  onChange={(e) => {
                    const cleaned = sanitizeNumericInput(e.target.value);
                    setBreakInput(cleaned);
                    const parsed = parseInt(cleaned, 10);
                    if (Number.isFinite(parsed) && parsed > 0) {
                      onApplyManualDurations(focusMinutes, parsed);
                    }
                  }}
                  onBlur={() => setBreakInput(String(breakMinutes))}
                  className="w-full rounded-xl border border-[#E5E7EB] dark:border-[#34363C] bg-[#F9FAFB] dark:bg-[#24262B] px-3 py-2 text-sm tabular-nums text-[#1F2329] dark:text-[#F3F4F6]"
                />
              </div>
            </div>

            <label className="flex items-center justify-between gap-3 pt-1 cursor-pointer">
              <span className="text-xs text-[#4B5563] dark:text-[#D1D5DB]">
                Transisi otomatis ke sesi berikutnya
              </span>
              <input
                type="checkbox"
                checked={autoTransition}
                onChange={(e) => onSetAutoTransition(e.target.checked)}
                className="w-4 h-4 accent-[#DE4C3A]"
              />
            </label>

            {wakeLockSupported && onSetKeepScreenAwake && (
              <label className="flex items-center justify-between gap-3 pt-1 border-t border-[#F0F1F4] dark:border-[#2A2C31] cursor-pointer">
                <span className="text-xs text-[#4B5563] dark:text-[#D1D5DB]">
                  Jaga layar tetap menyala saat fokus
                </span>
                <input
                  type="checkbox"
                  checked={keepScreenAwake}
                  onChange={(e) => onSetKeepScreenAwake(e.target.checked)}
                  className="w-4 h-4 accent-[#DE4C3A]"
                />
              </label>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
