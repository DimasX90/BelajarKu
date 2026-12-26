import type { IncomingMessage, ServerResponse } from 'http';
import { GoogleGenAI, ThinkingLevel } from '@google/genai';

export const config = {
  maxDuration: 60,
};

const AISTUDIO_INTERACTION_MODELS = [
  { model: 'gemini-3.5-flash-lite', thinkingLevel: 'minimal' as const },
  { model: 'gemini-helium', thinkingLevel: 'minimal' as const },
  { model: 'gemini-4-hydrogen', thinkingLevel: 'low' as const },
] as const;

const PUBLIC_AUDIO_MODELS = [
  'gemini-2.5-flash-lite',
  'gemini-2.5-flash',
  'gemini-2.0-flash',
] as const;

const RISK_AUDIO_SCHEMA = {
  type: 'object',
  properties: {
    transcript: {
      type: 'string',
      description: 'Transkrip rapi dari ucapan pengguna dalam Bahasa Indonesia.',
    },
    severity: {
      type: 'integer',
      description: 'Skor keparahan/dampak S skala 1 sampai 10.',
    },
    occurrence: {
      type: 'integer',
      description: 'Skor kemungkinan terjadi O skala 1 sampai 10.',
    },
    detection: {
      type: 'integer',
      description:
        'Skor kesulitan deteksi D skala 1 sampai 10 (1 = pasti langsung sadar, 10 = sama sekali tidak terdeteksi).',
    },
    severityReason: {
      type: 'string',
      description: 'Alasan singkat 1 kalimat mengapa skor S tersebut dipilih.',
    },
    occurrenceReason: {
      type: 'string',
      description: 'Alasan singkat 1 kalimat mengapa skor O tersebut dipilih.',
    },
    detectionReason: {
      type: 'string',
      description: 'Alasan singkat 1 kalimat mengapa skor D tersebut dipilih.',
    },
    summary: {
      type: 'string',
      description: 'Ringkasan analisa risiko dari keluhan & pengalaman pengguna (1-2 kalimat).',
    },
    failureReasons: {
      type: 'string',
      description: 'Pemicu atau alasan terganggu yang disebut pengguna, pisahkan dengan koma. Kosongkan jika tidak disebut.',
    },
    successReasons: {
      type: 'string',
      description: 'Hal yang membantu tetap berhasil/aman yang disebut pengguna, pisahkan dengan koma. Kosongkan jika tidak disebut.',
    },
    recommendation: {
      type: 'string',
      description: '1-2 langkah pencegahan praktis dan aman yang disarankan dalam Bahasa Indonesia.',
    },
  },
  required: [
    'transcript',
    'severity',
    'occurrence',
    'detection',
    'severityReason',
    'occurrenceReason',
    'detectionReason',
    'summary',
    'failureReasons',
    'successReasons',
    'recommendation',
  ],
};

function sanitizeRiskAudioMime(rawMime?: string): string {
  const base = (rawMime || '').split(';')[0].trim().toLowerCase();
  if (!base) return 'audio/webm';
  if (
    base === 'audio/x-m4a' ||
    base === 'audio/m4a' ||
    base === 'audio/mp4a-latm' ||
    base === 'video/mp4'
  ) {
    return 'audio/mp4';
  }
  if (base === 'audio/x-wav' || base === 'audio/wave') return 'audio/wav';
  if (base === 'audio/mpeg3' || base === 'audio/x-mpeg-3' || base === 'audio/mpeg') {
    return 'audio/mp3';
  }
  if (base === 'audio/x-aac') return 'audio/aac';
  if (base === 'audio/x-flac') return 'audio/flac';
  if (base === 'video/webm') return 'audio/webm';
  if (base === 'video/ogg' || base === 'audio/opus') return 'audio/ogg';
  if (base === 'video/3gpp' || base === 'audio/3gp') return 'audio/3gpp';
  if (base.startsWith('audio/')) return base;
  return 'audio/webm';
}

function clampServerScore(val: unknown): number {
  const n = typeof val === 'number' ? val : Number(val);
  if (!Number.isFinite(n)) return 5;
  return Math.max(1, Math.min(10, Math.round(n)));
}

function extractRiskJsonObject(raw: string): Record<string, unknown> {
  const trimmed = (raw || '').trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced?.[1]?.trim() || trimmed;
  const start = candidate.indexOf('{');
  const end = candidate.lastIndexOf('}');
  const jsonText = start >= 0 && end > start ? candidate.slice(start, end + 1) : candidate;
  return JSON.parse(jsonText) as Record<string, unknown>;
}

function formatRiskAudioPayload(parsed: Record<string, unknown>) {
  const str = (key: string) =>
    typeof parsed[key] === 'string' ? (parsed[key] as string).trim() : '';
  return {
    transcript: str('transcript'),
    severity: clampServerScore(parsed.severity),
    occurrence: clampServerScore(parsed.occurrence),
    detection: clampServerScore(parsed.detection),
    severityReason: str('severityReason'),
    occurrenceReason: str('occurrenceReason'),
    detectionReason: str('detectionReason'),
    summary: str('summary'),
    failureReasons: str('failureReasons'),
    successReasons: str('successReasons'),
    recommendation: str('recommendation'),
  };
}

function getThinkingConfigForModel(modelName: string): { thinkingLevel?: ThinkingLevel; thinkingBudget?: number } | undefined {
  if (/^gemini-2\.5-flash/i.test(modelName)) {
    return { thinkingBudget: 0 };
  }
  if (!/^gemini-(3|4)/i.test(modelName)) return undefined;
  return {
    thinkingLevel:
      modelName === 'gemini-3.5-flash-lite'
        ? ThinkingLevel.MINIMAL
        : ThinkingLevel.LOW,
  };
}

function isFatalKeyError(msg: string): boolean {
  return (
    msg.includes('API_KEY_INVALID') ||
    msg.includes('PERMISSION_DENIED') ||
    msg.includes('API key not valid')
  );
}

function isQuotaError(msg: string): boolean {
  return msg.includes('RESOURCE_EXHAUSTED') || msg.includes('429');
}

interface VercelReq extends IncomingMessage {
  body?: unknown;
}

async function readJsonBody(req: VercelReq): Promise<Record<string, unknown>> {
  if (req.body && typeof req.body === 'object') {
    return req.body as Record<string, unknown>;
  }
  if (typeof req.body === 'string' && req.body.trim()) {
    return JSON.parse(req.body) as Record<string, unknown>;
  }
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    chunks.push(typeof chunk === 'string' ? Buffer.from(chunk) : chunk);
  }
  const raw = Buffer.concat(chunks).toString('utf8').trim();
  return raw ? (JSON.parse(raw) as Record<string, unknown>) : {};
}

function sendJson(res: ServerResponse, statusCode: number, payload: unknown): void {
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(payload));
}

export default async function handler(req: VercelReq, res: ServerResponse): Promise<void> {
  if (req.method === 'OPTIONS') {
    res.statusCode = 204;
    res.end();
    return;
  }
  if (req.method !== 'POST') {
    sendJson(res, 405, { error: 'Gunakan metode POST.' });
    return;
  }

  try {
    const body = await readJsonBody(req);
    const audioBase64 = typeof body.audioBase64 === 'string' ? body.audioBase64.trim() : '';
    const mimeType = typeof body.mimeType === 'string' ? body.mimeType : '';
    const contextName = typeof body.contextName === 'string' ? body.contextName : '';
    const contextType = body.contextType === 'goal' ? 'goal' : 'habit';
    const trimmedCustomKey = typeof body.customApiKey === 'string' ? body.customApiKey.trim() : '';

    if (!audioBase64) {
      sendJson(res, 400, { error: 'Data audio tidak boleh kosong.' });
      return;
    }

    if (audioBase64.length > 14_000_000) {
      sendJson(res, 413, {
        error: 'Ukuran rekaman audio terlalu besar. Coba rekam lebih singkat (maks. sekitar 3 menit).',
      });
      return;
    }

    const apiKey = trimmedCustomKey || (process.env.GEMINI_API_KEY || '').trim();
    if (!apiKey) {
      sendJson(res, 503, {
        error:
          'Kunci Gemini AI belum tersedia. Isi Gemini API Key di tab Setelan aplikasi, atau tambahkan GEMINI_API_KEY di Environment Variables Vercel lalu Redeploy.',
      });
      return;
    }

    const isVercel = Boolean(process.env.VERCEL);
    const preferPublicModels = isVercel || Boolean(trimmedCustomKey);
    const ai = new GoogleGenAI(
      preferPublicModels
        ? { apiKey }
        : {
            apiKey,
            httpOptions: {
              headers: {
                'User-Agent': 'aistudio-build',
              },
            },
          }
    );

    const cleanMime = sanitizeRiskAudioMime(mimeType);
    const safeContextName = contextName.trim()
      ? contextName.trim().slice(0, 160)
      : 'Aktivitas / Kebiasaan pengguna';
    const contextLabel = contextType === 'goal' ? 'Tujuan' : 'Kebiasaan';

    const systemInstruction = `Anda adalah analis risiko perilaku & keselamatan pribadi berbasis FMEA (RPN = S × O × D + AP) yang ramah, objektif, dan berbahasa Indonesia natural.
Dengarkan rekaman audio keluhan atau pengalaman pengguna dengan cermat (perhatikan kata-kata, situasi, frekuensi, kelelahan, serta nada urgensi).
Lalu transkripsikan ucapan pengguna dengan rapi dan berikan penilaian skala 1–10:
- S (Keparahan / Dampak jika terjadi): 1 = tidak terasa, 3 = ringan, 5 = sedang, 7 = berat, 9 = sangat berbahaya / merugikan besar, 10 = fatal/maksimal.
- O (Kemungkinan terjadi): 1 = hampir tidak pernah, 3 = jarang, 5 = kadang-kadang, 7 = sering, 9 = sangat sering, 10 = hampir pasti setiap saat.
- D (Kesulitan deteksi sebelum terdampak): 1 = pasti langsung sadar sejak awal, 3 = mudah disadari, 5 = sedang/kadang terlambat sadar, 7 = sulit disadari, 9 = hampir tak terlihat/spontan tanpa tanda, 10 = sama sekali tidak sadar sampai sudah terjadi.
Jika audio hening, hanya berisi noise, atau tidak terdengar ucapan yang jelas, JANGAN pernah mengarang isi ucapan — isi transcript dengan "Tidak terdengar ucapan yang jelas." dan jelaskan secara jujur di summary.
Kembalikan HANYA JSON valid dengan properti: transcript (string), severity (integer 1-10), occurrence (integer 1-10), detection (integer 1-10), severityReason (string), occurrenceReason (string), detectionReason (string), summary (string), failureReasons (string, pisahkan koma atau kosong), successReasons (string, pisahkan koma atau kosong), recommendation (string).`;

    const promptText = `Konteks ${contextLabel}: "${safeContextName}".
Tolong transkripsikan rekaman audio ini, analisa risiko dari keluhan & pengalaman yang diucapkan pengguna, lalu beri skor S, O, D (1–10), alasan masing-masing skor, pemicu terganggu, faktor pendukung berhasil (jika ada), dan 1–2 saran praktis yang aman.`;

    const generateContentModels = preferPublicModels
      ? [...PUBLIC_AUDIO_MODELS, 'gemini-3.5-flash-lite']
      : ['gemini-3.5-flash-lite', ...PUBLIC_AUDIO_MODELS];

    let lastErr: unknown = null;

    // Primary fast path: generateContent with JSON output and per-model timeout
    for (const modelName of generateContentModels) {
      const controller = new AbortController();
      const timeoutTimer = setTimeout(
        () => controller.abort(new Error(`Timeout pada ${modelName}`)),
        18_000
      );
      try {
        const thinkingConfig = getThinkingConfigForModel(modelName);
        const response = await ai.models.generateContent({
          model: modelName,
          contents: [
            {
              role: 'user',
              parts: [
                {
                  inlineData: {
                    mimeType: cleanMime,
                    data: audioBase64,
                  },
                },
                { text: promptText },
              ],
            },
          ],
          config: {
            abortSignal: controller.signal,
            ...(thinkingConfig ? { thinkingConfig } : {}),
            systemInstruction,
            responseMimeType: 'application/json',
          },
        });
        clearTimeout(timeoutTimer);

        const rawOut = (response.text ?? '').trim();
        if (!rawOut) {
          throw new Error('Respons analisa audio kosong.');
        }

        const parsed = extractRiskJsonObject(rawOut);
        sendJson(res, 200, {
          modelUsed: modelName,
          analysis: formatRiskAudioPayload(parsed),
        });
        return;
      } catch (err) {
        clearTimeout(timeoutTimer);
        lastErr = err;
        const msg = err instanceof Error ? err.message : String(err);
        if (isFatalKeyError(msg)) {
          sendJson(res, 403, {
            error: 'Kunci API Gemini tidak valid atau tidak memiliki izin. Periksa pengaturan Environment Variables.',
          });
          return;
        }
        if (isQuotaError(msg)) {
          sendJson(res, 429, {
            error: 'Kuota Gemini AI sedang penuh sementara. Coba lagi sebentar lagi.',
          });
          return;
        }
        continue;
      }
    }

    // Secondary fallback: Interactions API (only in AI Studio environment with internal aliases)
    if (!preferPublicModels) {
      for (const candidate of AISTUDIO_INTERACTION_MODELS) {
      try {
        const interaction = await ai.interactions.create({
          model: candidate.model,
          system_instruction: systemInstruction,
          input: [
            {
              type: 'audio',
              mime_type: cleanMime,
              data: audioBase64,
            },
            {
              type: 'text',
              text: promptText,
            },
          ],
          generation_config: {
            thinking_level: candidate.thinkingLevel,
          },
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: RISK_AUDIO_SCHEMA,
          },
          store: false,
        });

        const rawOut = (interaction.output_text ?? '').trim();
        if (!rawOut) {
          throw new Error('Respons analisa audio kosong.');
        }

        const parsed = extractRiskJsonObject(rawOut);
        sendJson(res, 200, {
          modelUsed: candidate.model,
          analysis: formatRiskAudioPayload(parsed),
        });
        return;
      } catch (err) {
        lastErr = err;
        const msg = err instanceof Error ? err.message : String(err);
        if (isFatalKeyError(msg)) {
          sendJson(res, 403, {
            error: 'Kunci API Gemini tidak valid atau tidak memiliki izin. Periksa pengaturan Environment Variables.',
          });
          return;
        }
        if (isQuotaError(msg)) {
          sendJson(res, 429, {
            error: 'Kuota Gemini AI sedang penuh sementara. Coba lagi sebentar lagi.',
          });
          return;
        }
        continue;
      }
      }
    }

    const fallbackMsg =
      lastErr instanceof Error ? lastErr.message : 'Gagal menganalisa audio dengan AI.';
    sendJson(res, 502, { error: fallbackMsg });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Gagal memproses audio.';
    sendJson(res, 502, { error: message });
  }
}
