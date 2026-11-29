/** Quotes every cell and neutralises spreadsheet formula injection. */
export function toCsv(rows: (string | number | null | undefined)[][]): string {
  return rows
    .map((r) => r.map((cell) => {
      let s = String(cell ?? '');
      if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
      return `"${s.replace(/"/g, '""')}"`;
    }).join(','))
    .join('\r\n');
}

export function downloadCsv(filename: string, rows: (string | number | null | undefined)[][]) {
  // The BOM lets Excel read Marathi text correctly.
  const url = URL.createObjectURL(new Blob(['﻿' + toCsv(rows)], { type: 'text/csv;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url; a.download = filename; a.click();
  URL.revokeObjectURL(url);
}
