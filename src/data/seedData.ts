import type { AISettings, HabitItem, ProfileId, TaskItem } from '../types/planner';
import {
  addDaysToDateKey,
  createSholat5WaktuSlots,
  getLocalDateKey,
} from '../utils/plannerLogic';

export const DEFAULT_AI_SETTINGS: AISettings = {
  groqApiKey: '',
  groqModel: 'openai/gpt-oss-120b',
  geminiApiKey: '',
  geminiModel: 'gemini-4-hydrogen',
  simulationMode: false,
};

export function createSeedTasks(profile: ProfileId): TaskItem[] {
  const today = getLocalDateKey();
  const tomorrow = addDaysToDateKey(today, 1);
  const inTwoDays = addDaysToDateKey(today, 2);

  if (profile === 'tamu') {
    return [
      {
        id: 'guest-task-1',
        title: 'Rapikan Meja Belajar & Daftar Belanja Keluarga',
        category: 'Umum',
        priority: 'Medium',
        durationMinutes: 20,
        dueDateTime: `${today}T17:00`,
        completed: false,
        notes: 'Mode Tamu — data terpisah dari Profil Pelajar.',
        createdAt: new Date().toISOString(),
      },
      {
        id: 'guest-task-2',
        title: 'Membaca Artikel Berita Akhir Pekan',
        category: 'Bahasa',
        priority: 'Low',
        durationMinutes: 25,
        dueDateTime: `${tomorrow}T10:00`,
        completed: false,
        createdAt: new Date().toISOString(),
      },
    ];
  }

  return [
    {
      id: 'student-task-1',
      title: 'Latihan Soal Integral Tentu & Substitusi',
      category: 'Matematika',
      priority: 'High',
      durationMinutes: 50,
      dueDateTime: `${today}T19:00`,
      completed: false,
      notes: 'Fokus 10 soal latihan bab 4 sebelum kuis besok pagi.',
      createdAt: new Date().toISOString(),
    },
    {
      id: 'student-task-2',
      title: 'Rangkum Materi Hukum Termodinamika',
      category: 'IPA / Sains',
      priority: 'High',
      durationMinutes: 35,
      dueDateTime: `${today}T20:30`,
      completed: false,
      notes: 'Catat perbedaan proses isotermal, adiabatik, dan isobarik.',
      createdAt: new Date().toISOString(),
    },
    {
      id: 'student-task-3',
      title: 'Praktik Komponen React & State Hooks',
      category: 'Pemrograman',
      priority: 'Medium',
      durationMinutes: 45,
      dueDateTime: `${tomorrow}T16:00`,
      completed: false,
      notes: 'Bangun mini form validasi sederhana.',
      createdAt: new Date().toISOString(),
    },
    {
      id: 'student-task-4',
      title: 'Menulis Esai Singkat Bahasa Inggris (300 kata)',
      category: 'Bahasa',
      priority: 'Medium',
      durationMinutes: 25,
      dueDateTime: `${inTwoDays}T18:00`,
      completed: false,
      createdAt: new Date().toISOString(),
    },
    {
      id: 'student-task-5',
      title: 'Review Catatan Sejarah Pergerakan Nasional',
      category: 'Sejarah',
      priority: 'Low',
      durationMinutes: 20,
      dueDateTime: `${today}T15:00`,
      completed: true,
      createdAt: new Date().toISOString(),
    },
  ];
}

export function createSeedHabits(profile: ProfileId): HabitItem[] {
  const today = getLocalDateKey();
  const d1 = addDaysToDateKey(today, -1);
  const d2 = addDaysToDateKey(today, -2);
  const d3 = addDaysToDateKey(today, -3);
  const d4 = addDaysToDateKey(today, -4);

  if (profile === 'tamu') {
    return [
      {
        id: 'guest-habit-1',
        name: 'Minum Air Putih 8 Gelas',
        category: 'Kesehatan',
        icon: 'droplets',
        color: 'sky',
        frequency: 'Harian',
        reminderTime: 'Siang',
        targetType: 'checkbox',
        linkedToPomodoro: false,
        completedDates: [d2, d1],
      },
      {
        id: 'guest-habit-2',
        name: 'Jalan Santai 20 Menit',
        category: 'Kebugaran',
        icon: 'dumbbell',
        color: 'emerald',
        frequency: 'Harian',
        reminderTime: 'Pagi',
        targetType: 'duration',
        targetMinutes: 20,
        linkedToPomodoro: true,
        completedDates: [d1],
      },
    ];
  }

  return [
    {
      id: 'student-habit-sholat5',
      habitId: 'student-habit-sholat5',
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
      completedDates: [d3, d2, d1],
      notes: 'Sholat wajib 5 waktu harian tepat waktu.',
    },
    {
      id: 'student-habit-1',
      name: 'Membaca Buku / Materi',
      category: 'Belajar',
      icon: 'book',
      color: 'amber',
      frequency: 'Harian',
      reminderTime: 'Pagi',
      targetType: 'duration',
      targetMinutes: 20,
      linkedToPomodoro: true,
      completedDates: [d4, d3, d2, d1],
      notes: 'Minimal 1 bab atau 20 menit fokus sebelum sekolah.',
    },
    {
      id: 'student-habit-2',
      name: 'Latihan Soal Harian',
      category: 'Akademik',
      icon: 'brain',
      color: 'rose',
      frequency: 'Hari Kerja',
      reminderTime: 'Siang',
      targetType: 'duration',
      targetMinutes: 25,
      linkedToPomodoro: true,
      completedDates: [d3, d2, d1],
      notes: 'Kerjakan 5 soal Matematika atau Sains.',
    },
    {
      id: 'student-habit-3',
      name: 'Review Catatan Malam',
      category: 'Refleksi',
      icon: 'pen',
      color: 'violet',
      frequency: 'Harian',
      reminderTime: 'Malam',
      targetType: 'checkbox',
      linkedToPomodoro: false,
      completedDates: [d2, d1, today],
      notes: 'Tulis 3 poin yang dipelajari hari ini.',
    },
    {
      id: 'student-habit-4',
      name: 'Minum Air 8 Gelas',
      category: 'Kesehatan',
      icon: 'droplets',
      color: 'sky',
      frequency: 'Harian',
      reminderTime: 'Siang',
      targetType: 'checkbox',
      linkedToPomodoro: false,
      completedDates: [d4, d3, d1, today],
    },
  ];
}
