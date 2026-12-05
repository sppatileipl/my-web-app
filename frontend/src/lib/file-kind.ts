/**
 * Which stored files may be shown inside the application. Only PDFs and photos, and only when the
 * file's first bytes confirm its type: an uploaded HTML or SVG file renamed to .pdf must never be
 * rendered here, because it would run with the application's permissions. Everything else downloads.
 */
export type ViewKind = { kind: 'pdf'; type: 'application/pdf' } | { kind: 'image'; type: 'image/png' | 'image/jpeg' };

const startsWith = (bytes: Uint8Array, sig: number[]) => sig.every((b, i) => bytes[i] === b);

export function viewKind(fileName: string, firstBytes: Uint8Array): ViewKind | null {
  const ext = fileName.toLowerCase().split('.').pop();
  if (ext === 'pdf' && startsWith(firstBytes, [0x25, 0x50, 0x44, 0x46, 0x2d])) return { kind: 'pdf', type: 'application/pdf' }; // %PDF-
  if (ext === 'png' && startsWith(firstBytes, [0x89, 0x50, 0x4e, 0x47])) return { kind: 'image', type: 'image/png' };
  if ((ext === 'jpg' || ext === 'jpeg') && startsWith(firstBytes, [0xff, 0xd8, 0xff])) return { kind: 'image', type: 'image/jpeg' };
  return null;
}
