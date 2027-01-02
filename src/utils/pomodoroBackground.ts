export type PomodoroMediaAction = 'play' | 'pause' | 'stop';

export type PomodoroMediaActionDecision = 'dismiss_alarm' | 'ignore_focus_loss';

export interface AlarmSchedulePlan {
  shouldSchedule: boolean;
  delaySeconds: number;
  chimeStartOffsetsSeconds: number[];
  stopAfterSeconds: number;
}

const DEFAULT_CHIME_REPEAT_COUNT = 8;
const DEFAULT_CHIME_INTERVAL_SECONDS = 2.2;
const DEFAULT_CHIME_TAIL_SECONDS = 1.15;
const MAX_SCHEDULE_DELAY_SECONDS = 4 * 60 * 60; // 4 hours safety cap

/**
 * Decides how OS MediaSession actions (headset buttons, lock screen, or Android
 * audio-focus loss from another app like YouTube/WhatsApp) should be handled.
 *
 * While counting down, 'pause'/'stop' events MUST NOT pause or reset the timer
 * because Android automatically dispatches audio-focus pauses when another app
 * plays sound. Users pause/reset explicitly inside BelajarKu.
 */
export function resolveBackgroundMediaAction(params: {
  isRunning: boolean;
  isRinging: boolean;
  action: PomodoroMediaAction;
}): PomodoroMediaActionDecision {
  if (params.isRinging) {
    return 'dismiss_alarm';
  }
  return 'ignore_focus_loss';
}

/**
 * Builds deterministic relative start offsets for pre-scheduled Web Audio
 * alarm chimes anchored directly to AudioContext.currentTime.
 */
export function buildAlarmSchedulePlan(
  delaySeconds: number,
  muted: boolean,
  options?: {
    repeatCount?: number;
    intervalSeconds?: number;
    tailSeconds?: number;
  }
): AlarmSchedulePlan {
  if (muted || !Number.isFinite(delaySeconds) || delaySeconds <= 0) {
    return {
      shouldSchedule: false,
      delaySeconds: 0,
      chimeStartOffsetsSeconds: [],
      stopAfterSeconds: 0,
    };
  }

  if (delaySeconds > MAX_SCHEDULE_DELAY_SECONDS) {
    return {
      shouldSchedule: false,
      delaySeconds: 0,
      chimeStartOffsetsSeconds: [],
      stopAfterSeconds: 0,
    };
  }

  const repeatCount = Math.max(1, Math.min(12, Math.round(options?.repeatCount ?? DEFAULT_CHIME_REPEAT_COUNT)));
  const intervalSeconds = Math.max(0.5, options?.intervalSeconds ?? DEFAULT_CHIME_INTERVAL_SECONDS);
  const tailSeconds = Math.max(0.5, options?.tailSeconds ?? DEFAULT_CHIME_TAIL_SECONDS);

  const safeDelay = Math.max(0.05, delaySeconds);
  const chimeStartOffsetsSeconds: number[] = [];
  for (let i = 0; i < repeatCount; i++) {
    chimeStartOffsetsSeconds.push(Number((safeDelay + i * intervalSeconds).toFixed(3)));
  }

  const lastStart = chimeStartOffsetsSeconds[chimeStartOffsetsSeconds.length - 1];
  return {
    shouldSchedule: true,
    delaySeconds: safeDelay,
    chimeStartOffsetsSeconds,
    stopAfterSeconds: Number((lastStart + tailSeconds).toFixed(3)),
  };
}

export type PomodoroResumeStatus = 'running' | 'completed_recently' | 'stale_reset';

/**
 * Classifies a persisted running timer when the user reopens BelajarKu.
 */
export function classifyPomodoroResume(
  endTimeMs: number,
  nowMs: number,
  recentGraceMs: number = 30 * 60_000
): { status: PomodoroResumeStatus; secondsLeft: number } {
  const diffMs = endTimeMs - nowMs;
  if (diffMs > 0) {
    return { status: 'running', secondsLeft: Math.ceil(diffMs / 1000) };
  }
  if (Math.abs(diffMs) <= recentGraceMs) {
    return { status: 'completed_recently', secondsLeft: 0 };
  }
  return { status: 'stale_reset', secondsLeft: 0 };
}
