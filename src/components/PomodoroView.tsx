import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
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
import type { HabitItem, TaskItem } from '../types/planner';
import { calculatePomodoroPlan, sanitizeNumericInput } from '../utils/plannerLogic';
import {
  playPomodoroChime,
  startPomodoroAlarmLoop,
  stopPomodoroAlarmLoop,
  triggerHapticPulse,
  unlockPomodoroAudio,
} from '../utils/audio';

export type PomodoroTarget =
  | { kind: 'task'; taskId: string }
  | { kind: 'habit'; habitId: string }
  | { kind: 'free' };

interface PomodoroViewProps {
  tasks: TaskItem[];
  habits: HabitItem[];
  target: PomodoroTarget;
  onChangeTarget: (target: PomodoroTarget) => void;
  onCompleteFocusSession: (target: PomodoroTarget) => void;
  onNotify: (title: string, message: string, variant?: 'success' | 'info' | 'warning') => void;
}

export const PomodoroView: React.FC<PomodoroViewProps> = ({
  tasks,
  habits,
  target,
  onChangeTarget,
  onCompleteFocusSession,
  onNotify,
}) => {
  const activeTasks = useMemo(() => tasks.filter((t) => !t.completed), [tasks]);
  const timedHabits = useMemo(
    () => habits.filter((h) => h.targetType === 'duration'),
    [habits]
  );

  const selectedTask =
    target.kind === 'task' ? tasks.find((t) => t.id === target.taskId) || null : null;
  const selectedHabit =
    target.kind === 'habit' ? habits.find((h) => h.id === target.habitId) || null : null;

  const adaptivePlan = useMemo(() => {
    if (selectedTask) {
      return (
        selectedTask.pomodoroPlan ||
        calculatePomodoroPlan(selectedTask.durationMinutes, selectedTask.priority)
      );
    }
    if (selectedHabit) {
      const mins = selectedHabit.targetMinutes || 20;
      return calculatePomodoroPlan(mins, 'Medium');
    }
    return calculatePomodoroPlan(25, 'Medium');
  }, [selectedTask, selectedHabit]);

  const [focusMinutes, setFocusMinutes] = useState<number>(adaptivePlan.focusMinutes);
  const [breakMinutes, setBreakMinutes] = useState<number>(adaptivePlan.breakMinutes);
  const [focusInput, setFocusInput] = useState<string>(String(adaptivePlan.focusMinutes));
  const [breakInput, setBreakInput] = useState<string>(String(adaptivePlan.breakMinutes));
  const [phase, setPhase] = useState<'focus' | 'break'>('focus');
  const [secondsLeft, setSecondsLeft] = useState<number>(adaptivePlan.focusMinutes * 60);
  const [isRunning, setIsRunning] = useState<boolean>(false);
  const [autoTransition, setAutoTransition] = useState<boolean>(false);
  const [isMuted, setIsMuted] = useState<boolean>(false);
  const [completedSessions, setCompletedSessions] = useState<number>(0);
  const [ringingPhase, setRingingPhase] = useState<'focus' | 'break' | null>(null);

  const endTimeRef = useRef<number | null>(null);

  const dismissAlarm = () => {
    stopPomodoroAlarmLoop();
    setRingingPhase(null);
  };

  useEffect(() => {
    return () => {
      stopPomodoroAlarmLoop();
    };
  }, []);

  // Sync preset when target switches while idle
  const prevTargetKeyRef = useRef<string>('');
  useEffect(() => {
    const key =
      target.kind === 'task'
        ? `task:${target.taskId}`
        : target.kind === 'habit'
        ? `habit:${target.habitId}`
        : 'free';

    if (prevTargetKeyRef.current !== key) {
      prevTargetKeyRef.current = key;
      const nextFocus =
        target.kind === 'habit' && selectedHabit?.targetMinutes
          ? selectedHabit.targetMinutes
          : adaptivePlan.focusMinutes;
      const nextBreak = adaptivePlan.breakMinutes;
      endTimeRef.current = null;
      dismissAlarm();
      setIsRunning(false);
      setPhase('focus');
      setFocusMinutes(nextFocus);
      setBreakMinutes(nextBreak);
      setFocusInput(String(nextFocus));
      setBreakInput(String(nextBreak));
      setSecondsLeft(nextFocus * 60);
    }
  }, [target, adaptivePlan, selectedHabit]);

  const handlePhaseComplete = () => {
    endTimeRef.current = null;

    if (isMuted) {
      triggerHapticPulse(true);
    } else {
      setRingingPhase(phase);
      startPomodoroAlarmLoop(false, () => {
        setRingingPhase(null);
      });
    }

    if (phase === 'focus') {
      setCompletedSessions((prev) => prev + 1);
      onCompleteFocusSession(target);

      const nextSeconds = breakMinutes * 60;
      setPhase('break');
      setSecondsLeft(nextSeconds);
      if (autoTransition) {
        endTimeRef.current = Date.now() + nextSeconds * 1000;
        setIsRunning(true);
      } else {
        setIsRunning(false);
      }
    } else {
      const nextSeconds = focusMinutes * 60;
      setPhase('focus');
      setSecondsLeft(nextSeconds);
      if (autoTransition) {
        endTimeRef.current = Date.now() + nextSeconds * 1000;
        setIsRunning(true);
      } else {
        setIsRunning(false);
      }
      onNotify(
        'Jeda Istirahat Berakhir',
        'Alarm Pomodoro berbunyi — siap melanjutkan sesi fokus berikutnya.',
        'info'
      );
    }
  };

  useEffect(() => {
    if (!isRunning) {
      endTimeRef.current = null;
      return;
    }

    if (endTimeRef.current === null) {
      endTimeRef.current = Date.now() + secondsLeft * 1000;
    }

    const syncRemaining = () => {
      if (endTimeRef.current === null) return;
      const remaining = Math.max(0, Math.ceil((endTimeRef.current - Date.now()) / 1000));
      setSecondsLeft(remaining);
    };

    const timer = window.setInterval(syncRemaining, 500);
    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        syncRemaining();
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);

    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isRunning]);

  useEffect(() => {
    if (isRunning && secondsLeft === 0) {
      handlePhaseComplete();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [secondsLeft, isRunning]);

  const totalPhaseSeconds = (phase === 'focus' ? focusMinutes : breakMinutes) * 60;
  const progress = totalPhaseSeconds > 0 ? 1 - secondsLeft / totalPhaseSeconds : 0;
  const radius = 112;
  const circumference = 2 * Math.PI * radius;
  const strokeDashoffset = circumference * (1 - Math.min(1, Math.max(0, progress)));

  const mm = String(Math.floor(secondsLeft / 60)).padStart(2, '0');
  const ss = String(secondsLeft % 60).padStart(2, '0');

  const applyManualDurations = (nextFocus: number, nextBreak: number, syncStrings = true) => {
    const safeF = Math.max(1, Math.min(120, nextFocus));
    const safeB = Math.max(1, Math.min(45, nextBreak));
    endTimeRef.current = null;
    dismissAlarm();
    setFocusMinutes(safeF);
    setBreakMinutes(safeB);
    if (syncStrings) {
      setFocusInput(String(safeF));
      setBreakInput(String(safeB));
    }
    setIsRunning(false);
    setSecondsLeft((phase === 'focus' ? safeF : safeB) * 60);
  };

  const handleToggleRun = () => {
    unlockPomodoroAudio();
    dismissAlarm();
    if (!isRunning) {
      const baseSeconds = secondsLeft > 0 ? secondsLeft : (phase === 'focus' ? focusMinutes : breakMinutes) * 60;
      endTimeRef.current = Date.now() + baseSeconds * 1000;
      setSecondsLeft(baseSeconds);
      setIsRunning(true);
    } else {
      endTimeRef.current = null;
      setIsRunning(false);
    }
  };

  const handleTestAlarm = () => {
    unlockPomodoroAudio();
    if (isMuted) {
      setIsMuted(false);
    }
    playPomodoroChime(false);
    triggerHapticPulse(false);
    onNotify('Tes Alarm Pomodoro', 'Bunyi alarm lonceng Pomodoro aktif dan siap berdering saat waktu habis.', 'info');
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#1F2329] dark:text-[#F3F4F6]">
            Pomodoro Timer Adaptif
          </h1>
          <p className="text-sm text-[#6B7280] dark:text-[#9CA3AF] mt-1">
            Fokus bertahap dengan rekomendasi durasi AI, alarm lonceng Pomodoro, dan mode senyap keluarga.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => {
              unlockPomodoroAudio();
              const nextMuted = !isMuted;
              if (nextMuted) {
                dismissAlarm();
              }
              setIsMuted(nextMuted);
            }}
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
            onClick={handleTestAlarm}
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
                onClick={dismissAlarm}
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
              onClick={() => {
                endTimeRef.current = null;
                dismissAlarm();
                setIsRunning(false);
                setPhase('focus');
                setSecondsLeft(focusMinutes * 60);
              }}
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
              onClick={() => {
                endTimeRef.current = null;
                dismissAlarm();
                setIsRunning(false);
                setPhase('break');
                setSecondsLeft(breakMinutes * 60);
              }}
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
              onClick={handleToggleRun}
              className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-[#DE4C3A] text-white text-sm font-semibold hover:bg-[#C93F2E] transition-colors cursor-pointer min-h-[46px]"
            >
              {isRunning ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
              <span>{isRunning ? 'Jeda' : 'Mulai Timer'}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                endTimeRef.current = null;
                dismissAlarm();
                setIsRunning(false);
                setSecondsLeft((phase === 'focus' ? focusMinutes : breakMinutes) * 60);
              }}
              aria-label="Reset timer"
              className="inline-flex items-center gap-2 px-4 py-3 rounded-xl border border-[#E5E7EB] dark:border-[#34363C] text-sm font-medium text-[#1F2329] dark:text-[#F3F4F6] hover:bg-[#F5F6F8] dark:hover:bg-[#26282C] cursor-pointer min-h-[46px]"
            >
              <RotateCcw className="w-4 h-4" />
              <span>Reset</span>
            </button>

            <button
              type="button"
              onClick={() => {
                unlockPomodoroAudio();
                handlePhaseComplete();
              }}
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
                applyManualDurations(adaptivePlan.focusMinutes, adaptivePlan.breakMinutes)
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
                      applyManualDurations(parsed, breakMinutes, false);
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
                      applyManualDurations(focusMinutes, parsed, false);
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
                onChange={(e) => setAutoTransition(e.target.checked)}
                className="w-4 h-4 accent-[#DE4C3A]"
              />
            </label>
          </div>
        </div>
      </div>
    </div>
  );
};
