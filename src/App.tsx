import React, { useEffect, useState } from 'react';
import {
  BellOff,
  BellRing,
  BookOpen,
  CheckSquare,
  Flame,
  GraduationCap,
  Lock,
  Moon,
  Settings,
  Sparkles,
  Sun,
  Timer,
  Users,
} from 'lucide-react';
import type {
  AISettings,
  AppTab,
  ChatMessage,
  ChatSession,
  GoogleDocFileSummary,
  HabitGoalItem,
  HabitItem,
  HabitRiskLogEntry,
  InAppBanner,
  NoteItem,
  NoteMediaItem,
  NoteTemplateId,
  Priority,
  ProfileId,
  SmartScheduleItem,
  TaskCategory,
  TaskFocusBlock,
  TaskItem,
  TemporaryRiskBoost,
  TemporaryRiskEvent,
} from './types/planner';
import { createSeedHabits, createSeedTasks, DEFAULT_AI_SETTINGS } from './data/seedData';
import {
  generateSmartScheduleWithAI,
  parseQuickAddWithAI,
} from './utils/aiClient';
import { deleteChatSession, upsertChatSession } from './utils/chatHistory';
import { playChecklistCompleteChime, playPomodoroChime, triggerHapticPulse } from './utils/audio';
import {
  createSholat5WaktuSlots,
  generateHabitId,
  getHabitDailyProgress,
  getLocalDateKey,
  isHabitScheduledOnDate,
  stepHabitDailyCount,
  toggleHabitDateCompletion,
  toggleHabitSlotCompletion,
} from './utils/plannerLogic';
import { TasksView } from './components/TasksView';
import { TaskFormModal } from './components/TaskFormModal';
import {
  FocusBlockFormModal,
  type FocusBlockSavePayload,
  type InlineNewTaskPayload,
} from './components/FocusBlockFormModal';
import {
  calculateBlockDurationMinutes,
  getBlockBoundsMs,
  getFocusBlocksKey,
} from './utils/focusBlocksLogic';
import { SmartScheduleModal } from './components/SmartScheduleModal';
import { HabitsView } from './components/HabitsView';
import { HabitFormModal } from './components/HabitFormModal';
import { GoalFormModal } from './components/GoalFormModal';
import {
  convertGoalMilestoneToNote,
  createGoalNote,
  generateGoalId,
} from './utils/goalsLogic';
import {
  getHabitRiskLogsKey,
  getTempRiskBoostKey,
  getTempRiskEventsKey,
  getTemporaryRiskBoostStatus,
  recalculateRiskLogEntry,
} from './utils/habitRiskLogic';
import { PomodoroView } from './components/PomodoroView';
import { usePomodoroTimer, type PomodoroTarget } from './hooks/usePomodoroTimer';
import { sendSystemNotification } from './utils/notifications';
import { StudyAssistantView } from './components/StudyAssistantView';
import { NotesView } from './components/NotesView';
import { SettingsView } from './components/SettingsView';
import { ProfilePinModal } from './components/ProfilePinModal';
import { InAppBannerBar } from './components/InAppBannerBar';
import { OfflineIndicator, PWAInstallButton } from './components/PWAInstallButton';
import {
  createSeedNotes,
  moveNoteByDirection,
  normalizeNoteOrders,
  reorderNoteByIds,
} from './utils/notesLogic';
import { deleteNoteDraft } from './utils/noteDraftStorage';
import { deleteNoteMediaBlobs } from './utils/noteMediaStorage';

const THEME_KEY = 'belajarku_theme';
const SETTINGS_KEY = 'belajarku_ai_settings';
const PIN_KEY = 'belajarku_pin_pelajar';
const ACTIVE_PROFILE_KEY = 'belajarku_active_profile';
const CHECKLIST_SOUND_KEY = 'belajarku_checklist_sound';

function loadJSON<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function getTasksKey(profile: ProfileId) {
  return `belajarku_tasks_${profile}`;
}

function getHabitsKey(profile: ProfileId) {
  return `belajarku_habits_${profile}`;
}

function getGoalsKey(profile: ProfileId) {
  return `belajarku_goals_${profile}`;
}

function getNotesKey(profile: ProfileId) {
  return `belajarku_notes_${profile}`;
}

function getSyncedDocsKey(profile: ProfileId) {
  return `belajarku_synced_docs_${profile}`;
}

function getChatSessionsKey(profile: ProfileId) {
  return `belajarku_chat_sessions_${profile}`;
}

function getActiveChatIdKey(profile: ProfileId) {
  return `belajarku_active_chat_${profile}`;
}

function resolveInitialChatId(profile: ProfileId, sessions: ChatSession[]): string {
  try {
    const savedId = localStorage.getItem(getActiveChatIdKey(profile));
    if (savedId && sessions.some((s) => s.id === savedId)) {
      return savedId;
    }
  } catch {
    // ignore
  }
  return sessions[0]?.id || `chat-${Date.now()}`;
}

export default function App() {
  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    if (typeof document !== 'undefined' && document.documentElement.classList.contains('dark')) {
      return 'dark';
    }
    return 'light';
  });

  const [checklistSoundEnabled, setChecklistSoundEnabled] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem(CHECKLIST_SOUND_KEY);
      return saved === null ? true : saved === 'true';
    } catch {
      return true;
    }
  });

  const [studentPin, setStudentPin] = useState<string>(() => {
    try {
      return localStorage.getItem(PIN_KEY) || '';
    } catch {
      return '';
    }
  });

  const [activeProfile, setActiveProfile] = useState<ProfileId>(() => {
    try {
      const saved = localStorage.getItem(ACTIVE_PROFILE_KEY) as ProfileId | null;
      return saved === 'tamu' ? 'tamu' : 'pelajar';
    } catch {
      return 'pelajar';
    }
  });

  const [isStudentLocked, setIsStudentLocked] = useState<boolean>(() => {
    try {
      const urlParams = new URLSearchParams(window.location.search);
      if (urlParams.get('autostart') === '1') return false;
      const savedPin = localStorage.getItem(PIN_KEY) || '';
      const savedProf = localStorage.getItem(ACTIVE_PROFILE_KEY);
      return Boolean(savedPin && savedProf !== 'tamu');
    } catch {
      return false;
    }
  });

  const [activeTab, setActiveTab] = useState<AppTab>('tasks');

  const [tasks, setTasks] = useState<TaskItem[]>(() =>
    loadJSON(getTasksKey(activeProfile), createSeedTasks(activeProfile))
  );
  const [focusBlocks, setFocusBlocks] = useState<TaskFocusBlock[]>(() =>
    loadJSON<TaskFocusBlock[]>(getFocusBlocksKey(activeProfile), [])
  );
  const [habits, setHabits] = useState<HabitItem[]>(() =>
    loadJSON(getHabitsKey(activeProfile), createSeedHabits(activeProfile))
  );
  const [goals, setGoals] = useState<HabitGoalItem[]>(() =>
    loadJSON<HabitGoalItem[]>(getGoalsKey(activeProfile), [])
  );
  const [riskLogs, setRiskLogs] = useState<HabitRiskLogEntry[]>(() =>
    loadJSON<HabitRiskLogEntry[]>(getHabitRiskLogsKey(activeProfile), [])
  );
  const [tempRiskBoost, setTempRiskBoost] = useState<TemporaryRiskBoost | null>(() => {
    const saved = loadJSON<TemporaryRiskBoost | null>(getTempRiskBoostKey(activeProfile), null);
    return saved && getTemporaryRiskBoostStatus(saved).isActive ? saved : null;
  });
  const [tempRiskEvents, setTempRiskEvents] = useState<TemporaryRiskEvent[]>(() =>
    loadJSON<TemporaryRiskEvent[]>(getTempRiskEventsKey(activeProfile), [])
  );
  const [notes, setNotes] = useState<NoteItem[]>(() =>
    normalizeNoteOrders(loadJSON(getNotesKey(activeProfile), createSeedNotes(activeProfile)))
  );
  const [syncedDocsMeta, setSyncedDocsMeta] = useState<GoogleDocFileSummary[]>(() =>
    loadJSON<GoogleDocFileSummary[]>(getSyncedDocsKey(activeProfile), [])
  );

  const [aiSettings, setAiSettings] = useState<AISettings>(() => {
    const saved = loadJSON<Partial<AISettings>>(SETTINGS_KEY, {});
    const merged: AISettings = {
      ...DEFAULT_AI_SETTINGS,
      ...saved,
    };
    try {
      const migratedFlag = 'belajarku_gemini_model_hydrogen_v1';
      if (localStorage.getItem(migratedFlag) !== '1') {
        if (!saved.geminiModel || saved.geminiModel === 'gemini-3.6-flash') {
          merged.geminiModel = 'gemini-4-hydrogen';
          localStorage.setItem(SETTINGS_KEY, JSON.stringify(merged));
        }
        localStorage.setItem(migratedFlag, '1');
      }
    } catch {
      // ignore storage errors
    }
    return merged;
  });

  const [banner, setBanner] = useState<InAppBanner | null>(null);
  const [chatSessions, setChatSessions] = useState<ChatSession[]>(() =>
    loadJSON<ChatSession[]>(getChatSessionsKey(activeProfile), [])
  );
  const [activeChatSessionId, setActiveChatSessionId] = useState<string>(() =>
    resolveInitialChatId(
      activeProfile,
      loadJSON<ChatSession[]>(getChatSessionsKey(activeProfile), [])
    )
  );

  // Modals
  const [taskModalOpen, setTaskModalOpen] = useState(false);
  const [editingTask, setEditingTask] = useState<TaskItem | null>(null);

  const [focusBlockModalOpen, setFocusBlockModalOpen] = useState(false);
  const [editingFocusBlock, setEditingFocusBlock] = useState<TaskFocusBlock | null>(null);
  const [focusBlockInlineTaskDefault, setFocusBlockInlineTaskDefault] = useState(false);

  const [habitModalOpen, setHabitModalOpen] = useState(false);
  const [editingHabit, setEditingHabit] = useState<HabitItem | null>(null);

  const [goalModalOpen, setGoalModalOpen] = useState(false);
  const [editingGoal, setEditingGoal] = useState<HabitGoalItem | null>(null);

  const [schedulePreview, setSchedulePreview] = useState<{
    items: SmartScheduleItem[];
    source: 'groq' | 'simulasi';
    fallbackReason?: string;
  } | null>(null);

  const [pinModalState, setPinModalState] = useState<{
    open: boolean;
    mode: 'setup' | 'verify';
    pendingSwitchToPelajar: boolean;
  }>({ open: false, mode: 'setup', pendingSwitchToPelajar: false });

  const [isScheduling, setIsScheduling] = useState(false);
  const [isParsingQuickAdd, setIsParsingQuickAdd] = useState(false);

  // Sync theme to documentElement
  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    try {
      localStorage.setItem(THEME_KEY, theme);
    } catch {
      // ignore storage errors
    }
  }, [theme]);

  // Persist tasks and habits per profile
  useEffect(() => {
    try {
      localStorage.setItem(getTasksKey(activeProfile), JSON.stringify(tasks));
    } catch {
      // ignore
    }
  }, [tasks, activeProfile]);

  useEffect(() => {
    try {
      localStorage.setItem(getFocusBlocksKey(activeProfile), JSON.stringify(focusBlocks));
    } catch {
      // ignore
    }
  }, [focusBlocks, activeProfile]);

  useEffect(() => {
    try {
      localStorage.setItem(getHabitsKey(activeProfile), JSON.stringify(habits));
    } catch {
      // ignore
    }
  }, [habits, activeProfile]);

  useEffect(() => {
    try {
      localStorage.setItem(getGoalsKey(activeProfile), JSON.stringify(goals));
    } catch {
      // ignore
    }
  }, [goals, activeProfile]);

  useEffect(() => {
    try {
      localStorage.setItem(getHabitRiskLogsKey(activeProfile), JSON.stringify(riskLogs));
    } catch {
      // ignore
    }
  }, [riskLogs, activeProfile]);

  useEffect(() => {
    try {
      const key = getTempRiskBoostKey(activeProfile);
      if (tempRiskBoost) {
        localStorage.setItem(key, JSON.stringify(tempRiskBoost));
      } else {
        localStorage.removeItem(key);
      }
    } catch {
      // ignore
    }
  }, [tempRiskBoost, activeProfile]);

  useEffect(() => {
    try {
      localStorage.setItem(getTempRiskEventsKey(activeProfile), JSON.stringify(tempRiskEvents));
    } catch {
      // ignore
    }
  }, [tempRiskEvents, activeProfile]);

  useEffect(() => {
    if (!tempRiskBoost) return;
    const checkExpiry = () => {
      if (!getTemporaryRiskBoostStatus(tempRiskBoost, Date.now()).isActive) {
        setTempRiskBoost(null);
        setBanner({
          id: String(Date.now()),
          title: 'Kerentanan Kembali Normal',
          message: `Durasi "${tempRiskBoost.label}" sudah selesai. Perhitungan risiko kembali ke nilai normal.`,
          variant: 'info',
        });
      }
    };
    checkExpiry();
    const timer = window.setInterval(checkExpiry, 1000);
    return () => window.clearInterval(timer);
  }, [tempRiskBoost]);

  useEffect(() => {
    try {
      localStorage.setItem(getNotesKey(activeProfile), JSON.stringify(notes));
    } catch {
      // ignore
    }
  }, [notes, activeProfile]);

  useEffect(() => {
    try {
      localStorage.setItem(getSyncedDocsKey(activeProfile), JSON.stringify(syncedDocsMeta));
    } catch {
      // ignore
    }
  }, [syncedDocsMeta, activeProfile]);

  useEffect(() => {
    try {
      localStorage.setItem(ACTIVE_PROFILE_KEY, activeProfile);
    } catch {
      // ignore
    }
  }, [activeProfile]);

  useEffect(() => {
    try {
      localStorage.setItem(getChatSessionsKey(activeProfile), JSON.stringify(chatSessions));
    } catch {
      // ignore
    }
  }, [chatSessions, activeProfile]);

  useEffect(() => {
    try {
      localStorage.setItem(getActiveChatIdKey(activeProfile), activeChatSessionId);
    } catch {
      // ignore
    }
  }, [activeChatSessionId, activeProfile]);

  // Auto-dismiss notification banner
  useEffect(() => {
    if (!banner) return;
    const id = window.setTimeout(() => setBanner(null), 5000);
    return () => window.clearTimeout(id);
  }, [banner]);

  // Scheduled task reminder checker (fires at exact start time or configured minutes before)
  useEffect(() => {
    const NOTIFIED_KEY = `belajarku_notified_tasks_${activeProfile}`;

    const checkTaskReminders = () => {
      const now = Date.now();
      let notifiedMap: Record<string, number> = {};
      try {
        notifiedMap = JSON.parse(localStorage.getItem(NOTIFIED_KEY) || '{}') as Record<string, number>;
      } catch {
        notifiedMap = {};
      }

      let changed = false;
      for (const task of tasks) {
        if (task.completed || !task.dueDateTime) continue;
        const offsetMinutes = task.reminderMinutesBefore ?? 0;
        if (offsetMinutes < 0) continue;

        const dueMs = new Date(task.dueDateTime).getTime();
        if (Number.isNaN(dueMs)) continue;

        const triggerMs = dueMs - offsetMinutes * 60_000;
        const dedupeKey = `${task.id}|${task.dueDateTime}|${offsetMinutes}`;

        // Only fire within [triggerMs, triggerMs + 90s] so past tasks don't spam on save/load
        if (now >= triggerMs && now - triggerMs <= 90_000 && !notifiedMap[dedupeKey]) {
          notifiedMap[dedupeKey] = now;
          changed = true;

          const startTimeLabel = task.dueDateTime.slice(11, 16).replace(':', '.');
          const timingText =
            offsetMinutes === 0
              ? `Jadwal mulai sekarang (${startTimeLabel}).`
              : `Akan dimulai ${offsetMinutes} menit lagi (${startTimeLabel}).`;

          setBanner({
            id: `${Date.now()}-${task.id}`,
            title: `Pengingat Tugas: ${task.title}`,
            message: `${timingText} · ${task.category}${task.durationMinutes > 0 ? ` (${task.durationMinutes} mnt)` : ''}`,
            variant: 'info',
          });
          playPomodoroChime(false);
          triggerHapticPulse(false);

          void sendSystemNotification({
            title: `BelajarKu: ${task.title}`,
            body: `${timingText}${task.durationMinutes > 0 ? ` (${task.durationMinutes} menit)` : ''}`,
            tag: `belajarku-task-${task.id}`,
          });
        }
      }

      if (changed) {
        try {
          // Keep recent 100 entries
          const entries = Object.entries(notifiedMap).slice(-100);
          localStorage.setItem(NOTIFIED_KEY, JSON.stringify(Object.fromEntries(entries)));
        } catch {
          // ignore
        }
      }
    };

    checkTaskReminders();
    const timerId = window.setInterval(checkTaskReminders, 10_000);
    const onWake = () => {
      if (document.visibilityState === 'visible') checkTaskReminders();
    };
    document.addEventListener('visibilitychange', onWake);
    window.addEventListener('focus', onWake);
    return () => {
      window.clearInterval(timerId);
      document.removeEventListener('visibilitychange', onWake);
      window.removeEventListener('focus', onWake);
    };
  }, [tasks, activeProfile]);

  // Scheduled focus block reminder checker (fires at block start time or configured minutes before)
  useEffect(() => {
    const NOTIFIED_BLOCK_KEY = `belajarku_notified_focus_blocks_${activeProfile}`;

    const checkFocusBlockReminders = () => {
      const now = Date.now();
      let notifiedMap: Record<string, number> = {};
      try {
        notifiedMap = JSON.parse(localStorage.getItem(NOTIFIED_BLOCK_KEY) || '{}') as Record<string, number>;
      } catch {
        notifiedMap = {};
      }

      let changed = false;
      for (const block of focusBlocks) {
        if (block.completed) continue;
        const offsetMinutes = block.reminderMinutesBefore ?? 0;
        if (offsetMinutes < 0) continue;

        const bounds = getBlockBoundsMs(block);
        if (!bounds) continue;

        const triggerMs = bounds.startMs - offsetMinutes * 60_000;
        const dedupeKey = `${block.id}|${block.date}|${block.startTime}|${offsetMinutes}`;

        if (now >= triggerMs && now - triggerMs <= 90_000 && !notifiedMap[dedupeKey]) {
          notifiedMap[dedupeKey] = now;
          changed = true;

          const dur = calculateBlockDurationMinutes(block.startTime, block.endTime);
          const timingText =
            offsetMinutes === 0
              ? `Blok fokus dimulai sekarang (${block.startTime}–${block.endTime}).`
              : `Blok fokus dimulai ${offsetMinutes} menit lagi (${block.startTime}–${block.endTime}).`;

          setBanner({
            id: `${Date.now()}-${block.id}`,
            title: `Waktunya Fokus: ${block.title}`,
            message: `${timingText}${dur > 0 ? ` · ${dur} menit` : ''}`,
            variant: 'info',
          });
          playPomodoroChime(false);
          triggerHapticPulse(false);

          void sendSystemNotification({
            title: `BelajarKu: ${block.title}`,
            body: timingText,
            tag: `belajarku-focus-block-${block.id}`,
          });
        }
      }

      if (changed) {
        try {
          const entries = Object.entries(notifiedMap).slice(-100);
          localStorage.setItem(NOTIFIED_BLOCK_KEY, JSON.stringify(Object.fromEntries(entries)));
        } catch {
          // ignore
        }
      }
    };

    checkFocusBlockReminders();
    const timerId = window.setInterval(checkFocusBlockReminders, 10_000);
    const onWake = () => {
      if (document.visibilityState === 'visible') checkFocusBlockReminders();
    };
    document.addEventListener('visibilitychange', onWake);
    window.addEventListener('focus', onWake);
    return () => {
      window.clearInterval(timerId);
      document.removeEventListener('visibilitychange', onWake);
      window.removeEventListener('focus', onWake);
    };
  }, [focusBlocks, activeProfile]);

  // Scheduled habit & worship slot reminder checker (fires at exact slot/day time)
  useEffect(() => {
    const NOTIFIED_HABIT_KEY = `belajarku_notified_habits_${activeProfile}`;

    const checkHabitReminders = () => {
      const nowDate = new Date();
      const now = nowDate.getTime();
      const todayKey = getLocalDateKey(nowDate);
      const todayDow = nowDate.getDay() as 0 | 1 | 2 | 3 | 4 | 5 | 6;

      let notifiedMap: Record<string, number> = {};
      try {
        notifiedMap = JSON.parse(localStorage.getItem(NOTIFIED_HABIT_KEY) || '{}') as Record<string, number>;
      } catch {
        notifiedMap = {};
      }

      let changed = false;

      const triggerHabitReminder = (dedupeKey: string, title: string, message: string) => {
        notifiedMap[dedupeKey] = now;
        changed = true;
        setBanner({
          id: `${now}-${dedupeKey}`,
          title,
          message,
          variant: 'info',
        });
        playPomodoroChime(false);
        triggerHapticPulse(false);

        void sendSystemNotification({
          title: `BelajarKu: ${title}`,
          body: message,
          tag: `belajarku-habit-${dedupeKey}`,
        });
      };

      for (const habit of habits) {
        if (!isHabitScheduledOnDate(habit.frequency, todayKey, habit.scheduledDays)) continue;
        const dailyProg = getHabitDailyProgress(habit, todayKey);
        if (dailyProg.isDone) continue;

        if (habit.targetType === 'count' && habit.dailySlots && habit.dailySlots.length > 0) {
          for (const slot of habit.dailySlots) {
            if (!slot.time || dailyProg.completedSlotIds.includes(slot.id)) continue;
            const match = slot.time.trim().match(/^(\d{1,2})[:.](\d{2})$/);
            if (!match) continue;
            const slotDate = new Date(
              nowDate.getFullYear(),
              nowDate.getMonth(),
              nowDate.getDate(),
              parseInt(match[1], 10),
              parseInt(match[2], 10),
              0
            );
            const triggerMs = slotDate.getTime();
            const dedupeKey = `${habit.id}|${todayKey}|${slot.id}|${slot.time}`;
            if (now >= triggerMs && now - triggerMs <= 90_000 && !notifiedMap[dedupeKey]) {
              triggerHabitReminder(
                dedupeKey,
                `Pengingat ${habit.name}: ${slot.label}`,
                `Sudah masuk waktu ${slot.label} (${slot.time.replace(':', '.')}).`
              );
            }
          }
        } else {
          const dayTime = habit.dayTimes?.[todayDow];
          if (!dayTime) continue;
          const match = dayTime.trim().match(/^(\d{1,2})[:.](\d{2})$/);
          if (!match) continue;
          const slotDate = new Date(
            nowDate.getFullYear(),
            nowDate.getMonth(),
            nowDate.getDate(),
            parseInt(match[1], 10),
            parseInt(match[2], 10),
            0
          );
          const triggerMs = slotDate.getTime();
          const dedupeKey = `${habit.id}|${todayKey}|${dayTime}`;
          if (now >= triggerMs && now - triggerMs <= 90_000 && !notifiedMap[dedupeKey]) {
            triggerHabitReminder(
              dedupeKey,
              `Pengingat Kebiasaan: ${habit.name}`,
              `Waktunya ${habit.name} (${dayTime.replace(':', '.')}).`
            );
          }
        }
      }

      if (changed) {
        try {
          const entries = Object.entries(notifiedMap).slice(-120);
          localStorage.setItem(NOTIFIED_HABIT_KEY, JSON.stringify(Object.fromEntries(entries)));
        } catch {
          // ignore
        }
      }
    };

    checkHabitReminders();
    const timerId = window.setInterval(checkHabitReminders, 10_000);
    const onWake = () => {
      if (document.visibilityState === 'visible') checkHabitReminders();
    };
    document.addEventListener('visibilitychange', onWake);
    window.addEventListener('focus', onWake);
    return () => {
      window.clearInterval(timerId);
      document.removeEventListener('visibilitychange', onWake);
      window.removeEventListener('focus', onWake);
    };
  }, [habits, activeProfile]);

  const notify = (
    title: string,
    message: string,
    variant: 'success' | 'info' | 'warning' = 'info'
  ) => {
    setBanner({ id: String(Date.now()), title, message, variant });
  };

  const switchProfileNow = (nextProfile: ProfileId) => {
    setActiveProfile(nextProfile);
    setTasks(loadJSON(getTasksKey(nextProfile), createSeedTasks(nextProfile)));
    setFocusBlocks(loadJSON<TaskFocusBlock[]>(getFocusBlocksKey(nextProfile), []));
    setHabits(loadJSON(getHabitsKey(nextProfile), createSeedHabits(nextProfile)));
    setGoals(loadJSON<HabitGoalItem[]>(getGoalsKey(nextProfile), []));
    setRiskLogs(loadJSON<HabitRiskLogEntry[]>(getHabitRiskLogsKey(nextProfile), []));
    const savedBoost = loadJSON<TemporaryRiskBoost | null>(getTempRiskBoostKey(nextProfile), null);
    setTempRiskBoost(savedBoost && getTemporaryRiskBoostStatus(savedBoost).isActive ? savedBoost : null);
    setTempRiskEvents(loadJSON<TemporaryRiskEvent[]>(getTempRiskEventsKey(nextProfile), []));
    setNotes(normalizeNoteOrders(loadJSON(getNotesKey(nextProfile), createSeedNotes(nextProfile))));
    setSyncedDocsMeta(loadJSON<GoogleDocFileSummary[]>(getSyncedDocsKey(nextProfile), []));
    const nextSessions = loadJSON<ChatSession[]>(getChatSessionsKey(nextProfile), []);
    setChatSessions(nextSessions);
    setActiveChatSessionId(resolveInitialChatId(nextProfile, nextSessions));
  };

  const activeChatMessages =
    chatSessions.find((s) => s.id === activeChatSessionId)?.messages ?? [];

  const handleChatMessagesChange: React.Dispatch<React.SetStateAction<ChatMessage[]>> = (
    action
  ) => {
    setChatSessions((prev) => {
      const currentMsgs = prev.find((s) => s.id === activeChatSessionId)?.messages ?? [];
      const nextMsgs = typeof action === 'function' ? action(currentMsgs) : action;
      return upsertChatSession(prev, activeChatSessionId, nextMsgs);
    });
  };

  const handleNewChat = () => {
    setActiveChatSessionId(`chat-${Date.now()}`);
  };

  const handleDeleteCurrentChat = () => {
    setChatSessions((prev) => deleteChatSession(prev, activeChatSessionId));
    setActiveChatSessionId(`chat-${Date.now()}`);
    notify('Obrolan Dihapus', 'Riwayat obrolan saat ini telah dihapus.', 'info');
  };

  const handleDeleteSavedSession = (sessionId: string) => {
    setChatSessions((prev) => deleteChatSession(prev, sessionId));
    if (sessionId === activeChatSessionId) {
      setActiveChatSessionId(`chat-${Date.now()}`);
    }
  };

  const handleClearAllChatSessions = () => {
    setChatSessions([]);
    setActiveChatSessionId(`chat-${Date.now()}`);
    notify('Semua Riwayat Dihapus', 'Seluruh riwayat obrolan asisten AI telah dibersihkan.', 'info');
  };

  const handleRequestProfileSwitch = (targetProfile: ProfileId) => {
    if (targetProfile === activeProfile && !isStudentLocked) return;

    if (targetProfile === 'tamu') {
      setIsStudentLocked(false);
      switchProfileNow('tamu');
      notify('Mode Umum / Tamu', 'Data keluarga terpisah aman dari Profil Pelajar.', 'info');
      return;
    }

    if (studentPin) {
      setPinModalState({
        open: true,
        mode: 'verify',
        pendingSwitchToPelajar: true,
      });
    } else {
      setIsStudentLocked(false);
      switchProfileNow('pelajar');
    }
  };

  const handleLockStudentProfile = () => {
    if (!studentPin) {
      setPinModalState({ open: true, mode: 'setup', pendingSwitchToPelajar: false });
      return;
    }
    setIsStudentLocked(true);
    setPinModalState({ open: true, mode: 'verify', pendingSwitchToPelajar: false });
  };

  // Task handlers
  const handleQuickAddAI = async (text: string) => {
    setIsParsingQuickAdd(true);
    try {
      const parsed = await parseQuickAddWithAI(text, aiSettings);
      const newTask: TaskItem = {
        id: `task-${Date.now()}`,
        title: parsed.title,
        category: parsed.category,
        priority: parsed.priority,
        durationMinutes: parsed.durationMinutes,
        dueDateTime: parsed.dueDateTime,
        reminderMinutesBefore: 0,
        completed: false,
        createdAt: new Date().toISOString(),
      };
      setTasks((prev) => [newTask, ...prev]);
      const hadConfiguredGroq = Boolean(aiSettings.groqApiKey.trim()) && !aiSettings.simulationMode;
      const showFallbackWarning = parsed.source === 'simulasi' && hadConfiguredGroq && parsed.fallbackReason;
      const suffix = parsed.source === 'simulasi' ? ' · Simulasi' : '';
      notify(
        showFallbackWarning ? 'Tugas Ditambahkan (Simulasi)' : 'Tugas Ditambahkan',
        showFallbackWarning
          ? `"${newTask.title}" ditambahkan secara lokal (${parsed.fallbackReason}).`
          : `"${newTask.title}" (${newTask.category}${
              newTask.durationMinutes > 0 ? `, ${newTask.durationMinutes} mnt` : ''
            }${suffix})`,
        showFallbackWarning ? 'warning' : 'success'
      );
    } finally {
      setIsParsingQuickAdd(false);
    }
  };

  const handleSaveTask = (payload: {
    title: string;
    category: TaskCategory;
    priority: Priority;
    durationMinutes: number;
    dueDateTime: string;
    reminderMinutesBefore: number;
    notes: string;
  }) => {
    if (editingTask) {
      setTasks((prev) =>
        prev.map((t) => (t.id === editingTask.id ? { ...t, ...payload } : t))
      );
      notify('Tugas Diperbarui', `"${payload.title}" berhasil disimpan.`, 'success');
    } else {
      const created: TaskItem = {
        id: `task-${Date.now()}`,
        ...payload,
        completed: false,
        createdAt: new Date().toISOString(),
      };
      setTasks((prev) => [created, ...prev]);
      notify('Tugas Baru', `"${payload.title}" masuk ke daftar belajar.`, 'success');
    }
  };

  const handleCreateInlineTaskForBlock = (payload: InlineNewTaskPayload): TaskItem => {
    const created: TaskItem = {
      id: `task-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      ...payload,
      completed: false,
      createdAt: new Date().toISOString(),
    };
    setTasks((prev) => [created, ...prev]);
    notify('Tugas Baru Ditambahkan', `"${payload.title}" juga masuk ke Daftar Tugas.`, 'success');
    return created;
  };

  const handleSaveFocusBlock = (payload: FocusBlockSavePayload) => {
    if (editingFocusBlock) {
      setFocusBlocks((prev) =>
        prev.map((b) => (b.id === editingFocusBlock.id ? { ...b, ...payload } : b))
      );
      notify('Blok Fokus Diperbarui', `"${payload.title}" berhasil disimpan.`, 'success');
    } else {
      const created: TaskFocusBlock = {
        id: `fb-${Date.now()}`,
        ...payload,
        completed: false,
        createdAt: new Date().toISOString(),
      };
      setFocusBlocks((prev) => [created, ...prev]);
      notify(
        'Blok Fokus Dijadwalkan',
        `"${payload.title}" (${payload.startTime}–${payload.endTime}) siap dijalankan.`,
        'success'
      );
    }
  };

  const handleDeleteFocusBlock = (blockId: string) => {
    setFocusBlocks((prev) => prev.filter((b) => b.id !== blockId));
    notify('Blok Fokus Dihapus', 'Jadwal blok fokus telah dihapus.', 'info');
  };

  const handleToggleFocusBlockComplete = (blockId: string) => {
    const target = focusBlocks.find((b) => b.id === blockId);
    if (target && !target.completed) {
      playChecklistCompleteChime(checklistSoundEnabled);
    }
    setFocusBlocks((prev) =>
      prev.map((b) => (b.id === blockId ? { ...b, completed: !b.completed } : b))
    );
  };

  const handleStartPomodoroForBlock = (block: TaskFocusBlock, specificTask?: TaskItem) => {
    if (specificTask) {
      pomodoro.changeTarget({ kind: 'task', taskId: specificTask.id });
    } else {
      const firstActiveLinked = block.linkedTaskIds
        .map((id) => tasks.find((t) => t.id === id && !t.completed))
        .find((t): t is TaskItem => Boolean(t));
      if (firstActiveLinked) {
        pomodoro.changeTarget({ kind: 'task', taskId: firstActiveLinked.id });
      } else {
        pomodoro.changeTarget({ kind: 'free' });
      }
    }
    setActiveTab('pomodoro');
  };

  const handleToggleTaskComplete = (taskId: string) => {
    const target = tasks.find((t) => t.id === taskId);
    if (target && !target.completed) {
      playChecklistCompleteChime(checklistSoundEnabled);
    }

    setTasks((prev) =>
      prev.map((t) =>
        t.id === taskId
          ? {
              ...t,
              completed: !t.completed,
              isCurrentFocus: !t.completed ? false : t.isCurrentFocus,
            }
          : t
      )
    );
  };

  const handleRequestSmartSchedule = async () => {
    setIsScheduling(true);
    try {
      const res = await generateSmartScheduleWithAI(tasks, aiSettings);
      setSchedulePreview(res);
    } finally {
      setIsScheduling(false);
    }
  };

  const handleApplySmartSchedule = () => {
    if (!schedulePreview) return;
    const byId = new Map<string, SmartScheduleItem>(
      schedulePreview.items.map((item) => [item.taskId, item])
    );

    setTasks((prev) =>
      prev.map((task) => {
        const entry = byId.get(task.id);
        if (!entry) {
          return { ...task, focusOrder: undefined, isCurrentFocus: false };
        }
        return {
          ...task,
          focusOrder: entry.order,
          focusReason: entry.reason,
          isCurrentFocus: entry.isCurrentFocus,
          pomodoroPlan: entry.pomodoroPlan,
        };
      })
    );

    const first = schedulePreview.items[0];
    setSchedulePreview(null);
    if (first) {
      pomodoro.changeTarget({ kind: 'task', taskId: first.taskId });
      notify(
        'Jadwal Belajar Diterapkan',
        `Fokus Saat Ini (#1): "${first.title}" (${first.pomodoroPlan.summary}).`,
        'success'
      );
    }
  };

  // Habit handlers
  const handleToggleHabitDate = (habitId: string, dateKey: string) => {
    const targetHabit = habits.find((h) => h.id === habitId);
    if (!targetHabit) return;

    const nextHabit = toggleHabitDateCompletion(targetHabit, dateKey);
    const toggledOn =
      getHabitDailyProgress(nextHabit, dateKey).isDone &&
      !getHabitDailyProgress(targetHabit, dateKey).isDone;

    if (toggledOn) {
      playChecklistCompleteChime(checklistSoundEnabled);
    }

    setHabits((prev) => prev.map((h) => (h.id === habitId ? nextHabit : h)));

    if (toggledOn && dateKey === getLocalDateKey()) {
      notify('Kebiasaan Tuntas!', `"${nextHabit.name}" tercatat selesai hari ini.`, 'success');
    }
  };

  const handleToggleHabitSlot = (habitId: string, dateKey: string, slotId: string) => {
    const targetHabit = habits.find((h) => h.id === habitId);
    if (!targetHabit) return;

    const prevProg = getHabitDailyProgress(targetHabit, dateKey);
    const nextHabit = toggleHabitSlotCompletion(targetHabit, dateKey, slotId);
    const nextProg = getHabitDailyProgress(nextHabit, dateKey);

    const wasSlotDone = prevProg.completedSlotIds.includes(slotId);
    const isSlotNowDone = nextProg.completedSlotIds.includes(slotId);
    if (!wasSlotDone && isSlotNowDone) {
      playChecklistCompleteChime(checklistSoundEnabled);
    }

    setHabits((prev) => prev.map((h) => (h.id === habitId ? nextHabit : h)));

    if (!prevProg.isDone && nextProg.isDone && dateKey === getLocalDateKey()) {
      notify(
        'Target Harian Tuntas!',
        `"${nextHabit.name}" selesai ${nextProg.count}/${nextProg.target} hari ini.`,
        'success'
      );
    }
  };

  const handleStepHabitCount = (habitId: string, dateKey: string, delta: 1 | -1) => {
    const targetHabit = habits.find((h) => h.id === habitId);
    if (!targetHabit) return;

    const prevProg = getHabitDailyProgress(targetHabit, dateKey);
    const nextHabit = stepHabitDailyCount(targetHabit, dateKey, delta);
    const nextProg = getHabitDailyProgress(nextHabit, dateKey);

    if (delta > 0 && nextProg.count > prevProg.count) {
      playChecklistCompleteChime(checklistSoundEnabled);
    }

    setHabits((prev) => prev.map((h) => (h.id === habitId ? nextHabit : h)));

    if (!prevProg.isDone && nextProg.isDone && dateKey === getLocalDateKey()) {
      notify(
        'Target Harian Tuntas!',
        `"${nextHabit.name}" selesai ${nextProg.count}/${nextProg.target} hari ini.`,
        'success'
      );
    }
  };

  const handleSaveHabit = (payload: Omit<HabitItem, 'id' | 'completedDates'>) => {
    if (editingHabit) {
      const updatedHabit: HabitItem = { ...editingHabit, ...payload };
      setHabits((prev) =>
        prev.map((h) => (h.id === editingHabit.id ? updatedHabit : h))
      );
      notify('Kebiasaan Diperbarui', `"${payload.name}" berhasil disimpan.`, 'success');
    } else {
      const newHabitId = generateHabitId();
      const created: HabitItem = {
        id: newHabitId,
        habitId: newHabitId,
        ...payload,
        completedDates: [],
      };
      setHabits((prev) => [created, ...prev]);
      notify('Kebiasaan Baru', `"${payload.name}" siap dilacak setiap hari.`, 'success');
    }
  };

  const handleDeleteHabit = (id: string) => {
    setHabits((prev) => prev.filter((h) => h.id !== id));
    setGoals((prev) =>
      prev.map((g) =>
        g.linkedHabitIds.includes(id)
          ? { ...g, linkedHabitIds: g.linkedHabitIds.filter((hid) => hid !== id) }
          : g
      )
    );
    if (pomodoro.target.kind === 'habit' && pomodoro.target.habitId === id) {
      pomodoro.changeTarget({ kind: 'free' });
    }
    notify('Kebiasaan Dihapus', 'Data kebiasaan dihapus dari profil ini.', 'info');
  };

  const handleSaveGoal = (payload: Omit<HabitGoalItem, 'id' | 'createdAt'>) => {
    if (editingGoal) {
      setGoals((prev) =>
        prev.map((g) => (g.id === editingGoal.id ? { ...editingGoal, ...payload } : g))
      );
      notify('Tujuan Diperbarui', `"${payload.title}" berhasil disimpan.`, 'success');
    } else {
      const created: HabitGoalItem = {
        id: generateGoalId(),
        ...payload,
        createdAt: new Date().toISOString(),
      };
      setGoals((prev) => [created, ...prev]);
      notify('Tujuan Baru Dibuat', `"${payload.title}" siap dicapai bersama kebiasaan Anda.`, 'success');
    }
  };

  const handleDeleteGoal = (goalId: string) => {
    setGoals((prev) => prev.filter((g) => g.id !== goalId));
    notify('Tujuan Dihapus', 'Tujuan dihapus dari profil ini.', 'info');
  };

  const handleToggleGoalCompleted = (goalId: string) => {
    const targetGoal = goals.find((g) => g.id === goalId);
    if (!targetGoal) return;
    const nextManual = !targetGoal.manualCompleted;
    setGoals((prev) =>
      prev.map((g) => (g.id === goalId ? { ...g, manualCompleted: nextManual } : g))
    );
    if (nextManual) {
      playChecklistCompleteChime(checklistSoundEnabled);
      notify('Tujuan Tercapai!', `"${targetGoal.title}" ditandai selesai.`, 'success');
    }
  };

  const handleSaveRiskLog = (entry: HabitRiskLogEntry) => {
    setRiskLogs((prev) => [entry, ...prev]);
    notify('Snapshot Evaluasi Disimpan', `Evaluasi "${entry.label || entry.habitName}" tercatat.`, 'success');
  };

  const handleUpdateRiskLog = (
    logId: string,
    patch: Partial<
      Pick<
        HabitRiskLogEntry,
        | 'label'
        | 'k'
        | 'n'
        | 'useLaplace'
        | 'm'
        | 'impactD'
        | 'failureReason'
        | 'successReason'
        | 'fmeaS'
        | 'fmeaO'
        | 'fmeaD'
        | 'simOReductionPct'
        | 'simDReductionPct'
        | 'behaviorLens'
        | 'foggM'
        | 'foggA'
        | 'foggP'
        | 'habitDays'
      >
    >
  ) => {
    setRiskLogs((prev) =>
      prev.map((log) => (log.id === logId ? recalculateRiskLogEntry(log, patch) : log))
    );
    notify('Snapshot Diperbarui', 'Skor RPN dan prioritas AP dihitung ulang otomatis.', 'success');
  };

  const handleDeleteRiskLog = (logId: string) => {
    setRiskLogs((prev) => prev.filter((log) => log.id !== logId));
    notify('Snapshot Dihapus', 'Catatan evaluasi dihapus dari riwayat.', 'info');
  };

  const handleDeleteRiskLogsByIds = (logIds: string[], scopeLabel?: string) => {
    if (logIds.length === 0) return;
    const idSet = new Set(logIds);
    setRiskLogs((prev) => prev.filter((log) => !idSet.has(log.id)));
    notify(
      'Catatan Dibersihkan',
      scopeLabel
        ? `${logIds.length} snapshot untuk "${scopeLabel}" telah dihapus.`
        : `${logIds.length} snapshot evaluasi telah dihapus.`,
      'info'
    );
  };

  const handleClearAllRiskLogs = () => {
    setRiskLogs([]);
    notify('Riwayat Dibersihkan', 'Semua snapshot evaluasi profil ini telah dihapus.', 'info');
  };

  const handleToggleGoalMilestone = (goalId: string, milestoneId: string) => {
    let becameDone = false;
    setGoals((prev) =>
      prev.map((g) => {
        if (g.id !== goalId || !g.milestones) return g;
        return {
          ...g,
          milestones: g.milestones.map((ms) => {
            if (ms.id !== milestoneId) return ms;
            if (!ms.completed) becameDone = true;
            return { ...ms, completed: !ms.completed };
          }),
        };
      })
    );
    if (becameDone) {
      playChecklistCompleteChime(checklistSoundEnabled);
    }
  };

  const handleAddGoalNote = (goalId: string, text: string) => {
    const trimmed = text.trim();
    if (!trimmed) return;
    setGoals((prev) =>
      prev.map((g) => {
        if (g.id !== goalId) return g;
        return {
          ...g,
          notes: [...(g.notes || []), createGoalNote(trimmed)],
        };
      })
    );
    notify('Catatan Ditambahkan', 'Pengingat non-tahapan disimpan ke tujuan ini.', 'success');
  };

  const handleDeleteGoalNote = (goalId: string, noteId: string) => {
    setGoals((prev) =>
      prev.map((g) => {
        if (g.id !== goalId || !g.notes) return g;
        const next = g.notes.filter((n) => n.id !== noteId);
        return { ...g, notes: next.length > 0 ? next : undefined };
      })
    );
  };

  const handleConvertMilestoneToNote = (goalId: string, milestoneId: string) => {
    setGoals((prev) =>
      prev.map((g) => (g.id === goalId ? convertGoalMilestoneToNote(g, milestoneId) : g))
    );
    notify(
      'Dipindahkan ke Catatan',
      'Tahapan tersebut sekarang menjadi catatan tanpa kotak centang.',
      'success'
    );
  };

  // Notes handlers
  const handleCreateNote = (payload: {
    title: string;
    category: TaskCategory;
    templateId: NoteTemplateId;
    content: string;
    tags: string[];
    attachments?: NoteMediaItem[];
  }): NoteItem => {
    const now = new Date().toISOString();
    const created: NoteItem = {
      id: `note-${Date.now()}`,
      ...payload,
      order: notes.length,
      createdAt: now,
      updatedAt: now,
    };
    setNotes((prev) => {
      const normalized = normalizeNoteOrders(prev);
      return [...normalized, { ...created, order: normalized.length }];
    });
    notify('Catatan Disimpan', `"${payload.title}" ditambahkan ke daftar catatan.`, 'success');
    return created;
  };

  const handleUpdateNote = (
    noteId: string,
    payload: {
      title: string;
      category: TaskCategory;
      templateId: NoteTemplateId;
      content: string;
      tags: string[];
      attachments?: NoteMediaItem[];
    }
  ): NoteItem => {
    const now = new Date().toISOString();
    const existing = notes.find((n) => n.id === noteId);
    const updated: NoteItem = existing
      ? { ...existing, ...payload, updatedAt: now }
      : {
          id: noteId,
          ...payload,
          order: notes.length,
          createdAt: now,
          updatedAt: now,
        };
    setNotes((prev) =>
      prev.map((n) => (n.id === noteId ? { ...n, ...payload, updatedAt: now } : n))
    );
    notify('Catatan Diperbarui', `Perubahan pada "${payload.title}" disimpan.`, 'success');
    return updated;
  };

  const handleDeleteNote = (noteId: string) => {
    const target = notes.find((n) => n.id === noteId);
    if (target?.attachments && target.attachments.length > 0) {
      const localIds = target.attachments
        .filter((a) => a.source === 'local')
        .map((a) => a.id);
      if (localIds.length > 0) {
        void deleteNoteMediaBlobs(localIds);
      }
    }
    deleteNoteDraft(activeProfile, noteId);
    setNotes((prev) => normalizeNoteOrders(prev.filter((n) => n.id !== noteId)));
    notify('Catatan Dihapus', 'Catatan telah dihapus dari BelajarKu.', 'info');
  };

  const handleMoveNote = (noteId: string, direction: 'up' | 'down') => {
    setNotes((prev) => moveNoteByDirection(prev, noteId, direction));
  };

  const handleReorderNotes = (draggedId: string, targetId: string) => {
    setNotes((prev) => reorderNoteByIds(prev, draggedId, targetId));
  };

  const handleStampSyncedNotes = (noteIds: string[], docId: string, docTitle: string) => {
    const now = new Date().toISOString();
    const idSet = new Set(noteIds);
    setNotes((prev) =>
      prev.map((n) =>
        idSet.has(n.id)
          ? { ...n, syncedDocId: docId, syncedDocTitle: docTitle, syncedAt: now }
          : n
      )
    );
    setSyncedDocsMeta((prev) => {
      const next: GoogleDocFileSummary = {
        id: docId,
        name: docTitle,
        modifiedTime: now,
        webViewLink: `https://docs.google.com/document/d/${docId}/edit`,
      };
      return [next, ...prev.filter((d) => d.id !== docId)].slice(0, 25);
    });
  };

  const handleCompletePomodoroFocus = (target: PomodoroTarget) => {
    const todayKey = getLocalDateKey();
    if (target.kind === 'habit') {
      const habit = habits.find((h) => h.id === target.habitId);
      if (habit && habit.linkedToPomodoro && !habit.completedDates.includes(todayKey)) {
        const nextHabit: HabitItem = {
          ...habit,
          completedDates: [...habit.completedDates, todayKey],
        };
        setHabits((prev) => prev.map((h) => (h.id === habit.id ? nextHabit : h)));
        notify(
          'Kebiasaan Otomatis Tercentang',
          `Sesi fokus selesai — "${habit.name}" tuntas hari ini!`,
          'success'
        );
        return;
      }
    }

    if (target.kind === 'task') {
      const task = tasks.find((t) => t.id === target.taskId);
      if (task) {
        notify('Sesi Fokus Selesai', `Progres fokus untuk "${task.title}" tercatat.`, 'success');
        return;
      }
    }

    notify('Sesi Pomodoro Selesai', 'Ambil jeda istirahat singkat sebelum lanjut.', 'success');
  };

  const pomodoro = usePomodoroTimer({
    activeProfile,
    tasks,
    habits,
    onCompleteFocusSession: handleCompletePomodoroFocus,
    onNotify: notify,
  });

  const handleUpdateSettings = (next: AISettings) => {
    setAiSettings(next);
    try {
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(next));
    } catch {
      // ignore
    }
  };

  const navItems: { id: AppTab; label: string; shortLabel: string; icon: React.ReactNode }[] = [
    { id: 'tasks', label: 'Tugas & Jadwal', shortLabel: 'Tugas', icon: <CheckSquare className="w-5 h-5" /> },
    { id: 'habits', label: 'Habit Tracker', shortLabel: 'Kebiasaan', icon: <Flame className="w-5 h-5" /> },
    { id: 'notes', label: 'Catatan & Buku', shortLabel: 'Catatan', icon: <BookOpen className="w-5 h-5" /> },
    { id: 'pomodoro', label: 'Fokus Pomodoro', shortLabel: 'Fokus', icon: <Timer className="w-5 h-5" /> },
    { id: 'assistant', label: 'Asisten Belajar AI', shortLabel: 'Asisten', icon: <Sparkles className="w-5 h-5" /> },
    { id: 'settings', label: 'Setelan', shortLabel: 'Setelan', icon: <Settings className="w-5 h-5" /> },
  ];

  return (
    <div className="min-h-screen bg-[#F5F6F8] dark:bg-[#18191A] text-[#1F2329] dark:text-[#F3F4F6] flex flex-col md:flex-row">
      <InAppBannerBar banner={banner} onDismiss={() => setBanner(null)} />
      <OfflineIndicator />

      {/* Desktop Left Sidebar */}
      <aside className="hidden md:flex md:w-64 md:flex-col md:fixed md:inset-y-0 border-r border-[#E5E7EB] dark:border-[#2A2C31] bg-white dark:bg-[#1E1F22] z-30">
        <div className="p-5 flex items-center justify-between border-b border-[#F0F1F4] dark:border-[#2A2C31]">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-[#DE4C3A] text-white flex items-center justify-center font-bold text-sm shrink-0">
              B
            </div>
            <span className="font-display text-lg font-bold tracking-tight whitespace-nowrap">
              BelajarKu
            </span>
          </div>
          <button
            type="button"
            onClick={() => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'))}
            aria-label={theme === 'dark' ? 'Aktifkan mode terang' : 'Aktifkan mode gelap'}
            title={theme === 'dark' ? 'Mode Terang' : 'Mode Gelap'}
            className="p-2 rounded-xl text-[#6B7280] dark:text-[#9CA3AF] hover:bg-[#F5F6F8] dark:hover:bg-[#2A2C31] transition-colors cursor-pointer"
          >
            {theme === 'dark' ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4" />}
          </button>
        </div>

        {/* Family Profile Selector */}
        <div className="p-4 border-b border-[#F0F1F4] dark:border-[#2A2C31] space-y-2">
          <p className="text-[11px] font-medium text-[#6B7280] dark:text-[#9CA3AF] px-1">
            Profil Perangkat Keluarga
          </p>
          <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-[#F5F6F8] dark:bg-[#24262B]">
            <button
              type="button"
              onClick={() => handleRequestProfileSwitch('pelajar')}
              className={`flex items-center justify-center gap-1.5 py-2 px-2 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                activeProfile === 'pelajar'
                  ? 'bg-white dark:bg-[#1E1F22] text-[#DE4C3A] shadow-xs'
                  : 'text-[#6B7280] dark:text-[#9CA3AF]'
              }`}
            >
              <GraduationCap className="w-3.5 h-3.5 shrink-0" />
              <span>Pelajar</span>
            </button>
            <button
              type="button"
              onClick={() => handleRequestProfileSwitch('tamu')}
              className={`flex items-center justify-center gap-1.5 py-2 px-2 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                activeProfile === 'tamu'
                  ? 'bg-white dark:bg-[#1E1F22] text-[#1F2329] dark:text-[#F3F4F6] shadow-xs'
                  : 'text-[#6B7280] dark:text-[#9CA3AF]'
              }`}
            >
              <Users className="w-3.5 h-3.5 shrink-0" />
              <span>Tamu</span>
            </button>
          </div>

          {activeProfile === 'pelajar' && (
            <button
              type="button"
              onClick={handleLockStudentProfile}
              className="w-full flex items-center justify-center gap-1.5 py-1.5 px-2 rounded-lg text-xs font-medium text-[#6B7280] dark:text-[#9CA3AF] hover:bg-[#F5F6F8] dark:hover:bg-[#24262B] transition-colors cursor-pointer"
            >
              <Lock className="w-3.5 h-3.5" />
              <span>{studentPin ? 'Kunci Profil Pelajar' : 'Atur PIN 4 Digit'}</span>
            </button>
          )}
        </div>

        {/* Navigation Links */}
        <nav className="flex-1 p-3 space-y-1" aria-label="Menu utama">
          {navItems.map((item) => {
            const active = activeTab === item.id;
            const isPomodoroItem = item.id === 'pomodoro';
            const mm = String(Math.floor(pomodoro.secondsLeft / 60)).padStart(2, '0');
            const ss = String(pomodoro.secondsLeft % 60).padStart(2, '0');
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`w-full flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl text-sm font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  active
                    ? 'bg-[#DE4C3A]/10 text-[#DE4C3A]'
                    : 'text-[#4B5563] dark:text-[#D1D5DB] hover:bg-[#F5F6F8] dark:hover:bg-[#26282C]'
                }`}
              >
                <span className="flex items-center gap-3">
                  {item.icon}
                  <span>{item.label}</span>
                </span>
                {isPomodoroItem && pomodoro.ringingPhase && (
                  <span className="w-2.5 h-2.5 rounded-full bg-[#DE4C3A] animate-ping shrink-0" />
                )}
                {isPomodoroItem && !pomodoro.ringingPhase && pomodoro.isRunning && (
                  <span className="text-[11px] font-mono-tabular px-1.5 py-0.5 rounded-md bg-[#DE4C3A]/15 text-[#DE4C3A]">
                    {mm}:{ss}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-[#F0F1F4] dark:border-[#2A2C31]">
          <PWAInstallButton compact />
        </div>
      </aside>

      {/* Mobile Compact Top Bar (<= 52px) */}
      <header className="md:hidden sticky top-0 z-30 h-13 px-4 bg-white/95 dark:bg-[#1E1F22]/95 backdrop-blur-md border-b border-[#E5E7EB] dark:border-[#2A2C31] flex items-center justify-between gap-3">
        <div className="flex items-center gap-2 shrink-0">
          <div className="w-7 h-7 rounded-lg bg-[#DE4C3A] text-white flex items-center justify-center font-bold text-xs">
            B
          </div>
          <span className="font-display text-base font-bold tracking-tight whitespace-nowrap">
            BelajarKu
          </span>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() =>
              handleRequestProfileSwitch(activeProfile === 'pelajar' ? 'tamu' : 'pelajar')
            }
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-[#E5E7EB] dark:border-[#34363C] text-xs font-medium text-[#1F2329] dark:text-[#F3F4F6] whitespace-nowrap cursor-pointer min-h-[36px]"
          >
            {activeProfile === 'pelajar' ? (
              <GraduationCap className="w-3.5 h-3.5 text-[#DE4C3A]" />
            ) : (
              <Users className="w-3.5 h-3.5" />
            )}
            <span>{activeProfile === 'pelajar' ? 'Pelajar' : 'Tamu'}</span>
          </button>

          {activeProfile === 'pelajar' && (
            <button
              type="button"
              onClick={handleLockStudentProfile}
              aria-label={studentPin ? 'Kunci Profil Pelajar' : 'Atur PIN 4 Digit'}
              className="p-2 rounded-lg text-[#6B7280] dark:text-[#9CA3AF] hover:bg-[#F5F6F8] dark:hover:bg-[#2A2C31] cursor-pointer min-h-[36px] min-w-[36px] flex items-center justify-center"
            >
              <Lock className="w-4 h-4" />
            </button>
          )}

          <button
            type="button"
            onClick={() => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'))}
            aria-label={theme === 'dark' ? 'Aktifkan mode terang' : 'Aktifkan mode gelap'}
            className="p-2 rounded-lg text-[#6B7280] dark:text-[#9CA3AF] hover:bg-[#F5F6F8] dark:hover:bg-[#2A2C31] cursor-pointer min-h-[36px] min-w-[36px] flex items-center justify-center"
          >
            {theme === 'dark' ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4" />}
          </button>
        </div>
      </header>

      {/* Main Content Area */}
      <main className="flex-1 md:pl-64 pb-20 md:pb-10">
        <div className="max-w-6xl mx-auto p-4 sm:p-6 lg:p-8">
          {isStudentLocked && activeProfile === 'pelajar' ? (
            <div className="rounded-2xl border border-[#E5E7EB] dark:border-[#2E3035] bg-white dark:bg-[#1E1F22] p-10 text-center max-w-md mx-auto my-12 space-y-4">
              <div className="w-12 h-12 rounded-2xl bg-[#DE4C3A]/10 text-[#DE4C3A] flex items-center justify-center mx-auto">
                <Lock className="w-6 h-6" />
              </div>
              <h1 className="text-lg font-semibold text-[#1F2329] dark:text-[#F3F4F6]">
                Profil Pelajar Terkunci
              </h1>
              <p className="text-sm text-[#6B7280] dark:text-[#9CA3AF]">
                Masukkan PIN 4 digit untuk mengakses daftar tugas, jadwal, dan kebiasaan belajar, atau gunakan Mode Umum / Tamu.
              </p>
              <div className="flex flex-col gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() =>
                    setPinModalState({
                      open: true,
                      mode: 'verify',
                      pendingSwitchToPelajar: false,
                    })
                  }
                  className="w-full py-2.5 rounded-xl bg-[#DE4C3A] text-white text-sm font-medium hover:bg-[#C93F2E] cursor-pointer"
                >
                  Masukkan PIN 4 Digit
                </button>
                <button
                  type="button"
                  onClick={() => handleRequestProfileSwitch('tamu')}
                  className="w-full py-2.5 rounded-xl border border-[#E5E7EB] dark:border-[#34363C] text-sm font-medium text-[#1F2329] dark:text-[#F3F4F6] hover:bg-[#F5F6F8] dark:hover:bg-[#26282C] cursor-pointer"
                >
                  Masuk Mode Umum / Tamu
                </button>
              </div>
            </div>
          ) : (
            <>
              {activeTab !== 'pomodoro' && pomodoro.ringingPhase && (
                <div
                  role="alert"
                  className="mb-5 rounded-2xl border border-[#DE4C3A]/35 bg-[#FFF5F3] dark:bg-[#2F1D1B] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-3">
                    <BellRing className="w-5 h-5 text-[#DE4C3A] shrink-0 animate-bounce" />
                    <div>
                      <p className="text-sm font-semibold text-[#1F2329] dark:text-[#F3F4F6]">
                        {pomodoro.ringingPhase === 'focus'
                          ? 'Alarm Pomodoro: Waktu Fokus Selesai!'
                          : 'Alarm Pomodoro: Waktu Istirahat Selesai!'}
                      </p>
                      <p className="text-xs text-[#6B7280] dark:text-[#D1D5DB]">
                        Ketuk Matikan Alarm atau buka tab Fokus untuk melanjutkan sesi berikutnya.
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => setActiveTab('pomodoro')}
                      className="px-3.5 py-2 rounded-xl border border-[#E5E7EB] dark:border-[#34363C] bg-white dark:bg-[#1E1F22] text-xs font-medium text-[#1F2329] dark:text-[#F3F4F6] cursor-pointer min-h-[38px]"
                    >
                      Buka Timer
                    </button>
                    <button
                      type="button"
                      onClick={pomodoro.dismissAlarm}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#DE4C3A] text-white text-xs font-semibold hover:bg-[#C93F2E] cursor-pointer min-h-[38px]"
                    >
                      <BellOff className="w-3.5 h-3.5" />
                      <span>Matikan Alarm</span>
                    </button>
                  </div>
                </div>
              )}
              {activeTab === 'tasks' && (
                <TasksView
                  tasks={tasks}
                  focusBlocks={focusBlocks}
                  onQuickAddAI={handleQuickAddAI}
                  onOpenNewTask={() => {
                    setEditingTask(null);
                    setTaskModalOpen(true);
                  }}
                  onEditTask={(task) => {
                    setEditingTask(task);
                    setTaskModalOpen(true);
                  }}
                  onDeleteTask={(id) => {
                    setTasks((prev) => prev.filter((t) => t.id !== id));
                    setFocusBlocks((prev) =>
                      prev.map((b) =>
                        b.linkedTaskIds.includes(id)
                          ? { ...b, linkedTaskIds: b.linkedTaskIds.filter((tid) => tid !== id) }
                          : b
                      )
                    );
                    if (pomodoro.target.kind === 'task' && pomodoro.target.taskId === id) {
                      pomodoro.changeTarget({ kind: 'free' });
                    }
                    notify('Tugas Dihapus', 'Tugas telah dihapus dari daftar.', 'info');
                  }}
                  onToggleComplete={handleToggleTaskComplete}
                  onStartPomodoroForTask={(task) => {
                    pomodoro.changeTarget({ kind: 'task', taskId: task.id });
                    setActiveTab('pomodoro');
                  }}
                  onOpenNewFocusBlock={() => {
                    setEditingFocusBlock(null);
                    setFocusBlockInlineTaskDefault(false);
                    setFocusBlockModalOpen(true);
                  }}
                  onEditFocusBlock={(block, openInlineTask) => {
                    setEditingFocusBlock(block);
                    setFocusBlockInlineTaskDefault(Boolean(openInlineTask));
                    setFocusBlockModalOpen(true);
                  }}
                  onDeleteFocusBlock={handleDeleteFocusBlock}
                  onToggleFocusBlockComplete={handleToggleFocusBlockComplete}
                  onStartPomodoroForBlock={handleStartPomodoroForBlock}
                  onRequestSmartSchedule={handleRequestSmartSchedule}
                  isScheduling={isScheduling}
                  isParsingQuickAdd={isParsingQuickAdd}
                />
              )}

              {activeTab === 'habits' && (
                <HabitsView
                  habits={habits}
                  goals={goals}
                  riskLogs={riskLogs}
                  geminiApiKey={aiSettings.geminiApiKey}
                  onToggleDate={handleToggleHabitDate}
                  onToggleSlot={handleToggleHabitSlot}
                  onStepCount={handleStepHabitCount}
                  onOpenNewHabit={() => {
                    setEditingHabit(null);
                    setHabitModalOpen(true);
                  }}
                  onQuickAddSholat5={() => {
                    const newId = generateHabitId();
                    const worshipHabit: HabitItem = {
                      id: newId,
                      habitId: newId,
                      name: 'Sholat 5 Waktu',
                      category: 'Ibadah',
                      icon: 'moon',
                      color: 'emerald',
                      frequency: 'Harian',
                      reminderTime: 'Pagi',
                      targetType: 'count',
                      dailyTargetCount: 5,
                      dailySlots: createSholat5WaktuSlots(),
                      linkedToPomodoro: false,
                      completedDates: [],
                      notes: 'Sholat wajib 5 waktu harian',
                    };
                    setHabits((prev) => [worshipHabit, ...prev]);
                    notify(
                      'Sholat 5 Waktu Ditambahkan',
                      '5 waktu ibadah siap dicentang dan disinkronkan ke Google Calendar (.ICS).',
                      'success'
                    );
                  }}
                  onEditHabit={(habit) => {
                    setEditingHabit(habit);
                    setHabitModalOpen(true);
                  }}
                  onDeleteHabit={handleDeleteHabit}
                  onOpenNewGoal={() => {
                    setEditingGoal(null);
                    setGoalModalOpen(true);
                  }}
                  onEditGoal={(goal) => {
                    setEditingGoal(goal);
                    setGoalModalOpen(true);
                  }}
                  onDeleteGoal={handleDeleteGoal}
                  onToggleGoalCompleted={handleToggleGoalCompleted}
                  onToggleGoalMilestone={handleToggleGoalMilestone}
                  onAddGoalNote={handleAddGoalNote}
                  onDeleteGoalNote={handleDeleteGoalNote}
                  onConvertMilestoneToNote={handleConvertMilestoneToNote}
                  onSaveRiskLog={handleSaveRiskLog}
                  onUpdateRiskLog={handleUpdateRiskLog}
                  onDeleteRiskLog={handleDeleteRiskLog}
                  onDeleteRiskLogsByIds={handleDeleteRiskLogsByIds}
                  onClearAllRiskLogs={handleClearAllRiskLogs}
                  tempRiskBoost={tempRiskBoost}
                  onActivateTempRiskBoost={(boost) => {
                    setTempRiskBoost(boost);
                    notify(
                      'Kerentanan Sementara Aktif',
                      `${boost.label} (+${boost.increasePct}%) aktif dan akan kembali normal otomatis saat waktu habis.`,
                      'warning'
                    );
                  }}
                  onClearTempRiskBoost={() => {
                    if (!tempRiskBoost) return;
                    const label = tempRiskBoost.label;
                    setTempRiskBoost(null);
                    notify(
                      'Kembali Normal',
                      `Mode "${label}" dimatikan. Perhitungan risiko kembali ke angka normal.`,
                      'info'
                    );
                  }}
                  tempRiskEvents={tempRiskEvents}
                  onAddTempRiskEvent={(evt) => {
                    setTempRiskEvents((prev) => [evt, ...prev].slice(0, 100));
                    notify(
                      'Kejadian Sementara Tersimpan',
                      `"${evt.label}" (+${evt.increasePct}% · ${evt.durationMinutes} mnt) digabung ke perhitungan skor final.`,
                      'success'
                    );
                  }}
                  onDeleteTempRiskEvent={(eventId) => {
                    setTempRiskEvents((prev) => prev.filter((e) => e.id !== eventId));
                  }}
                  onClearTempRiskEventsForDate={(dateKey) => {
                    setTempRiskEvents((prev) => prev.filter((e) => e.dateKey !== dateKey));
                    notify(
                      'Kejadian Hari Ini Dibersihkan',
                      'Daftar kejadian sementara hari ini sudah dihapus.',
                      'info'
                    );
                  }}
                  onStartPomodoroForHabit={(habit) => {
                    pomodoro.changeTarget({ kind: 'habit', habitId: habit.id });
                    setActiveTab('pomodoro');
                  }}
                  onNotify={notify}
                />
              )}

              {activeTab === 'notes' && (
                <NotesView
                  profile={activeProfile}
                  notes={notes}
                  localSyncedDocs={syncedDocsMeta}
                  onCreateNote={handleCreateNote}
                  onUpdateNote={handleUpdateNote}
                  onDeleteNote={handleDeleteNote}
                  onMoveNote={handleMoveNote}
                  onReorderNotes={handleReorderNotes}
                  onStampSyncedNotes={handleStampSyncedNotes}
                  onNotify={notify}
                />
              )}

              {activeTab === 'pomodoro' && (
                <PomodoroView
                  tasks={tasks}
                  habits={habits}
                  target={pomodoro.target}
                  selectedTask={pomodoro.selectedTask}
                  selectedHabit={pomodoro.selectedHabit}
                  adaptivePlan={pomodoro.adaptivePlan}
                  focusMinutes={pomodoro.focusMinutes}
                  breakMinutes={pomodoro.breakMinutes}
                  phase={pomodoro.phase}
                  secondsLeft={pomodoro.secondsLeft}
                  isRunning={pomodoro.isRunning}
                  endTime={pomodoro.endTime}
                  autoTransition={pomodoro.autoTransition}
                  isMuted={pomodoro.isMuted}
                  completedSessions={pomodoro.completedSessions}
                  ringingPhase={pomodoro.ringingPhase}
                  notificationPermission={pomodoro.notificationPermission}
                  wakeLockSupported={pomodoro.wakeLockSupported}
                  keepScreenAwake={pomodoro.keepScreenAwake}
                  onSetKeepScreenAwake={pomodoro.setKeepScreenAwake}
                  onChangeTarget={pomodoro.changeTarget}
                  onSwitchPhase={pomodoro.switchPhase}
                  onToggleRun={pomodoro.toggleRun}
                  onResetTimer={pomodoro.resetTimer}
                  onFinishPhaseNow={pomodoro.finishPhaseNow}
                  onApplyManualDurations={pomodoro.applyManualDurations}
                  onSetAutoTransition={pomodoro.setAutoTransition}
                  onToggleMuted={pomodoro.toggleMuted}
                  onTestAlarm={pomodoro.testAlarm}
                  onDismissAlarm={pomodoro.dismissAlarm}
                  onRequestBackgroundNotifications={pomodoro.requestBackgroundNotifications}
                />
              )}

              {activeTab === 'assistant' && (
                <StudyAssistantView
                  messages={activeChatMessages}
                  sessions={chatSessions}
                  activeSessionId={activeChatSessionId}
                  onMessagesChange={handleChatMessagesChange}
                  onNewChat={handleNewChat}
                  onDeleteCurrentChat={handleDeleteCurrentChat}
                  onSelectSession={setActiveChatSessionId}
                  onDeleteSession={handleDeleteSavedSession}
                  onClearAllSessions={handleClearAllChatSessions}
                  settings={aiSettings}
                  appContext={{
                    profile: activeProfile,
                    tasks,
                    focusBlocks,
                    habits,
                    goals,
                    riskLogs,
                    tempRiskEvents,
                    notes,
                    pomodoro: {
                      completedSessions: pomodoro.completedSessions,
                      isRunning: pomodoro.isRunning,
                      phase: pomodoro.phase,
                      secondsLeft: pomodoro.secondsLeft,
                      targetLabel:
                        pomodoro.selectedTask?.title ||
                        pomodoro.selectedHabit?.name ||
                        'Fokus Bebas',
                    },
                  }}
                />
              )}

              {activeTab === 'settings' && (
                <SettingsView
                  settings={aiSettings}
                  onUpdateSettings={handleUpdateSettings}
                  hasStudentPin={Boolean(studentPin)}
                  onOpenSetupPin={() =>
                    setPinModalState({ open: true, mode: 'setup', pendingSwitchToPelajar: false })
                  }
                  onRemovePin={() => {
                    setStudentPin('');
                    localStorage.removeItem(PIN_KEY);
                    notify('PIN Dihapus', 'Profil Pelajar kini tidak lagi terkunci PIN.', 'info');
                  }}
                  onLockStudentProfile={handleLockStudentProfile}
                  theme={theme}
                  onToggleTheme={() => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'))}
                  checklistSoundEnabled={checklistSoundEnabled}
                  onToggleChecklistSound={() => {
                    const next = !checklistSoundEnabled;
                    setChecklistSoundEnabled(next);
                    try {
                      localStorage.setItem(CHECKLIST_SOUND_KEY, String(next));
                    } catch {
                      // ignore
                    }
                    if (next) {
                      playChecklistCompleteChime(true);
                    }
                  }}
                  onNotify={notify}
                />
              )}
            </>
          )}
        </div>
      </main>

      {/* Mobile Bottom Tab Bar (<= 64px) */}
      <nav
        aria-label="Navigasi bawah seluler"
        className="md:hidden fixed bottom-0 left-0 right-0 z-30 h-16 bg-white/95 dark:bg-[#1E1F22]/95 backdrop-blur-md border-t border-[#E5E7EB] dark:border-[#2A2C31] grid grid-cols-6 items-center"
      >
        {navItems.map((item) => {
          const active = activeTab === item.id;
          const isPomodoroItem = item.id === 'pomodoro';
          const showDot = isPomodoroItem && (pomodoro.isRunning || Boolean(pomodoro.ringingPhase));
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveTab(item.id)}
              className={`relative flex flex-col items-center justify-center gap-1 h-full min-h-[44px] transition-colors cursor-pointer ${
                active ? 'text-[#DE4C3A]' : 'text-[#6B7280] dark:text-[#9CA3AF]'
              }`}
            >
              <span className="relative">
                {item.icon}
                {showDot && (
                  <span
                    className={`absolute -top-0.5 -right-1 w-2 h-2 rounded-full bg-[#DE4C3A] ${
                      pomodoro.ringingPhase ? 'animate-ping' : ''
                    }`}
                  />
                )}
              </span>
              <span className="text-[10px] font-medium tracking-tight leading-none">
                {item.shortLabel}
              </span>
            </button>
          );
        })}
      </nav>

      {/* Modals */}
      <TaskFormModal
        isOpen={taskModalOpen}
        editingTask={editingTask}
        onClose={() => setTaskModalOpen(false)}
        onSave={handleSaveTask}
      />

      <FocusBlockFormModal
        isOpen={focusBlockModalOpen}
        editingBlock={editingFocusBlock}
        existingBlocks={focusBlocks}
        tasks={tasks}
        openInlineTaskByDefault={focusBlockInlineTaskDefault}
        onClose={() => {
          setFocusBlockModalOpen(false);
          setFocusBlockInlineTaskDefault(false);
        }}
        onSaveBlock={handleSaveFocusBlock}
        onCreateInlineTask={handleCreateInlineTaskForBlock}
      />

      <HabitFormModal
        isOpen={habitModalOpen}
        editingHabit={editingHabit}
        onClose={() => setHabitModalOpen(false)}
        onSave={handleSaveHabit}
      />

      <GoalFormModal
        isOpen={goalModalOpen}
        editingGoal={editingGoal}
        habits={habits}
        onClose={() => setGoalModalOpen(false)}
        onSave={handleSaveGoal}
      />

      <SmartScheduleModal
        isOpen={Boolean(schedulePreview)}
        items={schedulePreview?.items || []}
        source={schedulePreview?.source || 'simulasi'}
        fallbackReason={schedulePreview?.fallbackReason}
        onCancel={() => setSchedulePreview(null)}
        onApply={handleApplySmartSchedule}
      />

      <ProfilePinModal
        isOpen={pinModalState.open}
        mode={pinModalState.mode}
        currentPin={studentPin}
        canClose={!isStudentLocked || pinModalState.mode === 'setup'}
        onClose={() => setPinModalState((prev) => ({ ...prev, open: false }))}
        onSuccessSetup={(newPin) => {
          setStudentPin(newPin);
          localStorage.setItem(PIN_KEY, newPin);
          setPinModalState((prev) => ({ ...prev, open: false }));
          notify('PIN 4 Digit Disimpan', 'Profil Pelajar kini terlindungi PIN 4 digit.', 'success');
        }}
        onSuccessVerify={() => {
          const switching = pinModalState.pendingSwitchToPelajar;
          setIsStudentLocked(false);
          setPinModalState({ open: false, mode: 'verify', pendingSwitchToPelajar: false });
          if (switching) {
            switchProfileNow('pelajar');
          }
          notify('Profil Pelajar Terbuka', 'Selamat datang kembali di ruang belajar Anda.', 'success');
        }}
        onSwitchToGuest={() => {
          setIsStudentLocked(false);
          setPinModalState({ open: false, mode: 'verify', pendingSwitchToPelajar: false });
          switchProfileNow('tamu');
          notify('Mode Umum / Tamu', 'Anda masuk ke profil tamu yang terpisah.', 'info');
        }}
      />
    </div>
  );
}
