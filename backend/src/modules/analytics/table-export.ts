/** Writes one table as CSV, Excel (.xlsx) or printable HTML. No library is needed for CSV and Excel. */
import { deflateRawSync } from 'node:zlib';

export type CellType = 'text' | 'number' | 'date';
export type Cell = string | number | null;
export interface Table {
  title: string;
  subtitle: string;
  columns: { header: string; type: CellType }[];
  rows: Cell[][];
}

/** A text cell starting with these could be run as a formula by a spreadsheet. */
const safeText = (s: string) => (/^[=+\-@\t\r]/.test(s) ? `'${s}` : s);

export function toCsv(table: Table): Buffer {
  const quote = (v: Cell) => `"${(typeof v === 'string' ? safeText(v) : String(v ?? '')).replace(/"/g, '""')}"`;
  const lines = [table.columns.map((c) => quote(c.header)), ...table.rows.map((r) => r.map(quote))];
  // The byte-order mark lets Excel read Marathi text correctly.
  return Buffer.from(`\uFEFF${lines.map((l) => l.join(',')).join('\r\n')}\r\n`, 'utf8');
}

const xml = (s: string) => s
  // Characters that are not allowed in XML would make Excel reject the whole file.
  .replace(/[^\t\n\r\u{20}-\u{D7FF}\u{E000}-\u{FFFD}\u{10000}-\u{10FFFF}]/gu, '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export function columnName(index: number): string {
  let name = '';
  for (let n = index + 1; n > 0; n = Math.floor((n - 1) / 26)) name = String.fromCharCode(65 + ((n - 1) % 26)) + name;
  return name;
}

/** Excel counts days from 30 December 1899. */
export const excelDate = (date: string) => (Date.parse(`${date}T00:00:00Z`) - Date.UTC(1899, 11, 30)) / 86_400_000;

const STYLE_DATE = 1;
const STYLE_HEADER = 2;

/** Text is stored as an inline string, which Excel never evaluates as a formula. */
function cellXml(ref: string, value: Cell, type: CellType | 'header') {
  if (value === null || value === '') return '';
  if (type === 'date' && typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return `<c r="${ref}" s="${STYLE_DATE}"><v>${excelDate(value)}</v></c>`;
  }
  if (type === 'number' && typeof value === 'number' && Number.isFinite(value)) return `<c r="${ref}"><v>${value}</v></c>`;
  const style = type === 'header' ? ` s="${STYLE_HEADER}"` : '';
  return `<c r="${ref}"${style} t="inlineStr"><is><t xml:space="preserve">${xml(String(value).slice(0, 32_000))}</t></is></c>`;
}

function sheetXml(table: Table) {
  const row = (n: number, cells: string) => `<row r="${n}">${cells}</row>`;
  const rows = [
    row(1, table.columns.map((c, i) => cellXml(`${columnName(i)}1`, c.header, 'header')).join('')),
    ...table.rows.map((r, n) => row(n + 2,
      r.map((v, i) => cellXml(`${columnName(i)}${n + 2}`, v, table.columns[i].type)).join(''))),
  ];
  const widths = table.columns.map((c, i) => {
    const longest = table.rows.reduce((max, r) => Math.max(max, String(r[i] ?? '').length), c.header.length);
    const width = Math.min(50, Math.max(c.type === 'date' ? 12 : 8, longest + 2));
    return `<col min="${i + 1}" max="${i + 1}" width="${width}" customWidth="1"/>`;
  }).join('');
  const range = `A1:${columnName(table.columns.length - 1)}${table.rows.length + 1}`;
  return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
    + '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'
    + '<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>'
    + `<cols>${widths}</cols><sheetData>${rows.join('')}</sheetData><autoFilter ref="${range}"/></worksheet>`;
}

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
export function crc32(data: Buffer) {
  let c = 0xffffffff;
  for (const byte of data) c = CRC_TABLE[(c ^ byte) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/** A minimal ZIP archive (deflate), which is the container of an .xlsx file. */
function zip(files: { name: string; content: string }[]): Buffer {
  const locals: Buffer[] = [];
  const central: Buffer[] = [];
  let offset = 0;
  for (const file of files) {
    const name = Buffer.from(file.name, 'utf8');
    const raw = Buffer.from(file.content, 'utf8');
    const packed = deflateRawSync(raw);
    // Version, flags, method, time, date (1 January 1980), CRC, sizes, name length, extra length.
    const common = Buffer.alloc(26);
    common.writeUInt16LE(20, 0);
    common.writeUInt16LE(8, 4);
    common.writeUInt16LE(0x21, 8);
    common.writeUInt32LE(crc32(raw), 10);
    common.writeUInt32LE(packed.length, 14);
    common.writeUInt32LE(raw.length, 18);
    common.writeUInt16LE(name.length, 22);
    const local = Buffer.concat([Buffer.from([0x50, 0x4b, 3, 4]), common, name, packed]);
    const tail = Buffer.alloc(14);
    tail.writeUInt32LE(offset, 10);
    central.push(Buffer.concat([Buffer.from([0x50, 0x4b, 1, 2, 20, 0]), common, tail, name]));
    locals.push(local);
    offset += local.length;
  }
  const directory = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(files.length, 8);
  end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(directory.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, directory, end]);
}

export function toXlsx(table: Table): Buffer {
  const sheetName = xml(table.title.replace(/[\\/?*[\]:]/g, ' ').slice(0, 31));
  const head = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
  const main = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
  const rels = 'http://schemas.openxmlformats.org/package/2006/relationships';
  const office = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
  const type = 'application/vnd.openxmlformats-officedocument.spreadsheetml';
  return zip([
    { name: '[Content_Types].xml', content: `${head}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">`
      + '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
      + '<Default Extension="xml" ContentType="application/xml"/>'
      + `<Override PartName="/xl/workbook.xml" ContentType="${type}.sheet.main+xml"/>`
      + `<Override PartName="/xl/worksheets/sheet1.xml" ContentType="${type}.worksheet+xml"/>`
      + `<Override PartName="/xl/styles.xml" ContentType="${type}.styles+xml"/></Types>` },
    { name: '_rels/.rels', content: `${head}<Relationships xmlns="${rels}">`
      + `<Relationship Id="rId1" Type="${office}/officeDocument" Target="xl/workbook.xml"/></Relationships>` },
    { name: 'xl/workbook.xml', content: `${head}<workbook xmlns="${main}" xmlns:r="${office}">`
      + `<sheets><sheet name="${sheetName}" sheetId="1" r:id="rId1"/></sheets></workbook>` },
    { name: 'xl/_rels/workbook.xml.rels', content: `${head}<Relationships xmlns="${rels}">`
      + `<Relationship Id="rId1" Type="${office}/worksheet" Target="worksheets/sheet1.xml"/>`
      + `<Relationship Id="rId2" Type="${office}/styles" Target="styles.xml"/></Relationships>` },
    { name: 'xl/styles.xml', content: `${head}<styleSheet xmlns="${main}">`
      + '<numFmts count="1"><numFmt numFmtId="164" formatCode="dd-mm-yyyy"/></numFmts>'
      + '<fonts count="2"><font><sz val="10"/><name val="Arial"/></font><font><b/><sz val="10"/><name val="Arial"/></font></fonts>'
      + '<fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills>'
      + '<borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs>'
      + '<cellXfs count="3"><xf xfId="0"/><xf numFmtId="164" xfId="0" applyNumberFormat="1"/><xf fontId="1" xfId="0" applyFont="1"/></cellXfs>'
      + '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>' },
    { name: 'xl/worksheets/sheet1.xml', content: sheetXml(table) },
  ]);
}

export function toHtml(table: Table, company: string): string {
  const show = (v: Cell, type: CellType) => xml(
    v === null ? '' : type === 'date' ? String(v).split('-').reverse().join('-') : String(v));
  const head = table.columns.map((c) => `<th class="${c.type}">${xml(c.header)}</th>`).join('');
  // Words stay whole. Only a cell with a very long unbroken string may be split, so the table fits the page.
  const classes = (v: Cell, type: CellType) => (/\S{25}/.test(String(v ?? '')) ? `${type} long` : type);
  const body = table.rows.map((r) => `<tr>${r.map((v, i) =>
    `<td class="${classes(v, table.columns[i].type)}">${show(v, table.columns[i].type)}</td>`).join('')}</tr>`).join('');
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><style>
    body { font-family: Arial, "Nirmala UI", "Noto Sans Devanagari", sans-serif; font-size: 8.5pt; color: #111; margin: 0; padding: 0 1px; }
    h1 { font-size: 13pt; margin: 0; } p { margin: 2px 0 8px; color: #444; }
    table { width: 100%; border-collapse: collapse; }
    thead { display: table-header-group; } tr { page-break-inside: avoid; }
    th, td { border: 1px solid #999; padding: 3px 4px; text-align: left; vertical-align: top; }
    th { background: #e8eef4; }
    .long { overflow-wrap: anywhere; }
    .number { text-align: right; } .date { white-space: nowrap; }
  </style></head><body><h1>${xml(table.title)}</h1><p>${xml(company)} · ${xml(table.subtitle)}</p>
  <table><thead><tr>${head}</tr></thead><tbody>${body
    || `<tr><td colspan="${table.columns.length}">No records.</td></tr>`}</tbody></table></body></html>`;
}
