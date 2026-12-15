import { strToU8, zipSync } from 'fflate';
import type { HabitItem } from '../types/planner';
import { buildHabitLogRows, getLocalDateKey } from './plannerLogic';

function escapeXml(value: string | number): string {
  return String(value)
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function columnLetter(colIndexZeroBased: number): string {
  let n = colIndexZeroBased + 1;
  let letters = '';
  while (n > 0) {
    const rem = (n - 1) % 26;
    letters = String.fromCharCode(65 + rem) + letters;
    n = Math.floor((n - 1) / 26);
  }
  return letters;
}

function visualLength(text: string): number {
  let count = 0;
  for (const ch of text) {
    const cp = ch.codePointAt(0) || 0;
    count += cp > 0x2000 ? 2 : 1;
  }
  return count;
}

const HEADERS = [
  'Tanggal',
  'Nama Kebiasaan',
  'Kategori',
  'Jadwal',
  'Status',
  'Durasi/Target',
  'Streak',
  'Progres',
  'Catatan',
] as const;

const COL_LIMITS: { min: number; max: number; centered?: boolean }[] = [
  { min: 13, max: 15, centered: true }, // Tanggal
  { min: 24, max: 42 }, // Nama Kebiasaan
  { min: 14, max: 24 }, // Kategori
  { min: 20, max: 32 }, // Jadwal
  { min: 12, max: 16, centered: true }, // Status
  { min: 16, max: 24 }, // Durasi/Target
  { min: 9, max: 12, centered: true }, // Streak
  { min: 24, max: 34 }, // Progres
  { min: 34, max: 52 }, // Catatan
];

export function generateHabitLogsXLSX(
  habits: HabitItem[],
  dateKey: string = getLocalDateKey()
): Uint8Array {
  const rows = buildHabitLogRows(habits, dateKey);

  const matrix: (string | number)[][] = [
    [...HEADERS],
    ...rows.map((row) => [
      row.tanggal,
      row.nama_kebiasaan,
      row.kategori,
      row.jadwal,
      row.status,
      row.durasi_target,
      row.streak,
      `${row.progres_pohon} · ${row.bulat_progres}`,
      row.catatan,
    ]),
  ];

  // Auto-fit column widths so text is never clipped in Google Sheets / Excel
  const colWidths = HEADERS.map((_, colIdx) => {
    const limit = COL_LIMITS[colIdx] || { min: 14, max: 36 };
    let maxLen = visualLength(HEADERS[colIdx]);
    for (let r = 1; r < matrix.length; r++) {
      const len = visualLength(String(matrix[r][colIdx] ?? ''));
      if (len > maxLen) maxLen = len;
    }
    return Math.min(limit.max, Math.max(limit.min, maxLen + 4));
  });

  const colsXml = colWidths
    .map(
      (width, idx) =>
        `<col min="${idx + 1}" max="${idx + 1}" width="${width.toFixed(2)}" customWidth="1"/>`
    )
    .join('');

  const rowsXml = matrix
    .map((cells, rowIdx) => {
      const excelRowNum = rowIdx + 1;
      const isHeader = rowIdx === 0;
      const isEvenData = rowIdx > 0 && rowIdx % 2 === 1;

      let maxWrappedLines = 1;
      const cellsXml = cells
        .map((val, colIdx) => {
          const ref = `${columnLetter(colIdx)}${excelRowNum}`;
          const colLimit = COL_LIMITS[colIdx] || { min: 14, max: 36 };
          const textVal = String(val ?? '');
          const colWidth = colWidths[colIdx] || 20;
          if (!isHeader && textVal.length > 0) {
            const effectiveWidth = Math.max(8, colWidth - 2);
            const wrapped = Math.ceil(visualLength(textVal) / effectiveWidth);
            if (wrapped > maxWrappedLines) maxWrappedLines = wrapped;
          }

          let styleId = isEvenData ? 2 : 4;
          if (isHeader) {
            styleId = 1;
          } else if (colIdx === 4) {
            styleId = textVal === 'Selesai' ? 6 : 7;
          } else if (colLimit.centered) {
            styleId = isEvenData ? 3 : 5;
          }

          if (typeof val === 'number' && !isHeader) {
            return `<c r="${ref}" s="${styleId}" t="n"><v>${val}</v></c>`;
          }
          return `<c r="${ref}" s="${styleId}" t="inlineStr"><is><t xml:space="preserve">${escapeXml(
            textVal
          )}</t></is></c>`;
        })
        .join('');

      const rowHeight = isHeader ? 30 : Math.max(24, maxWrappedLines * 17 + 8);
      return `<row r="${excelRowNum}" ht="${rowHeight}" customHeight="1">${cellsXml}</row>`;
    })
    .join('');

  const lastColLetter = columnLetter(HEADERS.length - 1);
  const lastRowNum = matrix.length;

  const worksheetXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <dimension ref="A1:${lastColLetter}${lastRowNum}"/>
  <sheetViews>
    <sheetView tabSelected="1" workbookViewId="0">
      <pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/>
    </sheetView>
  </sheetViews>
  <sheetFormatPr defaultRowHeight="24"/>
  <cols>${colsXml}</cols>
  <sheetData>${rowsXml}</sheetData>
</worksheet>`;

  const stylesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <fonts count="4">
    <font><sz val="11"/><color rgb="FF1F2329"/><name val="Calibri"/></font>
    <font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font>
    <font><b/><sz val="11"/><color rgb="FF065F46"/><name val="Calibri"/></font>
    <font><sz val="11"/><color rgb="FF4B5563"/><name val="Calibri"/></font>
  </fonts>
  <fills count="7">
    <fill><patternFill patternType="none"/></fill>
    <fill><patternFill patternType="gray125"/></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FF1B4332"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFF8FBF9"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFFFFFFF"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFD1FAE5"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFF3F4F6"/></patternFill></fill>
  </fills>
  <borders count="2">
    <border><left/><right/><top/><bottom/><diagonal/></border>
    <border>
      <left style="thin"><color rgb="FFE5E7EB"/></left>
      <right style="thin"><color rgb="FFE5E7EB"/></right>
      <top style="thin"><color rgb="FFE5E7EB"/></top>
      <bottom style="thin"><color rgb="FFE5E7EB"/></bottom>
      <diagonal/>
    </border>
  </borders>
  <cellStyleXfs count="1">
    <xf numFmtId="0" fontId="0" fillId="0" borderId="0"/>
  </cellStyleXfs>
  <cellXfs count="8">
    <xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
    <xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>
    <xf numFmtId="0" fontId="0" fillId="3" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="center" wrapText="1"/></xf>
    <xf numFmtId="0" fontId="0" fillId="3" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>
    <xf numFmtId="0" fontId="0" fillId="4" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="center" wrapText="1"/></xf>
    <xf numFmtId="0" fontId="0" fillId="4" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>
    <xf numFmtId="0" fontId="2" fillId="5" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>
    <xf numFmtId="0" fontId="3" fillId="6" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>
  </cellXfs>
  <cellStyles count="1">
    <cellStyle name="Normal" xfId="0" builtinId="0"/>
  </cellStyles>
</styleSheet>`;

  const workbookXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <sheets>
    <sheet name="HabitLog" sheetId="1" r:id="rId1"/>
  </sheets>
</workbook>`;

  const workbookRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>`;

  const rootRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>`;

  const contentTypesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
  <Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
  <Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>
</Types>`;

  return zipSync({
    '[Content_Types].xml': strToU8(contentTypesXml),
    '_rels/.rels': strToU8(rootRelsXml),
    'xl/workbook.xml': strToU8(workbookXml),
    'xl/_rels/workbook.xml.rels': strToU8(workbookRelsXml),
    'xl/styles.xml': strToU8(stylesXml),
    'xl/worksheets/sheet1.xml': strToU8(worksheetXml),
  });
}
