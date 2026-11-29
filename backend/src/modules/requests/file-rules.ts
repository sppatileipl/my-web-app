/** Upload rules: the extension must be allowed AND the file content must match it. */
const startsWith = (bytes: number[]) => (b: Buffer) => bytes.every((v, i) => b[i] === v);
const zip = startsWith([0x50, 0x4b, 0x03, 0x04]);
const ole = startsWith([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]);
const text = (b: Buffer) => !b.includes(0);

export const FILE_TYPES: Record<string, { mime: string; matches: (b: Buffer) => boolean }> = {
  pdf: { mime: 'application/pdf', matches: startsWith([0x25, 0x50, 0x44, 0x46, 0x2d]) },
  png: { mime: 'image/png', matches: startsWith([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]) },
  jpg: { mime: 'image/jpeg', matches: startsWith([0xff, 0xd8, 0xff]) },
  jpeg: { mime: 'image/jpeg', matches: startsWith([0xff, 0xd8, 0xff]) },
  docx: { mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', matches: zip },
  xlsx: { mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', matches: zip },
  doc: { mime: 'application/msword', matches: ole },
  xls: { mime: 'application/vnd.ms-excel', matches: ole },
  csv: { mime: 'text/csv', matches: text },
};

export const MAX_FILES_PER_UPLOAD = 5;
export const MAX_FILES_PER_REQUEST = 10;

export const extensionOf = (name: string) => (name.includes('.') ? name.slice(name.lastIndexOf('.') + 1).toLowerCase() : '');

/** Multer reads multipart file names as latin1; recover UTF-8 (for example Marathi) names. */
export function decodeFileName(raw: string): string {
  if ([...raw].some((c) => c.charCodeAt(0) > 255)) return raw;
  const utf8 = Buffer.from(raw, 'latin1').toString('utf8');
  return utf8.includes('�') ? raw : utf8;
}

/** Removes path parts and control characters and keeps the extension when shortening. */
export function safeFileName(raw: string): string {
  const base = decodeFileName(raw).split(/[\\/]/).pop() ?? '';
  const clean = base.replace(/[\u0000-\u001f\u007f<>:"|?*]/g, '_').trim() || 'file';
  if (clean.length <= 200) return clean;
  const ext = extensionOf(clean).slice(0, 10);
  return `${clean.slice(0, 199 - ext.length)}.${ext}`;
}
