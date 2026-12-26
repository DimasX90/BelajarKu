import express from 'express';
import dotenv from 'dotenv';
import fs from 'fs';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, ThinkingLevel } from '@google/genai';

dotenv.config();

const GEMINI_FALLBACK_ORDER = [
  'gemini-4-hydrogen',
  'gemini-3.6-flash',
  'gemini-3.5-flash-lite',
] as const;

const PUBLIC_GEMINI_MODELS = [
  'gemini-2.5-flash',
  'gemini-2.5-flash-lite',
  'gemini-2.0-flash',
] as const;

function getGeminiCandidateModels(preferredModel?: string, preferPublicModels?: boolean): string[] {
  const clean = (preferredModel || '').trim();
  const baseOrder = preferPublicModels
    ? [...PUBLIC_GEMINI_MODELS, ...GEMINI_FALLBACK_ORDER]
    : [...GEMINI_FALLBACK_ORDER, ...PUBLIC_GEMINI_MODELS];

  if (clean && preferPublicModels && (GEMINI_FALLBACK_ORDER as readonly string[]).includes(clean)) {
    return Array.from(new Set([...PUBLIC_GEMINI_MODELS, clean, ...baseOrder]));
  }
  if ((GEMINI_FALLBACK_ORDER as readonly string[]).includes(clean)) {
    const idx = (GEMINI_FALLBACK_ORDER as readonly string[]).indexOf(clean);
    return Array.from(
      new Set([
        clean,
        ...GEMINI_FALLBACK_ORDER.slice(0, idx),
        ...GEMINI_FALLBACK_ORDER.slice(idx + 1),
        ...PUBLIC_GEMINI_MODELS,
      ])
    );
  }
  return clean ? Array.from(new Set([clean, ...baseOrder])) : baseOrder;
}

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
app.use(express.json({ limit: '20mb' }));

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, hasServerGeminiKey: Boolean(process.env.GEMINI_API_KEY) });
});

interface IncomingGeminiAttachment {
  name?: string;
  mimeType?: string;
  data?: string;
  textContent?: string;
}

type GeminiPart =
  | { text: string }
  | { inlineData: { mimeType: string; data: string } };

function getThinkingLevelForModel(modelName: string): ThinkingLevel | undefined {
  if (!/^gemini-(3|4)/i.test(modelName)) return undefined;
  return modelName === 'gemini-3.5-flash-lite'
    ? ThinkingLevel.MINIMAL
    : ThinkingLevel.LOW;
}

const STREAM_TTFT_TIMEOUT_MS = 15_000;

app.post('/api/ai/gemini', async (req, res) => {
  try {
    const {
      messages,
      topic,
      model,
      customApiKey,
      stream,
      clientTimeContext,
      systemInstruction: customSystemInstruction,
      responseMimeType,
    }: {
      messages?: Array<{
        role?: string;
        content?: string;
        attachments?: IncomingGeminiAttachment[];
      }>;
      topic?: string;
      model?: string;
      customApiKey?: string;
      stream?: boolean;
      clientTimeContext?: string;
      systemInstruction?: string;
      responseMimeType?: string;
    } = req.body ?? {};

    const normalizedContents: Array<{ role: 'user' | 'model'; parts: GeminiPart[] }> = [];

    if (Array.isArray(messages)) {
      for (const m of messages) {
        const parts: GeminiPart[] = [];

        if (Array.isArray(m?.attachments)) {
          for (const att of m.attachments) {
            const fileName = typeof att?.name === 'string' && att.name.trim() ? att.name.trim() : 'file';
            if (typeof att?.textContent === 'string' && att.textContent.length > 0) {
              parts.push({
                text: `[Lampiran File: ${fileName}]\n${att.textContent.slice(0, 120_000)}`,
              });
            } else if (
              typeof att?.data === 'string' &&
              att.data.length > 0 &&
              typeof att?.mimeType === 'string' &&
              att.mimeType.trim().length > 0
            ) {
              parts.push({
                inlineData: {
                  mimeType: att.mimeType.trim(),
                  data: att.data,
                },
              });
            }
          }
        }

        const textContent = typeof m?.content === 'string' ? m.content.trim() : '';
        if (textContent.length > 0) {
          parts.push({ text: textContent });
        } else if (parts.length > 0 && m?.role !== 'assistant') {
          parts.push({
            text: 'Tolong analisa file yang saya lampirkan ini dan jelaskan poin-poin pentingnya dengan bahasa yang mudah dipahami.',
          });
        }

        if (parts.length > 0) {
          normalizedContents.push({
            role: m?.role === 'assistant' ? 'model' : 'user',
            parts,
          });
        }
      }
    }

    if (normalizedContents.length === 0 && typeof topic === 'string' && topic.trim()) {
      normalizedContents.push({
        role: 'user',
        parts: [{ text: topic.trim() }],
      });
    }

    if (normalizedContents.length === 0) {
      res.status(400).json({ error: 'Pesan atau lampiran file tidak boleh kosong.' });
      return;
    }

    const apiKey = (customApiKey && customApiKey.trim()) || process.env.GEMINI_API_KEY || '';
    if (!apiKey) {
      res.status(503).json({ error: 'GEMINI_KEY_NOT_CONFIGURED' });
      return;
    }

    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });

    const trimmedCustomKey = customApiKey?.trim() || '';
    const candidateModels = getGeminiCandidateModels(model, Boolean(trimmedCustomKey));
    const baseInstruction =
      typeof customSystemInstruction === 'string' && customSystemInstruction.trim()
        ? customSystemInstruction.trim().slice(0, 4000)
        : 'Anda adalah asisten belajar yang ramah, santai, dan membantu. Jawablah secara natural dalam Bahasa Indonesia seperti obrolan biasa. Jika pengguna hanya menyapa atau bertanya hal ringan, balas dengan singkat dan akrab tanpa format poin atau tugas belajar yang berlebihan. Jika pengguna meminta penjelasan materi, rangkuman, bantuan tugas, atau melampirkan file (gambar soal, catatan, PDF, dokumen teks, atau kode), analisa isi file tersebut dengan cermat lalu jelaskan dengan runtut, jelas, dan mudah dipahami pelajar. Gunakan format Markdown yang rapi (berikan spasi setelah tanda baca sebelum/sesudah **tebal**) dan tulis semua rumus, variabel berindeks, serta pangkat dalam format LaTeX ($...$ untuk sebaris atau $$...$$ untuk baris khusus, misalnya $V_{\\text{ef}}$, $V_{\\text{rms}}$, $V_m$, $I_{\\text{ef}}$).';
    const safeTimeContext =
      typeof clientTimeContext === 'string' && clientTimeContext.trim()
        ? `\n\nInformasi waktu nyata di perangkat pengguna: ${clientTimeContext.trim().slice(0, 400)}`
        : '';
    const systemInstruction = `${baseInstruction}${safeTimeContext}`;
    const safeResponseMimeType =
      responseMimeType === 'application/json' ? 'application/json' : undefined;

    if (stream) {
      res.setHeader('Content-Type', 'application/x-ndjson; charset=utf-8');
      res.setHeader('Cache-Control', 'no-cache, no-transform');
      res.setHeader('X-Accel-Buffering', 'no');
      res.flushHeaders?.();

      let clientDisconnected = false;
      res.on('close', () => {
        if (!res.writableEnded) {
          clientDisconnected = true;
        }
      });

      let lastErr: unknown = null;
      for (const candidate of candidateModels) {
        if (clientDisconnected) return;
        const controller = new AbortController();
        let receivedFirstChunk = false;
        const ttftTimer = setTimeout(() => {
          if (!receivedFirstChunk) {
            controller.abort(new Error(`Timeout TTFT pada ${candidate}`));
          }
        }, 10_000);

        try {
          const thinkingLevel = getThinkingLevelForModel(candidate);
          const responseStream = await ai.models.generateContentStream({
            model: candidate,
            contents: normalizedContents,
            config: {
              abortSignal: controller.signal,
              ...(thinkingLevel ? { thinkingConfig: { thinkingLevel } } : {}),
              systemInstruction,
            },
          });

          let fullText = '';
          for await (const chunk of responseStream) {
            if (clientDisconnected) {
              clearTimeout(ttftTimer);
              return;
            }
            const chunkText = chunk.text ?? '';
            if (chunkText) {
              if (!receivedFirstChunk) {
                receivedFirstChunk = true;
                clearTimeout(ttftTimer);
              }
              fullText += chunkText;
              res.write(JSON.stringify({ type: 'chunk', text: chunkText }) + '\n');
            }
          }
          clearTimeout(ttftTimer);

          if (!fullText.trim()) {
            throw new Error('Respons model kosong');
          }

          res.write(JSON.stringify({ type: 'done', modelUsed: candidate }) + '\n');
          res.end();
          return;
        } catch (err) {
          clearTimeout(ttftTimer);
          lastErr = err;
          if (receivedFirstChunk) {
            const message = err instanceof Error ? err.message : 'Koneksi stream terputus.';
            res.write(JSON.stringify({ type: 'error', error: message }) + '\n');
            res.end();
            return;
          }
          const msg = err instanceof Error ? err.message : String(err);
          if (msg.includes('API_KEY_INVALID') || msg.includes('PERMISSION_DENIED')) {
            res.write(JSON.stringify({ type: 'error', error: msg }) + '\n');
            res.end();
            return;
          }
          continue;
        }
      }

      const fallbackMsg =
        lastErr instanceof Error ? lastErr.message : 'Model Gemini sedang sibuk atau tidak tersedia.';
      res.write(JSON.stringify({ type: 'error', error: fallbackMsg }) + '\n');
      res.end();
      return;
    }

    let lastErr: unknown = null;
    for (const candidate of candidateModels) {
      const controller = new AbortController();
      const timeoutTimer = setTimeout(() => controller.abort(new Error(`Timeout pada ${candidate}`)), 25_000);
      try {
        const thinkingLevel = getThinkingLevelForModel(candidate);
        const response = await ai.models.generateContent({
          model: candidate,
          contents: normalizedContents,
          config: {
            abortSignal: controller.signal,
            ...(thinkingLevel ? { thinkingConfig: { thinkingLevel } } : {}),
            systemInstruction,
            ...(safeResponseMimeType ? { responseMimeType: safeResponseMimeType } : {}),
          },
        });
        clearTimeout(timeoutTimer);

        const reply = (response.text ?? '').trim();
        if (!reply) {
          throw new Error('Respons model kosong');
        }
        res.json({
          reply,
          modelUsed: candidate,
          source: 'gemini',
        });
        return;
      } catch (err) {
        clearTimeout(timeoutTimer);
        lastErr = err;
        const msg = err instanceof Error ? err.message : String(err);
        if (msg.includes('API_KEY_INVALID') || msg.includes('PERMISSION_DENIED')) {
          throw err;
        }
        continue;
      }
    }

    throw lastErr || new Error('Model Gemini sedang sibuk atau tidak tersedia.');
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Gagal menghubungi Gemini API.';
    if (!res.headersSent) {
      res.status(502).json({ error: message });
    } else {
      res.end();
    }
  }
});

const RISK_AUDIO_MODELS = [
  { model: 'gemini-3.5-flash-lite', thinkingLevel: 'minimal' as const },
  { model: 'gemini-helium', thinkingLevel: 'minimal' as const },
  { model: 'gemini-4-hydrogen', thinkingLevel: 'low' as const },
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

app.post('/api/ai/risk-audio', async (req, res) => {
  try {
    const {
      audioBase64,
      mimeType,
      contextName,
      contextType,
      customApiKey,
    }: {
      audioBase64?: string;
      mimeType?: string;
      contextName?: string;
      contextType?: 'habit' | 'goal';
      customApiKey?: string;
    } = req.body ?? {};

    if (typeof audioBase64 !== 'string' || !audioBase64.trim()) {
      res.status(400).json({ error: 'Data audio tidak boleh kosong.' });
      return;
    }

    const cleanBase64 = audioBase64.trim();
    if (cleanBase64.length > 14_000_000) {
      res.status(413).json({
        error: 'Ukuran rekaman audio terlalu besar. Coba rekam lebih singkat (maks. sekitar 3 menit).',
      });
      return;
    }

    const trimmedCustomKey = typeof customApiKey === 'string' ? customApiKey.trim() : '';
    const apiKey = trimmedCustomKey || (process.env.GEMINI_API_KEY || '').trim();
    if (!apiKey) {
      res.status(503).json({
        error:
          'Kunci Gemini AI belum tersedia. Isi Gemini API Key di tab Setelan aplikasi, atau tambahkan GEMINI_API_KEY di Environment Variables Vercel lalu Redeploy.',
      });
      return;
    }

    const ai = new GoogleGenAI(
      trimmedCustomKey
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
    const safeContextName =
      typeof contextName === 'string' && contextName.trim()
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

    const formatPayload = (parsed: Record<string, unknown>) => {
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
    };

    const generateModels = trimmedCustomKey
      ? ['gemini-2.5-flash-lite', 'gemini-2.5-flash', 'gemini-2.0-flash']
      : ['gemini-3.5-flash-lite', 'gemini-2.5-flash-lite', 'gemini-2.5-flash', 'gemini-2.0-flash'];
    let lastErr: unknown = null;

    for (const modelName of generateModels) {
      const controller = new AbortController();
      const timeoutTimer = setTimeout(
        () => controller.abort(new Error(`Timeout pada ${modelName}`)),
        18_000
      );
      try {
        const thinkingLevel = getThinkingLevelForModel(modelName);
        const thinkingConfig = /^gemini-2\.5-flash/i.test(modelName)
          ? { thinkingBudget: 0 }
          : thinkingLevel
            ? { thinkingLevel }
            : undefined;
        const response = await ai.models.generateContent({
          model: modelName,
          contents: [
            {
              role: 'user',
              parts: [
                {
                  inlineData: {
                    mimeType: cleanMime,
                    data: cleanBase64,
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
        res.json({
          modelUsed: modelName,
          analysis: formatPayload(parsed),
        });
        return;
      } catch (err) {
        clearTimeout(timeoutTimer);
        lastErr = err;
        const msg = err instanceof Error ? err.message : String(err);
        console.error(`[risk-audio] generateContent ${modelName} (${cleanMime}, ${cleanBase64.length} chars) failed:`, msg);
        if (msg.includes('API_KEY_INVALID') || msg.includes('PERMISSION_DENIED') || msg.includes('API key not valid')) {
          res.status(403).json({
            error: 'Kunci API Gemini tidak valid atau tidak memiliki izin. Periksa panel Settings > Secrets.',
          });
          return;
        }
        if (msg.includes('RESOURCE_EXHAUSTED') || msg.includes('429')) {
          res.status(429).json({
            error: 'Kuota Gemini AI sedang penuh sementara. Coba lagi sebentar atau periksa kuota di Settings > Secrets.',
          });
          return;
        }
        continue;
      }
    }

    for (const candidate of RISK_AUDIO_MODELS) {
      try {
        const interaction = await ai.interactions.create({
          model: candidate.model,
          system_instruction: systemInstruction,
          input: [
            {
              type: 'audio',
              mime_type: cleanMime,
              data: cleanBase64,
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
        res.json({
          modelUsed: candidate.model,
          analysis: formatPayload(parsed),
        });
        return;
      } catch (err) {
        lastErr = err;
        const msg = err instanceof Error ? err.message : String(err);
        console.error(`[risk-audio] ${candidate.model} (${cleanMime}, ${cleanBase64.length} chars) failed:`, msg);
        if (msg.includes('API_KEY_INVALID') || msg.includes('PERMISSION_DENIED')) {
          res.status(403).json({
            error: 'Kunci API Gemini tidak valid atau tidak memiliki izin. Periksa panel Settings > Secrets.',
          });
          return;
        }
        if (msg.includes('RESOURCE_EXHAUSTED') || msg.includes('429')) {
          res.status(429).json({
            error: 'Kuota Gemini AI sedang penuh sementara. Coba lagi sebentar atau periksa kuota di Settings > Secrets.',
          });
          return;
        }
        continue;
      }
    }

    const fallbackMsg =
      lastErr instanceof Error ? lastErr.message : 'Gagal menganalisa audio dengan AI.';
    res.status(502).json({ error: fallbackMsg });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Gagal memproses audio.';
    console.error('[risk-audio] handler error:', message);
    res.status(502).json({ error: message });
  }
});

app.post('/api/ai/groq', async (req, res) => {
  try {
    const {
      apiKey,
      model,
      messages,
    }: {
      apiKey?: string;
      model?: string;
      messages?: { role: string; content: string }[];
    } = req.body ?? {};

    if (!apiKey || !apiKey.trim()) {
      res.status(400).json({ error: 'GROQ_KEY_NOT_CONFIGURED' });
      return;
    }

    if (!Array.isArray(messages) || messages.length === 0) {
      res.status(400).json({ error: 'Messages wajib diisi.' });
      return;
    }

    const chosenModel = (model && model.trim()) || 'openai/gpt-oss-120b';

    const callGroq = async (useJsonFormat: boolean) => {
      const bodyPayload: Record<string, unknown> = {
        model: chosenModel,
        temperature: 0.2,
        messages,
      };
      if (useJsonFormat) {
        bodyPayload.response_format = { type: 'json_object' };
      }
      return fetch('https://api.groq.com/openai/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey.trim()}`,
        },
        body: JSON.stringify(bodyPayload),
      });
    };

    let response = await callGroq(true);
    if (!response.ok && response.status === 400) {
      // Some models reject response_format json_object; retry without it
      response = await callGroq(false);
    }

    const textBody = await response.text();
    if (!response.ok) {
      res.status(response.status).json({ error: textBody || `Groq HTTP ${response.status}` });
      return;
    }

    const data = JSON.parse(textBody);
    res.json(data);
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Gagal menghubungi Groq API.';
    res.status(502).json({ error: message });
  }
});

async function startServer() {
  const port = Number(process.env.PORT || 3000);
  const httpServer = http.createServer(app);
  const isProd = process.env.NODE_ENV === 'production' && fs.existsSync(path.join(__dirname, 'dist'));

  if (!isProd) {
    const { createServer } = await import('vite');
    const hmrDisabled = process.env.DISABLE_HMR === 'true';
    const vite = await createServer({
      server: {
        middlewareMode: true,
        hmr: hmrDisabled ? false : { server: httpServer },
        ws: hmrDisabled ? false : { server: httpServer },
        allowedHosts: true,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.join(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  httpServer.listen(port, '0.0.0.0', () => {
    console.log(`BelajarKu server running at http://localhost:${port}`);
  });
}

startServer();
