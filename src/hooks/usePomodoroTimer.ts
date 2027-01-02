import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { HabitItem, ProfileId, TaskItem } from '../types/planner';
import { calculatePomodoroPlan, getLocalDateKey } from '../utils/plannerLogic';
import {
  cancelScheduledPomodoroAlarm,
  playPomodoroChime,
  resumeBackgroundAudioKeepAliveIfNeeded,
  schedulePomodoroAlarm,
  startBackgroundAudioKeepAlive,
  startPomodoroAlarmLoop,
  stopBackgroundAudioKeepAlive,
  stopPomodoroAlarmLoop,
  triggerHapticPulse,
  unlockPomodoroAudio,
  updateBackgroundMediaPosition,
} from '../utils/audio';
import {
  classifyPomodoroResume,
  resolveBackgroundMediaAction,
} from '../utils/pomodoroBackground';
import {
  type AppNotificationPermission,
  getNotificationPermissionState,
  requestAppNotificationPermission,
  sendSystemNotification,
} from '../utils/notifications';

export type PomodoroTarget =
  | { kind: 'task'; taskId: string }
  | { kind: 'habit'; habitId: string }
  | { kind: 'free' };

export type PomodoroPhase = 'focus' | 'break';

interface PersistedPomodoroState {
  target: PomodoroTarget;
  focusMinutes: number;
  breakMinutes: number;
  phase: PomodoroPhase;
  isRunning: boolean;
  endTime: number | null;
  secondsLeft: number;
  autoTransition: boolean;
  isMuted: boolean;
  completedSessions: number;
  completedDateKey: string;
}

const DEFAULT_DOCUMENT_TITLE = 'BelajarKu — Smart Study Planner & Habit Tracker';

function getStorageKey(profile: ProfileId): string {
  return `belajarku_pomodoro_state_${profile}`;
}

function resolveAdaptivePlan(
  target: PomodoroTarget,
  tasks: TaskItem[],
  habits: HabitItem[]
) {
  const selectedTask =
    target.kind === 'task' ? tasks.find((t) => t.id === target.taskId) || null : null;
  const selectedHabit =
    target.kind === 'habit' ? habits.find((h) => h.id === target.habitId) || null : null;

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
}

function getDefaultPersistedState(
  tasks: TaskItem[],
  habits: HabitItem[]
): PersistedPomodoroState {
  const defaultTarget: PomodoroTarget = { kind: 'free' };
  const plan = resolveAdaptivePlan(defaultTarget, tasks, habits);
  return {
    target: defaultTarget,
    focusMinutes: plan.focusMinutes,
    breakMinutes: plan.breakMinutes,
    phase: 'focus',
    isRunning: false,
    endTime: null,
    secondsLeft: plan.focusMinutes * 60,
    autoTransition: false,
    isMuted: false,
    completedSessions: 0,
    completedDateKey: getLocalDateKey(),
  };
}

function loadPersistedState(
  profile: ProfileId,
  tasks: TaskItem[],
  habits: HabitItem[]
): PersistedPomodoroState {
  const fallback = getDefaultPersistedState(tasks, habits);
  try {
    const raw = localStorage.getItem(getStorageKey(profile));
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<PersistedPomodoroState>;
    const todayKey = getLocalDateKey();

    const focusMinutes = Math.max(1, Math.min(120, Number(parsed.focusMinutes) || fallback.focusMinutes));
    const breakMinutes = Math.max(1, Math.min(45, Number(parsed.breakMinutes) || fallback.breakMinutes));
    const phase: PomodoroPhase = parsed.phase === 'break' ? 'break' : 'focus';
    const target: PomodoroTarget = parsed.target || { kind: 'free' };
    const completedSessions =
      parsed.completedDateKey === todayKey ? Math.max(0, Number(parsed.completedSessions) || 0) : 0;

    let isRunning = Boolean(parsed.isRunning && parsed.endTime);
    let endTime = typeof parsed.endTime === 'number' ? parsed.endTime : null;
    let secondsLeft = Math.max(
      0,
      Number(parsed.secondsLeft) || (phase === 'focus' ? focusMinutes : breakMinutes) * 60
    );

    if (isRunning && endTime !== null) {
      const resume = classifyPomodoroResume(endTime, Date.now());
      if (resume.status === 'running') {
        secondsLeft = resume.secondsLeft;
      } else if (resume.status === 'completed_recently') {
        // Timer just finished within the last 30 mins while app was closed/backgrounded
        secondsLeft = 0;
      } else {
        // Stale timer from long ago: reset cleanly without blaring an old alarm
        isRunning = false;
        endTime = null;
        secondsLeft = (phase === 'focus' ? focusMinutes : breakMinutes) * 60;
      }
    }

    return {
      target,
      focusMinutes,
      breakMinutes,
      phase,
      isRunning,
      endTime,
      secondsLeft,
      autoTransition: Boolean(parsed.autoTransition),
      isMuted: Boolean(parsed.isMuted),
      completedSessions,
      completedDateKey: todayKey,
    };
  } catch {
    return fallback;
  }
}

function formatFinishClock(endTimeMs: number): string {
  const date = new Date(endTimeMs);
  const hh = String(date.getHours()).padStart(2, '0');
  const mm = String(date.getMinutes()).padStart(2, '0');
  return `${hh}.${mm}`;
}

function formatTimerMMSS(seconds: number): string {
  const safe = Math.max(0, seconds);
  const mm = String(Math.floor(safe / 60)).padStart(2, '0');
  const ss = String(safe % 60).padStart(2, '0');
  return `${mm}:${ss}`;
}

interface UsePomodoroTimerOptions {
  activeProfile: ProfileId;
  tasks: TaskItem[];
  habits: HabitItem[];
  onCompleteFocusSession: (target: PomodoroTarget) => void;
  onNotify: (title: string, message: string, variant?: 'success' | 'info' | 'warning') => void;
}

export function usePomodoroTimer({
  activeProfile,
  tasks,
  habits,
  onCompleteFocusSession,
  onNotify,
}: UsePomodoroTimerOptions) {
  const [state, setState] = useState<PersistedPomodoroState>(() =>
    loadPersistedState(activeProfile, tasks, habits)
  );
  const [ringingPhase, setRingingPhase] = useState<PomodoroPhase | null>(null);
  const [notificationPermission, setNotificationPermission] = useState<AppNotificationPermission>(() =>
    getNotificationPermissionState()
  );
  const [wakeLockSupported] = useState<boolean>(
    () => typeof navigator !== 'undefined' && 'wakeLock' in navigator
  );
  const [keepScreenAwake, setKeepScreenAwake] = useState<boolean>(false);
  const wakeLockSentinelRef = useRef<{ release: () => Promise<void> } | null>(null);

  // Refs for stable access inside workers/timers/mediaSession callbacks
  const stateRef = useRef(state);
  stateRef.current = state;

  const callbacksRef = useRef({ onCompleteFocusSession, onNotify });
  callbacksRef.current = { onCompleteFocusSession, onNotify };

  const tasksRef = useRef(tasks);
  tasksRef.current = tasks;
  const habitsRef = useRef(habits);
  habitsRef.current = habits;

  const completedEndTimeRef = useRef<number | null>(null);
  const prevProfileRef = useRef<ProfileId>(activeProfile);

  const currentTarget = state.target;
  const selectedTask = useMemo(
    () =>
      currentTarget.kind === 'task'
        ? tasks.find((t) => t.id === currentTarget.taskId) || null
        : null,
    [currentTarget, tasks]
  );
  const selectedHabit = useMemo(
    () =>
      currentTarget.kind === 'habit'
        ? habits.find((h) => h.id === currentTarget.habitId) || null
        : null,
    [currentTarget, habits]
  );

  const adaptivePlan = useMemo(
    () => resolveAdaptivePlan(state.target, tasks, habits),
    [state.target, tasks, habits]
  );

  // Reload persisted state when switching between Pelajar & Tamu profiles
  useEffect(() => {
    if (prevProfileRef.current !== activeProfile) {
      prevProfileRef.current = activeProfile;
      stopPomodoroAlarmLoop();
      stopBackgroundAudioKeepAlive();
      completedEndTimeRef.current = null;
      setRingingPhase(null);
      setState(loadPersistedState(activeProfile, tasksRef.current, habitsRef.current));
    }
  }, [activeProfile]);

  // Persist Pomodoro state to localStorage
  useEffect(() => {
    try {
      localStorage.setItem(getStorageKey(activeProfile), JSON.stringify(state));
    } catch {
      // ignore storage errors
    }
  }, [state, activeProfile]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      stopPomodoroAlarmLoop();
      stopBackgroundAudioKeepAlive();
      if (typeof document !== 'undefined') {
        document.title = DEFAULT_DOCUMENT_TITLE;
      }
    };
  }, []);

  const dismissAlarm = useCallback(() => {
    stopPomodoroAlarmLoop();
    setRingingPhase(null);
    if (!stateRef.current.isRunning) {
      stopBackgroundAudioKeepAlive();
    }
  }, []);

  const handleMediaAction = useCallback(
    (action: 'play' | 'pause' | 'stop') => {
      const decision = resolveBackgroundMediaAction({
        isRunning: stateRef.current.isRunning,
        isRinging: ringingPhaseRef.current !== null,
        action,
      });
      if (decision === 'dismiss_alarm') {
        dismissAlarm();
      }
    },
    [dismissAlarm]
  );

  const ringingPhaseRef = useRef<PomodoroPhase | null>(ringingPhase);
  ringingPhaseRef.current = ringingPhase;

  const getTargetLabel = useCallback((target: PomodoroTarget): string => {
    if (target.kind === 'task') {
      const t = tasksRef.current.find((item) => item.id === target.taskId);
      if (t) return t.title;
    }
    if (target.kind === 'habit') {
      const h = habitsRef.current.find((item) => item.id === target.habitId);
      if (h) return h.name;
    }
    return 'Fokus Bebas';
  }, []);

  const completePhase = useCallback(
    (triggeredByDeadlineEndTime?: number | null) => {
      if (
        triggeredByDeadlineEndTime !== undefined &&
        triggeredByDeadlineEndTime !== null &&
        completedEndTimeRef.current === triggeredByDeadlineEndTime
      ) {
        return;
      }
      if (triggeredByDeadlineEndTime !== undefined && triggeredByDeadlineEndTime !== null) {
        completedEndTimeRef.current = triggeredByDeadlineEndTime;
      }

      const current = stateRef.current;
      const finishedPhase = current.phase;
      const targetLabel = getTargetLabel(current.target);

      if (!current.isMuted) {
        cancelScheduledPomodoroAlarm();
        setRingingPhase(finishedPhase);
        // Keep audio focus alive on Android until alarm ends or is dismissed
        startBackgroundAudioKeepAlive({
          title:
            finishedPhase === 'focus'
              ? '🔔 Waktu Fokus Selesai!'
              : '🔔 Waktu Istirahat Selesai!',
          subtitle: `${targetLabel} · Ketuk Jeda/Stop untuk matikan alarm`,
          onPlay: () => handleMediaAction('play'),
          onPause: () => handleMediaAction('pause'),
          onStop: () => handleMediaAction('stop'),
        });
        startPomodoroAlarmLoop(false, () => {
          setRingingPhase(null);
          if (!stateRef.current.isRunning) {
            stopBackgroundAudioKeepAlive();
          }
        });
      } else {
        cancelScheduledPomodoroAlarm();
        triggerHapticPulse(true);
        if (!current.autoTransition) {
          stopBackgroundAudioKeepAlive();
        }
      }

      const todayKey = getLocalDateKey();
      const nextPhase: PomodoroPhase = finishedPhase === 'focus' ? 'break' : 'focus';
      const nextSeconds =
        (nextPhase === 'focus' ? current.focusMinutes : current.breakMinutes) * 60;
      const nextAutoEnd = current.autoTransition ? Date.now() + nextSeconds * 1000 : null;

      setState((prev) => ({
        ...prev,
        phase: nextPhase,
        secondsLeft: nextSeconds,
        isRunning: prev.autoTransition,
        endTime: nextAutoEnd,
        completedSessions:
          finishedPhase === 'focus'
            ? (prev.completedDateKey === todayKey ? prev.completedSessions : 0) + 1
            : prev.completedDateKey === todayKey
            ? prev.completedSessions
            : 0,
        completedDateKey: todayKey,
      }));

      if (finishedPhase === 'focus') {
        callbacksRef.current.onCompleteFocusSession(current.target);
        void sendSystemNotification({
          title: 'Alarm Pomodoro: Waktu Fokus Selesai!',
          body: `${targetLabel} selesai. Waktunya jeda istirahat ${current.breakMinutes} menit.`,
          tag: 'belajarku-pomodoro-alarm',
          requireInteraction: true,
        });
      } else {
        callbacksRef.current.onNotify(
          'Jeda Istirahat Berakhir',
          'Alarm Pomodoro berbunyi — siap melanjutkan sesi fokus berikutnya.',
          'info'
        );
        void sendSystemNotification({
          title: 'Alarm Pomodoro: Istirahat Selesai!',
          body: `Jeda selesai untuk ${targetLabel}. Siap lanjut ke sesi fokus ${current.focusMinutes} menit.`,
          tag: 'belajarku-pomodoro-alarm',
          requireInteraction: true,
        });
      }
    },
    [handleMediaAction, getTargetLabel]
  );

  const toggleRun = useCallback(() => {
    unlockPomodoroAudio();
    dismissAlarm();

    const current = stateRef.current;
    if (!current.isRunning) {
      const baseSeconds =
        current.secondsLeft > 0
          ? current.secondsLeft
          : (current.phase === 'focus' ? current.focusMinutes : current.breakMinutes) * 60;
      const nextEndTime = Date.now() + baseSeconds * 1000;
      completedEndTimeRef.current = null;

      // Pre-schedule Web Audio alarm directly inside the user gesture
      schedulePomodoroAlarm(baseSeconds, current.isMuted, nextEndTime);

      // Start silent audio keep-alive synchronously on user gesture for background reliability.
      // Do NOT bind pause/stop to toggleRun/reset so another app stealing audio focus
      // (YouTube, TikTok, WhatsApp voice notes) never silently pauses the Pomodoro timer.
      const phaseTitle =
        current.phase === 'focus' ? 'Fokus Belajar' : 'Istirahat Sejenak';
      startBackgroundAudioKeepAlive({
        title: `${phaseTitle} · Selesai ${formatFinishClock(nextEndTime)}`,
        subtitle: `${getTargetLabel(current.target)} · BelajarKu`,
      });

      // Request notification permission on gesture if still default
      if (getNotificationPermissionState() === 'default') {
        void requestAppNotificationPermission().then((perm) => {
          setNotificationPermission(perm);
        });
      }

      setState((prev) => ({
        ...prev,
        isRunning: true,
        endTime: nextEndTime,
        secondsLeft: baseSeconds,
      }));
    } else {
      cancelScheduledPomodoroAlarm();
      stopBackgroundAudioKeepAlive();
      setState((prev) => ({
        ...prev,
        isRunning: false,
        endTime: null,
      }));
    }
  }, [dismissAlarm, getTargetLabel]);

  // Keep MediaSession & document.title synced while running
  useEffect(() => {
    if (typeof document === 'undefined') return;
    if (state.isRunning) {
      const phaseLabel = state.phase === 'focus' ? 'Fokus Belajar' : 'Istirahat';
      document.title = `⏱ ${formatTimerMMSS(state.secondsLeft)} — ${phaseLabel} | BelajarKu`;
    } else if (ringingPhase) {
      document.title = '🔔 Alarm Pomodoro Berbunyi! | BelajarKu';
    } else {
      document.title = DEFAULT_DOCUMENT_TITLE;
    }
  }, [state.isRunning, state.secondsLeft, state.phase, ringingPhase]);

  useEffect(() => {
    if (ringingPhase) {
      return;
    }
    if (!state.isRunning || state.endTime === null) {
      stopBackgroundAudioKeepAlive();
      return;
    }

    const totalSec = (state.phase === 'focus' ? state.focusMinutes : state.breakMinutes) * 60;
    const elapsedSec = Math.max(0, totalSec - stateRef.current.secondsLeft);
    const phaseTitle = state.phase === 'focus' ? 'Fokus Belajar' : 'Istirahat Sejenak';
    startBackgroundAudioKeepAlive({
      title: `${phaseTitle} · Selesai ${formatFinishClock(state.endTime)}`,
      subtitle: `${getTargetLabel(state.target)} · BelajarKu`,
      durationSeconds: totalSec,
      elapsedSeconds: elapsedSec,
    });
  }, [
    state.isRunning,
    state.endTime,
    state.phase,
    state.target,
    state.focusMinutes,
    state.breakMinutes,
    ringingPhase,
    getTargetLabel,
  ]);

  // Keep pre-scheduled Web Audio alarm synced with active countdown & mute toggle
  useEffect(() => {
    if (ringingPhase) return;
    if (!state.isRunning || state.endTime === null || state.isMuted) {
      cancelScheduledPomodoroAlarm();
      return;
    }
    const remainingSeconds = (state.endTime - Date.now()) / 1000;
    if (remainingSeconds <= 0) return;
    schedulePomodoroAlarm(remainingSeconds, false, state.endTime);
  }, [state.isRunning, state.endTime, state.isMuted, ringingPhase]);

  useEffect(() => {
    if (!state.isRunning || state.endTime === null || ringingPhase) return;
    const totalSec = (state.phase === 'focus' ? state.focusMinutes : state.breakMinutes) * 60;
    const elapsedSec = Math.max(0, totalSec - state.secondsLeft);
    updateBackgroundMediaPosition(totalSec, elapsedSec);
  }, [
    state.isRunning,
    state.endTime,
    state.phase,
    state.focusMinutes,
    state.breakMinutes,
    state.secondsLeft,
    ringingPhase,
  ]);

  // Optional Screen Wake Lock when user enables "Layar Tetap Aktif"
  useEffect(() => {
    if (!wakeLockSupported) return;
    let cancelled = false;

    const releaseWakeLock = async () => {
      if (wakeLockSentinelRef.current) {
        try {
          await wakeLockSentinelRef.current.release();
        } catch {
          // ignore release errors
        }
        wakeLockSentinelRef.current = null;
      }
    };

    const requestWakeLock = async () => {
      if (!keepScreenAwake || !state.isRunning || document.visibilityState !== 'visible') {
        await releaseWakeLock();
        return;
      }
      if (wakeLockSentinelRef.current) return;
      try {
        const nav = navigator as unknown as {
          wakeLock?: { request: (type: 'screen') => Promise<{ release: () => Promise<void> }> };
        };
        const sentinel = await nav.wakeLock?.request('screen');
        if (sentinel && !cancelled) {
          wakeLockSentinelRef.current = sentinel;
        } else if (sentinel) {
          await sentinel.release();
        }
      } catch {
        // OS denied wake lock (e.g. battery saver)
      }
    };

    void requestWakeLock();
    const onVisibility = () => {
      void requestWakeLock();
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', onVisibility);
      void releaseWakeLock();
    };
  }, [keepScreenAwake, state.isRunning, wakeLockSupported]);

  // Background countdown engine: Web Worker + exact setTimeout + interval + visibility/focus sync
  useEffect(() => {
    if (!state.isRunning || state.endTime === null) return;
    const targetEndTime = state.endTime;

    const checkAndSync = () => {
      const now = Date.now();
      const remaining = Math.max(0, Math.ceil((targetEndTime - now) / 1000));
      setState((prev) => {
        if (!prev.isRunning || prev.endTime !== targetEndTime) return prev;
        if (prev.secondsLeft === remaining) return prev;
        return { ...prev, secondsLeft: remaining };
      });
      if (now >= targetEndTime) {
        completePhase(targetEndTime);
      }
    };

    checkAndSync();

    // Exact deadline timeout
    const exactTimeoutId = window.setTimeout(
      checkAndSync,
      Math.max(0, targetEndTime - Date.now()) + 20
    );

    // Regular interval fallback
    const intervalId = window.setInterval(checkAndSync, 500);

    // Unthrottled Web Worker ticker for background tabs
    let worker: Worker | null = null;
    let workerUrl: string | null = null;
    try {
      const blob = new Blob(
        [
          `const id = setInterval(() => { postMessage(Date.now()); }, 500);
           self.onmessage = (e) => { if (e.data === 'stop') clearInterval(id); };`,
        ],
        { type: 'application/javascript' }
      );
      workerUrl = URL.createObjectURL(blob);
      worker = new Worker(workerUrl);
      worker.onmessage = () => {
        checkAndSync();
      };
    } catch {
      worker = null;
    }

    const onWake = () => {
      if (typeof document === 'undefined' || document.visibilityState === 'visible') {
        setNotificationPermission(getNotificationPermissionState());
        resumeBackgroundAudioKeepAliveIfNeeded();
        checkAndSync();
      }
    };

    document.addEventListener('visibilitychange', onWake);
    window.addEventListener('focus', onWake);
    window.addEventListener('pageshow', onWake);

    return () => {
      window.clearTimeout(exactTimeoutId);
      window.clearInterval(intervalId);
      document.removeEventListener('visibilitychange', onWake);
      window.removeEventListener('focus', onWake);
      window.removeEventListener('pageshow', onWake);
      if (worker) {
        try {
          worker.postMessage('stop');
          worker.terminate();
        } catch {
          // ignore
        }
      }
      if (workerUrl) {
        URL.revokeObjectURL(workerUrl);
      }
    };
  }, [state.isRunning, state.endTime, completePhase]);

  const changeTarget = useCallback(
    (nextTarget: PomodoroTarget) => {
      const plan = resolveAdaptivePlan(nextTarget, tasksRef.current, habitsRef.current);
      const selectedHabitItem =
        nextTarget.kind === 'habit'
          ? habitsRef.current.find((h) => h.id === nextTarget.habitId) || null
          : null;
      const nextFocus =
        nextTarget.kind === 'habit' && selectedHabitItem?.targetMinutes
          ? selectedHabitItem.targetMinutes
          : plan.focusMinutes;
      const nextBreak = plan.breakMinutes;

      dismissAlarm();
      stopBackgroundAudioKeepAlive();
      completedEndTimeRef.current = null;

      setState((prev) => ({
        ...prev,
        target: nextTarget,
        phase: 'focus',
        isRunning: false,
        endTime: null,
        focusMinutes: nextFocus,
        breakMinutes: nextBreak,
        secondsLeft: nextFocus * 60,
      }));
    },
    [dismissAlarm]
  );

  const switchPhase = useCallback(
    (nextPhase: PomodoroPhase) => {
      dismissAlarm();
      stopBackgroundAudioKeepAlive();
      completedEndTimeRef.current = null;

      setState((prev) => ({
        ...prev,
        phase: nextPhase,
        isRunning: false,
        endTime: null,
        secondsLeft: (nextPhase === 'focus' ? prev.focusMinutes : prev.breakMinutes) * 60,
      }));
    },
    [dismissAlarm]
  );

  const resetTimer = useCallback(() => {
    dismissAlarm();
    stopBackgroundAudioKeepAlive();
    completedEndTimeRef.current = null;

    setState((prev) => ({
      ...prev,
      isRunning: false,
      endTime: null,
      secondsLeft: (prev.phase === 'focus' ? prev.focusMinutes : prev.breakMinutes) * 60,
    }));
  }, [dismissAlarm]);

  const applyManualDurations = useCallback(
    (nextFocus: number, nextBreak: number) => {
      const safeF = Math.max(1, Math.min(120, nextFocus));
      const safeB = Math.max(1, Math.min(45, nextBreak));
      dismissAlarm();
      stopBackgroundAudioKeepAlive();
      completedEndTimeRef.current = null;

      setState((prev) => ({
        ...prev,
        focusMinutes: safeF,
        breakMinutes: safeB,
        isRunning: false,
        endTime: null,
        secondsLeft: (prev.phase === 'focus' ? safeF : safeB) * 60,
      }));
    },
    [dismissAlarm]
  );

  const setAutoTransition = useCallback((enabled: boolean) => {
    setState((prev) => ({ ...prev, autoTransition: enabled }));
  }, []);

  const toggleMuted = useCallback(() => {
    unlockPomodoroAudio();
    setState((prev) => {
      const nextMuted = !prev.isMuted;
      if (nextMuted) {
        dismissAlarm();
      }
      return { ...prev, isMuted: nextMuted };
    });
  }, [dismissAlarm]);

  const testAlarm = useCallback(async () => {
    unlockPomodoroAudio();
    if (stateRef.current.isMuted) {
      setState((prev) => ({ ...prev, isMuted: false }));
    }
    playPomodoroChime(false);
    triggerHapticPulse(false);

    let perm = getNotificationPermissionState();
    if (perm === 'default') {
      perm = await requestAppNotificationPermission();
      setNotificationPermission(perm);
    }

    if (perm === 'granted') {
      await sendSystemNotification({
        title: 'Tes Alarm Pomodoro BelajarKu',
        body: 'Bunyi lonceng dan notifikasi latar belakang aktif dan siap berdering saat waktu habis.',
        tag: 'belajarku-pomodoro-test',
      });
    }

    callbacksRef.current.onNotify(
      'Tes Alarm Pomodoro',
      perm === 'granted'
        ? 'Bunyi lonceng dan notifikasi latar belakang aktif — siap berdering saat waktu habis.'
        : 'Bunyi lonceng Pomodoro aktif. Izinkan notifikasi browser agar alarm tetap muncul saat aplikasi diminimalkan.',
      'info'
    );
  }, []);

  const requestBackgroundNotifications = useCallback(async () => {
    const currentPerm = getNotificationPermissionState();
    if (currentPerm === 'unsupported') {
      callbacksRef.current.onNotify(
        'Notifikasi Tidak Didukung',
        'Browser ini tidak mendukung notifikasi sistem; alarm suara tetap berbunyi selama tab terbuka.',
        'warning'
      );
      return;
    }
    if (currentPerm === 'denied') {
      callbacksRef.current.onNotify(
        'Izin Notifikasi Diblokir',
        'Aktifkan izin Notifikasi untuk BelajarKu di setelan situs browser agar alarm muncul di layar kunci.',
        'warning'
      );
      return;
    }
    const perm = await requestAppNotificationPermission();
    setNotificationPermission(perm);
    if (perm === 'granted') {
      await sendSystemNotification({
        title: 'Notifikasi Pomodoro Aktif',
        body: 'BelajarKu siap mengirim alarm saat sesi fokus atau istirahat berakhir.',
        tag: 'belajarku-pomodoro-enabled',
      });
      callbacksRef.current.onNotify(
        'Notifikasi Latar Belakang Aktif',
        'Alarm Pomodoro kini dapat muncul di layar utama & kunci meski Anda membuka aplikasi lain.',
        'success'
      );
    }
  }, []);

  const finishPhaseNow = useCallback(() => {
    unlockPomodoroAudio();
    completePhase();
  }, [completePhase]);

  return {
    target: state.target,
    selectedTask,
    selectedHabit,
    adaptivePlan,
    focusMinutes: state.focusMinutes,
    breakMinutes: state.breakMinutes,
    phase: state.phase,
    secondsLeft: state.secondsLeft,
    isRunning: state.isRunning,
    endTime: state.endTime,
    autoTransition: state.autoTransition,
    isMuted: state.isMuted,
    completedSessions: state.completedSessions,
    ringingPhase,
    notificationPermission,
    wakeLockSupported,
    keepScreenAwake,
    setKeepScreenAwake,
    changeTarget,
    switchPhase,
    toggleRun,
    resetTimer,
    finishPhaseNow,
    applyManualDurations,
    setAutoTransition,
    toggleMuted,
    testAlarm,
    dismissAlarm,
    requestBackgroundNotifications,
  };
}
