import type { IncomingMessage, ServerResponse } from 'http';
import { GoogleGenAI, ThinkingLevel } from '@google/genai';

const AISTUDIO_MODELS = [
  'gemini-4-hydrogen',
  'gemini-3.6-flash',
  'gemini-3.5-flash-lite',
] as const;

const PUBLIC_GEMINI_MODELS = [
  'gemini-3.5-flash-lite',
  'gemini-3.8-flash',
  'gemini-2.5-flash-lite',
  'gemini-2.5-flash',
] as const;

function getCandidateModels(preferredModel?: string, preferPublicModels?: boolean): string[] {
  const clean = (preferredModel || '').trim();
  const baseOrder = preferPublicModels
    ? [...PUBLIC_GEMINI_MODELS, ...AISTUDIO_MODELS]
    : [...AISTUDIO_MODELS, ...PUBLIC_GEMINI_MODELS];

  if (!clean) return baseOrder;

  if (preferPublicModels && (AISTUDIO_MODELS as readonly string[]).includes(clean)) {
    // Public Google AI keys on Vercel typically serve gemini-2.5-flash first; keep requested alias right after
    return Array.from(new Set([...PUBLIC_GEMINI_MODELS, clean, ...baseOrder]));
  }

  return Array.from(new Set([clean, ...baseOrder]));
}

function getThinkingLevelForModel(modelName: string): ThinkingLevel | undefined {
  if (!/^gemini-(3|4)/i.test(modelName)) return undefined;
  return modelName === 'gemini-3.5-flash-lite'
    ? ThinkingLevel.MINIMAL
    : ThinkingLevel.LOW;
}

interface IncomingGeminiAttachment {
  name?: string;
  mimeType?: string;
  data?: string;
  textContent?: string;
}

type GeminiPart =
  | { text: string }
  | { inlineData: { mimeType: string; data: string } };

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
    sendJson(res, 405, { error: 'Method Not Allowed' });
    return;
  }

  try {
    const body = await readJsonBody(req);
    const messages = body.messages as
      | Array<{
          role?: string;
          content?: string;
          attachments?: IncomingGeminiAttachment[];
        }>
      | undefined;
    const topic = typeof body.topic === 'string' ? body.topic : undefined;
    const model = typeof body.model === 'string' ? body.model : undefined;
    const customApiKey = typeof body.customApiKey === 'string' ? body.customApiKey : undefined;
    const stream = Boolean(body.stream);
    const clientTimeContext =
      typeof body.clientTimeContext === 'string' ? body.clientTimeContext : undefined;
    const customSystemInstruction =
      typeof body.systemInstruction === 'string' ? body.systemInstruction : undefined;
    const responseMimeType =
      typeof body.responseMimeType === 'string' ? body.responseMimeType : undefined;

    const normalizedContents: Array<{ role: 'user' | 'model'; parts: GeminiPart[] }> = [];

    if (Array.isArray(messages)) {
      for (const m of messages) {
        const parts: GeminiPart[] = [];

        if (Array.isArray(m?.attachments)) {
          for (const att of m.attachments) {
            const fileName =
              typeof att?.name === 'string' && att.name.trim() ? att.name.trim() : 'file';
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

    if (normalizedContents.length === 0 && topic && topic.trim()) {
      normalizedContents.push({
        role: 'user',
        parts: [{ text: topic.trim() }],
      });
    }

    if (normalizedContents.length === 0) {
      sendJson(res, 400, { error: 'Pesan atau lampiran file tidak boleh kosong.' });
      return;
    }

    const trimmedCustomKey = customApiKey?.trim() || '';
    const apiKey = trimmedCustomKey || process.env.GEMINI_API_KEY?.trim() || '';
    if (!apiKey) {
      sendJson(res, 503, { error: 'GEMINI_KEY_NOT_CONFIGURED' });
      return;
    }

    const ai = new GoogleGenAI({ apiKey });
    const preferPublicModels = Boolean(process.env.VERCEL || trimmedCustomKey);
    const candidateModels = getCandidateModels(model, preferPublicModels);

    const baseInstruction =
      customSystemInstruction && customSystemInstruction.trim()
        ? customSystemInstruction.trim().slice(0, 12000)
        : 'Anda adalah asisten belajar yang ramah, santai, dan membantu. Jawablah secara natural dalam Bahasa Indonesia seperti obrolan biasa. Jika pengguna hanya menyapa atau bertanya hal ringan, balas dengan singkat dan akrab tanpa format poin atau tugas belajar yang berlebihan. Jika pengguna meminta penjelasan materi, rangkuman, bantuan tugas, atau melampirkan file (gambar soal, catatan, PDF, dokumen teks, atau kode), analisa isi file tersebut dengan cermat lalu jelaskan dengan runtut, jelas, dan mudah dipahami pelajar. Gunakan format Markdown yang rapi (berikan spasi setelah tanda baca sebelum/sesudah **tebal**) dan tulis semua rumus, variabel berindeks, serta pangkat dalam format LaTeX ($...$ untuk sebaris atau $$...$$ untuk baris khusus, misalnya $V_{\\text{ef}}$, $V_{\\text{rms}}$, $V_m$, $I_{\\text{ef}}$).';
    const safeTimeContext =
      clientTimeContext && clientTimeContext.trim()
        ? `\n\nInformasi waktu nyata di perangkat pengguna: ${clientTimeContext.trim().slice(0, 400)}`
        : '';
    const systemInstruction = `${baseInstruction}${safeTimeContext}`;
    const safeResponseMimeType =
      responseMimeType === 'application/json' ? 'application/json' : undefined;

    if (stream) {
      res.statusCode = 200;
      res.setHeader('Content-Type', 'application/x-ndjson; charset=utf-8');
      res.setHeader('Cache-Control', 'no-cache, no-transform');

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
        }, 12_000);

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
        sendJson(res, 200, {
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
      sendJson(res, 502, { error: message });
    } else {
      res.end();
    }
  }
}
