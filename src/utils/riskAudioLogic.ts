export interface RiskAudioAnalysis {
  transcript: string;
  severity: number; // 1–10 (S)
  occurrence: number; // 1–10 (O)
  detection: number; // 1–10 (D)
  severityReason: string;
  occurrenceReason: string;
  detectionReason: string;
  summary: string;
  failureReasons: string;
  successReasons: string;
  recommendation: string;
}

const AUDIO_EXT_TO_MIME: Record<string, string> = {
  '.mp3': 'audio/mp3',
  '.mpeg': 'audio/mp3',
  '.wav': 'audio/wav',
  '.m4a': 'audio/mp4',
  '.mp4': 'audio/mp4',
  '.aac': 'audio/aac',
  '.ogg': 'audio/ogg',
  '.oga': 'audio/ogg',
  '.opus': 'audio/ogg',
  '.webm': 'audio/webm',
  '.flac': 'audio/flac',
  '.amr': 'audio/amr',
  '.3gp': 'audio/3gpp',
  '.3gpp': 'audio/3gpp',
};

export function normalizeAudioMimeType(rawMime?: string): string {
  const base = (rawMime || '').split(';')[0].trim().toLowerCase();
  if (!base) return 'audio/webm';
  if (base === 'audio/x-m4a' || base === 'audio/m4a' || base === 'audio/mp4a-latm' || base === 'video/mp4') {
    return 'audio/mp4';
  }
  if (base === 'audio/x-wav' || base === 'audio/wave') return 'audio/wav';
  if (base === 'audio/mpeg3' || base === 'audio/x-mpeg-3' || base === 'audio/mpeg') return 'audio/mp3';
  if (base === 'audio/x-aac') return 'audio/aac';
  if (base === 'audio/x-flac') return 'audio/flac';
  if (base === 'video/webm') return 'audio/webm';
  if (base === 'video/ogg' || base === 'audio/opus') return 'audio/ogg';
  if (base === 'video/3gpp' || base === 'audio/3gp') return 'audio/3gpp';
  if (base.startsWith('audio/')) return base;
  return 'audio/webm';
}

export function inferAudioMimeFromFile(file: { name?: string; type?: string }): string | null {
  const rawMime = (file.type || '').split(';')[0].trim().toLowerCase();
  const fileName = (file.name || '').trim().toLowerCase();
  const dotIdx = fileName.lastIndexOf('.');
  const ext = dotIdx >= 0 ? fileName.slice(dotIdx) : '';
  const extMime = AUDIO_EXT_TO_MIME[ext] || null;

  if (rawMime.startsWith('audio/')) {
    return normalizeAudioMimeType(rawMime);
  }
  if (extMime) {
    return extMime;
  }
  if (
    rawMime === 'video/mp4' ||
    rawMime === 'video/webm' ||
    rawMime === 'video/ogg' ||
    rawMime === 'video/3gpp'
  ) {
    return normalizeAudioMimeType(rawMime);
  }
  return null;
}

export function clampFmeaScore(value: unknown, fallback = 5): number {
  const num = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(num)) return fallback;
  return Math.max(1, Math.min(10, Math.round(num)));
}

export function formatRecordingSeconds(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function extractJsonObjectText(raw: string): string {
  const trimmed = (raw || '').trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenced && fenced[1]) return fenced[1].trim();
  const firstBrace = trimmed.indexOf('{');
  const lastBrace = trimmed.lastIndexOf('}');
  if (firstBrace >= 0 && lastBrace > firstBrace) {
    return trimmed.slice(firstBrace, lastBrace + 1);
  }
  return trimmed;
}

export function parseRiskAudioAnalysis(rawText: string): RiskAudioAnalysis | null {
  try {
    const jsonText = extractJsonObjectText(rawText);
    const parsed = JSON.parse(jsonText) as Record<string, unknown>;
    if (!parsed || typeof parsed !== 'object') return null;

    const str = (key: string) => (typeof parsed[key] === 'string' ? (parsed[key] as string).trim() : '');
    const transcript = str('transcript');
    const summary = str('summary');

    if (!transcript && !summary) {
      return null;
    }

    return {
      transcript,
      severity: clampFmeaScore(parsed.severity, 5),
      occurrence: clampFmeaScore(parsed.occurrence, 5),
      detection: clampFmeaScore(parsed.detection, 5),
      severityReason: str('severityReason'),
      occurrenceReason: str('occurrenceReason'),
      detectionReason: str('detectionReason'),
      summary,
      failureReasons: str('failureReasons'),
      successReasons: str('successReasons'),
      recommendation: str('recommendation'),
    };
  } catch {
    return null;
  }
}

export function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const commaIdx = result.indexOf(',');
      resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
    };
    reader.onerror = () => reject(new Error('Gagal membaca data audio.'));
    reader.readAsDataURL(blob);
  });
}

export function encodeMonoWavPcm16(samples: Float32Array, sampleRate: number): ArrayBuffer {
  const safeRate = Math.max(8000, Math.round(sampleRate));
  const dataLength = samples.length * 2;
  const buffer = new ArrayBuffer(44 + dataLength);
  const view = new DataView(buffer);

  const writeStr = (offset: number, text: string) => {
    for (let i = 0; i < text.length; i++) {
      view.setUint8(offset + i, text.charCodeAt(i));
    }
  };

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + dataLength, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true); // PCM chunk size
  view.setUint16(20, 1, true); // PCM format
  view.setUint16(22, 1, true); // Mono
  view.setUint32(24, safeRate, true);
  view.setUint32(28, safeRate * 2, true); // Byte rate
  view.setUint16(32, 2, true); // Block align
  view.setUint16(34, 16, true); // Bits per sample
  writeStr(36, 'data');
  view.setUint32(40, dataLength, true);

  let offset = 44;
  for (let i = 0; i < samples.length; i++) {
    const clamped = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(offset, clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff, true);
    offset += 2;
  }

  return buffer;
}

export async function compressAudioBlobIfNeeded(
  blob: Blob,
  maxTargetBytes = 3_100_000,
  targetSampleRate = 8000
): Promise<{ blob: Blob; mimeType: string; wasCompressed: boolean }> {
  const originalMime = normalizeAudioMimeType(blob.type);
  if (blob.size <= maxTargetBytes || typeof window === 'undefined') {
    return { blob, mimeType: originalMime, wasCompressed: false };
  }

  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx || typeof OfflineAudioContext === 'undefined') {
    return { blob, mimeType: originalMime, wasCompressed: false };
  }

  let audioCtx: AudioContext | null = null;
  try {
    const arrayBuffer = await blob.arrayBuffer();
    audioCtx = new AudioCtx();
    const decoded = await audioCtx.decodeAudioData(arrayBuffer.slice(0));
    const totalFrames = Math.max(1, Math.ceil(decoded.duration * targetSampleRate));
    const offlineCtx = new OfflineAudioContext(1, totalFrames, targetSampleRate);
    const source = offlineCtx.createBufferSource();
    source.buffer = decoded;
    source.connect(offlineCtx.destination);
    source.start(0);
    const rendered = await offlineCtx.startRendering();
    const wavBuffer = encodeMonoWavPcm16(rendered.getChannelData(0), targetSampleRate);
    const wavBlob = new Blob([wavBuffer], { type: 'audio/wav' });

    if (wavBlob.size < blob.size) {
      return { blob: wavBlob, mimeType: 'audio/wav', wasCompressed: true };
    }
    return { blob, mimeType: originalMime, wasCompressed: false };
  } catch {
    return { blob, mimeType: originalMime, wasCompressed: false };
  } finally {
    if (audioCtx) {
      void audioCtx.close().catch(() => undefined);
    }
  }
}
