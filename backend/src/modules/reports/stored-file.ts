/** Reading a stored report file, with proof that it is still the file that was saved. */
import fs from 'node:fs';
import { conflict } from '../../lib/errors';
import { filePath } from '../requests/upload';
import { sha256 } from './digital/report-data';

export async function verifiedFile(file: { storedName: string; originalName: string; sha256: string }) {
  const content = await fs.promises.readFile(filePath(file.storedName)).catch(() => null);
  if (!content || sha256(content) !== file.sha256) {
    throw conflict(`The stored file ${file.originalName} is missing or has changed`);
  }
  return content;
}
