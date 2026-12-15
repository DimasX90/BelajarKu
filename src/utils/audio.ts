// Web Audio API Pomodoro alarm synthesizer + Vibration API helper

let sharedAudioCtx: AudioContext | null = null;
let activeAlarmIntervalId: number | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return null;
  if (!sharedAudioCtx) {
    sharedAudioCtx = new AudioCtx();
  }
  if (sharedAudioCtx.state === 'suspended') {
    sharedAudioCtx.resume().catch(() => {});
  }
  return sharedAudioCtx;
}

/**
 * Unlock Web Audio API on user gesture (e.g. tapping "Mulai Timer" or "Tes Alarm")
 * so the alarm chime still rings reliably when a 25-minute timer ends in the background.
 */
export function unlockPomodoroAudio(): void {
  try {
    const ctx = getAudioContext();
    if (!ctx) return;
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, ctx.currentTime);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(ctx.currentTime);
    osc.stop(ctx.currentTime + 0.01);
  } catch {
    // ignore
  }
}

export function playPomodoroChime(muted: boolean): void {
  if (muted) return;
  try {
    const ctx = getAudioContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    // Clear, warm four-note Pomodoro alarm bell (C5 -> E5 -> G5 -> C6)
    const notes = [
      { freq: 523.25, start: 0, duration: 0.32 },
      { freq: 659.25, start: 0.14, duration: 0.32 },
      { freq: 783.99, start: 0.28, duration: 0.36 },
      { freq: 1046.5, start: 0.44, duration: 0.65 },
    ];

    for (const note of notes) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(note.freq, now + note.start);

      gain.gain.setValueAtTime(0.001, now + note.start);
      gain.gain.exponentialRampToValueAtTime(0.32, now + note.start + 0.025);
      gain.gain.exponentialRampToValueAtTime(0.001, now + note.start + note.duration);

      osc.connect(gain);
      gain.connect(ctx.destination);

      osc.start(now + note.start);
      osc.stop(now + note.start + note.duration + 0.03);
    }
  } catch {
    // Ignore audio context errors when browser blocks autoplay before gesture
  }
}

export function triggerHapticPulse(muted: boolean): void {
  if (muted) return;
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate([200, 100, 200, 100, 250]);
    }
  } catch {
    // Vibration API not supported
  }
}

export function stopPomodoroAlarmLoop(): void {
  if (typeof window === 'undefined') return;
  if (activeAlarmIntervalId !== null) {
    window.clearInterval(activeAlarmIntervalId);
    activeAlarmIntervalId = null;
  }
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(0);
    }
  } catch {
    // ignore
  }
}

export function startPomodoroAlarmLoop(muted: boolean, onAutoStop?: () => void): void {
  stopPomodoroAlarmLoop();
  if (muted || typeof window === 'undefined') return;

  playPomodoroChime(false);
  triggerHapticPulse(false);

  let rings = 1;
  const maxRings = 12; // ~26 seconds total if user doesn't dismiss manually
  activeAlarmIntervalId = window.setInterval(() => {
    rings += 1;
    if (rings > maxRings) {
      stopPomodoroAlarmLoop();
      onAutoStop?.();
      return;
    }
    playPomodoroChime(false);
    triggerHapticPulse(false);
  }, 2200);
}
