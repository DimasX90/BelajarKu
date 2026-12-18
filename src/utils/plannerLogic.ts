import type {
  DayOfWeek,
  GeminiModelId,
  HabitDailySlot,
  HabitFrequency,
  HabitItem,
  HabitStats,
  PomodoroPacket,
  Priority,
  SmartScheduleItem,
  TaskCategory,
  TaskItem,
} from '../types/planner';

const DAY_NAMES_ID = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'];
export const ORDERED_WEEK_DAYS: { day: DayOfWeek; short: string; full: string }[] = [
  { day: 1, short: 'Sen', full: 'Senin' },
  { day: 2, short: 'Sel', full: 'Selasa' },
  { day: 3, short: 'Rab', full: 'Rabu' },
  { day: 4, short: 'Kam', full: 'Kamis' },
  { day: 5, short: 'Jum', full: 'Jumat' },
  { day: 6, short: 'Sab', full: 'Sabtu' },
  { day: 0, short: 'Min', full: 'Minggu' },
];
const MONTH_NAMES_ID = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'Mei',
  'Jun',
  'Jul',
  'Agu',
  'Sep',
  'Okt',
  'Nov',
  'Des',
];

export function getLocalDateKey(date: Date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function sanitizeNumericInput(raw: string): string {
  const digitsOnly = raw.replace(/\D/g, '');
  return digitsOnly.replace(/^0+(?=\d)/, '');
}

export function addDaysToDateKey(dateKey: string, deltaDays: number): string {
  const [y, m, d] = dateKey.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  dt.setDate(dt.getDate() + deltaDays);
  return getLocalDateKey(dt);
}

export function getLast7DayKeys(
  referenceDate: Date = new Date()
): { dateKey: string; label: string; dayOfWeek: DayOfWeek }[] {
  const todayKey = getLocalDateKey(referenceDate);
  const days: { dateKey: string; label: string; dayOfWeek: DayOfWeek }[] = [];
  for (let offset = -6; offset <= 0; offset++) {
    const key = addDaysToDateKey(todayKey, offset);
    const [y, m, d] = key.split('-').map(Number);
    const dt = new Date(y, m - 1, d);
    const dayOfWeek = dt.getDay() as DayOfWeek;
    days.push({
      dateKey: key,
      label: DAY_NAMES_ID[dayOfWeek],
      dayOfWeek,
    });
  }
  return days;
}

export function formatIndonesianDateTime(dateTimeStr: string, referenceDate: Date = new Date()): string {
  if (!dateTimeStr) return 'Tanpa tenggat';
  const [datePart, timePart] = dateTimeStr.split('T');
  const todayKey = getLocalDateKey(referenceDate);
  const tomorrowKey = addDaysToDateKey(todayKey, 1);

  let dateLabel = datePart;
  if (datePart === todayKey) {
    dateLabel = 'Hari Ini';
  } else if (datePart === tomorrowKey) {
    dateLabel = 'Besok';
  } else {
    const [y, m, d] = datePart.split('-').map(Number);
    if (y && m && d) {
      dateLabel = `${d} ${MONTH_NAMES_ID[m - 1]}`;
    }
  }

  return timePart ? `${dateLabel}, ${timePart.slice(0, 5)}` : dateLabel;
}

export function isTaskOverdue(task: TaskItem, now: Date = new Date()): boolean {
  if (task.completed || !task.dueDateTime) return false;
  const due = new Date(task.dueDateTime);
  if (Number.isNaN(due.getTime())) return false;
  return due.getTime() < now.getTime();
}

export function isTaskDueToday(task: TaskItem, now: Date = new Date()): boolean {
  if (!task.dueDateTime) return false;
  const datePart = task.dueDateTime.split('T')[0];
  return datePart === getLocalDateKey(now);
}

export function isTaskUpcoming(task: TaskItem, now: Date = new Date()): boolean {
  if (task.completed || !task.dueDateTime) return false;
  const datePart = task.dueDateTime.split('T')[0];
  const todayKey = getLocalDateKey(now);
  if (datePart > todayKey) return true;
  if (datePart === todayKey) {
    const due = new Date(task.dueDateTime);
    if (!Number.isNaN(due.getTime())) {
      return due.getTime() > now.getTime();
    }
  }
  return false;
}

export function calculatePomodoroPlan(durationMinutes: number, priority: Priority): PomodoroPacket {
  const safeDuration = Math.max(10, Math.round(durationMinutes || 25));

  if (safeDuration <= 25 && priority !== 'High') {
    const focusMinutes = 15;
    const breakMinutes = 3;
    const sessionsCount = Math.max(1, Math.ceil(safeDuration / focusMinutes));
    return {
      focusMinutes,
      breakMinutes,
      sessionsCount,
      label: '15/3 menit (Ringan)',
      summary: `${sessionsCount} × ${focusMinutes}m fokus + ${breakMinutes}m jeda`,
    };
  }

  if (safeDuration >= 65 || (priority === 'High' && safeDuration >= 45)) {
    const focusMinutes = 45;
    const breakMinutes = 10;
    const sessionsCount = Math.max(1, Math.ceil(safeDuration / focusMinutes));
    return {
      focusMinutes,
      breakMinutes,
      sessionsCount,
      label: '45/10 menit (Mendalam)',
      summary: `${sessionsCount} × ${focusMinutes}m fokus + ${breakMinutes}m jeda`,
    };
  }

  const focusMinutes = 25;
  const breakMinutes = 5;
  const sessionsCount = Math.max(1, Math.ceil(safeDuration / focusMinutes));
  return {
    focusMinutes,
    breakMinutes,
    sessionsCount,
    label: '25/5 menit (Standar)',
    summary: `${sessionsCount} × ${focusMinutes}m fokus + ${breakMinutes}m jeda`,
  };
}

export function generateLocalSmartSchedule(
  tasks: TaskItem[],
  now: Date = new Date()
): SmartScheduleItem[] {
  const activeTasks = tasks.filter((t) => !t.completed);
  const priorityScore: Record<Priority, number> = {
    High: 100,
    Medium: 55,
    Low: 20,
  };

  const scored = activeTasks.map((task) => {
    const pScore = priorityScore[task.priority] ?? 20;
    const dueMs = task.dueDateTime ? new Date(task.dueDateTime).getTime() : Number.MAX_SAFE_INTEGER;
    const hoursLeft = Number.isFinite(dueMs)
      ? (dueMs - now.getTime()) / (1000 * 60 * 60)
      : 9999;

    let urgencyScore = 0;
    if (hoursLeft <= 0) urgencyScore = 140;
    else if (hoursLeft <= 6) urgencyScore = 110;
    else if (hoursLeft <= 24) urgencyScore = 80;
    else if (hoursLeft <= 72) urgencyScore = 45;
    else urgencyScore = 15;

    // Slight quick-win boost for timed <= 30 min tasks when priority is equal
    const hasDuration = task.durationMinutes > 0;
    const quickWinBonus = hasDuration && task.durationMinutes <= 30 ? 10 : 0;
    const totalScore = pScore + urgencyScore + quickWinBonus;

    let reason = '';
    if (hoursLeft <= 0) {
      reason = `Sudah melewati tenggat, prioritas ${task.priority.toLowerCase()} perlu diselesaikan segera.`;
    } else if (task.priority === 'High' && hoursLeft <= 24) {
      reason = hasDuration
        ? `Prioritas tinggi dengan tenggat kurang dari 24 jam (${task.durationMinutes} mnt).`
        : 'Prioritas tinggi dengan tenggat kurang dari 24 jam.';
    } else if (task.priority === 'High') {
      reason = hasDuration
        ? `Prioritas tinggi dan butuh konsentrasi terstruktur (${task.durationMinutes} mnt).`
        : 'Prioritas tinggi dan butuh diselesaikan segera.';
    } else if (hoursLeft <= 24) {
      reason = `Tenggat hari ini/besok, selesaikan sebelum menumpuk.`;
    } else if (hasDuration && task.durationMinutes <= 25) {
      reason = `Tugas singkat (${task.durationMinutes} mnt), ideal untuk menjaga momentum fokus.`;
    } else {
      reason = hasDuration
        ? `Prioritas ${task.priority.toLowerCase()} dengan jadwal masih leluasa (${task.durationMinutes} mnt).`
        : `Prioritas ${task.priority.toLowerCase()} dengan jadwal masih leluasa.`;
    }

    return {
      task,
      totalScore,
      dueMs,
      reason,
    };
  });

  scored.sort((a, b) => {
    if (b.totalScore !== a.totalScore) return b.totalScore - a.totalScore;
    return a.dueMs - b.dueMs;
  });

  return scored.map((entry, idx) => ({
    taskId: entry.task.id,
    title: entry.task.title,
    category: entry.task.category,
    priority: entry.task.priority,
    durationMinutes: entry.task.durationMinutes,
    dueDateTime: entry.task.dueDateTime,
    order: idx + 1,
    reason: entry.reason,
    isCurrentFocus: idx === 0,
    pomodoroPlan: calculatePomodoroPlan(entry.task.durationMinutes, entry.task.priority),
  }));
}

const FULL_WEEKDAY_NAMES_ID = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
const FULL_MONTH_NAMES_ID = [
  'Januari',
  'Februari',
  'Maret',
  'April',
  'Mei',
  'Juni',
  'Juli',
  'Agustus',
  'September',
  'Oktober',
  'November',
  'Desember',
];

const WEEKDAY_ALIASES: Array<{ pattern: RegExp; day: DayOfWeek }> = [
  { pattern: /\bminggu\b/i, day: 0 },
  { pattern: /\bsenin\b/i, day: 1 },
  { pattern: /\bselasa\b/i, day: 2 },
  { pattern: /\brabu\b/i, day: 3 },
  { pattern: /\bkamis\b/i, day: 4 },
  { pattern: /\bjum['’]?at\b/i, day: 5 },
  { pattern: /\bsabtu\b/i, day: 6 },
];

export interface LiveLocalTimeContext {
  localDateKey: string;
  localTimeStr: string;
  localDateTimeStr: string;
  dayNameFull: string;
  formattedDateFull: string;
  tomorrowDateKey: string;
  dayAfterDateKey: string;
  upcomingWeekCalendar: string;
  summary: string;
}

export function buildLiveLocalTimeContext(now: Date = new Date()): LiveLocalTimeContext {
  const localDateKey = getLocalDateKey(now);
  const hh = String(now.getHours()).padStart(2, '0');
  const mm = String(now.getMinutes()).padStart(2, '0');
  const localTimeStr = `${hh}:${mm}`;
  const localDateTimeStr = `${localDateKey}T${localTimeStr}`;
  const dayNameFull = FULL_WEEKDAY_NAMES_ID[now.getDay()];
  const monthName = FULL_MONTH_NAMES_ID[now.getMonth()];
  const formattedDateFull = `${dayNameFull}, ${now.getDate()} ${monthName} ${now.getFullYear()}`;
  const tomorrowDateKey = addDaysToDateKey(localDateKey, 1);
  const dayAfterDateKey = addDaysToDateKey(localDateKey, 2);

  const calendarParts: string[] = [];
  for (let offset = 0; offset < 7; offset++) {
    const key = addDaysToDateKey(localDateKey, offset);
    const [y, m, d] = key.split('-').map(Number);
    const dt = new Date(y, m - 1, d);
    const dName = FULL_WEEKDAY_NAMES_ID[dt.getDay()];
    const prefix = offset === 0 ? 'Hari ini' : offset === 1 ? 'Besok' : offset === 2 ? 'Lusa' : dName;
    calendarParts.push(
      offset <= 2 ? `${prefix} (${dName}): ${key}` : `${dName}: ${key}`
    );
  }
  const upcomingWeekCalendar = calendarParts.join(' | ');

  const summary = `Waktu LOKAL perangkat saat ini: ${formattedDateFull}, pukul ${localTimeStr} (${localDateTimeStr}). Kalender 7 hari ke depan: ${upcomingWeekCalendar}.`;

  return {
    localDateKey,
    localTimeStr,
    localDateTimeStr,
    dayNameFull,
    formattedDateFull,
    tomorrowDateKey,
    dayAfterDateKey,
    upcomingWeekCalendar,
    summary,
  };
}

function resolveExplicitDateKeyFromIndonesianText(
  rawText: string,
  now: Date = new Date()
): string | null {
  const localToday = getLocalDateKey(now);
  const text = rawText.trim();

  if (/\b(hari\s+ini|hr\s+ini|pagi\s+ini|siang\s+ini|sore\s+ini|malam\s+ini)\b/i.test(text)) {
    return localToday;
  }
  if (/\bbesok\b/i.test(text)) {
    return addDaysToDateKey(localToday, 1);
  }
  if (/\blusa\b/i.test(text)) {
    return addDaysToDateKey(localToday, 2);
  }
  if (/\bminggu\s+depan\b/i.test(text)) {
    return addDaysToDateKey(localToday, 7);
  }

  for (const entry of WEEKDAY_ALIASES) {
    if (entry.pattern.test(text)) {
      const todayDow = now.getDay();
      let diff = (entry.day - todayDow + 7) % 7;
      if (diff === 0 && /\bdepan\b/i.test(text)) {
        diff = 7;
      }
      return addDaysToDateKey(localToday, diff);
    }
  }

  return null;
}

function extractExplicitTimeFromIndonesianText(rawText: string): string | null {
  const match =
    rawText.match(/(?:jam|pukul)\s*(\d{1,2})(?:[:.](\d{2}))?(?:\s*(pagi|siang|sore|malam))?\b/i) ||
    rawText.match(/\b(\d{1,2})[:.](\d{2})(?:\s*(pagi|siang|sore|malam))?\b/i);
  if (!match) return null;

  let h = Math.min(23, Math.max(0, parseInt(match[1], 10)));
  const m = match[2] ? Math.min(59, Math.max(0, parseInt(match[2], 10))) : 0;
  const period = (match[3] || '').toLowerCase();

  if (period === 'siang' && h >= 1 && h <= 11) {
    h = h < 11 ? h + 12 : 11;
  } else if (period === 'sore' && h >= 1 && h <= 11) {
    h += 12;
  } else if (period === 'malam') {
    if (h === 12) {
      h = 0;
    } else if (h >= 1 && h <= 11) {
      h += 12;
    }
  } else if (period === 'pagi' && h === 12) {
    h = 0;
  }

  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function reconcileQuickAddDueDateTime(
  rawText: string,
  aiDueDateTime: unknown,
  fallbackDueDateTime: string,
  now: Date = new Date()
): string {
  const live = buildLiveLocalTimeContext(now);
  const baseStr =
    typeof aiDueDateTime === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(aiDueDateTime)
      ? aiDueDateTime.slice(0, 16)
      : fallbackDueDateTime;

  let [datePart, timePart] = baseStr.split('T');
  if (!datePart || !/^\d{4}-\d{2}-\d{2}$/.test(datePart)) {
    datePart = live.localDateKey;
  }
  if (!timePart || !/^\d{2}:\d{2}$/.test(timePart)) {
    timePart = '19:00';
  }

  const explicitDate = resolveExplicitDateKeyFromIndonesianText(rawText, now);
  if (explicitDate) {
    datePart = explicitDate;
  } else if (datePart < live.localDateKey) {
    // Prevent LLM UTC/training-date bias from putting an undated task in the past
    datePart = live.localDateKey;
  }

  const explicitTime = extractExplicitTimeFromIndonesianText(rawText);
  if (explicitTime) {
    timePart = explicitTime;
  }

  return `${datePart}T${timePart}`;
}

export function hasExplicitDurationInText(rawText: string): boolean {
  const text = rawText.trim();
  if (/(\d+)\s*(menit|mnt|min)\b/i.test(text)) return true;
  if (/\bsetengah\s+jam\b/i.test(text)) return true;
  const hourMatches = Array.from(text.matchAll(/(\d+(?:[.,]\d+)?)\s*jam\b/gi));
  return hourMatches.some((m) => {
    const idx = m.index ?? 0;
    const before = text.slice(Math.max(0, idx - 8), idx).toLowerCase();
    return !/\b(?:jam|pukul)\s*$/.test(before);
  });
}

export function estimateTaskDurationMinutes(
  rawText: string,
  category: TaskCategory,
  priority: Priority
): number {
  const text = rawText.toLowerCase();

  // Quick personal hygiene / worship rituals
  if (/\b(gosok\s*gigi|sikat\s*gigi|wudhu|cuci\s*muka|minum\s*obat|sholat|shalat|doa)\b/i.test(text)) {
    return 10;
  }
  if (/\b(mandi|sarapan|ganti\s*baju|siapkan\s*tas|cuci\s*tangan)\b/i.test(text)) {
    return 15;
  }
  if (/\b(merapikan|rapikan|beres|sapu|pel|cuci\s*piring|jemur|lipat|kamar|tempat\s*tidur)\b/i.test(text)) {
    return 20;
  }

  // Deep projects, coding, exam prep, workouts
  if (/\b(project|proyek|skripsi|aplikasi|tryout|uts|uas|ujian|presentasi|makalah|gym)\b/i.test(text)) {
    return 60;
  }
  if (/\b(olahraga|lari|jogging|workout|senam|coding|program|pemrograman|web|algoritma)\b/i.test(text)) {
    return 45;
  }

  // Short reading / memorization / review
  if (/\b(hafal|hafalan|kosakata|catatan|ringkas|membaca|baca|artikel|review)\b/i.test(text)) {
    return 25;
  }

  // Exercises / homework
  if (/\b(latihan|soal|pr|tugas|kuis|quiz|esai|essay)\b/i.test(text)) {
    return category === 'Matematika' || category === 'IPA / Sains' || category === 'Pemrograman'
      ? 45
      : 35;
  }

  if (category === 'Matematika' || category === 'IPA / Sains' || category === 'Pemrograman') {
    return 45;
  }
  if (category === 'Bahasa' || category === 'Sejarah') {
    return 30;
  }
  if (priority === 'High') return 35;
  if (priority === 'Low') return 15;
  return 25;
}

export function parseQuickAddLocally(
  rawText: string,
  now: Date = new Date()
): {
  title: string;
  category: TaskCategory;
  priority: Priority;
  durationMinutes: number;
  dueDateTime: string;
} {
  const text = rawText.trim();

  // Detect priority
  let priority: Priority = 'Medium';
  if (/\b(tinggi|urgent|penting|high|segera)\b/i.test(text)) {
    priority = 'High';
  } else if (/\b(rendah|santai|low)\b/i.test(text)) {
    priority = 'Low';
  }

  // Detect category first so duration estimation can leverage it
  let category: TaskCategory = 'Umum';
  if (/\b(matematika|kalkulus|aljabar|integral|geometri|statistika)\b/i.test(text)) {
    category = 'Matematika';
  } else if (/\b(fisika|kimia|biologi|ipa|sains|kuantum|lab)\b/i.test(text)) {
    category = 'IPA / Sains';
  } else if (/\b(bahasa|inggris|indonesia|essay|esai|membaca|sastra|kosakata)\b/i.test(text)) {
    category = 'Bahasa';
  } else if (/\b(coding|program|pemrograman|react|python|javascript|algoritma|web)\b/i.test(text)) {
    category = 'Pemrograman';
  } else if (/\b(sejarah|ips|geografi|ekonomi|pkn)\b/i.test(text)) {
    category = 'Sejarah';
  }

  // Detect explicit duration in minutes or hours; auto-estimate realistically if omitted
  let durationMinutes = 0;
  const minMatch = text.match(/(\d+)\s*(menit|mnt|min)\b/i);
  const halfHourMatch = text.match(/\bsetengah\s+jam\b/i);
  const hourMatches = Array.from(text.matchAll(/(\d+(?:[.,]\d+)?)\s*jam\b/gi));
  const validHourMatch = hourMatches.find((m) => {
    const idx = m.index ?? 0;
    const before = text.slice(Math.max(0, idx - 8), idx).toLowerCase();
    return !/\b(?:jam|pukul)\s*$/.test(before);
  });

  if (minMatch) {
    durationMinutes = Math.min(240, Math.max(5, parseInt(minMatch[1], 10)));
  } else if (halfHourMatch) {
    durationMinutes = 30;
  } else if (validHourMatch) {
    const rawHours = parseFloat(validHourMatch[1].replace(',', '.'));
    if (Number.isFinite(rawHours) && rawHours > 0) {
      durationMinutes = Math.min(240, Math.max(15, Math.round(rawHours * 60)));
    }
  } else {
    durationMinutes = estimateTaskDurationMinutes(text, category, priority);
  }

  // Detect date using real local calendar
  const targetDateKey = resolveExplicitDateKeyFromIndonesianText(text, now) || getLocalDateKey(now);

  // Detect time like "jam 19:00", "jam 7.00 pagi", "pukul 08.30", "16:00"
  const timeStr = extractExplicitTimeFromIndonesianText(text) || '19:00';

  // Clean extracted modifiers from title while keeping readable core title
  let cleanTitle = text
    .replace(/\bprioritas\s+(tinggi|sedang|rendah|high|medium|low)\b/gi, '')
    .replace(/\b(tinggi|urgent|low|high)\b/gi, '')
    .replace(/\b\d+\s*(menit|mnt|min)\b/gi, '')
    .replace(/\bsetengah\s+jam\b/gi, '')
    .replace(/\b\d+(?:[.,]\d+)?\s*jam\b/gi, '')
    .replace(/\b(hari\s+ini|hr\s+ini|pagi\s+ini|siang\s+ini|sore\s+ini|malam\s+ini|besok|lusa|minggu\s+depan)\b/gi, '')
    .replace(/(?:jam|pukul)\s*\d{1,2}(?:[:.]\d{2})?(?:\s*(?:pagi|siang|sore|malam))?/gi, '')
    .replace(/\s{2,}/g, ' ')
    .trim();

  if (!cleanTitle) {
    cleanTitle = rawText.trim();
  }

  return {
    title: cleanTitle,
    category,
    priority,
    durationMinutes,
    dueDateTime: `${targetDateKey}T${timeStr}`,
  };
}

export function getScheduledDaysForHabit(
  frequency: HabitFrequency,
  scheduledDays?: DayOfWeek[]
): DayOfWeek[] {
  switch (frequency) {
    case 'Hari Kerja':
      return [1, 2, 3, 4, 5];
    case 'Akhir Pekan':
      return [6, 0];
    case 'Sabtu':
      return [6];
    case 'Minggu':
      return [0];
    case 'Kustom': {
      const valid = (scheduledDays || []).filter((d): d is DayOfWeek => d >= 0 && d <= 6);
      const unique = Array.from(new Set(valid));
      return unique.length > 0
        ? ORDERED_WEEK_DAYS.map((w) => w.day).filter((d) => unique.includes(d))
        : [1, 2, 3, 4, 5, 6, 0];
    }
    case 'Harian':
    default:
      return [1, 2, 3, 4, 5, 6, 0];
  }
}

export function inferFrequencyFromDays(days: DayOfWeek[]): HabitFrequency {
  const unique = Array.from(new Set(days)).sort((a, b) => a - b);
  if (unique.length === 7) return 'Harian';
  if (unique.length === 5 && [1, 2, 3, 4, 5].every((d, i) => unique[i] === d)) return 'Hari Kerja';
  if (unique.length === 2 && unique[0] === 0 && unique[1] === 6) return 'Akhir Pekan';
  if (unique.length === 1 && unique[0] === 6) return 'Sabtu';
  if (unique.length === 1 && unique[0] === 0) return 'Minggu';
  return 'Kustom';
}

export function formatHabitTimeDot(timeStr?: string): string {
  if (!timeStr) return '';
  const match = timeStr.trim().match(/^(\d{1,2})[:.](\d{2})$/);
  if (!match) return '';
  const h = Math.min(23, Math.max(0, parseInt(match[1], 10)));
  const m = Math.min(59, Math.max(0, parseInt(match[2], 10)));
  return `${String(h).padStart(2, '0')}.${String(m).padStart(2, '0')}`;
}

export function formatHabitDayTimesSummary(
  frequency: HabitFrequency,
  scheduledDays?: DayOfWeek[],
  dayTimes?: Partial<Record<DayOfWeek, string>>
): string {
  if (!dayTimes) return '';
  const activeDays = getScheduledDaysForHabit(frequency, scheduledDays);
  const entries = activeDays
    .map((day) => {
      const meta = ORDERED_WEEK_DAYS.find((w) => w.day === day);
      const formatted = formatHabitTimeDot(dayTimes[day]);
      return meta && formatted ? { day, short: meta.short, time: formatted } : null;
    })
    .filter((entry): entry is { day: DayOfWeek; short: string; time: string } => entry !== null);

  if (entries.length === 0) return '';

  const allSameTime =
    entries.length === activeDays.length && entries.every((e) => e.time === entries[0].time);
  if (allSameTime && activeDays.length === 7) {
    return `Setiap hari jam ${entries[0].time}`;
  }
  if (allSameTime && frequency === 'Hari Kerja') {
    return `Sen–Jum jam ${entries[0].time}`;
  }
  if (allSameTime && frequency === 'Akhir Pekan') {
    return `Sab–Min jam ${entries[0].time}`;
  }

  return entries.map((e) => `${e.short} ${e.time}`).join(', ');
}

export function formatHabitFrequencyLabel(
  frequency: HabitFrequency,
  scheduledDays?: DayOfWeek[]
): string {
  switch (frequency) {
    case 'Harian':
      return 'Harian';
    case 'Hari Kerja':
      return 'Hari Kerja (Sen–Jum)';
    case 'Akhir Pekan':
      return 'Akhir Pekan (Sabtu–Minggu)';
    case 'Sabtu':
      return 'Akhir Pekan (Sabtu Saja)';
    case 'Minggu':
      return 'Akhir Pekan (Minggu Saja)';
    case 'Kustom': {
      const days = getScheduledDaysForHabit('Kustom', scheduledDays);
      return days
        .map((d) => ORDERED_WEEK_DAYS.find((w) => w.day === d)?.short || '')
        .filter(Boolean)
        .join(', ');
    }
    default:
      return frequency;
  }
}

export function isHabitScheduledOnDate(
  frequency: HabitFrequency,
  dateKey: string,
  scheduledDays?: DayOfWeek[]
): boolean {
  const [y, m, d] = dateKey.split('-').map(Number);
  if (!y || !m || !d) return true;
  const day = new Date(y, m - 1, d).getDay() as DayOfWeek; // 0=Min, 1..5=Sen..Jum, 6=Sab
  switch (frequency) {
    case 'Hari Kerja':
      return day >= 1 && day <= 5;
    case 'Akhir Pekan':
      return day === 0 || day === 6;
    case 'Sabtu':
      return day === 6;
    case 'Minggu':
      return day === 0;
    case 'Kustom':
      return getScheduledDaysForHabit('Kustom', scheduledDays).includes(day);
    case 'Harian':
    default:
      return true;
  }
}

export function calculateHabitStats(
  completedDates: string[],
  referenceDate: Date = new Date(),
  frequency: HabitFrequency = 'Harian',
  scheduledDays?: DayOfWeek[]
): HabitStats {
  const uniqueSet = new Set(completedDates);
  const todayKey = getLocalDateKey(referenceDate);

  let currentStreak = 0;
  let bestStreak = 0;

  const isDailySchedule =
    frequency === 'Harian' ||
    (frequency === 'Kustom' && getScheduledDaysForHabit('Kustom', scheduledDays).length === 7);

  if (isDailySchedule) {
    const yesterdayKey = addDaysToDateKey(todayKey, -1);
    let cursor = uniqueSet.has(todayKey)
      ? todayKey
      : uniqueSet.has(yesterdayKey)
      ? yesterdayKey
      : '';

    while (cursor && uniqueSet.has(cursor)) {
      currentStreak += 1;
      cursor = addDaysToDateKey(cursor, -1);
    }

    const sortedDates = Array.from(uniqueSet).sort();
    let running = 0;
    let prevKey = '';
    for (const key of sortedDates) {
      if (prevKey && addDaysToDateKey(prevKey, 1) === key) {
        running += 1;
      } else {
        running = 1;
      }
      if (running > bestStreak) bestStreak = running;
      prevKey = key;
    }
  } else {
    // Scheduled frequencies (Hari Kerja, Akhir Pekan, Sabtu, Minggu, Kustom):
    // Only scheduled days count toward continuing or breaking the streak.
    let latestScheduledKey = todayKey;
    for (let i = 0; i < 14; i++) {
      const candidate = addDaysToDateKey(todayKey, -i);
      if (isHabitScheduledOnDate(frequency, candidate, scheduledDays)) {
        latestScheduledKey = candidate;
        break;
      }
    }

    let startCursor = '';
    if (uniqueSet.has(latestScheduledKey)) {
      startCursor = latestScheduledKey;
    } else if (latestScheduledKey === todayKey) {
      // Today is scheduled and not yet checked; keep streak alive from previous scheduled day
      for (let i = 1; i <= 14; i++) {
        const prevCandidate = addDaysToDateKey(todayKey, -i);
        if (isHabitScheduledOnDate(frequency, prevCandidate, scheduledDays)) {
          if (uniqueSet.has(prevCandidate)) {
            startCursor = prevCandidate;
          }
          break;
        }
      }
    }

    if (startCursor) {
      let cursor = startCursor;
      for (let step = 0; step < 3650; step++) {
        if (isHabitScheduledOnDate(frequency, cursor, scheduledDays)) {
          if (uniqueSet.has(cursor)) {
            currentStreak += 1;
          } else {
            break;
          }
        }
        cursor = addDaysToDateKey(cursor, -1);
      }
    }

    const sortedDates = Array.from(uniqueSet).sort();
    if (sortedDates.length > 0) {
      let running = 0;
      let cursor = sortedDates[0];
      const endKey = sortedDates[sortedDates.length - 1] > todayKey ? sortedDates[sortedDates.length - 1] : todayKey;
      for (let step = 0; step < 3650; step++) {
        if (isHabitScheduledOnDate(frequency, cursor, scheduledDays)) {
          if (uniqueSet.has(cursor)) {
            running += 1;
            if (running > bestStreak) bestStreak = running;
          } else {
            running = 0;
          }
        }
        if (cursor === endKey) break;
        cursor = addDaysToDateKey(cursor, 1);
      }
    }
  }

  const last7 = getLast7DayKeys(referenceDate).map((d) => ({
    ...d,
    done: uniqueSet.has(d.dateKey),
    scheduled: isHabitScheduledOnDate(frequency, d.dateKey, scheduledDays),
  }));

  const scheduledLast7 = last7.filter((d) => d.scheduled);
  const consistencyDenominator = scheduledLast7.length > 0 ? scheduledLast7.length : 7;
  const doneInTargetDays =
    scheduledLast7.length > 0
      ? scheduledLast7.filter((d) => d.done).length
      : last7.filter((d) => d.done).length;
  const consistency7d = Math.round((doneInTargetDays / consistencyDenominator) * 100);

  return {
    currentStreak,
    bestStreak,
    consistency7d,
    completedLast7: last7,
  };
}

function formatICSDateUTC(date: Date): string {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  const d = String(date.getUTCDate()).padStart(2, '0');
  const hh = String(date.getUTCHours()).padStart(2, '0');
  const mm = String(date.getUTCMinutes()).padStart(2, '0');
  const ss = String(date.getUTCSeconds()).padStart(2, '0');
  return `${y}${m}${d}T${hh}${mm}${ss}Z`;
}

function formatICSDateLocal(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  const hh = String(date.getHours()).padStart(2, '0');
  const mm = String(date.getMinutes()).padStart(2, '0');
  const ss = String(date.getSeconds()).padStart(2, '0');
  return `${y}${m}${d}T${hh}${mm}${ss}`;
}

function getLocalTimeZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Jakarta';
  } catch {
    return 'Asia/Jakarta';
  }
}

function escapeICSText(value: string): string {
  return value
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\r?\n/g, '\\n');
}

export function generateICSContent(tasks: TaskItem[]): string {
  const nowStamp = formatICSDateUTC(new Date());
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//BelajarKu//Smart Study Planner//ID',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
  ];

  for (const task of tasks) {
    const start = task.dueDateTime ? new Date(task.dueDateTime) : new Date();
    const validStart = Number.isNaN(start.getTime()) ? new Date() : start;
    const end = new Date(validStart.getTime() + (task.durationMinutes > 0 ? task.durationMinutes : 30) * 60 * 1000);
    const descriptionParts = [
      `Kategori: ${task.category}`,
      `Prioritas: ${task.priority}`,
      ...(task.durationMinutes > 0 ? [`Durasi: ${task.durationMinutes} menit`] : []),
    ];
    if (task.pomodoroPlan) {
      descriptionParts.push(`Rencana Pomodoro: ${task.pomodoroPlan.summary}`);
    }
    if (task.notes) {
      descriptionParts.push(`Catatan: ${task.notes}`);
    }

    lines.push('BEGIN:VEVENT');
    lines.push(`UID:belajarku-${task.id}@belajarku.app`);
    lines.push(`DTSTAMP:${nowStamp}`);
    lines.push(`DTSTART:${formatICSDateUTC(validStart)}`);
    lines.push(`DTEND:${formatICSDateUTC(end)}`);
    lines.push(`SUMMARY:${escapeICSText(task.title)}`);
    lines.push(`DESCRIPTION:${escapeICSText(descriptionParts.join(' | '))}`);
    const reminderOffset = task.reminderMinutesBefore ?? 0;
    if (reminderOffset >= 0) {
      const trigger = reminderOffset === 0 ? 'PT0S' : `-PT${Math.round(reminderOffset)}M`;
      lines.push('BEGIN:VALARM');
      lines.push('ACTION:DISPLAY');
      lines.push(`DESCRIPTION:${escapeICSText(`Waktunya mengerjakan: ${task.title}`)}`);
      lines.push(`TRIGGER:${trigger}`);
      lines.push('END:VALARM');
    }
    lines.push('END:VEVENT');
  }

  lines.push('END:VCALENDAR');
  return lines.join('\r\n');
}

export function buildGoogleCalendarUrl(task: TaskItem): string {
  const start = task.dueDateTime ? new Date(task.dueDateTime) : new Date();
  const validStart = Number.isNaN(start.getTime()) ? new Date() : start;
  const end = new Date(validStart.getTime() + (task.durationMinutes > 0 ? task.durationMinutes : 30) * 60 * 1000);
  const dates = `${formatICSDateLocal(validStart)}/${formatICSDateLocal(end)}`;
  const details = [
    `Kategori: ${task.category}`,
    `Prioritas: ${task.priority}`,
    task.durationMinutes > 0 ? `Estimasi: ${task.durationMinutes} menit` : '',
    task.pomodoroPlan ? `Pomodoro: ${task.pomodoroPlan.summary}` : '',
    task.notes ? `Catatan: ${task.notes}` : '',
  ]
    .filter(Boolean)
    .join('\n');

  const params = new URLSearchParams({
    action: 'TEMPLATE',
    text: task.title,
    dates,
    ctz: getLocalTimeZone(),
    details,
  });

  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}

function escapeCSVField(val: string | number): string {
  const s = String(val);
  if (/[",\r\n]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export function createSholat5WaktuSlots(): HabitDailySlot[] {
  return [
    { id: 'subuh', label: 'Subuh', time: '04:30' },
    { id: 'dzuhur', label: 'Dzuhur', time: '12:00' },
    { id: 'ashar', label: 'Ashar', time: '15:15' },
    { id: 'maghrib', label: 'Maghrib', time: '18:00' },
    { id: 'isya', label: 'Isya', time: '19:15' },
  ];
}

export interface HabitDailyProgressState {
  count: number;
  target: number;
  completedSlotIds: string[];
  ratio: number;
  isDone: boolean;
}

export function getHabitDailyProgress(
  habit: HabitItem,
  dateKey: string = getLocalDateKey()
): HabitDailyProgressState {
  if (habit.targetType !== 'count') {
    const isDone = habit.completedDates.includes(dateKey);
    return {
      count: isDone ? 1 : 0,
      target: 1,
      completedSlotIds: [],
      ratio: isDone ? 1 : 0,
      isDone,
    };
  }

  const slots = habit.dailySlots && habit.dailySlots.length > 0 ? habit.dailySlots : [];
  const target = Math.max(1, slots.length > 0 ? slots.length : habit.dailyTargetCount || 1);
  const entry = habit.dailyProgress?.[dateKey];
  const hasCompletedDate = habit.completedDates.includes(dateKey);

  let completedSlotIds: string[] = [];
  let count = 0;

  if (entry) {
    if (slots.length > 0 && Array.isArray(entry.completedSlotIds)) {
      const validIds = new Set(slots.map((s) => s.id));
      completedSlotIds = Array.from(new Set(entry.completedSlotIds)).filter((id) => validIds.has(id));
      count = Math.min(target, Math.max(completedSlotIds.length, entry.count || 0));
    } else {
      count = Math.min(target, Math.max(0, Math.round(entry.count || 0)));
      if (slots.length > 0) {
        completedSlotIds = slots.slice(0, count).map((s) => s.id);
      }
    }
  } else if (hasCompletedDate) {
    count = target;
    completedSlotIds = slots.map((s) => s.id);
  }

  const isDone = count >= target;
  return {
    count,
    target,
    completedSlotIds,
    ratio: target > 0 ? Math.min(1, count / target) : 0,
    isDone,
  };
}

function withUpdatedHabitDailyState(
  habit: HabitItem,
  dateKey: string,
  count: number,
  target: number,
  completedSlotIds: string[]
): HabitItem {
  const safeCount = Math.max(0, Math.min(target, count));
  const nextDailyProgress = {
    ...(habit.dailyProgress || {}),
    [dateKey]: {
      count: safeCount,
      completedSlotIds,
    },
  };
  if (safeCount === 0) {
    delete nextDailyProgress[dateKey];
  }

  const isDone = safeCount >= target;
  const hasDate = habit.completedDates.includes(dateKey);
  const nextCompletedDates = isDone
    ? hasDate
      ? habit.completedDates
      : [...habit.completedDates, dateKey]
    : habit.completedDates.filter((d) => d !== dateKey);

  return {
    ...habit,
    dailyProgress: Object.keys(nextDailyProgress).length > 0 ? nextDailyProgress : undefined,
    completedDates: nextCompletedDates,
  };
}

export function toggleHabitDateCompletion(habit: HabitItem, dateKey: string): HabitItem {
  if (habit.targetType !== 'count') {
    const exists = habit.completedDates.includes(dateKey);
    return {
      ...habit,
      completedDates: exists
        ? habit.completedDates.filter((d) => d !== dateKey)
        : [...habit.completedDates, dateKey],
    };
  }

  const current = getHabitDailyProgress(habit, dateKey);
  const slots = habit.dailySlots || [];
  if (current.isDone) {
    return withUpdatedHabitDailyState(habit, dateKey, 0, current.target, []);
  }
  return withUpdatedHabitDailyState(
    habit,
    dateKey,
    current.target,
    current.target,
    slots.map((s) => s.id)
  );
}

export function toggleHabitSlotCompletion(
  habit: HabitItem,
  dateKey: string,
  slotId: string
): HabitItem {
  if (habit.targetType !== 'count') {
    return toggleHabitDateCompletion(habit, dateKey);
  }

  const slots = habit.dailySlots || [];
  const current = getHabitDailyProgress(habit, dateKey);
  if (slots.length === 0) {
    return stepHabitDailyCount(habit, dateKey, 1);
  }

  const exists = current.completedSlotIds.includes(slotId);
  const nextIds = exists
    ? current.completedSlotIds.filter((id) => id !== slotId)
    : [...current.completedSlotIds, slotId];

  return withUpdatedHabitDailyState(habit, dateKey, nextIds.length, current.target, nextIds);
}

export function stepHabitDailyCount(
  habit: HabitItem,
  dateKey: string,
  delta: 1 | -1
): HabitItem {
  if (habit.targetType !== 'count') {
    return toggleHabitDateCompletion(habit, dateKey);
  }

  const current = getHabitDailyProgress(habit, dateKey);
  const slots = habit.dailySlots || [];
  const nextCount = Math.max(0, Math.min(current.target, current.count + delta));

  if (slots.length === 0) {
    return withUpdatedHabitDailyState(habit, dateKey, nextCount, current.target, []);
  }

  let nextIds = [...current.completedSlotIds];
  if (delta > 0 && nextCount > current.count) {
    const firstUnchecked = slots.find((s) => !nextIds.includes(s.id));
    if (firstUnchecked) nextIds.push(firstUnchecked.id);
  } else if (delta < 0 && nextCount < current.count) {
    for (let i = slots.length - 1; i >= 0; i--) {
      if (nextIds.includes(slots[i].id)) {
        nextIds = nextIds.filter((id) => id !== slots[i].id);
        break;
      }
    }
  }

  return withUpdatedHabitDailyState(habit, dateKey, nextIds.length, current.target, nextIds);
}

export function formatHabitSlotsSummary(habit: Pick<HabitItem, 'targetType' | 'dailySlots' | 'dailyTargetCount'>): string {
  if (habit.targetType !== 'count') return '';
  const slots = habit.dailySlots || [];
  if (slots.length === 0) {
    return `${Math.max(1, habit.dailyTargetCount || 1)} kali sehari`;
  }
  return slots
    .map((slot) => {
      const formattedTime = formatHabitTimeDot(slot.time);
      return formattedTime ? `${slot.label} ${formattedTime}` : slot.label;
    })
    .join(', ');
}

const ICS_DAY_CODES: Record<DayOfWeek, string> = {
  0: 'SU',
  1: 'MO',
  2: 'TU',
  3: 'WE',
  4: 'TH',
  5: 'FR',
  6: 'SA',
};

function parseHabitTimeOrFallback(timeStr: string | undefined, fallbackHHMM: string): { hour: number; minute: number } {
  const clean = (timeStr || fallbackHHMM).trim();
  const match = clean.match(/^(\d{1,2})[:.](\d{2})$/);
  if (!match) {
    const [fh, fm] = fallbackHHMM.split(':').map(Number);
    return { hour: fh || 7, minute: fm || 0 };
  }
  return {
    hour: Math.min(23, Math.max(0, parseInt(match[1], 10))),
    minute: Math.min(59, Math.max(0, parseInt(match[2], 10))),
  };
}

function reminderFallbackTime(reminderTime: HabitItem['reminderTime']): string {
  if (reminderTime === 'Siang') return '13:00';
  if (reminderTime === 'Malam') return '19:30';
  return '07:00';
}

function getNextDateForDayOfWeek(referenceDate: Date, targetDay: DayOfWeek): Date {
  const base = new Date(
    referenceDate.getFullYear(),
    referenceDate.getMonth(),
    referenceDate.getDate(),
    12,
    0,
    0
  );
  const diff = (targetDay - base.getDay() + 7) % 7;
  base.setDate(base.getDate() + diff);
  return base;
}

function buildHabitRecurrenceRule(frequency: HabitFrequency, scheduledDays?: DayOfWeek[]): string {
  const activeDays = getScheduledDaysForHabit(frequency, scheduledDays);
  if (activeDays.length >= 7) {
    return 'FREQ=DAILY';
  }
  const byDay = activeDays.map((d) => ICS_DAY_CODES[d]).join(',');
  return `FREQ=WEEKLY;BYDAY=${byDay}`;
}

export interface HabitCalendarEventDescriptor {
  uid: string;
  slotId: string;
  label: string;
  summary: string;
  description: string;
  timeStr: string;
  start: Date;
  end: Date;
  rrule: string;
  googleCalendarUrl: string;
}

export function getHabitCalendarEvents(
  habit: HabitItem,
  referenceDate: Date = new Date()
): HabitCalendarEventDescriptor[] {
  const baseY = referenceDate.getFullYear();
  const baseM = referenceDate.getMonth();
  const baseD = referenceDate.getDate();
  const activeDays = getScheduledDaysForHabit(habit.frequency, habit.scheduledDays);
  const defaultRRule = buildHabitRecurrenceRule(habit.frequency, habit.scheduledDays);

  const makeGCalUrl = (summary: string, start: Date, end: Date, rrule: string, description: string) => {
    const params = new URLSearchParams({
      action: 'TEMPLATE',
      text: summary,
      dates: `${formatICSDateLocal(start)}/${formatICSDateLocal(end)}`,
      ctz: getLocalTimeZone(),
      recur: `RRULE:${rrule}`,
      details: description,
    });
    return `https://calendar.google.com/calendar/render?${params.toString()}`;
  };

  if (habit.targetType === 'count') {
    const slots: HabitDailySlot[] =
      habit.dailySlots && habit.dailySlots.length > 0
        ? habit.dailySlots
        : Array.from({ length: Math.max(1, habit.dailyTargetCount || 1) }, (_, idx) => ({
            id: `slot-${idx + 1}`,
            label: `Waktu ${idx + 1}`,
          }));

    const firstScheduledDate = activeDays.includes(referenceDate.getDay() as DayOfWeek)
      ? new Date(baseY, baseM, baseD, 12, 0, 0)
      : getNextDateForDayOfWeek(referenceDate, activeDays[0] ?? 1);

    return slots.map((slot, index) => {
      const fallbackHour = Math.min(22, 6 + index * 3);
      const fallbackStr = `${String(fallbackHour).padStart(2, '0')}:00`;
      const { hour, minute } = parseHabitTimeOrFallback(slot.time, fallbackStr);
      const timeStr = `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
      const start = new Date(
        firstScheduledDate.getFullYear(),
        firstScheduledDate.getMonth(),
        firstScheduledDate.getDate(),
        hour,
        minute,
        0
      );
      const end = new Date(start.getTime() + 15 * 60 * 1000);
      const summary = `${habit.name}: ${slot.label}`;
      const description = [
        `Kategori: ${habit.category}`,
        `Jadwal: ${formatHabitFrequencyLabel(habit.frequency, habit.scheduledDays)} (${slot.label} ${formatHabitTimeDot(timeStr)})`,
        habit.notes ? `Catatan: ${habit.notes}` : '',
      ]
        .filter(Boolean)
        .join(' | ');

      return {
        uid: `belajarku-habit-${getHabitUniqueId(habit)}-${slot.id}@belajarku.app`,
        slotId: slot.id,
        label: slot.label,
        summary,
        description,
        timeStr,
        start,
        end,
        rrule: defaultRRule,
        googleCalendarUrl: makeGCalUrl(summary, start, end, defaultRRule, description),
      };
    });
  }

  // Checkbox or duration habit: check per-day times or reminderTime fallback
  const fallbackStr = reminderFallbackTime(habit.reminderTime);
  const timedDays = activeDays.map((day) => ({
    day,
    time: formatHabitTimeDot(habit.dayTimes?.[day]) ? habit.dayTimes![day]! : fallbackStr,
  }));
  const allSameTime = timedDays.every((entry) => entry.time === timedDays[0].time);
  const durationMinutes = habit.targetType === 'duration' ? habit.targetMinutes || 20 : 15;

  if (allSameTime) {
    const firstDate = activeDays.includes(referenceDate.getDay() as DayOfWeek)
      ? new Date(baseY, baseM, baseD, 12, 0, 0)
      : getNextDateForDayOfWeek(referenceDate, activeDays[0] ?? 1);
    const { hour, minute } = parseHabitTimeOrFallback(timedDays[0]?.time, fallbackStr);
    const timeStr = `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
    const start = new Date(
      firstDate.getFullYear(),
      firstDate.getMonth(),
      firstDate.getDate(),
      hour,
      minute,
      0
    );
    const end = new Date(start.getTime() + durationMinutes * 60 * 1000);
    const description = [
      `Kategori: ${habit.category}`,
      `Frekuensi: ${formatHabitFrequencyLabel(habit.frequency, habit.scheduledDays)}`,
      habit.targetType === 'duration' ? `Target: ${durationMinutes} menit` : 'Target: Ceklis harian',
      habit.notes ? `Catatan: ${habit.notes}` : '',
    ]
      .filter(Boolean)
      .join(' | ');

    return [
      {
        uid: `belajarku-habit-${getHabitUniqueId(habit)}@belajarku.app`,
        slotId: 'main',
        label: formatHabitTimeDot(timeStr),
        summary: habit.name,
        description,
        timeStr,
        start,
        end,
        rrule: defaultRRule,
        googleCalendarUrl: makeGCalUrl(habit.name, start, end, defaultRRule, description),
      },
    ];
  }

  return timedDays.map((entry) => {
    const dayDate = getNextDateForDayOfWeek(referenceDate, entry.day);
    const dayMeta = ORDERED_WEEK_DAYS.find((w) => w.day === entry.day);
    const { hour, minute } = parseHabitTimeOrFallback(entry.time, fallbackStr);
    const timeStr = `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
    const start = new Date(dayDate.getFullYear(), dayDate.getMonth(), dayDate.getDate(), hour, minute, 0);
    const end = new Date(start.getTime() + durationMinutes * 60 * 1000);
    const rrule = `FREQ=WEEKLY;BYDAY=${ICS_DAY_CODES[entry.day]}`;
    const summary = `${habit.name} (${dayMeta?.short || ''})`;
    const description = [
      `Kategori: ${habit.category}`,
      `Hari: ${dayMeta?.full || ''} ${formatHabitTimeDot(timeStr)}`,
      habit.notes ? `Catatan: ${habit.notes}` : '',
    ]
      .filter(Boolean)
      .join(' | ');

    return {
      uid: `belajarku-habit-${getHabitUniqueId(habit)}-day-${entry.day}@belajarku.app`,
      slotId: `day-${entry.day}`,
      label: `${dayMeta?.short || ''} ${formatHabitTimeDot(timeStr)}`,
      summary,
      description,
      timeStr,
      start,
      end,
      rrule,
      googleCalendarUrl: makeGCalUrl(summary, start, end, rrule, description),
    };
  });
}

export function generateHabitICSContent(
  habits: HabitItem[],
  referenceDate: Date = new Date()
): string {
  const nowStamp = formatICSDateUTC(referenceDate);
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//BelajarKu//Habit & Worship Tracker//ID',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
  ];

  for (const habit of habits) {
    const events = getHabitCalendarEvents(habit, referenceDate);
    for (const evt of events) {
      lines.push('BEGIN:VEVENT');
      lines.push(`UID:${evt.uid}`);
      lines.push(`DTSTAMP:${nowStamp}`);
      lines.push(`DTSTART:${formatICSDateUTC(evt.start)}`);
      lines.push(`DTEND:${formatICSDateUTC(evt.end)}`);
      lines.push(`RRULE:${evt.rrule}`);
      lines.push(`SUMMARY:${escapeICSText(evt.summary)}`);
      lines.push(`DESCRIPTION:${escapeICSText(evt.description)}`);
      lines.push('BEGIN:VALARM');
      lines.push('ACTION:DISPLAY');
      lines.push(`DESCRIPTION:${escapeICSText(`Waktunya ${evt.summary}`)}`);
      lines.push('TRIGGER:PT0S');
      lines.push('END:VALARM');
      lines.push('END:VEVENT');
    }
  }

  lines.push('END:VCALENDAR');
  return lines.join('\r\n');
}

export function generateHabitId(now: number = Date.now()): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `hab_${now}_${rand}`;
}

export function getHabitUniqueId(habit: Pick<HabitItem, 'id' | 'habitId'>): string {
  return habit.habitId || habit.id;
}

export function getHabitTreeStage(streak: number): string {
  const s = Number(streak) || 0;
  if (s <= 0) return '🌱 Bibit (0)';
  if (s <= 2) return `🌿 Tunas (${s})`;
  if (s <= 5) return `🪴 Tanaman (${s})`;
  if (s <= 9) return `🌲 Pohon Muda (${s})`;
  return `🌳 Pohon Rindang (${s})`;
}

export function getHabitCircleProgress(
  done: boolean,
  streak: number,
  dailyRatio?: number
): { label: string; percent: number } {
  if (typeof dailyRatio === 'number' && dailyRatio > 0 && dailyRatio < 1) {
    const pct = Math.max(1, Math.min(99, Math.round(dailyRatio * 100)));
    const icon = pct >= 75 ? '◕' : pct >= 50 ? '◑' : '◔';
    return { label: `${icon} ${pct}%`, percent: pct };
  }
  const s = Number(streak) || 0;
  if (done && s >= 7) return { label: '● 100%', percent: 100 };
  if (done && s >= 3) return { label: '◕ 75%', percent: 75 };
  if (done) return { label: '◑ 50%', percent: 50 };
  if (s > 0) return { label: '◔ 25%', percent: 25 };
  return { label: '○ 0%', percent: 0 };
}

export interface DailyHabitLoadingProgress {
  dateKey: string;
  scheduledCount: number;
  completedScheduledCount: number;
  extraCompletedCount: number;
  totalCount: number;
  completedTotalCount: number;
  percent: number;
  statusLabel: string;
}

export function calculateDailyHabitLoadingProgress(
  habits: HabitItem[],
  dateKey: string = getLocalDateKey()
): DailyHabitLoadingProgress {
  const scheduledHabits = habits.filter((h) =>
    isHabitScheduledOnDate(h.frequency, dateKey, h.scheduledDays)
  );
  const completedScheduledCount = scheduledHabits.filter((h) =>
    getHabitDailyProgress(h, dateKey).isDone
  ).length;
  const completedTotalCount = habits.filter((h) => getHabitDailyProgress(h, dateKey).isDone).length;
  const extraCompletedCount = Math.max(0, completedTotalCount - completedScheduledCount);
  const scheduledCount = scheduledHabits.length;
  const totalCount = habits.length;

  const scheduledRatioSum = scheduledHabits.reduce(
    (sum, h) => sum + getHabitDailyProgress(h, dateKey).ratio,
    0
  );
  const totalRatioSum = habits.reduce(
    (sum, h) => sum + getHabitDailyProgress(h, dateKey).ratio,
    0
  );

  const percent =
    scheduledCount > 0
      ? Math.round((scheduledRatioSum / scheduledCount) * 100)
      : totalCount > 0
      ? Math.round((totalRatioSum / totalCount) * 100)
      : 0;

  let statusLabel = '';
  if (totalCount === 0) {
    statusLabel = 'Belum ada kebiasaan aktif';
  } else if (scheduledCount === 0) {
    statusLabel =
      completedTotalCount > 0
        ? 'Di luar jadwal utama · Bonus kebiasaan selesai!'
        : 'Tidak ada kebiasaan terjadwal hari ini';
  } else if (completedScheduledCount === scheduledCount) {
    statusLabel = 'Semua jadwal hari ini tuntas 100%!';
  } else if (completedScheduledCount > 0) {
    statusLabel = `${completedScheduledCount} dari ${scheduledCount} kebiasaan terjadwal selesai`;
  } else if (scheduledRatioSum > 0) {
    statusLabel = `Progres berjalan · ${percent}% dari target terjadwal hari ini`;
  } else {
    statusLabel = `Menunggu ${scheduledCount} kebiasaan terjadwal hari ini`;
  }

  return {
    dateKey,
    scheduledCount,
    completedScheduledCount,
    extraCompletedCount,
    totalCount,
    completedTotalCount,
    percent,
    statusLabel,
  };
}

export interface HabitLogRow {
  habitId: string;
  tanggal: string;
  nama_kebiasaan: string;
  kategori: string;
  jadwal: string;
  terjadwal: boolean;
  status: string;
  durasi_target: string;
  streak: number;
  progres: string;
  progres_pohon: string;
  bulat_progres: string;
  progres_persen: number;
  catatan: string;
}

export function buildHabitLogRows(habits: HabitItem[], dateKey: string = getLocalDateKey()): HabitLogRow[] {
  const [y, m, d] = dateKey.split('-').map(Number);
  const refDate = y && m && d ? new Date(y, m - 1, d, 12, 0, 0) : new Date();
  const todayDay = refDate.getDay() as DayOfWeek;

  return habits.map((habit) => {
    const stats = calculateHabitStats(habit.completedDates, refDate, habit.frequency, habit.scheduledDays);
    const dailyProg = getHabitDailyProgress(habit, dateKey);
    const doneToday = dailyProg.isDone;
    const terjadwal = isHabitScheduledOnDate(habit.frequency, dateKey, habit.scheduledDays);
    const slotsSummary = formatHabitSlotsSummary(habit);
    const todayTime = terjadwal ? formatHabitTimeDot(habit.dayTimes?.[todayDay]) : '';
    const jadwal = terjadwal
      ? habit.targetType === 'count'
        ? `Terjadwal · ${dailyProg.target} waktu`
        : todayTime
        ? `Terjadwal · ${todayTime}`
        : 'Terjadwal'
      : 'Di luar jadwal';
    const treeStage = getHabitTreeStage(stats.currentStreak);
    const circle = getHabitCircleProgress(
      doneToday,
      stats.currentStreak,
      habit.targetType === 'count' ? dailyProg.ratio : undefined
    );
    const dayTimesSummary = formatHabitDayTimesSummary(
      habit.frequency,
      habit.scheduledDays,
      habit.dayTimes
    );
    const timingInfo = habit.targetType === 'count' ? slotsSummary : dayTimesSummary;
    const defaultNote = [
      `${formatHabitFrequencyLabel(habit.frequency, habit.scheduledDays)} · Pengingat ${habit.reminderTime}`,
      timingInfo ? `Waktu: ${timingInfo}` : '',
    ]
      .filter(Boolean)
      .join(' · ');

    return {
      habitId: getHabitUniqueId(habit),
      tanggal: dateKey,
      nama_kebiasaan: habit.name,
      kategori: habit.category,
      jadwal,
      terjadwal,
      status: doneToday
        ? 'Selesai'
        : habit.targetType === 'count' && dailyProg.count > 0
        ? `${dailyProg.count}/${dailyProg.target}`
        : 'Belum',
      durasi_target:
        habit.targetType === 'duration'
          ? `${habit.targetMinutes || 15} menit`
          : habit.targetType === 'count'
          ? `${dailyProg.count}/${dailyProg.target} kali`
          : 'Ceklis harian',
      streak: stats.currentStreak,
      progres: `${treeStage} · ${circle.percent}%`,
      progres_pohon: treeStage,
      bulat_progres: circle.label,
      progres_persen: circle.percent,
      catatan: habit.notes
        ? timingInfo
          ? `${habit.notes} (${timingInfo})`
          : habit.notes
        : defaultNote,
    };
  });
}

function toAsciiSafeCsvValue(val: string | number): string {
  return String(val)
    .replace(/\u00B7/g, '-')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/[🌱🌿🪴🌲🌳○◔◑◕●]/gu, '')
    .replace(/\s{2,}/g, ' ')
    .replace(/[^\x20-\x7E\r\n]/g, '')
    .trim();
}

export function generateHabitLogsCSV(habits: HabitItem[], dateKey: string = getLocalDateKey()): string {
  const rows = buildHabitLogRows(habits, dateKey);
  const headers = [
    'Tanggal',
    'Nama Kebiasaan',
    'Kategori',
    'Jadwal',
    'Status',
    'Durasi/Target',
    'Streak',
    'Progres',
    'Catatan',
  ];
  const lines = [headers.map(escapeCSVField).join(',')];
  for (const row of rows) {
    lines.push(
      [
        toAsciiSafeCsvValue(row.tanggal),
        toAsciiSafeCsvValue(row.nama_kebiasaan),
        toAsciiSafeCsvValue(row.kategori),
        toAsciiSafeCsvValue(row.jadwal),
        toAsciiSafeCsvValue(row.status),
        toAsciiSafeCsvValue(row.durasi_target),
        row.streak,
        toAsciiSafeCsvValue(row.progres),
        toAsciiSafeCsvValue(row.catatan),
      ]
        .map(escapeCSVField)
        .join(',')
    );
  }
  return lines.join('\r\n');
}

export const GEMINI_FALLBACK_ORDER: GeminiModelId[] = [
  'gemini-4-hydrogen',
  'gemini-3.6-flash',
  'gemini-3.5-flash-lite',
];

export function getGeminiCandidateModels(preferredModel?: string): GeminiModelId[] {
  const clean = (preferredModel || '').trim() as GeminiModelId;
  if (GEMINI_FALLBACK_ORDER.includes(clean)) {
    const idx = GEMINI_FALLBACK_ORDER.indexOf(clean);
    return [
      clean,
      ...GEMINI_FALLBACK_ORDER.slice(0, idx),
      ...GEMINI_FALLBACK_ORDER.slice(idx + 1),
    ];
  }
  return [...GEMINI_FALLBACK_ORDER];
}

