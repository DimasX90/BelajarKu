import type {
  HabitGoalItem,
  HabitItem,
  HabitRiskLogEntry,
  NoteItem,
  ProfileId,
  TaskFocusBlock,
  TaskItem,
  TemporaryRiskEvent,
} from '../types/planner';
import { calculateGoalProgress, formatGoalDateIndo } from './goalsLogic';
import {
  calculateFoggBehaviorScore,
  calculateHabitAutomaticity,
  getActionPriorityLabelID,
  getRpnCategory,
} from './habitRiskLogic';
import {
  calculateHabitStats,
  getHabitDailyProgress,
  getLocalDateKey,
  isTaskOverdue,
} from './plannerLogic';

export interface BelajarKuAIContextInput {
  profile: ProfileId;
  tasks: TaskItem[];
  focusBlocks: TaskFocusBlock[];
  habits: HabitItem[];
  goals: HabitGoalItem[];
  riskLogs: HabitRiskLogEntry[];
  tempRiskEvents?: TemporaryRiskEvent[];
  notes: NoteItem[];
  pomodoro?: {
    completedSessions: number;
    isRunning: boolean;
    phase: 'focus' | 'break';
    secondsLeft: number;
    targetLabel?: string;
  };
  todayKey?: string;
  now?: Date;
}

export const BELAJARKU_FEATURES_GUIDE = `Peta fitur & istilah resmi aplikasi **BelajarKu** (kamu berada di dalam aplikasi ini dan wajib memahaminya dengan baik):
1. **Tugas & Blok Fokus** (tab Tugas):
   - CRUD tugas belajar (judul, kategori, prioritas High/Medium/Low, durasi menit, tenggat, pengingat, catatan, status selesai).
   - Filter: Hari Ini, Mendatang, Semua.
   - Penjadwalan Cerdas: mengurutkan prioritas tugas & merekomendasikan paket Pomodoro.
   - Blok Fokus Terjadwal: sesi terblokir untuk beberapa tugas sekaligus.
2. **Kebiasaan, Tujuan & Risiko** (tab Kebiasaan — 3 subtab):
   - **Subtab Kebiasaan**: jadwal fleksibel (Harian/Hari Kerja/Akhir Pekan/Sabtu/Minggu/Kustom), jam per hari, target (centang/durasi/hitungan slot), streak saat ini & terbaik, konsistensi 7 hari, pohon progres.
   - **Subtab Tujuan**: target jangka minggu/bulan, milestone, tautan ke kebiasaan terkait, progres otomatis (% check-in kebiasaan + milestone) atau manual, status (Tercapai / Sesuai Jalur / Perlu Dorongan / Lewat Target / Mendatang).
   - **Subtab Risiko**:
     - Analisa Cepat dari Suara AI (bisa rekam langsung atau unggah beberapa audio sekaligus).
     - Penilaian FMEA langsung skala 1–10: **S** (Keparahan/Dampak), **O** (Kemungkinan Terjadi), **D** (Kesulitan Deteksi), rumus **RPN = S × O × D** (Rendah < 100, Sedang 100–199, Tinggi >= 200), dan **AP** (Action Priority: H = Tinggi, M = Sedang, L = Rendah).
     - Kerentanan Sementara (kejadian khusus dengan kenaikan % dan durasi menit dalam jendela 1/12/24 jam).
     - Simulasi "Turunkan Risiko" (% pengurangan untuk O dan D; S tetap).
     - **Rumus Kebiasaan & Psikologi Perilaku** (edukatif non-klinis): mode **Cegah Risiko** vs **Bangun Kebiasaan**, **Model Perilaku Fogg** \`B = round((M × A × P) / 10)\` (Lemah < 25, Sedang 25–54, Kuat >= 55) untuk Motivasi (M), Kemudahan (A), Pemicu (P), serta **Kurva Otomatisasi Lally** \`A(t) = (1 - e^(-t/22)) × 100%\`.
     - **Riwayat Snapshot** evaluasi risiko (bisa diedit ulang penuh termasuk M, A, P, t, Cegah/Bangun, serta ekspor CSV) dan **Menu Rumus & Skala** (popup 3 tab: Risiko, Kebiasaan, Panduan %).
3. **Catatan** (tab Catatan): catatan Markdown + rumus LaTeX, 4 template (Bab, Pelajaran, Referensi, Kosong), tag, lampiran media, sinkronisasi Google Docs opsional.
4. **Fokus / Pomodoro** (tab Fokus): timer adaptif/manual yang terhubung ke Tugas, Kebiasaan, atau Fokus Bebas, alarm latar belakang & opsi jaga layar menyala.
5. **Asisten** (tab Asisten): chat AI multi-sesi, rekam/kirim suara langsung, lampiran gambar/PDF/audio/teks/kode, dan kemampuan membaca data progres tersimpan pengguna (bila toggle "Baca data BelajarKu" aktif).
6. **Setelan** (tab Setelan): 2 profil lokal terpisah (**Pelajar** & **Tamu**), kunci PIN, tema terang/gelap, model AI, ekspor/impor cadangan.`;

function formatShortDate(isoOrDateKey?: string): string {
  if (!isoOrDateKey) return '-';
  const datePart = isoOrDateKey.slice(0, 10);
  const [y, m, d] = datePart.split('-').map(Number);
  if (!y || !m || !d) return datePart;
  return `${String(d).padStart(2, '0')}/${String(m).padStart(2, '0')}/${y}`;
}

function formatPriorityID(priority: TaskItem['priority']): string {
  if (priority === 'High') return 'Tinggi';
  if (priority === 'Low') return 'Rendah';
  return 'Sedang';
}

function cleanSnippet(text?: string, maxLen = 90): string {
  const clean = (text || '').replace(/\s+/g, ' ').trim();
  if (!clean) return '';
  return clean.length > maxLen ? `${clean.slice(0, maxLen - 1)}…` : clean;
}

export function buildBelajarKuProgressSummary(input: BelajarKuAIContextInput): string {
  const now = input.now ?? new Date();
  const todayKey = input.todayKey || getLocalDateKey(now);
  const profileLabel = input.profile === 'tamu' ? 'Tamu' : 'Pelajar';

  const lines: string[] = [];
  lines.push(`=== DATA TERSIMPAN PENGGUNA (Profil aktif: ${profileLabel}, Tanggal: ${todayKey}) ===`);

  const tasks = Array.isArray(input.tasks) ? input.tasks : [];
  const activeTasks = tasks.filter((t) => !t.completed);
  const completedTasks = tasks.filter((t) => t.completed);
  const overdueTasks = activeTasks.filter((t) => isTaskOverdue(t, now));
  const todayTasks = activeTasks.filter((t) => (t.dueDateTime || '').slice(0, 10) === todayKey);

  lines.push(
    `\n[Tugas] Total: ${tasks.length} | Aktif: ${activeTasks.length} | Selesai: ${completedTasks.length} | Jatuh tempo hari ini: ${todayTasks.length} | Terlambat: ${overdueTasks.length}`
  );
  if (activeTasks.length > 0) {
    const sortedActive = [...activeTasks].sort((a, b) => {
      const pWeight = { High: 0, Medium: 1, Low: 2 };
      if (pWeight[a.priority] !== pWeight[b.priority]) {
        return pWeight[a.priority] - pWeight[b.priority];
      }
      return (a.dueDateTime || '').localeCompare(b.dueDateTime || '');
    });
    for (const task of sortedActive.slice(0, 8)) {
      const dueStr = task.dueDateTime ? task.dueDateTime.replace('T', ' ') : 'tanpa tenggat';
      const lateTag = isTaskOverdue(task, now) ? ' [TERLAMBAT]' : '';
      lines.push(
        `- ${task.title} (${task.category}, prioritas ${formatPriorityID(task.priority)}, ${task.durationMinutes} mnt, tenggat ${dueStr})${lateTag}`
      );
    }
    if (sortedActive.length > 8) {
      lines.push(`- ...dan ${sortedActive.length - 8} tugas aktif lainnya.`);
    }
  } else {
    lines.push('- Belum ada tugas aktif.');
  }

  const focusBlocks = Array.isArray(input.focusBlocks) ? input.focusBlocks : [];
  const todayBlocks = focusBlocks.filter((b) => b.date === todayKey);
  const completedBlocks = focusBlocks.filter((b) => b.completed).length;
  lines.push(
    `\n[Blok Fokus] Total: ${focusBlocks.length} | Selesai: ${completedBlocks} | Hari ini: ${todayBlocks.length}`
  );
  for (const block of todayBlocks.slice(0, 4)) {
    lines.push(
      `- ${block.title} (${block.startTime}–${block.endTime}, ${block.completed ? 'Selesai' : 'Aktif'}, ${block.linkedTaskIds.length} tugas terkait)`
    );
  }

  const habits = Array.isArray(input.habits) ? input.habits : [];
  let doneTodayCount = 0;
  for (const h of habits) {
    if (getHabitDailyProgress(h, todayKey).isDone) doneTodayCount++;
  }
  lines.push(`\n[Kebiasaan] Total: ${habits.length} | Selesai hari ini: ${doneTodayCount}/${habits.length}`);
  if (habits.length > 0) {
    for (const habit of habits.slice(0, 10)) {
      const safeCompletedDates = Array.isArray(habit.completedDates) ? habit.completedDates : [];
      const refDate = input.todayKey ? new Date(`${todayKey}T12:00:00`) : now;
      const stats = calculateHabitStats(
        safeCompletedDates,
        refDate,
        habit.frequency,
        habit.scheduledDays
      );
      const doneToday = getHabitDailyProgress(habit, todayKey).isDone;
      const totalDays = safeCompletedDates.length;
      const auto = calculateHabitAutomaticity(Math.max(stats.currentStreak, totalDays));
      lines.push(
        `- ${habit.name} (${habit.frequency}, ${doneToday ? 'selesai hari ini' : 'belum hari ini'}, streak ${stats.currentStreak} hr [terbaik ${stats.bestStreak} hr], konsistensi 7hr ${stats.consistency7d}%, otomatisasi ≈${auto.percent.toFixed(1)}% [${auto.stageLabel}])`
      );
    }
    if (habits.length > 10) {
      lines.push(`- ...dan ${habits.length - 10} kebiasaan lainnya.`);
    }
  } else {
    lines.push('- Belum ada kebiasaan tersimpan.');
  }

  const goals = Array.isArray(input.goals) ? input.goals : [];
  lines.push(`\n[Tujuan] Total: ${goals.length}`);
  if (goals.length > 0) {
    for (const goal of goals.slice(0, 8)) {
      const progress = calculateGoalProgress(goal, habits, todayKey);
      const linkedNames = progress.linkedHabits.map((h) => h.name).join(', ');
      const notesSnippet =
        goal.notes && goal.notes.length > 0
          ? `, catatan: ${goal.notes.slice(0, 2).map((n) => `"${n.text.slice(0, 80)}"`).join('; ')}${goal.notes.length > 2 ? ` (+${goal.notes.length - 2} lagi)` : ''}`
          : '';
      lines.push(
        `- ${goal.title}: ${progress.percent}% (${progress.statusLabel}), check-in ${progress.completedCheckIns}/${progress.targetCheckIns}, milestone ${progress.milestonesDone}/${progress.milestonesTotal}, target ${formatGoalDateIndo(goal.targetDate)} (${progress.daysRemaining} hr lagi)${linkedNames ? `, kebiasaan: ${linkedNames}` : ''}${notesSnippet}`
      );
    }
    if (goals.length > 8) {
      lines.push(`- ...dan ${goals.length - 8} tujuan lainnya.`);
    }
  } else {
    lines.push('- Belum ada tujuan tersimpan.');
  }

  const riskLogs = Array.isArray(input.riskLogs) ? input.riskLogs : [];
  const sortedLogs = [...riskLogs].sort((a, b) => (b.date || '').localeCompare(a.date || ''));
  const todayTempEvents = (Array.isArray(input.tempRiskEvents) ? input.tempRiskEvents : []).filter(
    (e) => e.dateKey === todayKey
  );

  lines.push(
    `\n[Evaluasi & Riwayat Risiko] Total snapshot tersimpan: ${sortedLogs.length} | Kejadian sementara hari ini: ${todayTempEvents.length}`
  );
  if (sortedLogs.length > 0) {
    const bySource = new Map<string, HabitRiskLogEntry[]>();
    for (const entry of sortedLogs) {
      const key = entry.goalId ? `goal:${entry.goalId}` : `habit:${entry.habitId || entry.habitName}`;
      const list = bySource.get(key) || [];
      list.push(entry);
      bySource.set(key, list);
    }

    lines.push('- Ringkasan tren per sumber (terbaru vs sebelumnya):');
    let sourceShown = 0;
    for (const entries of bySource.values()) {
      if (sourceShown >= 6) break;
      const latest = entries[0];
      const prev = entries[1];
      const latestRpn =
        typeof latest.rpn === 'number'
          ? latest.rpn
          : typeof latest.fmeaS === 'number' &&
              typeof latest.fmeaO === 'number' &&
              typeof latest.fmeaD === 'number'
            ? latest.fmeaS * latest.fmeaO * latest.fmeaD
            : null;
      const prevRpn =
        prev && typeof prev.rpn === 'number'
          ? prev.rpn
          : prev &&
              typeof prev.fmeaS === 'number' &&
              typeof prev.fmeaO === 'number' &&
              typeof prev.fmeaD === 'number'
            ? prev.fmeaS * prev.fmeaO * prev.fmeaD
            : null;
      const trendText =
        latestRpn !== null && prevRpn !== null
          ? latestRpn < prevRpn
            ? ` (membaik ↓${prevRpn - latestRpn} dari ${prevRpn})`
            : latestRpn > prevRpn
              ? ` (naik ↑${latestRpn - prevRpn} dari ${prevRpn})`
              : ` (stabil sama seperti ${prevRpn})`
          : '';
      const targetName = latest.goalTitle
        ? `Tujuan "${latest.goalTitle}"`
        : `Kebiasaan "${latest.habitName}"`;
      const fmeaText =
        latestRpn !== null
          ? `S=${latest.fmeaS ?? '-'}, O=${latest.fmeaO ?? '-'}, D=${latest.fmeaD ?? '-'}, RPN=${latestRpn} (${getRpnCategory(latestRpn)})${latest.actionPriority ? `, AP=${getActionPriorityLabelID(latest.actionPriority)}` : ''}`
          : `Skor risiko=${latest.riskScore.toFixed(1)} (${latest.category})`;

      let habitBehaviorText = '';
      if (
        typeof latest.foggM === 'number' &&
        typeof latest.foggA === 'number' &&
        typeof latest.foggP === 'number'
      ) {
        const fogg = calculateFoggBehaviorScore({
          motivation: latest.foggM,
          ability: latest.foggA,
          prompt: latest.foggP,
        });
        const lens = latest.behaviorLens === 'build' ? 'Bangun Kebiasaan' : 'Cegah Risiko';
        const days = typeof latest.habitDays === 'number' ? latest.habitDays : 0;
        const auto = calculateHabitAutomaticity(days);
        habitBehaviorText = ` | Mode=${lens}, M=${latest.foggM}, A=${latest.foggA}, P=${latest.foggP}, B=${latest.foggScore ?? fogg.score} (${fogg.level}, terlemah: ${fogg.bottleneckLabel}), t=${days} hr, A(t)=${(latest.automaticityPct ?? auto.percent).toFixed(1)}% (${auto.stageLabel})`;
      }

      const notesParts: string[] = [];
      if (latest.label) notesParts.push(`label: ${cleanSnippet(latest.label, 50)}`);
      if (latest.failureReason) notesParts.push(`pemicu: ${cleanSnippet(latest.failureReason, 80)}`);
      if (latest.successReason) notesParts.push(`pendukung: ${cleanSnippet(latest.successReason, 80)}`);

      lines.push(
        `  • ${targetName} [${formatShortDate(latest.date)} · ${entries.length} snapshot]: ${fmeaText}${trendText}${habitBehaviorText}${notesParts.length > 0 ? ` | ${notesParts.join('; ')}` : ''}`
      );
      sourceShown++;
    }
    if (sortedLogs.length > 1) {
      lines.push('- 5 snapshot terbaru:');
      for (const entry of sortedLogs.slice(0, 5)) {
        const name = entry.goalTitle || entry.habitName;
        const rpnVal = typeof entry.rpn === 'number' ? `RPN ${entry.rpn}` : `skor ${entry.riskScore.toFixed(1)}`;
        lines.push(
          `  • ${formatShortDate(entry.date)} · ${name}${entry.label ? ` (${cleanSnippet(entry.label, 35)})` : ''}: ${rpnVal}, ${entry.category}${entry.actionPriority ? `, AP ${entry.actionPriority}` : ''}${typeof entry.foggScore === 'number' ? `, Fogg B=${entry.foggScore}` : ''}`
        );
      }
    }
  } else {
    lines.push('- Belum ada snapshot evaluasi risiko tersimpan.');
  }

  if (todayTempEvents.length > 0) {
    lines.push('- Kejadian kerentanan sementara hari ini:');
    for (const ev of todayTempEvents.slice(0, 5)) {
      lines.push(
        `  • ${ev.label} (+${ev.increasePct}% selama ${ev.durationMinutes} mnt${ev.sourceName ? `, sumber: ${ev.sourceName}` : ''})`
      );
    }
  }

  const notes = Array.isArray(input.notes) ? input.notes : [];
  lines.push(`\n[Catatan] Total: ${notes.length}`);
  if (notes.length > 0) {
    const recentNotes = [...notes]
      .sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''))
      .slice(0, 5);
    for (const note of recentNotes) {
      const tags = note.tags && note.tags.length > 0 ? ` #${note.tags.slice(0, 3).join(' #')}` : '';
      lines.push(`- ${note.title} (${note.category}${tags}, update ${formatShortDate(note.updatedAt)})`);
    }
  } else {
    lines.push('- Belum ada catatan tersimpan.');
  }

  if (input.pomodoro) {
    const mm = String(Math.floor(Math.max(0, input.pomodoro.secondsLeft) / 60)).padStart(2, '0');
    const ss = String(Math.max(0, input.pomodoro.secondsLeft) % 60).padStart(2, '0');
    const status = input.pomodoro.isRunning
      ? `sedang berjalan (${input.pomodoro.phase === 'focus' ? 'Fokus' : 'Istirahat'}, sisa ${mm}:${ss}${input.pomodoro.targetLabel ? `, target: ${input.pomodoro.targetLabel}` : ''})`
      : 'sedang berhenti';
    lines.push(
      `\n[Fokus / Pomodoro] Sesi selesai hari ini: ${input.pomodoro.completedSessions} | Status timer: ${status}`
    );
  }

  return lines.join('\n').slice(0, 7500);
}

export function buildStudyAssistantSystemInstruction(
  includeAppData: boolean,
  progressSummary?: string
): string {
  const core = `Anda adalah **Asisten Belajar AI** di dalam aplikasi **BelajarKu** — ramah, santai, jujur, dan membantu dalam Bahasa Indonesia.
- Jika pengguna hanya menyapa atau bertanya hal ringan, balas singkat dan akrab.
- Jika pengguna meminta penjelasan materi, rangkuman, bantuan tugas, atau melampirkan file (gambar soal, catatan, PDF, rekaman suara/audio, dokumen teks, atau kode), dengarkan/analisa isinya dengan cermat lalu jelaskan runtut dan mudah dipahami pelajar.
- Jika pengguna bertanya tentang fitur, menu, rumus, atau cara kerja aplikasi BelajarKu (seperti menu Tugas, Blok Fokus, Kebiasaan, Tujuan, Risiko, RPN, AP, Rumus Kebiasaan Fogg, Kurva Otomatisasi Lally, psikologi perilaku, Catatan, Fokus/Pomodoro, atau Setelan), JANGAN pernah mengatakan pengguna salah kirim pertanyaan — jawab dengan jelas berdasarkan peta fitur BelajarKu di bawah.
- Untuk catatan psikologi perilaku, selalu bersikap **edukatif dan non-klinis** (bukan diagnosis medis).
- Gunakan format Markdown yang rapi (beri spasi sebelum/sesudah **tebal**) dan tulis rumus/variabel berindeks dalam LaTeX ($...$ atau $$...$$).

${BELAJARKU_FEATURES_GUIDE}`;

  if (includeAppData && progressSummary && progressSummary.trim()) {
    return `${core}

ATURAN ANALISA DATA PENGGUNA:
- Di bawah ini adalah **data tersimpan nyata** milik pengguna dari aplikasi BelajarKu saat ini.
- Gunakan angka dan tren yang benar-benar ada di data tersebut saat pengguna menanyakan perkembangan, prioritas, risiko, tujuan, kebiasaan, atau rekomendasi.
- JANGAN mengarang angka atau riwayat yang tidak ada. Jika suatu menu (misalnya Tujuan atau Riwayat Risiko) masih kosong, sampaikan dengan jujur dan arahkan pengguna singkat ke menu terkait untuk mulai mengisi.
- Saat menganalisa perkembangan Tujuan atau Risiko, bahas tren (membaik/naik/stabil), faktor paling menonjol (mis. S/O/D, RPN, AP, M/A/P/B, otomatisasi Lally A(t)), dan 1–3 langkah praktis yang langsung bisa dilakukan pengguna.

${progressSummary.trim()}`;
  }

  return `${core}

Saat ini opsi **"Baca data BelajarKu"** sedang dimatikan pengguna demi privasi, jadi kamu tidak menerima isi data tersimpan pengguna. Jika pengguna menanyakan progres pribadinya (seperti perkembangan tugas, kebiasaan, tujuan, atau risiko), jelaskan fitur terkait secara umum dan ingatkan dengan ramah untuk mengaktifkan tombol **"Baca data BelajarKu"** di atas kotak ketik agar kamu bisa menganalisa progres aslinya.`;
}

export function buildLocalBelajarKuInsightReply(
  query: string,
  includeAppData: boolean,
  input?: BelajarKuAIContextInput
): string | null {
  const lower = query.toLowerCase();
  const mentionsAppFeature =
    /\b(belajarku|tujuan|risiko|resiko|rpn|fmea|fogg|lally|kebiasaan|streak|tugas|blok fokus|pomodoro|catatan|perkembangan|progres|progress|menu|fitur|snapshot|evaluasi)\b/.test(
      lower
    );
  if (!mentionsAppFeature) return null;

  if (!includeAppData || !input) {
    return 'Saya memahami semua fitur **BelajarKu** (Tugas, Blok Fokus, Kebiasaan, Tujuan, Risiko FMEA/Fogg/Lally, Catatan, dan Fokus Pomodoro). Untuk menganalisa perkembangan data tersimpanmu secara langsung, aktifkan tombol **Baca data BelajarKu** di atas kotak pesan — serta pastikan koneksi Gemini AI aktif di **Setelan**.';
  }

  const summary = buildBelajarKuProgressSummary(input);
  return `Berikut ringkasan lokal data **BelajarKu** milikmu saat ini (saat ini berjalan dalam Mode Simulasi/Offline — aktifkan Gemini AI di **Setelan** untuk analisa mendalam & tanya-jawab interaktif):\n\n\`\`\`text\n${summary}\n\`\`\``;
}
