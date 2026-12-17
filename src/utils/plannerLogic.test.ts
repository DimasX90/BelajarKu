import test from 'node:test';
import assert from 'node:assert/strict';
import { strFromU8, unzipSync } from 'fflate';
import {
  buildGoogleCalendarUrl,
  buildHabitLogRows,
  buildLiveLocalTimeContext,
  calculateDailyHabitLoadingProgress,
  calculateHabitStats,
  calculatePomodoroPlan,
  createSholat5WaktuSlots,
  formatHabitDayTimesSummary,
  formatHabitFrequencyLabel,
  formatHabitTimeDot,
  generateHabitICSContent,
  generateHabitId,
  generateHabitLogsCSV,
  generateICSContent,
  generateLocalSmartSchedule,
  getGeminiCandidateModels,
  getHabitCalendarEvents,
  getHabitCircleProgress,
  getHabitDailyProgress,
  getHabitTreeStage,
  getScheduledDaysForHabit,
  inferFrequencyFromDays,
  isHabitScheduledOnDate,
  isTaskUpcoming,
  parseQuickAddLocally,
  reconcileQuickAddDueDateTime,
  sanitizeNumericInput,
  stepHabitDailyCount,
  toggleHabitSlotCompletion,
} from './plannerLogic';
import { generateHabitLogsXLSX } from './spreadsheetExport';
import type { HabitItem, TaskItem } from '../types/planner';

test('calculatePomodoroPlan selects 15/3, 25/5, and 45/10 packets appropriately', () => {
  const light = calculatePomodoroPlan(20, 'Low');
  assert.equal(light.focusMinutes, 15);
  assert.equal(light.breakMinutes, 3);
  assert.equal(light.sessionsCount, 2);

  const standard = calculatePomodoroPlan(40, 'Medium');
  assert.equal(standard.focusMinutes, 25);
  assert.equal(standard.breakMinutes, 5);
  assert.equal(standard.sessionsCount, 2);

  const heavy = calculatePomodoroPlan(90, 'High');
  assert.equal(heavy.focusMinutes, 45);
  assert.equal(heavy.breakMinutes, 10);
  assert.equal(heavy.sessionsCount, 2);
});

test('generateLocalSmartSchedule orders urgent high-priority tasks first and marks #1 as current focus', () => {
  const now = new Date('2026-12-10T10:00:00');
  const tasks: TaskItem[] = [
    {
      id: 't1',
      title: 'Baca Novel Santai',
      category: 'Bahasa',
      priority: 'Low',
      durationMinutes: 30,
      dueDateTime: '2026-12-15T20:00',
      completed: false,
      createdAt: '2026-12-10T08:00:00',
    },
    {
      id: 't2',
      title: 'Ujian Latihan Kalkulus',
      category: 'Matematika',
      priority: 'High',
      durationMinutes: 60,
      dueDateTime: '2026-12-10T14:00',
      completed: false,
      createdAt: '2026-12-10T08:00:00',
    },
    {
      id: 't3',
      title: 'Tugas Sudah Selesai',
      category: 'Umum',
      priority: 'High',
      durationMinutes: 20,
      dueDateTime: '2026-12-10T09:00',
      completed: true,
      createdAt: '2026-12-10T08:00:00',
    },
  ];

  const schedule = generateLocalSmartSchedule(tasks, now);
  assert.equal(schedule.length, 2);
  assert.equal(schedule[0].taskId, 't2');
  assert.equal(schedule[0].order, 1);
  assert.equal(schedule[0].isCurrentFocus, true);
  assert.equal(schedule[1].taskId, 't1');
  assert.equal(schedule[1].isCurrentFocus, false);
  assert.equal(schedule[0].pomodoroPlan.focusMinutes, 45);
});

test('parseQuickAddLocally extracts title, subject, duration, priority, and tomorrow date', () => {
  const now = new Date('2026-12-10T09:00:00');
  const parsed = parseQuickAddLocally(
    'Latihan Fisika Kuantum 45 menit besok jam 19:30 prioritas tinggi',
    now
  );
  assert.equal(parsed.category, 'IPA / Sains');
  assert.equal(parsed.durationMinutes, 45);
  assert.equal(parsed.priority, 'High');
  assert.equal(parsed.dueDateTime, '2026-12-11T19:30');
  assert.match(parsed.title, /Latihan Fisika Kuantum/i);
});

test('calculateHabitStats computes current streak, best streak, and 7d consistency accurately', () => {
  const ref = new Date('2026-12-10T12:00:00');
  const stats = calculateHabitStats(
    [
      '2026-12-01',
      '2026-12-02',
      '2026-12-03',
      '2026-12-04',
      '2026-12-08',
      '2026-12-09',
      '2026-12-10',
    ],
    ref
  );

  assert.equal(stats.currentStreak, 3);
  assert.equal(stats.bestStreak, 4);
  assert.equal(stats.completedLast7.length, 7);
  assert.equal(stats.consistency7d, Math.round((4 / 7) * 100));
});

test('calendar and CSV generators produce valid ICS, Google Calendar URL, and CSV output', () => {
  const task: TaskItem = {
    id: 'abc1',
    title: 'Ringkas Bab Biologi Sel',
    category: 'IPA / Sains',
    priority: 'Medium',
    durationMinutes: 30,
    dueDateTime: '2026-12-10T16:00',
    completed: false,
    createdAt: '2026-12-10T08:00:00',
  };

  const ics = generateICSContent([task]);
  assert.match(ics, /BEGIN:VCALENDAR/);
  assert.match(ics, /SUMMARY:Ringkas Bab Biologi Sel/);
  assert.match(ics, /BEGIN:VALARM/);
  assert.match(ics, /TRIGGER:PT0S/);
  assert.match(ics, /END:VCALENDAR/);

  const ics10m = generateICSContent([{ ...task, reminderMinutesBefore: 10 }]);
  assert.match(ics10m, /TRIGGER:-PT10M/);

  const gcal = buildGoogleCalendarUrl(task);
  assert.match(gcal, /^https:\/\/calendar\.google\.com\/calendar\/render\?/);
  assert.match(gcal, /Ringkas\+Bab\+Biologi\+Sel/);

  const habit: HabitItem = {
    id: 'h1',
    name: 'Membaca Buku',
    category: 'Belajar',
    icon: 'book',
    color: 'amber',
    frequency: 'Harian',
    reminderTime: 'Pagi',
    targetType: 'duration',
    targetMinutes: 20,
    linkedToPomodoro: true,
    completedDates: ['2026-12-10'],
  };

  const csv = generateHabitLogsCSV([habit], '2026-12-10');
  assert.equal(csv.startsWith('\uFEFF'), false);
  assert.equal(/[^\x00-\x7F]/.test(csv), false);
  assert.match(
    csv,
    /Tanggal,Nama Kebiasaan,Kategori,Jadwal,Status,Durasi\/Target,Streak,Progres,Catatan/
  );
  assert.match(
    csv,
    /2026-12-10,Membaca Buku,Belajar,Terjadwal,Selesai,20 menit,1,Tunas \(1\) - 50%/
  );

  const xlsxBytes = generateHabitLogsXLSX([habit], '2026-12-10');
  const files = unzipSync(xlsxBytes);
  assert.ok(files['[Content_Types].xml']);
  assert.ok(files['xl/workbook.xml']);
  assert.ok(files['xl/styles.xml']);
  assert.ok(files['xl/worksheets/sheet1.xml']);

  const workbookXml = strFromU8(files['xl/workbook.xml']);
  const stylesXml = strFromU8(files['xl/styles.xml']);
  const sheetXml = strFromU8(files['xl/worksheets/sheet1.xml']);
  assert.match(workbookXml, /name="HabitLog"/);
  assert.match(stylesXml, /wrapText="1"/);
  assert.match(sheetXml, /customWidth="1"/);
  assert.match(sheetXml, /customHeight="1"/);
  assert.match(sheetXml, /ySplit="1"/);
  assert.match(sheetXml, /Membaca Buku/);
  assert.match(sheetXml, /🌿 Tunas \(1\) · ◑ 50%/);
});

test('specific weekend frequencies schedule Sabtu, Minggu, or both and compute streaks accurately', () => {
  // 2026-12-12 is Saturday, 2026-12-13 is Sunday, 2026-12-11 is Friday
  assert.equal(isHabitScheduledOnDate('Sabtu', '2026-12-12'), true);
  assert.equal(isHabitScheduledOnDate('Sabtu', '2026-12-13'), false);
  assert.equal(isHabitScheduledOnDate('Minggu', '2026-12-13'), true);
  assert.equal(isHabitScheduledOnDate('Minggu', '2026-12-12'), false);
  assert.equal(isHabitScheduledOnDate('Akhir Pekan', '2026-12-12'), true);
  assert.equal(isHabitScheduledOnDate('Akhir Pekan', '2026-12-13'), true);
  assert.equal(isHabitScheduledOnDate('Akhir Pekan', '2026-12-11'), false);

  assert.equal(formatHabitFrequencyLabel('Sabtu'), 'Akhir Pekan (Sabtu Saja)');
  assert.equal(formatHabitFrequencyLabel('Minggu'), 'Akhir Pekan (Minggu Saja)');
  assert.equal(formatHabitFrequencyLabel('Akhir Pekan'), 'Akhir Pekan (Sabtu–Minggu)');

  // Two consecutive Saturdays done -> streak 2 & consistency 100% on Sunday ref
  const satStats = calculateHabitStats(['2026-12-05', '2026-12-12'], new Date('2026-12-13T10:00:00'), 'Sabtu');
  assert.equal(satStats.currentStreak, 2);
  assert.equal(satStats.bestStreak, 2);
  assert.equal(satStats.consistency7d, 100);

  // Sunday-only checked on previous Sunday; today is Saturday -> streak stays 1
  const sunStats = calculateHabitStats(['2026-12-06'], new Date('2026-12-12T10:00:00'), 'Minggu');
  assert.equal(sunStats.currentStreak, 1);
  assert.equal(sunStats.consistency7d, 100);
});

test('getHabitTreeStage and getHabitCircleProgress map streaks and completion status accurately', () => {
  assert.equal(getHabitTreeStage(0), '🌱 Bibit (0)');
  assert.equal(getHabitTreeStage(1), '🌿 Tunas (1)');
  assert.equal(getHabitTreeStage(2), '🌿 Tunas (2)');
  assert.equal(getHabitTreeStage(3), '🪴 Tanaman (3)');
  assert.equal(getHabitTreeStage(5), '🪴 Tanaman (5)');
  assert.equal(getHabitTreeStage(6), '🌲 Pohon Muda (6)');
  assert.equal(getHabitTreeStage(9), '🌲 Pohon Muda (9)');
  assert.equal(getHabitTreeStage(10), '🌳 Pohon Rindang (10)');

  assert.deepEqual(getHabitCircleProgress(false, 0), { label: '○ 0%', percent: 0 });
  assert.deepEqual(getHabitCircleProgress(false, 2), { label: '◔ 25%', percent: 25 });
  assert.deepEqual(getHabitCircleProgress(true, 1), { label: '◑ 50%', percent: 50 });
  assert.deepEqual(getHabitCircleProgress(true, 4), { label: '◕ 75%', percent: 75 });
  assert.deepEqual(getHabitCircleProgress(true, 7), { label: '● 100%', percent: 100 });
});

test('calculateDailyHabitLoadingProgress tracks live completion across scheduled habits for the given date', () => {
  const id1 = generateHabitId(1700000000000);
  const id2 = generateHabitId(1700000000000);
  assert.match(id1, /^hab_1700000000000_[a-z0-9]+$/);
  assert.notEqual(id1, id2);

  // 2026-12-12 is Saturday
  const habits: HabitItem[] = [
    {
      id: id1,
      habitId: id1,
      name: 'Olahraga Sabtu',
      category: 'Olahraga',
      icon: 'dumbbell',
      color: 'emerald',
      frequency: 'Sabtu',
      dayTimes: { 6: '15:20' },
      reminderTime: 'Siang',
      targetType: 'duration',
      targetMinutes: 45,
      linkedToPomodoro: false,
      completedDates: [],
    },
    {
      id: id2,
      habitId: id2,
      name: 'Baca Buku Harian',
      category: 'Belajar',
      icon: 'book',
      color: 'amber',
      frequency: 'Harian',
      reminderTime: 'Pagi',
      targetType: 'checkbox',
      linkedToPomodoro: false,
      completedDates: ['2026-12-12'],
    },
    {
      id: 'h-weekday',
      name: 'Review Sekolah',
      category: 'Akademik',
      icon: 'pen',
      color: 'sky',
      frequency: 'Hari Kerja',
      reminderTime: 'Malam',
      targetType: 'checkbox',
      linkedToPomodoro: false,
      completedDates: [],
    },
  ];

  // 2 scheduled on Saturday (h1, h2); 1 done -> 50%
  const halfProgress = calculateDailyHabitLoadingProgress(habits, '2026-12-12');
  assert.equal(halfProgress.scheduledCount, 2);
  assert.equal(halfProgress.completedScheduledCount, 1);
  assert.equal(halfProgress.percent, 50);

  // Check h1 -> 2/2 scheduled done -> 100%
  const updated = habits.map((h) =>
    h.id === id1 ? { ...h, completedDates: ['2026-12-12'] } : h
  );
  const fullProgress = calculateDailyHabitLoadingProgress(updated, '2026-12-12');
  assert.equal(fullProgress.completedScheduledCount, 2);
  assert.equal(fullProgress.percent, 100);
  assert.match(fullProgress.statusLabel, /100%/);
});

test('sanitizeNumericInput clears leading zeros when typing new digits and keeps empty state clean', () => {
  assert.equal(sanitizeNumericInput(''), '');
  assert.equal(sanitizeNumericInput('0'), '0');
  assert.equal(sanitizeNumericInput('04'), '4');
  assert.equal(sanitizeNumericInput('045'), '45');
  assert.equal(sanitizeNumericInput('40'), '40');
  assert.equal(sanitizeNumericInput('abc30'), '30');
});

test('custom habit day selection and per-day times format and compute streaks accurately', () => {
  assert.equal(inferFrequencyFromDays([1, 2, 3, 4, 5]), 'Hari Kerja');
  assert.equal(inferFrequencyFromDays([6, 0]), 'Akhir Pekan');
  assert.equal(inferFrequencyFromDays([1, 3]), 'Kustom');
  assert.deepEqual(getScheduledDaysForHabit('Kustom', [3, 1]), [1, 3]);

  assert.equal(formatHabitTimeDot('19:20'), '19.20');
  assert.equal(formatHabitTimeDot('7:05'), '07.05');
  assert.equal(
    formatHabitDayTimesSummary('Kustom', [1, 3], { 1: '19:20', 3: '20:00' }),
    'Sen 19.20, Rab 20.00'
  );
  assert.equal(
    formatHabitDayTimesSummary('Hari Kerja', undefined, {
      1: '19:20',
      2: '19:20',
      3: '19:20',
      4: '19:20',
      5: '19:20',
    }),
    'Sen–Jum jam 19.20'
  );
  assert.equal(formatHabitFrequencyLabel('Kustom', [1, 3]), 'Sen, Rab');

  // 2026-12-07 Mon, 2026-12-09 Wed, 2026-12-10 Thu
  assert.equal(isHabitScheduledOnDate('Kustom', '2026-12-07', [1, 3]), true);
  assert.equal(isHabitScheduledOnDate('Kustom', '2026-12-08', [1, 3]), false);
  const customStats = calculateHabitStats(
    ['2026-12-07', '2026-12-09'],
    new Date('2026-12-10T10:00:00'),
    'Kustom',
    [1, 3]
  );
  assert.equal(customStats.currentStreak, 2);
  assert.equal(customStats.consistency7d, 100);

  const habit: HabitItem = {
    id: 'h-custom-time',
    name: 'Latihan Olimpiade',
    category: 'Matematika',
    icon: 'brain',
    color: 'sky',
    frequency: 'Kustom',
    scheduledDays: [1, 3],
    dayTimes: { 1: '19:20', 3: '20:00' },
    reminderTime: 'Malam',
    targetType: 'checkbox',
    linkedToPomodoro: false,
    completedDates: [],
  };
  const rows = buildHabitLogRows([habit], '2026-12-09');
  assert.equal(rows[0].jadwal, 'Terjadwal · 20.00');
  assert.equal(rows[0].terjadwal, true);
  assert.match(rows[0].catatan, /Sen 19\.20, Rab 20\.00/);
});

test('getGeminiCandidateModels prioritizes gemini-4-hydrogen then 3.6-flash then 3.5-flash-lite', () => {
  assert.deepEqual(getGeminiCandidateModels(), [
    'gemini-4-hydrogen',
    'gemini-3.6-flash',
    'gemini-3.5-flash-lite',
  ]);
  assert.deepEqual(getGeminiCandidateModels('gemini-4-hydrogen'), [
    'gemini-4-hydrogen',
    'gemini-3.6-flash',
    'gemini-3.5-flash-lite',
  ]);
  assert.deepEqual(getGeminiCandidateModels('gemini-3.6-flash'), [
    'gemini-3.6-flash',
    'gemini-4-hydrogen',
    'gemini-3.5-flash-lite',
  ]);
});

test('isTaskUpcoming includes active tasks due later today as well as future dates', () => {
  const now = new Date('2026-12-14T10:23:00');
  const base: TaskItem = {
    id: 't-up',
    title: 'Tugas Uji',
    category: 'Matematika',
    priority: 'Medium',
    durationMinutes: 30,
    dueDateTime: '2026-12-14T19:00',
    completed: false,
    createdAt: '2026-12-14T10:20:00',
  };

  assert.equal(isTaskUpcoming(base, now), true);
  assert.equal(isTaskUpcoming({ ...base, dueDateTime: '2026-12-14T09:00' }, now), false);
  assert.equal(isTaskUpcoming({ ...base, dueDateTime: '2026-12-15T08:00' }, now), true);
  assert.equal(isTaskUpcoming({ ...base, completed: true }, now), false);
});

test('multi-count worship habit tracks slots incrementally, syncs completedDates, and exports 5-slot ICS in one batch', () => {
  const dateKey = '2026-12-15';
  let sholat: HabitItem = {
    id: 'hab_sholat',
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
  };

  sholat = toggleHabitSlotCompletion(sholat, dateKey, 'subuh');
  sholat = toggleHabitSlotCompletion(sholat, dateKey, 'dzuhur');
  sholat = toggleHabitSlotCompletion(sholat, dateKey, 'ashar');

  const partial = getHabitDailyProgress(sholat, dateKey);
  assert.equal(partial.count, 3);
  assert.equal(partial.target, 5);
  assert.equal(partial.isDone, false);
  assert.equal(sholat.completedDates.includes(dateKey), false);

  const partialLoading = calculateDailyHabitLoadingProgress([sholat], dateKey);
  assert.equal(partialLoading.percent, 60);

  const rowsPartial = buildHabitLogRows([sholat], dateKey);
  assert.equal(rowsPartial[0].status, '3/5');
  assert.equal(rowsPartial[0].durasi_target, '3/5 kali');

  // Step +2 to finish all 5 prayers
  sholat = stepHabitDailyCount(sholat, dateKey, 1);
  sholat = stepHabitDailyCount(sholat, dateKey, 1);

  const doneProg = getHabitDailyProgress(sholat, dateKey);
  assert.equal(doneProg.count, 5);
  assert.equal(doneProg.isDone, true);
  assert.equal(sholat.completedDates.includes(dateKey), true);

  // Unchecking one reverts completedDates cleanly
  sholat = toggleHabitSlotCompletion(sholat, dateKey, 'isya');
  assert.equal(getHabitDailyProgress(sholat, dateKey).count, 4);
  assert.equal(sholat.completedDates.includes(dateKey), false);

  // One-click ICS sync produces all 5 VEVENTs with VALARM TRIGGER:PT0S & RRULE:FREQ=DAILY
  const ref = new Date('2026-12-15T04:00:00');
  const events = getHabitCalendarEvents(sholat, ref);
  assert.equal(events.length, 5);
  assert.equal(events[0].summary, 'Sholat 5 Waktu: Subuh');
  assert.equal(events[4].summary, 'Sholat 5 Waktu: Isya');
  assert.match(events[0].googleCalendarUrl, /recur=RRULE%3AFREQ%3DDAILY/);

  const ics = generateHabitICSContent([sholat], ref);
  const veventMatches = ics.match(/BEGIN:VEVENT/g) || [];
  const valarmMatches = ics.match(/BEGIN:VALARM/g) || [];
  assert.equal(veventMatches.length, 5);
  assert.equal(valarmMatches.length, 5);
  assert.match(ics, /SUMMARY:Sholat 5 Waktu: Subuh/);
  assert.match(ics, /SUMMARY:Sholat 5 Waktu: Dzuhur/);
  assert.match(ics, /SUMMARY:Sholat 5 Waktu: Ashar/);
  assert.match(ics, /SUMMARY:Sholat 5 Waktu: Maghrib/);
  assert.match(ics, /SUMMARY:Sholat 5 Waktu: Isya/);
  assert.match(ics, /RRULE:FREQ=DAILY/);
  assert.match(ics, /TRIGGER:PT0S/);
});

test('buildLiveLocalTimeContext and reconcileQuickAddDueDateTime prevent UTC/LLM date drift on Indonesian relative dates', () => {
  const earlyMorningLocal = new Date(2026, 11, 17, 6, 7, 0); // Kamis, 17 Des 2026 06:07 local
  const live = buildLiveLocalTimeContext(earlyMorningLocal);
  assert.equal(live.localDateKey, '2026-12-17');
  assert.equal(live.tomorrowDateKey, '2026-12-18');
  assert.equal(live.dayNameFull, 'Kamis');
  assert.match(live.summary, /Kamis, 17 Desember 2026, pukul 06:07/);

  const localParsed = parseQuickAddLocally('mandi jam 7.00 pagi hari ini', earlyMorningLocal);
  assert.equal(localParsed.dueDateTime, '2026-12-17T07:00');
  assert.equal(localParsed.title.toLowerCase(), 'mandi');
  assert.equal(localParsed.durationMinutes, 15);

  const untimedChore = parseQuickAddLocally('Merapikan kamar tidur', earlyMorningLocal);
  assert.equal(untimedChore.durationMinutes, 20);

  const untimedMath = parseQuickAddLocally('Latihan soal Matematika', earlyMorningLocal);
  assert.equal(untimedMath.durationMinutes, 45);

  const hourTask = parseQuickAddLocally('belajar 1 jam besok jam 8 malam', earlyMorningLocal);
  assert.equal(hourTask.durationMinutes, 60);
  assert.equal(hourTask.dueDateTime, '2026-12-18T20:00');

  // Even if Groq AI mistakenly outputs yesterday's UTC date 2026-12-16, reconcile enforces 2026-12-17
  const reconciled = reconcileQuickAddDueDateTime(
    'mandi jam 7.00 pagi hari ini',
    '2026-12-16T07:00',
    localParsed.dueDateTime,
    earlyMorningLocal
  );
  assert.equal(reconciled, '2026-12-17T07:00');
});




