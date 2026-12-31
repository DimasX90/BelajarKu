import type {
  AISettings,
  Priority,
  SmartScheduleItem,
  TaskCategory,
  TaskItem,
} from '../types/planner';
import {
  buildLiveLocalTimeContext,
  calculatePomodoroPlan,
  generateLocalSmartSchedule,
  getGeminiCandidateModels,
  parseQuickAddLocally,
  reconcileQuickAddDueDateTime,
} from './plannerLogic';
import { buildStudyAssistantSystemInstruction } from './appContextForAI';

const VALID_CATEGORIES: TaskCategory[] = [
  'Matematika',
  'IPA / Sains',
  'Bahasa',
  'Pemrograman',
  'Sejarah',
  'Umum',
];

const VALID_PRIORITIES: Priority[] = ['High', 'Medium', 'Low'];

function extractJSONFromText(content: string): Record<string, unknown> {
  const trimmed = content.trim();
  try {
    return JSON.parse(trimmed);
  } catch {
    const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
    if (fenced && fenced[1]) {
      return JSON.parse(fenced[1].trim());
    }
    const braceStart = trimmed.indexOf('{');
    const braceEnd = trimmed.lastIndexOf('}');
    if (braceStart !== -1 && braceEnd > braceStart) {
      return JSON.parse(trimmed.slice(braceStart, braceEnd + 1));
    }
    throw new Error('Respons JSON tidak valid');
  }
}

async function callGroqAPI(
  settings: AISettings,
  messages: { role: string; content: string }[]
) {
  // Try backend proxy first (avoids CORS issues), fallback to direct browser fetch if static host
  try {
    const proxyRes = await fetch('/api/ai/groq', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        apiKey: settings.groqApiKey.trim(),
        model: settings.groqModel || 'openai/gpt-oss-120b',
        messages,
      }),
    });

    const contentType = proxyRes.headers.get('content-type') || '';
    const isStaticFallback =
      proxyRes.status === 404 ||
      proxyRes.status === 405 ||
      proxyRes.status === 501 ||
      !contentType.includes('json');

    if (!isStaticFallback) {
      if (!proxyRes.ok) {
        const errData = await proxyRes.json().catch(() => ({}));
        throw new Error(errData.error || `Groq HTTP ${proxyRes.status}`);
      }
      return await proxyRes.json();
    }
  } catch (err) {
    if (err instanceof Error && !err.message.includes('Failed to fetch')) {
      throw err;
    }
  }

  const directRes = await fetch('https://api.groq.com/openai/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${settings.groqApiKey.trim()}`,
    },
    body: JSON.stringify({
      model: settings.groqModel || 'openai/gpt-oss-120b',
      temperature: 0.2,
      messages,
    }),
  });

  if (!directRes.ok) {
    const errText = await directRes.text();
    throw new Error(errText || `Groq HTTP ${directRes.status}`);
  }
  return await directRes.json();
}

function parseQuickAddPayloadToTask(
  content: string,
  rawText: string,
  localResult: ReturnType<typeof parseQuickAddLocally>
) {
  const parsed = extractJSONFromText(content) as Record<string, unknown>;
  const category = VALID_CATEGORIES.includes(parsed.category as TaskCategory)
    ? (parsed.category as TaskCategory)
    : localResult.category;
  const priority = VALID_PRIORITIES.includes(parsed.priority as Priority)
    ? (parsed.priority as Priority)
    : localResult.priority;
  const rawAiDuration =
    typeof parsed.durationMinutes === 'number'
      ? parsed.durationMinutes
      : typeof parsed.durationMinutes === 'string' && parsed.durationMinutes.trim() !== ''
      ? Number(parsed.durationMinutes)
      : NaN;
  const durationMinutes =
    Number.isFinite(rawAiDuration) && rawAiDuration >= 5
      ? Math.min(240, Math.round(rawAiDuration))
      : localResult.durationMinutes;
  const dueDateTime = reconcileQuickAddDueDateTime(
    rawText,
    parsed.dueDateTime,
    localResult.dueDateTime
  );

  return {
    title: typeof parsed.title === 'string' && parsed.title.trim() ? parsed.title.trim() : localResult.title,
    category,
    priority,
    durationMinutes,
    dueDateTime,
  };
}

export async function parseQuickAddWithAI(
  rawText: string,
  settings: AISettings
): Promise<{
  title: string;
  category: TaskCategory;
  priority: Priority;
  durationMinutes: number;
  dueDateTime: string;
  source: 'groq' | 'simulasi';
  modelUsed?: string;
  fallbackReason?: string;
}> {
  const localResult = parseQuickAddLocally(rawText);

  if (settings.simulationMode) {
    return { ...localResult, source: 'simulasi', fallbackReason: 'Mode Simulasi dipaksa aktif di Setelan.' };
  }
  if (!settings.groqApiKey.trim()) {
    return { ...localResult, source: 'simulasi', fallbackReason: 'Groq API Key belum diisi.' };
  }

  try {
    const liveTime = buildLiveLocalTimeContext();
    const quickAddSystemPrompt =
      `Ekstrak detail tugas dari teks Bahasa Indonesia menjadi JSON valid (hanya JSON, tanpa markdown atau teks lain): { "title": string, "category": "Matematika"|"IPA / Sains"|"Bahasa"|"Pemrograman"|"Sejarah"|"Umum", "priority": "High"|"Medium"|"Low", "durationMinutes": number, "dueDateTime": "YYYY-MM-DDTHH:mm" }. Untuk title: bersihkan keterangan jam/tanggal/prioritas/durasi agar judul tugas rapi. Untuk durationMinutes: jika pengguna menuliskan lama/durasi waktu, pakai angka tersebut dalam menit; jika pengguna TIDAK menuliskan durasinya, perkirakan sendiri secara cerdas dan realistis dalam menit (rentang 5-240) sesuai jenis serta kompleksitas kegiatannya, jangan menyamaratakan semua tugas menjadi 30 menit. WAJIB ikuti kalender lokal berikut (jangan pakai waktu UTC atau tanggal lain): ${liveTime.summary}. Jika disebut "hari ini", gunakan ${liveTime.localDateKey}. Jika "besok", gunakan ${liveTime.tomorrowDateKey}. Jika "lusa", gunakan ${liveTime.dayAfterDateKey}.`;

    const data = await callGroqAPI(settings, [
      { role: 'system', content: quickAddSystemPrompt },
      { role: 'user', content: rawText },
    ]);

    const content = data?.choices?.[0]?.message?.content;
    if (!content) {
      return { ...localResult, source: 'simulasi', fallbackReason: 'Groq tidak mengembalikan konten.' };
    }

    const parsedFields = parseQuickAddPayloadToTask(content, rawText, localResult);
    return {
      ...parsedFields,
      source: 'groq',
      modelUsed: settings.groqModel || 'openai/gpt-oss-120b',
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Koneksi Groq gagal';
    return {
      ...localResult,
      source: 'simulasi',
      fallbackReason: `Groq gagal (${msg.slice(0, 90)}), menggunakan simulasi lokal.`,
    };
  }
}

export async function generateSmartScheduleWithAI(
  tasks: TaskItem[],
  settings: AISettings
): Promise<{
  items: SmartScheduleItem[];
  source: 'groq' | 'simulasi';
  fallbackReason?: string;
}> {
  const localItems = generateLocalSmartSchedule(tasks);
  if (localItems.length === 0) {
    return { items: [], source: 'simulasi' };
  }

  if (settings.simulationMode) {
    return { items: localItems, source: 'simulasi', fallbackReason: 'Mode Simulasi dipaksa aktif di Setelan.' };
  }
  if (!settings.groqApiKey.trim()) {
    return { items: localItems, source: 'simulasi', fallbackReason: 'Groq API Key belum diisi.' };
  }

  try {
    const activeTasks = tasks.filter((t) => !t.completed);
    const liveTime = buildLiveLocalTimeContext();
    const data = await callGroqAPI(settings, [
      {
        role: 'system',
        content:
          `Urutkan daftar tugas pelajar berdasarkan prioritas, tenggat waktu, dan durasi. ${liveTime.summary} Balas HANYA JSON valid: { "schedule": [ { "taskId": string, "order": number, "reason": string (maks 14 kata Bahasa Indonesia), "focusMinutes": 15|25|45, "breakMinutes": 3|5|10 } ] }. Gunakan 15/3 untuk ringan, 25/5 untuk standar, 45/10 untuk berat.`,
      },
      {
        role: 'user',
        content: JSON.stringify(
          activeTasks.map((t) => ({
            taskId: t.id,
            title: t.title,
            category: t.category,
            priority: t.priority,
            durationMinutes: t.durationMinutes,
            dueDateTime: t.dueDateTime,
          }))
        ),
      },
    ]);

    const content = data?.choices?.[0]?.message?.content;
    if (!content) {
      return { items: localItems, source: 'simulasi', fallbackReason: 'Groq tidak mengembalikan konten.' };
    }

    const parsed = extractJSONFromText(content) as Record<string, unknown>;
    const scheduleArr = Array.isArray(parsed.schedule) ? parsed.schedule : [];
    const byId = new Map<string, TaskItem>(activeTasks.map((t) => [t.id, t]));

    const mapped: SmartScheduleItem[] = [];
    for (const entry of scheduleArr as Array<Record<string, unknown>>) {
      const taskId = typeof entry.taskId === 'string' ? entry.taskId : '';
      const task = byId.get(taskId);
      if (!task) continue;
      byId.delete(taskId);
      const focusMin = [15, 25, 45].includes(Number(entry.focusMinutes))
        ? Number(entry.focusMinutes)
        : calculatePomodoroPlan(task.durationMinutes, task.priority).focusMinutes;
      const breakMin = focusMin === 15 ? 3 : focusMin === 45 ? 10 : 5;
      const sessionsCount = Math.max(1, Math.ceil(task.durationMinutes / focusMin));
      mapped.push({
        taskId: task.id,
        title: task.title,
        category: task.category,
        priority: task.priority,
        durationMinutes: task.durationMinutes,
        dueDateTime: task.dueDateTime,
        order: mapped.length + 1,
        reason:
          typeof entry.reason === 'string' && entry.reason.trim()
            ? entry.reason.trim()
            : 'Prioritas dan tenggat waktu membutuhkan fokus lebih awal.',
        isCurrentFocus: mapped.length === 0,
        pomodoroPlan: {
          focusMinutes: focusMin,
          breakMinutes: breakMin,
          sessionsCount,
          label:
            focusMin === 15
              ? '15/3 menit (Ringan)'
              : focusMin === 45
              ? '45/10 menit (Mendalam)'
              : '25/5 menit (Standar)',
          summary: `${sessionsCount} × ${focusMin}m fokus + ${breakMin}m jeda`,
        },
      });
    }

    for (const leftover of byId.values()) {
      const plan = calculatePomodoroPlan(leftover.durationMinutes, leftover.priority);
      mapped.push({
        taskId: leftover.id,
        title: leftover.title,
        category: leftover.category,
        priority: leftover.priority,
        durationMinutes: leftover.durationMinutes,
        dueDateTime: leftover.dueDateTime,
        order: mapped.length + 1,
        reason: 'Dijadwalkan setelah tugas dengan tenggat lebih dekat.',
        isCurrentFocus: mapped.length === 0,
        pomodoroPlan: plan,
      });
    }

    return mapped.length > 0
      ? { items: mapped, source: 'groq' }
      : { items: localItems, source: 'simulasi', fallbackReason: 'Respons jadwal Groq kosong.' };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Koneksi Groq gagal';
    return {
      items: localItems,
      source: 'simulasi',
      fallbackReason: `Groq gagal (${msg.slice(0, 90)}), menggunakan jadwal lokal.`,
    };
  }
}

export interface GeminiAttachmentPayload {
  name: string;
  mimeType: string;
  data?: string;
  textContent?: string;
}

function buildSimulatedChatReply(
  lastUserMessage: string,
  attachmentNames: string[],
  fallbackReason?: string,
  offlineReplyOverride?: string | null
): {
  reply: string;
  source: 'simulasi';
  modelUsed: string;
  fallbackReason?: string;
} {
  const clean = lastUserMessage.trim().toLowerCase();
  let reply: string;

  if (offlineReplyOverride && offlineReplyOverride.trim()) {
    reply = offlineReplyOverride.trim();
  } else if (attachmentNames.length > 0) {
    reply = `Saya menerima lampiran file (${attachmentNames.join(', ')})${
      lastUserMessage.trim() ? ` beserta pesan "${lastUserMessage.trim()}"` : ''
    }. Saat ini koneksi Gemini sedang dalam Mode Simulasi lokal, jadi analisa file belum dapat dijalankan. Pastikan Google Gemini API Key sudah aktif dan Mode Simulasi tidak dicentang di Setelan.`;
  } else if (/^(halo|hai|hi|hello|pagi|siang|sore|malam|assalamualaikum|p)\b/.test(clean)) {
    reply =
      'Halo! Ada yang ingin ditanyakan atau didiskusikan hari ini? Kamu juga bisa menanyakan fitur maupun progresmu di **BelajarKu**. (Catatan: saat ini Mode Simulasi aktif — isi Google Gemini API Key di Setelan untuk respons AI penuh.)';
  } else if (/terima\s*kasih|makasih|thanks/.test(clean)) {
    reply = 'Sama-sama! Kalau ada yang mau ditanyakan lagi, tinggal ketik saja ya.';
  } else {
    reply = `Saya menerima pesanmu: "${lastUserMessage.trim()}". Saat ini koneksi Gemini sedang dalam Mode Simulasi lokal, jadi saya belum bisa menyusun jawaban AI lengkap. Pastikan Google Gemini API Key sudah diisi di Setelan dan opsi Mode Simulasi tidak dicentang.`;
  }

  return {
    reply,
    source: 'simulasi',
    modelUsed: 'Mode Simulasi',
    fallbackReason,
  };
}

const GEMINI_SYSTEM_INSTRUCTION = buildStudyAssistantSystemInstruction(false);

const PUBLIC_GEMINI_REST_FALLBACKS = [
  'gemini-3.5-flash-lite',
  'gemini-3.8-flash',
  'gemini-2.5-flash-lite',
  'gemini-2.5-flash',
] as const;

type DirectGeminiPart =
  | { text: string }
  | { inlineData: { mimeType: string; data: string } };

function buildDirectGeminiContents(
  messages: Array<{
    role: 'user' | 'assistant';
    content: string;
    attachments?: GeminiAttachmentPayload[];
  }>
): Array<{ role: 'user' | 'model'; parts: DirectGeminiPart[] }> {
  const contents: Array<{ role: 'user' | 'model'; parts: DirectGeminiPart[] }> = [];
  for (const m of messages.slice(-20)) {
    const parts: DirectGeminiPart[] = [];
    if (Array.isArray(m.attachments)) {
      for (const att of m.attachments) {
        const fileName = att.name?.trim() || 'file';
        if (typeof att.textContent === 'string' && att.textContent.length > 0) {
          parts.push({
            text: `[Lampiran File: ${fileName}]\n${att.textContent.slice(0, 120_000)}`,
          });
        } else if (att.data && att.mimeType?.trim()) {
          parts.push({
            inlineData: {
              mimeType: att.mimeType.trim(),
              data: att.data,
            },
          });
        }
      }
    }

    const textContent = (m.content || '').trim();
    if (textContent.length > 0) {
      parts.push({ text: textContent });
    } else if (parts.length > 0 && m.role !== 'assistant') {
      parts.push({
        text: 'Tolong analisa file yang saya lampirkan ini dan jelaskan poin-poin pentingnya dengan bahasa yang mudah dipahami.',
      });
    }

    if (parts.length > 0) {
      contents.push({
        role: m.role === 'assistant' ? 'model' : 'user',
        parts,
      });
    }
  }
  return contents;
}

function extractTextFromGeminiRestPayload(payload: unknown): string {
  const candidates = (payload as { candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }> })?.candidates;
  const parts = candidates?.[0]?.content?.parts;
  if (!Array.isArray(parts)) return '';
  return parts
    .map((p) => (typeof p?.text === 'string' ? p.text : ''))
    .join('');
}

async function callGeminiDirectFromBrowser(
  messages: Array<{
    role: 'user' | 'assistant';
    content: string;
    attachments?: GeminiAttachmentPayload[];
  }>,
  settings: AISettings,
  onChunk?: (partialText: string) => void,
  parentSignal?: AbortSignal,
  options?: {
    preferredModel?: string;
    systemInstruction?: string;
    responseMimeType?: 'application/json';
    temperature?: number;
  }
): Promise<{
  reply: string;
  source: 'gemini' | 'simulasi';
  modelUsed: string;
  fallbackReason?: string;
}> {
  const lastUserEntry = [...messages].reverse().find((m) => m.role === 'user');
  const lastUserMsg = lastUserEntry?.content || '';
  const lastAttachmentNames = (lastUserEntry?.attachments || []).map((a) => a.name);

  const apiKey = settings.geminiApiKey.trim();
  if (!apiKey) {
    return buildSimulatedChatReply(
      lastUserMsg,
      lastAttachmentNames,
      'Google Gemini API Key belum diisi di Setelan.'
    );
  }

  const contents = buildDirectGeminiContents(messages);
  const candidates = Array.from(
    new Set([
      ...PUBLIC_GEMINI_REST_FALLBACKS,
      ...getGeminiCandidateModels(options?.preferredModel || settings.geminiModel),
    ])
  );

  let lastErrorMsg = 'Gagal menghubungi Google Gemini API.';

  for (const candidate of candidates) {
    if (parentSignal?.aborted) break;

    const modelController = new AbortController();
    let receivedChunk = false;
    const ttftTimer = setTimeout(() => {
      if (!receivedChunk) {
        modelController.abort(new Error(`Timeout pada ${candidate}`));
      }
    }, 15_000);

    const onParentAbort = () => modelController.abort(parentSignal?.reason);
    parentSignal?.addEventListener('abort', onParentAbort, { once: true });

    const liveTime = buildLiveLocalTimeContext();
    const baseSystemText = options?.systemInstruction?.trim() || GEMINI_SYSTEM_INSTRUCTION;
    const bodyPayload = JSON.stringify({
      systemInstruction: {
        parts: [
          {
            text: `${baseSystemText}\n\nInformasi waktu nyata di perangkat pengguna: ${liveTime.summary}`,
          },
        ],
      },
      contents,
      generationConfig: {
        temperature: options?.temperature ?? 0.4,
        ...(options?.responseMimeType ? { responseMimeType: options.responseMimeType } : {}),
      },
    });

    try {
      if (onChunk) {
        const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
          candidate
        )}:streamGenerateContent?alt=sse&key=${encodeURIComponent(apiKey)}`;
        const res = await fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: modelController.signal,
          body: bodyPayload,
        });

        if (!res.ok) {
          const errJson = await res.json().catch(() => null);
          const apiMsg = errJson?.error?.message || `HTTP ${res.status}`;
          lastErrorMsg = apiMsg;
          clearTimeout(ttftTimer);
          parentSignal?.removeEventListener('abort', onParentAbort);
          if (res.status === 401 || res.status === 403 || /API_KEY_INVALID|API key not valid/i.test(apiMsg)) {
            return buildSimulatedChatReply(
              lastUserMsg,
              lastAttachmentNames,
              `Google Gemini API Key tidak valid: ${String(apiMsg).slice(0, 120)}`
            );
          }
          continue;
        }

        if (res.body) {
          const reader = res.body.getReader();
          const decoder = new TextDecoder();
          let buffer = '';
          let accumulated = '';

          while (true) {
            const { value, done } = await reader.read();
            if (done) break;
            buffer += decoder.decode(value, { stream: true });
            const lines = buffer.split('\n');
            buffer = lines.pop() ?? '';

            for (const rawLine of lines) {
              const line = rawLine.trim();
              if (!line.startsWith('data:')) continue;
              const jsonStr = line.slice(5).trim();
              if (!jsonStr || jsonStr === '[DONE]') continue;
              try {
                const parsed = JSON.parse(jsonStr);
                const textPart = extractTextFromGeminiRestPayload(parsed);
                if (textPart) {
                  if (!receivedChunk) {
                    receivedChunk = true;
                    clearTimeout(ttftTimer);
                  }
                  accumulated += textPart;
                  onChunk(accumulated);
                }
              } catch {
                // ignore partial SSE line
              }
            }
          }

          if (buffer.trim().startsWith('data:')) {
            const jsonStr = buffer.trim().slice(5).trim();
            if (jsonStr && jsonStr !== '[DONE]') {
              try {
                const parsed = JSON.parse(jsonStr);
                const textPart = extractTextFromGeminiRestPayload(parsed);
                if (textPart) {
                  accumulated += textPart;
                  onChunk(accumulated);
                }
              } catch {
                // ignore
              }
            }
          }

          clearTimeout(ttftTimer);
          parentSignal?.removeEventListener('abort', onParentAbort);

          if (accumulated.trim()) {
            return {
              reply: accumulated.trim(),
              source: 'gemini',
              modelUsed: candidate,
            };
          }
          continue;
        }
      }

      // Non-streaming fallback
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
        candidate
      )}:generateContent?key=${encodeURIComponent(apiKey)}`;
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: modelController.signal,
        body: bodyPayload,
      });
      clearTimeout(ttftTimer);
      parentSignal?.removeEventListener('abort', onParentAbort);

      const data = await res.json().catch(() => null);
      if (!res.ok) {
        const apiMsg = data?.error?.message || `HTTP ${res.status}`;
        lastErrorMsg = apiMsg;
        if (res.status === 401 || res.status === 403 || /API_KEY_INVALID|API key not valid/i.test(apiMsg)) {
          return buildSimulatedChatReply(
            lastUserMsg,
            lastAttachmentNames,
            `Google Gemini API Key tidak valid: ${String(apiMsg).slice(0, 120)}`
          );
        }
        continue;
      }

      const reply = extractTextFromGeminiRestPayload(data).trim();
      if (reply) {
        return {
          reply,
          source: 'gemini',
          modelUsed: candidate,
        };
      }
    } catch (err) {
      clearTimeout(ttftTimer);
      parentSignal?.removeEventListener('abort', onParentAbort);
      lastErrorMsg = err instanceof Error ? err.message : 'Gagal menghubungi Google Gemini API.';
      continue;
    }
  }

  return buildSimulatedChatReply(
    lastUserMsg,
    lastAttachmentNames,
    `Gemini API gagal: ${String(lastErrorMsg).slice(0, 120)}`
  );
}

export async function chatWithStudyAssistant(
  messages: Array<{
    role: 'user' | 'assistant';
    content: string;
    attachments?: GeminiAttachmentPayload[];
  }>,
  settings: AISettings,
  onChunk?: (partialText: string) => void,
  chatOptions?: {
    systemInstruction?: string;
    offlineReplyOverride?: string | null;
  }
): Promise<{
  reply: string;
  source: 'gemini' | 'simulasi';
  modelUsed: string;
  fallbackReason?: string;
}> {
  const lastUserEntry = [...messages].reverse().find((m) => m.role === 'user');
  const lastUserMsg = lastUserEntry?.content || '';
  const lastAttachmentNames = (lastUserEntry?.attachments || []).map((a) => a.name);
  const resolvedSystemInstruction =
    chatOptions?.systemInstruction?.trim() || GEMINI_SYSTEM_INSTRUCTION;
  const offlineOverride = chatOptions?.offlineReplyOverride || null;

  if (settings.simulationMode) {
    return buildSimulatedChatReply(
      lastUserMsg,
      lastAttachmentNames,
      'Mode Simulasi dipaksa aktif di Setelan.',
      offlineOverride
    );
  }

  const controller = new AbortController();
  const timeoutId = setTimeout(() => {
    controller.abort(new Error('Waktu tunggu habis (koneksi lambat atau terputus).'));
  }, 60_000);

  try {
    const liveTime = buildLiveLocalTimeContext();
    const response = await fetch('/api/ai/gemini', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: controller.signal,
      body: JSON.stringify({
        messages: messages.slice(-20),
        model: settings.geminiModel || 'gemini-4-hydrogen',
        customApiKey: settings.geminiApiKey?.trim() || undefined,
        stream: Boolean(onChunk),
        clientTimeContext: liveTime.summary,
        systemInstruction: resolvedSystemInstruction,
      }),
    });

    const contentType = response.headers.get('content-type') || '';

    // On static hosts (like Vercel / PWA2APK) without Express backend, /api/ai/gemini returns 404/405 or HTML fallback
    if (
      response.status === 404 ||
      response.status === 405 ||
      response.status === 501 ||
      (!contentType.includes('json') && !contentType.includes('ndjson'))
    ) {
      const directResult = await callGeminiDirectFromBrowser(
        messages,
        settings,
        onChunk,
        controller.signal,
        { systemInstruction: resolvedSystemInstruction }
      );
      clearTimeout(timeoutId);
      if (directResult.source === 'simulasi' && offlineOverride) {
        return { ...directResult, reply: offlineOverride };
      }
      return directResult;
    }

    if (response.ok && contentType.includes('ndjson') && response.body) {
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      let accumulated = '';
      let modelUsed: string = settings.geminiModel || 'gemini-4-hydrogen';
      let streamError: string | null = null;

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() ?? '';

        for (const line of lines) {
          const trimmedLine = line.trim();
          if (!trimmedLine) continue;
          try {
            const event = JSON.parse(trimmedLine) as {
              type?: string;
              text?: string;
              modelUsed?: string;
              error?: string;
            };
            if (event.type === 'chunk' && typeof event.text === 'string') {
              accumulated += event.text;
              onChunk?.(accumulated);
            } else if (event.type === 'done' && event.modelUsed) {
              modelUsed = event.modelUsed;
            } else if (event.type === 'error' && event.error) {
              streamError = event.error;
            }
          } catch {
            // ignore malformed line
          }
        }
      }

      if (buffer.trim()) {
        try {
          const event = JSON.parse(buffer.trim()) as {
            type?: string;
            text?: string;
            modelUsed?: string;
            error?: string;
          };
          if (event.type === 'chunk' && typeof event.text === 'string') {
            accumulated += event.text;
            onChunk?.(accumulated);
          } else if (event.type === 'done' && event.modelUsed) {
            modelUsed = event.modelUsed;
          } else if (event.type === 'error' && event.error) {
            streamError = event.error;
          }
        } catch {
          // ignore
        }
      }

      clearTimeout(timeoutId);

      if (accumulated.trim()) {
        return {
          reply: accumulated.trim(),
          source: 'gemini',
          modelUsed,
        };
      }

      const reason =
        streamError === 'GEMINI_KEY_NOT_CONFIGURED'
          ? 'Google Gemini API Key belum diisi di Setelan atau Environment Vercel (GEMINI_API_KEY).'
          : streamError
          ? `Gemini API gagal: ${String(streamError).slice(0, 120)}`
          : 'Respons model kosong.';
      return buildSimulatedChatReply(lastUserMsg, lastAttachmentNames, reason, offlineOverride);
    }

    const data = await response.json().catch(() => ({}));
    clearTimeout(timeoutId);

    if (!response.ok || !data || data.error || !data.reply) {
      const reason =
        data?.error === 'GEMINI_KEY_NOT_CONFIGURED'
          ? 'Google Gemini API Key belum diisi di Setelan atau Environment Vercel (GEMINI_API_KEY).'
          : data?.error
          ? `Gemini API gagal: ${String(data.error).slice(0, 120)}`
          : `Server mengembalikan status ${response.status}`;
      return buildSimulatedChatReply(lastUserMsg, lastAttachmentNames, reason, offlineOverride);
    }

    return {
      reply: String(data.reply).trim(),
      source: 'gemini',
      modelUsed: data.modelUsed || settings.geminiModel,
    };
  } catch (err) {
    if (settings.geminiApiKey.trim() && !(err instanceof Error && err.name === 'AbortError')) {
      try {
        const directResult = await callGeminiDirectFromBrowser(
          messages,
          settings,
          onChunk,
          controller.signal,
          { systemInstruction: resolvedSystemInstruction }
        );
        clearTimeout(timeoutId);
        if (directResult.source === 'simulasi' && offlineOverride) {
          return { ...directResult, reply: offlineOverride };
        }
        return directResult;
      } catch {
        // fall through to standard error reply
      }
    }
    clearTimeout(timeoutId);
    const msg =
      err instanceof Error
        ? err.name === 'AbortError'
          ? 'Koneksi ke AI melebihi batas waktu. Coba perkecil ukuran file atau kirim ulang.'
          : err.message
        : 'Gagal menghubungi server AI';
    return buildSimulatedChatReply(lastUserMsg, lastAttachmentNames, msg, offlineOverride);
  }
}
