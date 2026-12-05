/** Checks stored files against the SHA-256 that was recorded when they were saved. */
import crypto from 'node:crypto';
import fs from 'node:fs';

export interface StoredFile { kind: string; recordId: string; name: string; storedName: string; sha256: string }
export type FileProblem = StoredFile & { problem: 'MISSING' | 'CHANGED' };

/** SHA-256 of a file read as a stream, or null when it cannot be read. */
export function hashFile(path: string): Promise<string | null> {
  return new Promise((resolve) => {
    const hash = crypto.createHash('sha256');
    fs.createReadStream(path)
      .on('error', () => resolve(null))
      .on('data', (chunk) => hash.update(chunk))
      .on('end', () => resolve(hash.digest('hex')));
  });
}

export async function findProblems(
  files: StoredFile[], hashOf: (storedName: string) => Promise<string | null>,
): Promise<FileProblem[]> {
  const problems: FileProblem[] = [];
  for (const f of files) {
    const actual = await hashOf(f.storedName);
    if (actual === null) problems.push({ ...f, problem: 'MISSING' });
    else if (actual !== f.sha256.toLowerCase()) problems.push({ ...f, problem: 'CHANGED' });
  }
  return problems;
}
