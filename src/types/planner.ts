export type ProfileId = 'pelajar' | 'tamu';

export type Priority = 'High' | 'Medium' | 'Low';

export type TaskCategory =
  | 'Matematika'
  | 'IPA / Sains'
  | 'Bahasa'
  | 'Pemrograman'
  | 'Sejarah'
  | 'Umum';

export interface PomodoroPacket {
  focusMinutes: number;
  breakMinutes: number;
  sessionsCount: number;
  label: string;
  summary: string;
}

export interface TaskItem {
  id: string;
  title: string;
  category: TaskCategory;
  priority: Priority;
  durationMinutes: number;
  dueDateTime: string; // YYYY-MM-DDTHH:mm
  reminderMinutesBefore?: number; // 0 = tepat saat mulai, >0 = menit sebelum, -1 = nonaktif
  completed: boolean;
  notes?: string;
  focusOrder?: number;
  focusReason?: string;
  isCurrentFocus?: boolean;
  pomodoroPlan?: PomodoroPacket;
  createdAt: string;
}

export interface TaskFocusBlock {
  id: string;
  title: string;
  date: string; // YYYY-MM-DD
  startTime: string; // HH:mm
  endTime: string; // HH:mm
  linkedTaskIds: string[];
  notes?: string;
  reminderMinutesBefore?: number; // 0 = tepat mulai, >0 = menit sebelum, -1 = nonaktif
  completed: boolean;
  createdAt: string;
}

export interface SmartScheduleItem {
  taskId: string;
  title: string;
  category: TaskCategory;
  priority: Priority;
  durationMinutes: number;
  dueDateTime: string;
  order: number;
  reason: string;
  isCurrentFocus: boolean;
  pomodoroPlan: PomodoroPacket;
}

export type DayOfWeek = 0 | 1 | 2 | 3 | 4 | 5 | 6;

export type HabitColor = 'rose' | 'amber' | 'emerald' | 'sky' | 'violet' | 'orange';

export type HabitReminderTime = 'Pagi' | 'Siang' | 'Malam';

export type HabitFrequency = 'Harian' | 'Hari Kerja' | 'Akhir Pekan' | 'Sabtu' | 'Minggu' | 'Kustom';

export type HabitTargetType = 'checkbox' | 'duration' | 'count';

export type HabitIconName =
  | 'book'
  | 'brain'
  | 'droplets'
  | 'code'
  | 'dumbbell'
  | 'pen'
  | 'sparkles'
  | 'clock'
  | 'moon'
  | 'heart';

export interface HabitDailySlot {
  id: string;
  label: string;
  time?: string; // HH:mm
}

export interface HabitDailyProgressEntry {
  count: number;
  completedSlotIds?: string[];
}

export interface HabitItem {
  id: string;
  habitId?: string;
  name: string;
  category: string;
  icon: HabitIconName;
  color: HabitColor;
  frequency: HabitFrequency;
  scheduledDays?: DayOfWeek[];
  dayTimes?: Partial<Record<DayOfWeek, string>>; // HH:mm keyed by DayOfWeek (0=Min..6=Sab)
  reminderTime: HabitReminderTime;
  targetType: HabitTargetType;
  targetMinutes?: number;
  dailyTargetCount?: number;
  dailySlots?: HabitDailySlot[];
  dailyProgress?: Record<string, HabitDailyProgressEntry>; // keyed by YYYY-MM-DD
  linkedToPomodoro: boolean;
  completedDates: string[]; // YYYY-MM-DD[]
  notes?: string;
}

export interface HabitStats {
  currentStreak: number;
  bestStreak: number;
  consistency7d: number;
  completedLast7: {
    dateKey: string;
    label: string;
    dayOfWeek: DayOfWeek;
    done: boolean;
    scheduled?: boolean;
  }[];
}

export type GoalDurationUnit = 'weeks' | 'months';

export interface GoalMilestone {
  id: string;
  title: string;
  completed: boolean;
}

export interface GoalNote {
  id: string;
  text: string;
  createdAt?: string; // ISO string
}

export interface HabitGoalItem {
  id: string;
  title: string;
  description?: string;
  category: string;
  color: HabitColor;
  durationValue: number;
  durationUnit: GoalDurationUnit;
  startDate: string; // YYYY-MM-DD
  targetDate: string; // YYYY-MM-DD
  linkedHabitIds: string[];
  targetCheckIns?: number; // undefined = auto-calculated from linked habits' schedule
  milestones?: GoalMilestone[];
  notes?: GoalNote[]; // Catatan / pengingat non-tahapan (tidak memengaruhi progres %)
  manualCompleted?: boolean;
  createdAt: string; // ISO string
}

export type HabitRiskPeriodDays = 7 | 14 | 30;
export type HabitRiskProjectionMode = 'daily' | 'weekly' | 'custom';
export type HabitRiskCategory = 'Rendah' | 'Sedang' | 'Tinggi';

export interface HabitRiskLogEntry {
  id: string;
  habitId: string;
  habitName: string;
  goalId?: string;
  goalTitle?: string;
  label?: string;
  date: string; // ISO string
  periodDays: HabitRiskPeriodDays;
  k: number; // jumlah terlewat / gagal
  n: number; // jumlah jadwal
  useLaplace: boolean;
  m: number; // percobaan proyeksi ke depan
  impactD: number; // 1–10
  pBase: number;
  pLaplace: number;
  pUsed: number;
  pRepeat: number; // 1 - (1 - pUsed)^m
  riskScore: number; // pRepeat * impactD
  category: HabitRiskCategory;
  failureReason?: string;
  successReason?: string;
  tempEventsCount?: number;
  tempTotalMinutes?: number;
  tempWindowMinutes?: number;
  baseRiskScore?: number;
  tempEventsSummary?: string;
  fmeaS?: number; // 1–10 (Severity / Dampak)
  fmeaO?: number; // 1–10 (Occurrence / Kemungkinan)
  fmeaD?: number; // 1–10 (Detection / Kesulitan Deteksi)
  rpn?: number; // S * O * D (1–1000)
  actionPriority?: ActionPriorityLevel;
  simOReductionPct?: number; // 0–90 saved simulation reduction for O
  simDReductionPct?: number; // 0–90 saved simulation reduction for D
  behaviorLens?: 'prevent' | 'build';
  foggM?: number; // 1–10 Motivasi / Dorongan
  foggA?: number; // 1–10 Kemudahan Dilakukan
  foggP?: number; // 1–10 Kekuatan Pemicu
  foggScore?: number; // 0–100 (M×A×P)/10
  habitDays?: number; // 0–90+ Hari berjalan (t)
  automaticityPct?: number; // 0–100 Lally A(t)%
}

export type ActionPriorityLevel = 'H' | 'M' | 'L';

export interface TemporaryRiskBoost {
  id: string;
  label: string;
  increasePct: number; // e.g. 40 means +40% vulnerability
  durationMinutes: number;
  startedAt: string; // ISO string
  expiresAt: string; // ISO string
}

export interface TemporaryRiskEvent {
  id: string;
  dateKey: string; // YYYY-MM-DD
  label: string;
  increasePct: number; // e.g. 40 means +40% vulnerability
  durationMinutes: number; // e.g. 5
  sourceId?: string; // habitId or 'goal:<id>'
  sourceName?: string;
  createdAt: string; // ISO string
}

export type GroqModelId = 'openai/gpt-oss-120b' | 'llama-3.3-70b-versatile';
export type GeminiModelId = 'gemini-4-hydrogen' | 'gemini-3.6-flash' | 'gemini-3.5-flash-lite';

export interface AISettings {
  groqApiKey: string;
  groqModel: GroqModelId;
  geminiApiKey: string;
  geminiModel: GeminiModelId;
  simulationMode: boolean;
}

export interface ChatAttachment {
  id: string;
  name: string;
  mimeType: string;
  size: number;
  previewDataUrl?: string;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  attachments?: ChatAttachment[];
  source?: 'gemini' | 'simulasi';
  modelUsed?: string;
  fallbackReason?: string;
}

export interface ChatSession {
  id: string;
  title: string;
  messages: ChatMessage[];
  updatedAt: string; // ISO string
}

export type NoteTemplateId = 'bab' | 'pelajaran' | 'referensi' | 'kosong';

export type NoteSortMode = 'manual' | 'updated_desc' | 'title_asc' | 'category';

export type NoteMediaKind = 'image' | 'video';

export type NoteMediaSource = 'local' | 'url' | 'youtube';

export interface NoteMediaItem {
  id: string;
  kind: NoteMediaKind;
  source: NoteMediaSource;
  name: string;
  mimeType?: string;
  size?: number;
  url?: string;
  createdAt: string; // ISO string
}

export interface NoteItem {
  id: string;
  title: string;
  category: TaskCategory;
  templateId: NoteTemplateId;
  content: string;
  tags: string[];
  attachments?: NoteMediaItem[];
  order: number;
  createdAt: string; // ISO string
  updatedAt: string; // ISO string
  syncedDocId?: string;
  syncedDocTitle?: string;
  syncedAt?: string; // ISO string
}

export interface GoogleDocFileSummary {
  id: string;
  name: string;
  modifiedTime?: string;
  webViewLink?: string;
}

export interface InAppBanner {
  id: string;
  title: string;
  message: string;
  variant: 'success' | 'info' | 'warning';
}

export type AppTab = 'tasks' | 'habits' | 'notes' | 'pomodoro' | 'assistant' | 'settings';
export type TaskFilterView = 'today' | 'upcoming' | 'all';
