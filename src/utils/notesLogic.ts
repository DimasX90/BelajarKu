import type { NoteItem, NoteSortMode, NoteTemplateId, ProfileId, TaskCategory } from '../types/planner';

export interface NoteTemplate {
  id: NoteTemplateId;
  label: string;
  shortLabel: string;
  description: string;
  defaultTitle: string;
  defaultCategory: TaskCategory;
  content: string;
}

export const NOTE_TEMPLATES: NoteTemplate[] = [
  {
    id: 'bab',
    label: 'Bab Buku / Materi',
    shortLabel: 'Bab Buku',
    description: 'Struktur lengkap untuk menyusun bab buku, modul, atau ringkasan materi terarah.',
    defaultTitle: 'Judul Bab Baru',
    defaultCategory: 'Umum',
    content: `## Tujuan Pembelajaran
- Memahami konsep inti pada bab ini
- Mampu menjelaskan hubungan antar poin utama

## Ringkasan Konsep
Tuliskan gambaran besar materi secara singkat dan jelas.

## Pembahasan Utama
1. Poin penting pertama
2. Poin penting kedua
3. Poin penting ketiga

## Contoh & Studi Kasus
Tambahkan contoh nyata, latihan soal, atau ilustrasi pendukung.

## Poin Kunci & Kesimpulan
- Kesimpulan 1
- Kesimpulan 2

## Pertanyaan Refleksi
- Apa hal terpenting yang perlu diingat dari bab ini?`,
  },
  {
    id: 'pelajaran',
    label: 'Catatan Pelajaran',
    shortLabel: 'Pelajaran',
    description: 'Format ringkas ala Cornell untuk mencatat kuliah, kelas, atau video belajar.',
    defaultTitle: 'Topik Pelajaran Hari Ini',
    defaultCategory: 'IPA / Sains',
    content: `## Ide Utama
- Gagasan pokok yang dibahas

## Catatan Detail
Tulis penjelasan lengkap, definisi, atau alur proses di sini.

## Rumus / Istilah Penting
- **Istilah A**: Penjelasan singkat
- **Rumus B**: Keterangan variabel

## Tindak Lanjut
- Hal yang masih perlu ditanyakan atau dilatih`,
  },
  {
    id: 'referensi',
    label: 'Riset & Referensi',
    shortLabel: 'Referensi',
    description: 'Simpan kutipan buku, artikel, sumber riset, dan analisis untuk bahan penulisan.',
    defaultTitle: 'Catatan Referensi Baru',
    defaultCategory: 'Bahasa',
    content: `## Sumber Referensi
- Judul Buku / Artikel:
- Penulis & Tahun:
- Halaman / Tautan:

## Kutipan Penting
> Tuliskan kutipan langsung atau parafrasa utama di sini.

## Analisis & Catatan Pribadi
Bagaimana gagasan ini memperkuat atau melengkapi materi buku yang sedang disusun?

## Kaitan dengan Bab Lain
- Terhubung ke bab/topik:`,
  },
  {
    id: 'kosong',
    label: 'Catatan Bebas',
    shortLabel: 'Kosong',
    description: 'Mulai dari halaman bersih tanpa struktur bawaan.',
    defaultTitle: 'Catatan Baru',
    defaultCategory: 'Umum',
    content: '',
  },
];

export const NOTE_CATEGORIES: TaskCategory[] = [
  'Umum',
  'Matematika',
  'IPA / Sains',
  'Bahasa',
  'Pemrograman',
  'Sejarah',
];

export function normalizeNoteCategory(value: string | undefined): TaskCategory {
  if (value && (NOTE_CATEGORIES as string[]).includes(value)) {
    return value as TaskCategory;
  }
  return 'Umum';
}

export function getNoteTemplate(templateId: NoteTemplateId): NoteTemplate {
  return NOTE_TEMPLATES.find((t) => t.id === templateId) || NOTE_TEMPLATES[0];
}

export function createSeedNotes(profile: ProfileId): NoteItem[] {
  const now = new Date().toISOString();
  if (profile === 'tamu') {
    return [
      {
        id: 'guest-note-1',
        title: 'Ide Bacaan & Catatan Ringkas Keluarga',
        category: 'Umum',
        templateId: 'kosong',
        content: `## Daftar Topik
- Ringkasan buku akhir pekan
- Daftar catatan penting rumah tangga

Gunakan tombol **Sinkron Google Docs** untuk menyusun beberapa catatan sekaligus menjadi satu dokumen rapi.`,
        tags: ['umum', 'referensi'],
        order: 0,
        createdAt: now,
        updatedAt: now,
      },
    ];
  }

  return [
    {
      id: 'student-note-1',
      title: 'Pendahuluan: Cara Belajar Efektif',
      category: 'Umum',
      templateId: 'bab',
      content: `## Tujuan Pembelajaran
- Memahami prinsip belajar aktif (active recall & spaced repetition)
- Menyusun catatan yang mudah dikembangkan menjadi draf buku atau modul

## Ringkasan Konsep
Belajar efektif bukan tentang lamanya membaca ulang, melainkan seberapa sering kita menguji pemahaman dan merangkum kembali materi dengan bahasa sendiri.

## Poin Kunci
- Pecah materi besar menjadi beberapa bab pendek
- Gunakan teknik Pomodoro agar fokus tetap stabil
- Review catatan setiap akhir pekan`,
      tags: ['metode-belajar', 'produktivitas'],
      order: 0,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'student-note-2',
      title: 'Hukum Termodinamika & Proses Gas',
      category: 'IPA / Sains',
      templateId: 'pelajaran',
      content: `## Ide Utama
Energi tidak dapat diciptakan atau dimusnahkan, hanya dapat berubah bentuk dari satu keadaan ke keadaan lain.

## Catatan Detail
- **Isotermal**: suhu konstan ($T$ tetap)
- **Isobarik**: tekanan konstan ($P$ tetap)
- **Adiabatik**: tidak ada pertukaran kalor dengan lingkungan ($Q = 0$)

## Rumus Penting
$$\\Delta U = Q - W$$

Keterangan: $\\Delta U$ adalah perubahan energi dalam, $Q$ adalah kalor, dan $W$ adalah usaha.`,
      tags: ['termodinamika', 'fisika'],
      order: 1,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'student-note-3',
      title: 'Referensi Kutipan & Sumber Penulisan',
      category: 'Bahasa',
      templateId: 'referensi',
      content: `## Sumber Referensi
- Judul: Catatan Kuliah & Rangkuman Mandiri
- Penulis: Koleksi Pribadi

## Catatan Pribadi
Kumpulkan kutipan penting dari buku pegangan agar saat semua catatan digabungkan ke Google Docs, alur materi sudah siap diedit menjadi naskah buku.`,
      tags: ['kutipan', 'sumber'],
      order: 2,
      createdAt: now,
      updatedAt: now,
    },
  ];
}

export function normalizeNoteOrders(notes: NoteItem[]): NoteItem[] {
  return [...notes]
    .sort((a, b) => a.order - b.order || a.createdAt.localeCompare(b.createdAt))
    .map((note, idx) => ({ ...note, order: idx }));
}

export function sortNotes(notes: NoteItem[], sortMode: NoteSortMode): NoteItem[] {
  const copy = [...notes];
  switch (sortMode) {
    case 'updated_desc':
      return copy.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    case 'title_asc':
      return copy.sort((a, b) => a.title.localeCompare(b.title, 'id'));
    case 'category':
      return copy.sort((a, b) => {
        const catCmp = a.category.localeCompare(b.category, 'id');
        if (catCmp !== 0) return catCmp;
        return a.order - b.order;
      });
    case 'manual':
    default:
      return copy.sort((a, b) => a.order - b.order);
  }
}

export function moveNoteByDirection(
  notes: NoteItem[],
  noteId: string,
  direction: 'up' | 'down'
): NoteItem[] {
  const ordered = normalizeNoteOrders(notes);
  const idx = ordered.findIndex((n) => n.id === noteId);
  if (idx === -1) return ordered;
  const targetIdx = direction === 'up' ? idx - 1 : idx + 1;
  if (targetIdx < 0 || targetIdx >= ordered.length) return ordered;
  const [moved] = ordered.splice(idx, 1);
  ordered.splice(targetIdx, 0, moved);
  return ordered.map((n, i) => ({ ...n, order: i }));
}

export function reorderNoteByIds(
  notes: NoteItem[],
  draggedId: string,
  targetId: string
): NoteItem[] {
  if (draggedId === targetId) return notes;
  const ordered = normalizeNoteOrders(notes);
  const fromIdx = ordered.findIndex((n) => n.id === draggedId);
  const toIdx = ordered.findIndex((n) => n.id === targetId);
  if (fromIdx === -1 || toIdx === -1) return ordered;
  const [moved] = ordered.splice(fromIdx, 1);
  ordered.splice(toIdx, 0, moved);
  return ordered.map((n, i) => ({ ...n, order: i }));
}

export function parseGoogleDocId(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;
  const urlMatch = trimmed.match(/\/document\/d\/([a-zA-Z0-9_-]{10,})/);
  if (urlMatch?.[1]) return urlMatch[1];
  if (/^[a-zA-Z0-9_-]{20,}$/.test(trimmed)) return trimmed;
  return null;
}

export function formatIndonesianShortDate(isoString: string): string {
  try {
    const d = new Date(isoString);
    if (Number.isNaN(d.getTime())) return '';
    return new Intl.DateTimeFormat('id-ID', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    }).format(d);
  } catch {
    return '';
  }
}

export function stripMarkdownPreview(content: string, maxLen = 140): string {
  const cleaned = content
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/^>\s*/gm, '')
    .replace(/\*\*(.*?)\*\*/g, '$1')
    .replace(/\*(.*?)\*/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\$\$([\s\S]*?)\$\$/g, '$1')
    .replace(/\$([^$]+)\$/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) return 'Belum ada isi catatan.';
  return cleaned.length > maxLen ? `${cleaned.slice(0, maxLen).trim()}…` : cleaned;
}

export interface BookExportOptions {
  documentTitle: string;
  includeTableOfContents: boolean;
  includeChapterNumbers: boolean;
  includeMetadata: boolean;
  insertPageBreaks: boolean;
  mode: 'new' | 'replace' | 'append';
}

export interface GoogleDocsBatchRequest {
  insertText?: {
    location: { index: number };
    text: string;
  };
  insertPageBreak?: {
    location: { index: number };
  };
  deleteContentRange?: {
    range: { startIndex: number; endIndex: number };
  };
  updateParagraphStyle?: {
    range: { startIndex: number; endIndex: number };
    paragraphStyle: {
      namedStyleType:
        | 'NORMAL_TEXT'
        | 'TITLE'
        | 'SUBTITLE'
        | 'HEADING_1'
        | 'HEADING_2'
        | 'HEADING_3';
    };
    fields: string;
  };
  updateTextStyle?: {
    range: { startIndex: number; endIndex: number };
    textStyle: {
      bold?: boolean;
      italic?: boolean;
    };
    fields: string;
  };
}

interface InlineSpan {
  start: number;
  end: number;
  bold?: boolean;
  italic?: boolean;
}

function parseInlineMarkdown(rawLine: string): { text: string; spans: InlineSpan[] } {
  const spans: InlineSpan[] = [];
  let out = '';
  let i = 0;

  while (i < rawLine.length) {
    // Bold **...**
    if (rawLine.startsWith('**', i)) {
      const closeIdx = rawLine.indexOf('**', i + 2);
      if (closeIdx > i + 2) {
        const inner = rawLine.slice(i + 2, closeIdx);
        const start = out.length;
        out += inner;
        spans.push({ start, end: out.length, bold: true });
        i = closeIdx + 2;
        continue;
      }
    }

    // Italic *...* (avoid matching list marker or double asterisk)
    if (rawLine[i] === '*' && rawLine[i + 1] !== '*' && rawLine[i + 1] !== ' ') {
      const closeIdx = rawLine.indexOf('*', i + 1);
      if (closeIdx > i + 1) {
        const inner = rawLine.slice(i + 1, closeIdx);
        const start = out.length;
        out += inner;
        spans.push({ start, end: out.length, italic: true });
        i = closeIdx + 1;
        continue;
      }
    }

    // Clean inline code `...`
    if (rawLine[i] === '`') {
      const closeIdx = rawLine.indexOf('`', i + 1);
      if (closeIdx > i + 1) {
        out += rawLine.slice(i + 1, closeIdx);
        i = closeIdx + 1;
        continue;
      }
    }

    // Strip wrapping $...$ math delimiters so formulas stay readable in Google Docs
    if (rawLine[i] === '$' && rawLine[i + 1] !== '$') {
      const closeIdx = rawLine.indexOf('$', i + 1);
      if (closeIdx > i + 1 && !rawLine.slice(i + 1, closeIdx).includes('\n')) {
        out += rawLine.slice(i + 1, closeIdx);
        i = closeIdx + 1;
        continue;
      }
    }

    out += rawLine[i];
    i += 1;
  }

  return { text: out, spans };
}

interface BuiltParagraph {
  text: string;
  style:
    | 'NORMAL_TEXT'
    | 'TITLE'
    | 'SUBTITLE'
    | 'HEADING_1'
    | 'HEADING_2'
    | 'HEADING_3';
  spans?: InlineSpan[];
  pageBreakBefore?: boolean;
}

export function buildBookParagraphs(
  notes: NoteItem[],
  options: BookExportOptions
): BuiltParagraph[] {
  const paragraphs: BuiltParagraph[] = [];
  const todayFormatted = formatIndonesianShortDate(new Date().toISOString());

  if (options.mode === 'new' || options.mode === 'replace') {
    const titleText = options.documentTitle.trim() || 'Kumpulan Catatan BelajarKu';
    paragraphs.push({ text: titleText, style: 'TITLE' });
    paragraphs.push({
      text: `Disusun dari BelajarKu • ${notes.length} catatan${todayFormatted ? ` • ${todayFormatted}` : ''}`,
      style: 'SUBTITLE',
    });
    paragraphs.push({ text: '', style: 'NORMAL_TEXT' });
  } else {
    paragraphs.push({ text: '', style: 'NORMAL_TEXT' });
    paragraphs.push({
      text: `Tambahan Sinkronisasi BelajarKu (${todayFormatted || 'Terbaru'})`,
      style: 'SUBTITLE',
      pageBreakBefore: options.insertPageBreaks,
    });
    paragraphs.push({ text: '', style: 'NORMAL_TEXT' });
  }

  if (options.includeTableOfContents && notes.length > 1) {
    paragraphs.push({ text: 'Daftar Isi', style: 'HEADING_1' });
    notes.forEach((note, idx) => {
      const label = options.includeChapterNumbers
        ? `Bab ${idx + 1}. ${note.title}`
        : `${idx + 1}. ${note.title}`;
      const suffix = options.includeMetadata ? ` (${note.category})` : '';
      paragraphs.push({ text: `${label}${suffix}`, style: 'NORMAL_TEXT' });
    });
    paragraphs.push({ text: '', style: 'NORMAL_TEXT' });
  }

  notes.forEach((note, idx) => {
    const shouldBreak = options.insertPageBreaks && (idx > 0 || (options.includeTableOfContents && notes.length > 1));
    const chapterHeading = options.includeChapterNumbers
      ? `Bab ${idx + 1}: ${note.title}`
      : note.title;

    paragraphs.push({
      text: chapterHeading,
      style: 'HEADING_1',
      pageBreakBefore: shouldBreak,
    });

    if (options.includeMetadata) {
      const metaParts = [`Kategori: ${note.category}`];
      const updatedLabel = formatIndonesianShortDate(note.updatedAt);
      if (updatedLabel) metaParts.push(`Diperbarui: ${updatedLabel}`);
      if (note.tags.length > 0) metaParts.push(`Tag: ${note.tags.map((t) => `#${t}`).join(' ')}`);
      const metaText = metaParts.join('  |  ');
      paragraphs.push({
        text: metaText,
        style: 'NORMAL_TEXT',
        spans: [{ start: 0, end: metaText.length, italic: true }],
      });
    }

    const rawLines = (note.content || '').replace(/\r\n/g, '\n').split('\n');
    let insideCodeFence = false;

    for (const rawLine of rawLines) {
      const trimmed = rawLine.trim();

      if (trimmed.startsWith('```')) {
        insideCodeFence = !insideCodeFence;
        continue;
      }

      if (insideCodeFence) {
        paragraphs.push({ text: rawLine, style: 'NORMAL_TEXT' });
        continue;
      }

      if (!trimmed) {
        paragraphs.push({ text: '', style: 'NORMAL_TEXT' });
        continue;
      }

      if (trimmed.startsWith('$$') && trimmed.endsWith('$$') && trimmed.length > 4) {
        const formula = trimmed.slice(2, -2).trim();
        paragraphs.push({
          text: formula,
          style: 'NORMAL_TEXT',
          spans: [{ start: 0, end: formula.length, italic: true }],
        });
        continue;
      }

      const h3Match = trimmed.match(/^###\s+(.*)$/);
      if (h3Match) {
        const parsed = parseInlineMarkdown(h3Match[1]);
        paragraphs.push({ text: parsed.text, style: 'HEADING_3', spans: parsed.spans });
        continue;
      }

      const h2Match = trimmed.match(/^##\s+(.*)$/);
      if (h2Match) {
        const parsed = parseInlineMarkdown(h2Match[1]);
        paragraphs.push({ text: parsed.text, style: 'HEADING_2', spans: parsed.spans });
        continue;
      }

      const h1Match = trimmed.match(/^#\s+(.*)$/);
      if (h1Match) {
        const parsed = parseInlineMarkdown(h1Match[1]);
        paragraphs.push({ text: parsed.text, style: 'HEADING_2', spans: parsed.spans });
        continue;
      }

      const quoteMatch = trimmed.match(/^>\s*(.*)$/);
      if (quoteMatch) {
        const parsed = parseInlineMarkdown(`“${quoteMatch[1]}”`);
        const spans = parsed.spans.length > 0 ? parsed.spans : [{ start: 0, end: parsed.text.length, italic: true }];
        paragraphs.push({ text: parsed.text, style: 'NORMAL_TEXT', spans });
        continue;
      }

      const bulletMatch = trimmed.match(/^[-*]\s+(.*)$/);
      if (bulletMatch) {
        const parsed = parseInlineMarkdown(`• ${bulletMatch[1]}`);
        paragraphs.push({ text: parsed.text, style: 'NORMAL_TEXT', spans: parsed.spans });
        continue;
      }

      const parsed = parseInlineMarkdown(rawLine);
      paragraphs.push({ text: parsed.text, style: 'NORMAL_TEXT', spans: parsed.spans });
    }

    if (idx < notes.length - 1 && !options.insertPageBreaks) {
      paragraphs.push({ text: '', style: 'NORMAL_TEXT' });
    }
  });

  return paragraphs;
}

/**
 * Generates an ordered array of Google Docs batchUpdate requests with exact UTF-16 indices.
 * If existingEndIndex is provided for replace mode, deletes old content safely first.
 */
export function buildGoogleDocsRequests(
  notes: NoteItem[],
  options: BookExportOptions,
  existingEndIndex = 2
): GoogleDocsBatchRequest[] {
  const requests: GoogleDocsBatchRequest[] = [];
  let cursor = 1;

  if (options.mode === 'replace') {
    if (existingEndIndex > 2) {
      requests.push({
        deleteContentRange: {
          range: { startIndex: 1, endIndex: existingEndIndex - 1 },
        },
      });
    }
    cursor = 1;
  } else if (options.mode === 'append') {
    cursor = Math.max(1, existingEndIndex - 1);
  }

  const paragraphs = buildBookParagraphs(notes, options);
  const styleRequests: GoogleDocsBatchRequest[] = [];
  const pageBreakIndices: number[] = [];

  for (const para of paragraphs) {
    const lineText = `${para.text}\n`;
    const startIndex = cursor;
    const endIndex = startIndex + lineText.length;

    if (para.pageBreakBefore && startIndex > 1) {
      pageBreakIndices.push(startIndex);
    }

    requests.push({
      insertText: {
        location: { index: startIndex },
        text: lineText,
      },
    });

    if (para.style !== 'NORMAL_TEXT') {
      styleRequests.push({
        updateParagraphStyle: {
          range: { startIndex, endIndex },
          paragraphStyle: { namedStyleType: para.style },
          fields: 'namedStyleType',
        },
      });
    }

    if (para.spans && para.spans.length > 0) {
      for (const span of para.spans) {
        if (span.end > span.start) {
          const textStyle: { bold?: boolean; italic?: boolean } = {};
          const fields: string[] = [];
          if (span.bold) {
            textStyle.bold = true;
            fields.push('bold');
          }
          if (span.italic) {
            textStyle.italic = true;
            fields.push('italic');
          }
          if (fields.length > 0) {
            styleRequests.push({
              updateTextStyle: {
                range: {
                  startIndex: startIndex + span.start,
                  endIndex: startIndex + span.end,
                },
                textStyle,
                fields: fields.join(','),
              },
            });
          }
        }
      }
    }

    cursor = endIndex;
  }

  // Insert page breaks strictly in descending index order after all styles are applied
  // so earlier insertions/styles never shift indices.
  const pageBreakRequests: GoogleDocsBatchRequest[] = [...pageBreakIndices]
    .sort((a, b) => b - a)
    .map((index) => ({ insertPageBreak: { location: { index } } }));

  return [...requests, ...styleRequests, ...pageBreakRequests];
}
