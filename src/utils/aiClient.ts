import type {
  AISettings,
  Priority,
  SmartScheduleItem,
  TaskCategory,
  TaskItem,
} from '../types/planner';
import {
  calculatePomodoroPlan,
  generateLocalSmartSchedule,
  parseQuickAddLocally,
} from './plannerLogic';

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

    if (proxyRes.status !== 404) {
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
    const todayStr = new Date().toISOString().slice(0, 16);
    const data = await callGroqAPI(settings, [
      {
        role: 'system',
        content:
          'Ekstrak detail tugas belajar dari teks Bahasa Indonesia menjadi JSON valid (hanya JSON, tanpa teks lain): { "title": string, "category": "Matematika"|"IPA / Sains"|"Bahasa"|"Pemrograman"|"Sejarah"|"Umum", "priority": "High"|"Medium"|"Low", "durationMinutes": number, "dueDateTime": "YYYY-MM-DDTHH:mm" }. Waktu sekarang: ' +
          todayStr,
      },
      { role: 'user', content: rawText },
    ]);

    const content = data?.choices?.[0]?.message?.content;
    if (!content) {
      return { ...localResult, source: 'simulasi', fallbackReason: 'Groq tidak mengembalikan konten.' };
    }

    const parsed = extractJSONFromText(content) as Record<string, unknown>;
    const category = VALID_CATEGORIES.includes(parsed.category as TaskCategory)
      ? (parsed.category as TaskCategory)
      : localResult.category;
    const priority = VALID_PRIORITIES.includes(parsed.priority as Priority)
      ? (parsed.priority as Priority)
      : localResult.priority;
    const durationMinutes =
      typeof parsed.durationMinutes === 'number' && parsed.durationMinutes >= 5
        ? Math.min(240, Math.round(parsed.durationMinutes))
        : localResult.durationMinutes;
    const dueDateTime =
      typeof parsed.dueDateTime === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(parsed.dueDateTime)
        ? parsed.dueDateTime.slice(0, 16)
        : localResult.dueDateTime;

    return {
      title: typeof parsed.title === 'string' && parsed.title.trim() ? parsed.title.trim() : localResult.title,
      category,
      priority,
      durationMinutes,
      dueDateTime,
      source: 'groq',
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
    const data = await callGroqAPI(settings, [
      {
        role: 'system',
        content:
          'Urutkan daftar tugas pelajar berdasarkan prioritas, tenggat waktu, dan durasi. Balas HANYA JSON valid: { "schedule": [ { "taskId": string, "order": number, "reason": string (maks 14 kata Bahasa Indonesia), "focusMinutes": 15|25|45, "breakMinutes": 3|5|10 } ] }. Gunakan 15/3 untuk ringan, 25/5 untuk standar, 45/10 untuk berat.',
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
  fallbackReason?: string
): {
  reply: string;
  source: 'simulasi';
  modelUsed: string;
  fallbackReason?: string;
} {
  const clean = lastUserMessage.trim().toLowerCase();
  let reply: string;

  if (attachmentNames.length > 0) {
    reply = `Saya menerima lampiran file (${attachmentNames.join(', ')})${
      lastUserMessage.trim() ? ` beserta pesan "${lastUserMessage.trim()}"` : ''
    }. Saat ini koneksi Gemini sedang dalam Mode Simulasi lokal, jadi analisa file belum dapat dijalankan. Pastikan Google Gemini API Key sudah aktif dan Mode Simulasi tidak dicentang di Setelan.`;
  } else if (/^(halo|hai|hi|hello|pagi|siang|sore|malam|assalamualaikum|p)\b/.test(clean)) {
    reply =
      'Halo! Ada yang ingin ditanyakan atau didiskusikan hari ini? (Catatan: saat ini Mode Simulasi aktif — isi Google Gemini API Key di Setelan untuk respons AI penuh.)';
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

export async function chatWithStudyAssistant(
  messages: Array<{
    role: 'user' | 'assistant';
    content: string;
    attachments?: GeminiAttachmentPayload[];
  }>,
  settings: AISettings,
  onChunk?: (partialText: string) => void
): Promise<{
  reply: string;
  source: 'gemini' | 'simulasi';
  modelUsed: string;
  fallbackReason?: string;
}> {
  const lastUserEntry = [...messages].reverse().find((m) => m.role === 'user');
  const lastUserMsg = lastUserEntry?.content || '';
  const lastAttachmentNames = (lastUserEntry?.attachments || []).map((a) => a.name);

  if (settings.simulationMode) {
    return buildSimulatedChatReply(
      lastUserMsg,
      lastAttachmentNames,
      'Mode Simulasi dipaksa aktif di Setelan.'
    );
  }

  const controller = new AbortController();
  const timeoutId = setTimeout(() => {
    controller.abort(new Error('Waktu tunggu habis (koneksi lambat atau terputus).'));
  }, 60_000);

  try {
    const response = await fetch('/api/ai/gemini', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: controller.signal,
      body: JSON.stringify({
        messages: messages.slice(-20),
        model: settings.geminiModel || 'gemini-4-hydrogen',
        customApiKey: settings.geminiApiKey?.trim() || undefined,
        stream: Boolean(onChunk),
      }),
    });

    const contentType = response.headers.get('content-type') || '';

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
          ? 'Google Gemini API Key belum diisi.'
          : streamError
          ? `Gemini API gagal: ${String(streamError).slice(0, 120)}`
          : 'Respons model kosong.';
      return buildSimulatedChatReply(lastUserMsg, lastAttachmentNames, reason);
    }

    const data = await response.json().catch(() => ({}));
    clearTimeout(timeoutId);

    if (!response.ok || !data || data.error || !data.reply) {
      const reason =
        data?.error === 'GEMINI_KEY_NOT_CONFIGURED'
          ? 'Google Gemini API Key belum diisi.'
          : data?.error
          ? `Gemini API gagal: ${String(data.error).slice(0, 120)}`
          : `Server mengembalikan status ${response.status}`;
      return buildSimulatedChatReply(lastUserMsg, lastAttachmentNames, reason);
    }

    return {
      reply: String(data.reply).trim(),
      source: 'gemini',
      modelUsed: data.modelUsed || settings.geminiModel,
    };
  } catch (err) {
    clearTimeout(timeoutId);
    const msg =
      err instanceof Error
        ? err.name === 'AbortError'
          ? 'Koneksi ke AI melebihi batas waktu. Coba perkecil ukuran file atau kirim ulang.'
          : err.message
        : 'Gagal menghubungi server AI';
    return buildSimulatedChatReply(lastUserMsg, lastAttachmentNames, msg);
  }
}
