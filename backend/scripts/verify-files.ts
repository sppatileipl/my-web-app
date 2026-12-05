/**
 * Checks every stored file (report files, issued PDFs, attachments, calibration certificates)
 * against the SHA-256 recorded in the database. Read-only: it changes nothing.
 *
 * Run from the backend folder:  npm run verify:files
 * Exit code 0: all files match. Exit code 1: at least one file is missing or changed.
 */
import 'dotenv/config';
import { PrismaClient } from '@prisma/client';
import { filePath } from '../src/modules/requests/upload';
import { findProblems, hashFile, StoredFile } from '../src/lib/file-integrity';

const prisma = new PrismaClient();
const live = { deletedAt: null };
const pick = { id: true, originalName: true, storedName: true, sha256: true } as const;
const rows = (kind: string, list: { id: bigint | number; originalName: string | null; storedName: string | null; sha256: string | null }[]) =>
  list.filter((r) => r.storedName && r.sha256).map((r): StoredFile => ({
    kind, recordId: String(r.id), name: r.originalName ?? '', storedName: r.storedName!, sha256: r.sha256!,
  }));

async function main() {
  const certificates = await prisma.equipmentCalibration.findMany({
    where: { certStoredName: { not: null } },
    select: { id: true, certOriginalName: true, certStoredName: true, certSha256: true },
  });
  const files: StoredFile[] = [
    ...rows('Issued report PDF', await prisma.reportIssue.findMany({ where: { storedName: { not: null } }, select: pick })),
    ...rows('Report revision file', await prisma.reportVersionFile.findMany({ select: pick })),
    ...rows('Request attachment', await prisma.requestAttachment.findMany({ where: live, select: pick })),
    ...rows('Sample attachment', await prisma.sampleAttachment.findMany({ where: live, select: pick })),
    ...rows('Result attachment', await prisma.resultAttachment.findMany({ where: live, select: pick })),
    ...rows('Calibration certificate', certificates.map((c) => ({
      id: c.id, originalName: c.certOriginalName, storedName: c.certStoredName, sha256: c.certSha256,
    }))),
  ];

  const problems = await findProblems(files, (name) => hashFile(filePath(name)));
  console.log(`Checked ${files.length} stored files.`);
  if (!problems.length) {
    console.log('All files match their recorded SHA-256.');
    return 0;
  }
  console.error(`${problems.length} file(s) are MISSING or CHANGED:`);
  for (const p of problems) console.error(`  ${p.problem.padEnd(7)} ${p.kind} #${p.recordId}  ${p.name}  (${p.storedName})`);
  console.error('Restore these files from a backup, then run this check again.');
  return 1;
}

main()
  .then((code) => { process.exitCode = code; })
  .catch((e) => { console.error(e instanceof Error ? e.message : e); process.exitCode = 2; })
  .finally(() => prisma.$disconnect());
