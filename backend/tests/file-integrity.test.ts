import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { findProblems, hashFile, StoredFile } from '../src/lib/file-integrity';

const sha = (s: string) => crypto.createHash('sha256').update(s).digest('hex');
const file = (storedName: string, content: string): StoredFile =>
  ({ kind: 'Issued report PDF', recordId: '1', name: `${storedName}.pdf`, storedName, sha256: sha(content) });

test('hashFile matches the SHA-256 of the content and gives null for a missing file', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'testlab-integrity-'));
  try {
    fs.writeFileSync(path.join(dir, 'a'), 'report body');
    assert.equal(await hashFile(path.join(dir, 'a')), sha('report body'));
    assert.equal(await hashFile(path.join(dir, 'missing')), null);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('files that are missing or changed are reported, matching files are not', async () => {
  const onDisk: Record<string, string> = { ok: 'same', edited: 'tampered' };
  const problems = await findProblems(
    [file('ok', 'same'), file('edited', 'original'), file('gone', 'x')],
    async (name) => (name in onDisk ? sha(onDisk[name]) : null),
  );
  assert.deepEqual(problems.map((p) => [p.storedName, p.problem]), [['edited', 'CHANGED'], ['gone', 'MISSING']]);
});

test('a recorded hash in upper case still matches', async () => {
  const f = { ...file('ok', 'same'), sha256: sha('same').toUpperCase() };
  assert.deepEqual(await findProblems([f], async () => sha('same')), []);
});
