// Web Audio API Pomodoro alarm synthesizer, Vibration API helper,
// and silent HTMLAudio + MediaSession keep-alive for background mobile/desktop timers.

let sharedAudioCtx: AudioContext | null = null;
let activeAlarmIntervalId: number | null = null;
let silentKeepAliveAudio: HTMLAudioElement | null = null;
let alarmBellAudio: HTMLAudioElement | null = null;
let cachedSilentWavUrl: string | null = null;
let cachedAlarmWavUrl: string | null = null;
let isAlarmActive = false;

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
function getAlarmBellWavDataUrl(): string {
  if (cachedAlarmWavUrl) return cachedAlarmWavUrl;

  const sampleRate = 16000;
  const totalSeconds = 1.25;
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
        const wave = Math.sin(2 * Math.PI * note.freq * localT) +
          0.25 * Math.sin(4 * Math.PI * note.freq * localT);
        sample += wave * 0.22 * attack * decay;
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
  cachedAlarmWavUrl = `data:audio/wav;base64,${btoa(binary)}`;
  return cachedAlarmWavUrl;
}

function getOrCreateAlarmAudio(): HTMLAudioElement | null {
  if (typeof window === 'undefined') return null;
  if (!alarmBellAudio) {
    alarmBellAudio = new Audio(getAlarmBellWavDataUrl());
    alarmBellAudio.preload = 'auto';
    alarmBellAudio.setAttribute('playsinline', 'true');
  }
  return alarmBellAudio;
}

export interface BackgroundMediaOptions {
  title: string;
  subtitle?: string;
  onPlay?: () => void;
  onPause?: () => void;
}

export function startBackgroundAudioKeepAlive(options: BackgroundMediaOptions): void {
  if (typeof window === 'undefined') return;
  try {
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
      navigator.mediaSession.setActionHandler('play', () => {
        options.onPlay?.();
      });
      navigator.mediaSession.setActionHandler('pause', () => {
        options.onPause?.();
      });
    }
  } catch {
    // MediaSession or Audio playback unavailable
  }
}

export function stopBackgroundAudioKeepAlive(): void {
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

    // Prime the dedicated HTML <audio> alarm bell element on user gesture
    const bell = getOrCreateAlarmAudio();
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

export function stopPomodoroAlarmLoop(): void {
  isAlarmActive = false;
  if (typeof window === 'undefined') return;
  if (activeAlarmIntervalId !== null) {
    window.clearInterval(activeAlarmIntervalId);
    activeAlarmIntervalId = null;
  }
  try {
    if (alarmBellAudio) {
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
