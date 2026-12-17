import type { IncomingMessage, ServerResponse } from 'http';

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
    const apiKey = typeof body.apiKey === 'string' ? body.apiKey : '';
    const model = typeof body.model === 'string' ? body.model : '';
    const messages = body.messages as { role: string; content: string }[] | undefined;

    if (!apiKey || !apiKey.trim()) {
      sendJson(res, 400, { error: 'GROQ_KEY_NOT_CONFIGURED' });
      return;
    }

    if (!Array.isArray(messages) || messages.length === 0) {
      sendJson(res, 400, { error: 'Messages wajib diisi.' });
      return;
    }

    const chosenModel = (model && model.trim()) || 'openai/gpt-oss-120b';

    const callGroq = async (useJsonFormat: boolean) => {
      const payload: Record<string, unknown> = {
        model: chosenModel,
        temperature: 0.2,
        messages,
      };
      if (useJsonFormat) {
        payload.response_format = { type: 'json_object' };
      }
      return fetch('https://api.groq.com/openai/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey.trim()}`,
        },
        body: JSON.stringify(payload),
      });
    };

    let response = await callGroq(true);
    if (!response.ok && response.status === 400) {
      response = await callGroq(false);
    }

    const textBody = await response.text();
    if (!response.ok) {
      sendJson(res, response.status, { error: textBody || `Groq HTTP ${response.status}` });
      return;
    }

    res.statusCode = 200;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.end(textBody);
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Gagal menghubungi Groq API.';
    sendJson(res, 502, { error: message });
  }
}
