// Web Audio API Pomodoro alarm synthesizer, Vibration API helper,
// and silent HTMLAudio + MediaSession keep-alive for background mobile/desktop timers.

import { buildAlarmSchedulePlan } from './pomodoroBackground';

let sharedAudioCtx: AudioContext | null = null;
let activeAlarmIntervalId: number | null = null;
let activeAlarmAutoStopId: number | null = null;
let silentKeepAliveAudio: HTMLAudioElement | null = null;
let alarmBellAudio: HTMLAudioElement | null = null;
let cachedSilentWavUrl: string | null = null;
let cachedAlarmWavUrl: string | null = null;
let cachedAlarmLoopWavUrl: string | null = null;
let isAlarmActive = false;
let keepAliveActive = false;
let scheduledAlarmKey: string | number | null = null;
let scheduledOscillators: OscillatorNode[] = [];
let scheduledGainNodes: GainNode[] = [];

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
 * Creates a tiny valid 0.5-second silent 16-bit mono PCM WAV data URI (8 kHz)
 * used strictly while a Pomodoro countdown is active so mobile/desktop browsers
 * keep the timer & WebAudio context awake in background tabs or lock screen.
 */
function getSilentWavDataUrl(): string {
  if (cachedSilentWavUrl) return cachedSilentWavUrl;

  const sampleRate = 8000;
  const numSamples = 4000; // 0.5 seconds
  const dataByteLength = numSamples * 2; // 16-bit PCM
  const buffer = new ArrayBuffer(44 + dataByteLength);
  const view = new DataView(buffer);

  const writeAscii = (offset: number, text: string) => {
    for (let i = 0; i < text.length; i++) {
      view.setUint8(offset + i, text.charCodeAt(i));
    }
  };

  writeAscii(0, 'RIFF');
  view.setUint32(4, 36 + dataByteLength, true);
  writeAscii(8, 'WAVE');
  writeAscii(12, 'fmt ');
  view.setUint32(16, 16, true); // PCM chunk size
  view.setUint16(20, 1, true); // PCM format
  view.setUint16(22, 1, true); // Mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true); // Byte rate
  view.setUint16(32, 2, true); // Block align
  view.setUint16(34, 16, true); // Bits per sample
  writeAscii(36, 'data');
  view.setUint32(40, dataByteLength, true);
  // PCM samples default to 0 (true silence)

  const bytes = new Uint8Array(buffer);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  cachedSilentWavUrl = `data:audio/wav;base64,${btoa(binary)}`;
  return cachedSilentWavUrl;
}

/**
 * Synthesizes a warm four-note bell chime (C5 -> E5 -> G5 -> C6) into a standalone
 * 16-bit mono PCM WAV data URI so it can play via an unlocked HTML <audio> element,
 * which is much more reliable than Web Audio oscillators in background mobile tabs.
 */
function getAlarmBellWavDataUrl(withLoopGap = false): string {
  if (!withLoopGap && cachedAlarmWavUrl) return cachedAlarmWavUrl;
  if (withLoopGap && cachedAlarmLoopWavUrl) return cachedAlarmLoopWavUrl;

  const sampleRate = 16000;
  const totalSeconds = withLoopGap ? 2.2 : 1.25;
  const numSamples = Math.floor(sampleRate * totalSeconds);
  const dataByteLength = numSamples * 2;
  const buffer = new ArrayBuffer(44 + dataByteLength);
  const view = new DataView(buffer);

  const writeAscii = (offset: number, text: string) => {
    for (let i = 0; i < text.length; i++) {
      view.setUint8(offset + i, text.charCodeAt(i));
    }
  };

  writeAscii(0, 'RIFF');
  view.setUint32(4, 36 + dataByteLength, true);
  writeAscii(8, 'WAVE');
  writeAscii(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeAscii(36, 'data');
  view.setUint32(40, dataByteLength, true);

  const notes = [
    { freq: 523.25, start: 0, duration: 0.34 },
    { freq: 659.25, start: 0.14, duration: 0.34 },
    { freq: 783.99, start: 0.28, duration: 0.38 },
    { freq: 1046.5, start: 0.44, duration: 0.72 },
  ];

  for (let i = 0; i < numSamples; i++) {
    const t = i / sampleRate;
    let sample = 0;
    for (const note of notes) {
      const localT = t - note.start;
      if (localT >= 0 && localT <= note.duration) {
        const attack = Math.min(1, localT / 0.02);
        const decay = Math.exp(-localT * 4.5);
        const wave =
          Math.sin(2 * Math.PI * note.freq * localT) +
          0.25 * Math.sin(4 * Math.PI * note.freq * localT);
        sample += wave * 0.24 * attack * decay;
      }
    }
    const clamped = Math.max(-1, Math.min(1, sample));
    view.setInt16(44 + i * 2, Math.round(clamped * 32767), true);
  }

  const bytes = new Uint8Array(buffer);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  const url = `data:audio/wav;base64,${btoa(binary)}`;
  if (withLoopGap) {
    cachedAlarmLoopWavUrl = url;
  } else {
    cachedAlarmWavUrl = url;
  }
  return url;
}

function getOrCreateAlarmAudio(forLoop = false): HTMLAudioElement | null {
  if (typeof window === 'undefined') return null;
  const desiredSrc = getAlarmBellWavDataUrl(forLoop);
  if (!alarmBellAudio) {
    alarmBellAudio = new Audio(desiredSrc);
    alarmBellAudio.preload = 'auto';
    alarmBellAudio.setAttribute('playsinline', 'true');
  } else if (alarmBellAudio.src !== desiredSrc) {
    alarmBellAudio.src = desiredSrc;
  }
  alarmBellAudio.loop = forLoop;
  return alarmBellAudio;
}

export interface BackgroundMediaOptions {
  title: string;
  subtitle?: string;
  durationSeconds?: number;
  elapsedSeconds?: number;
  onPlay?: () => void;
  onPause?: () => void;
  onStop?: () => void;
}

export function startBackgroundAudioKeepAlive(options: BackgroundMediaOptions): void {
  if (typeof window === 'undefined') return;
  try {
    keepAliveActive = true;
    if (!silentKeepAliveAudio) {
      silentKeepAliveAudio = new Audio(getSilentWavDataUrl());
      silentKeepAliveAudio.loop = true;
      silentKeepAliveAudio.volume = 0.01;
      silentKeepAliveAudio.setAttribute('playsinline', 'true');
    }

    const playPromise = silentKeepAliveAudio.play();
    if (playPromise && typeof playPromise.catch === 'function') {
      playPromise.catch(() => {
        // Ignore autoplay restrictions before user interaction
      });
    }

    if ('mediaSession' in navigator) {
      if (typeof MediaMetadata !== 'undefined') {
        navigator.mediaSession.metadata = new MediaMetadata({
          title: options.title,
          artist: options.subtitle || 'BelajarKu · Timer Berjalan di Latar Belakang',
          album: 'Pomodoro BelajarKu',
          artwork: [
            { src: '/pwa-192x192.png', sizes: '192x192', type: 'image/png' },
            { src: '/pwa-512x512.png', sizes: '512x512', type: 'image/png' },
          ],
        });
      }
      navigator.mediaSession.playbackState = 'playing';
      navigator.mediaSession.setActionHandler(
        'play',
        options.onPlay ? () => options.onPlay?.() : null
      );
      navigator.mediaSession.setActionHandler(
        'pause',
        options.onPause ? () => options.onPause?.() : null
      );
      try {
        navigator.mediaSession.setActionHandler(
          'stop',
          options.onStop ? () => options.onStop?.() : null
        );
      } catch {
        // 'stop' action may not be supported on older browsers
      }
      if (
        typeof navigator.mediaSession.setPositionState === 'function' &&
        typeof options.durationSeconds === 'number' &&
        options.durationSeconds > 0
      ) {
        const safePos = Math.max(
          0,
          Math.min(options.durationSeconds, options.elapsedSeconds ?? 0)
        );
        try {
          navigator.mediaSession.setPositionState({
            duration: options.durationSeconds,
            playbackRate: 1,
            position: safePos,
          });
        } catch {
          // ignore unsupported position states
        }
      }
    }
  } catch {
    // MediaSession or Audio playback unavailable
  }
}

export function updateBackgroundMediaPosition(
  durationSeconds: number,
  elapsedSeconds: number
): void {
  if (typeof window === 'undefined' || !('mediaSession' in navigator)) return;
  if (typeof navigator.mediaSession.setPositionState !== 'function') return;
  if (!Number.isFinite(durationSeconds) || durationSeconds <= 0) return;
  try {
    navigator.mediaSession.setPositionState({
      duration: durationSeconds,
      playbackRate: 1,
      position: Math.max(0, Math.min(durationSeconds, elapsedSeconds)),
    });
  } catch {
    // ignore unsupported position states
  }
}

export function resumeBackgroundAudioKeepAliveIfNeeded(): void {
  if (typeof window === 'undefined' || !keepAliveActive) return;
  try {
    if (silentKeepAliveAudio && silentKeepAliveAudio.paused) {
      const p = silentKeepAliveAudio.play();
      if (p && typeof p.catch === 'function') {
        p.catch(() => {});
      }
    }
    if (sharedAudioCtx && sharedAudioCtx.state === 'suspended') {
      sharedAudioCtx.resume().catch(() => {});
    }
    if ('mediaSession' in navigator) {
      navigator.mediaSession.playbackState = 'playing';
    }
  } catch {
    // ignore
  }
}

export function stopBackgroundAudioKeepAlive(): void {
  keepAliveActive = false;
  if (typeof window === 'undefined') return;
  try {
    if (silentKeepAliveAudio) {
      silentKeepAliveAudio.pause();
      silentKeepAliveAudio.currentTime = 0;
    }
    if ('mediaSession' in navigator) {
      navigator.mediaSession.playbackState = 'none';
      navigator.mediaSession.setActionHandler('play', null);
      navigator.mediaSession.setActionHandler('pause', null);
      try {
        navigator.mediaSession.setActionHandler('stop', null);
      } catch {
        // ignore
      }
    }
  } catch {
    // ignore
  }
}

/**
 * Unlock Web Audio API on user gesture (e.g. tapping "Mulai Timer" or "Tes Alarm")
 * so the alarm chime still rings reliably when a 25-minute timer ends in the background.
 */
export function unlockPomodoroAudio(): void {
  try {
    const ctx = getAudioContext();
    if (ctx) {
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
    }

    // Prime the dedicated HTML <audio> alarm bell element (loop WAV) on user gesture
    const bell = getOrCreateAlarmAudio(true);
    if (bell && bell.paused) {
      const prevMuted = bell.muted;
      bell.muted = true;
      const p = bell.play();
      if (p && typeof p.then === 'function') {
        p.then(() => {
          if (!isAlarmActive) {
            bell.pause();
            bell.currentTime = 0;
            bell.muted = prevMuted;
          }
        }).catch(() => {
          bell.muted = prevMuted;
        });
      } else {
        bell.muted = prevMuted;
      }
    }
  } catch {
    // ignore
  }
}

function playWebAudioChimeFallback(): void {
  try {
    const ctx = getAudioContext();
    if (!ctx) return;
    const playNotes = () => {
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
    };

    if (ctx.state === 'suspended') {
      ctx
        .resume()
        .then(playNotes)
        .catch(() => {});
      return;
    }
    playNotes();
  } catch {
    // Ignore audio context errors when browser blocks autoplay before gesture
  }
}

export function playPomodoroChime(muted: boolean): void {
  if (muted) return;
  isAlarmActive = true;
  try {
    const bell = getOrCreateAlarmAudio();
    if (bell) {
      bell.muted = false;
      bell.volume = 0.9;
      bell.currentTime = 0;
      const p = bell.play();
      if (p && typeof p.catch === 'function') {
        p.catch(() => {
          playWebAudioChimeFallback();
        });
      }
      return;
    }
  } catch {
    // Fall back to Web Audio API below
  }
  playWebAudioChimeFallback();
}

function scheduleChecklistNotes(ctx: AudioContext): void {
  const now = ctx.currentTime;
  const tones = [
    // Note 1: crisp short D6 (1174.66 Hz)
    { freq: 1174.66, start: 0, peakGain: 0.18, duration: 0.11 },
    // Note 2: bright D7 octave chime (2349.32 Hz) + subtle warm D6 body
    { freq: 2349.32, start: 0.11, peakGain: 0.24, duration: 0.38 },
    { freq: 1174.66, start: 0.11, peakGain: 0.06, duration: 0.24 },
  ];

  for (const tone of tones) {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(tone.freq, now + tone.start);

    gain.gain.setValueAtTime(0.0001, now + tone.start);
    gain.gain.exponentialRampToValueAtTime(tone.peakGain, now + tone.start + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + tone.start + tone.duration);

    osc.connect(gain);
    gain.connect(ctx.destination);

    osc.start(now + tone.start);
    osc.stop(now + tone.start + tone.duration + 0.02);
  }
}

export function playChecklistCompleteChime(enabled: boolean = true): void {
  if (!enabled) return;
  try {
    const ctx = getAudioContext();
    if (!ctx) return;
    if (ctx.state === 'suspended') {
      ctx
        .resume()
        .then(() => scheduleChecklistNotes(ctx))
        .catch(() => {});
      return;
    }
    scheduleChecklistNotes(ctx);
  } catch {
    // Ignore audio context errors when browser blocks audio playback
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

export function cancelScheduledPomodoroAlarm(): void {
  scheduledAlarmKey = null;
  for (const osc of scheduledOscillators) {
    try {
      osc.stop();
    } catch {
      // Oscillator may have already ended or never started
    }
    try {
      osc.disconnect();
    } catch {
      // ignore
    }
  }
  scheduledOscillators = [];

  for (const gain of scheduledGainNodes) {
    try {
      gain.disconnect();
    } catch {
      // ignore
    }
  }
  scheduledGainNodes = [];
}

/**
 * Pre-schedules the Pomodoro bell chime directly on the Web Audio rendering thread
 * anchored to AudioContext.currentTime. Unlike JS setTimeout/setInterval, pre-scheduled
 * audio nodes can fire on time even while the browser throttles background JS.
 */
export function schedulePomodoroAlarm(
  delaySeconds: number,
  muted: boolean,
  scheduleKey?: string | number
): void {
  if (typeof window === 'undefined') return;
  if (
    !muted &&
    scheduleKey !== undefined &&
    scheduledAlarmKey === scheduleKey &&
    scheduledOscillators.length > 0
  ) {
    return;
  }

  cancelScheduledPomodoroAlarm();
  const plan = buildAlarmSchedulePlan(delaySeconds, muted);
  if (!plan.shouldSchedule) return;

  try {
    const ctx = getAudioContext();
    if (!ctx) return;
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }

    const baseTime = ctx.currentTime;
    const chimeNotes = [
      { freq: 523.25, start: 0, duration: 0.32 },
      { freq: 659.25, start: 0.14, duration: 0.32 },
      { freq: 783.99, start: 0.28, duration: 0.36 },
      { freq: 1046.5, start: 0.44, duration: 0.65 },
    ];

    const newOscs: OscillatorNode[] = [];
    const newGains: GainNode[] = [];

    for (const offset of plan.chimeStartOffsetsSeconds) {
      const chimeStart = baseTime + offset;
      for (const note of chimeNotes) {
        const startAt = chimeStart + note.start;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(note.freq, startAt);

        gain.gain.setValueAtTime(0.0001, startAt);
        gain.gain.exponentialRampToValueAtTime(0.34, startAt + 0.025);
        gain.gain.exponentialRampToValueAtTime(0.0001, startAt + note.duration);

        osc.connect(gain);
        gain.connect(ctx.destination);

        osc.start(startAt);
        osc.stop(startAt + note.duration + 0.03);

        newOscs.push(osc);
        newGains.push(gain);
      }
    }

    scheduledOscillators = newOscs;
    scheduledGainNodes = newGains;
    scheduledAlarmKey = scheduleKey ?? null;
  } catch {
    cancelScheduledPomodoroAlarm();
  }
}

export function stopPomodoroAlarmLoop(): void {
  isAlarmActive = false;
  cancelScheduledPomodoroAlarm();
  if (typeof window === 'undefined') return;
  if (activeAlarmIntervalId !== null) {
    window.clearInterval(activeAlarmIntervalId);
    activeAlarmIntervalId = null;
  }
  if (activeAlarmAutoStopId !== null) {
    window.clearTimeout(activeAlarmAutoStopId);
    activeAlarmAutoStopId = null;
  }
  try {
    if (alarmBellAudio) {
      alarmBellAudio.loop = false;
      alarmBellAudio.pause();
      alarmBellAudio.currentTime = 0;
    }
  } catch {
    // ignore
  }
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(0);
    }
  } catch {
    // ignore
  }
}

/**
 * Plays the Pomodoro alarm continuously using a natively looped HTML <audio> WAV
 * (with a quiet gap between chimes) so Android Chrome / PWA keeps ringing smoothly
 * even when background JS intervals are throttled. Falls back to Web Audio if blocked.
 */
export function startPomodoroAlarmLoop(muted: boolean, onAutoStop?: () => void): void {
  stopPomodoroAlarmLoop();
  if (muted || typeof window === 'undefined') return;

  isAlarmActive = true;
  triggerHapticPulse(false);

  const maxDurationMs = 26_500;
  let startedNativeLoop = false;

  try {
    const bell = getOrCreateAlarmAudio(true);
    if (bell) {
      bell.muted = false;
      bell.volume = 0.95;
      bell.loop = true;
      bell.currentTime = 0;
      const playPromise = bell.play();
      startedNativeLoop = true;
      if (playPromise && typeof playPromise.catch === 'function') {
        playPromise.catch(() => {
          if (!isAlarmActive) return;
          // Fallback to Web Audio repeating chime if HTML audio play fails
          playWebAudioChimeFallback();
          if (activeAlarmIntervalId === null) {
            activeAlarmIntervalId = window.setInterval(() => {
              if (!isAlarmActive) return;
              playWebAudioChimeFallback();
              triggerHapticPulse(false);
            }, 2200);
          }
        });
      }
    }
  } catch {
    startedNativeLoop = false;
  }

  if (!startedNativeLoop) {
    playWebAudioChimeFallback();
    activeAlarmIntervalId = window.setInterval(() => {
      if (!isAlarmActive) return;
      playWebAudioChimeFallback();
      triggerHapticPulse(false);
    }, 2200);
  } else {
    // Best-effort periodic haptic vibration alongside native audio loop
    activeAlarmIntervalId = window.setInterval(() => {
      if (!isAlarmActive) return;
      triggerHapticPulse(false);
    }, 2200);
  }

  activeAlarmAutoStopId = window.setTimeout(() => {
    stopPomodoroAlarmLoop();
    onAutoStop?.();
  }, maxDurationMs);
}
