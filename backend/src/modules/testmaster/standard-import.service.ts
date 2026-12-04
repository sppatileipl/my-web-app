/** Bulk loading of test standards from CSV. All changes are saved, or none. */
import crypto from 'node:crypto';
import { Prisma } from '@prisma/client';
import { prisma, Db } from '../../lib/prisma';
import { badRequest, conflict } from '../../lib/errors';
import { AuthUser, RequestMeta } from '../../lib/context';
import { writeAudit } from '../audit/audit.service';
import { safeFileName } from '../requests/file-rules';
import {
  ImportFileError, ImportMode, planStandards, readStandards, StandardRow, standardTotals,
} from './standard-import.rules';

export interface UploadedCsv { originalname: string; buffer: Buffer }

/** Reads the file and compares it with the saved standards. Nothing is written. */
async function check(db: Db, file: UploadedCsv, mode: ImportMode) {
  let rows: StandardRow[];
  try {
    rows = readStandards(file.buffer);
  } catch (e) {
    if (e instanceof ImportFileError) throw badRequest(e.message);
    throw e;
  }
  const [existing, customers] = await Promise.all([
    db.testStandard.findMany({
      where: { deletedAt: null },
      select: { id: true, code: true, body: true, title: true, edition: true, customerId: true, status: true },
    }),
    db.customer.findMany({ where: { deletedAt: null, status: 'ACTIVE' }, select: { id: true, code: true } }),
  ]);
  return {
    plan: planStandards(
      rows,
      existing.map((s) => ({ ...s, id: Number(s.id), customerId: s.customerId === null ? null : Number(s.customerId) })),
      customers.map((c) => ({ id: Number(c.id), code: c.code })),
      mode,
    ),
    sha256: crypto.createHash('sha256').update(file.buffer).digest('hex'),
  };
}

export async function previewImport(file: UploadedCsv, mode: ImportMode) {
  const { plan, sha256 } = await check(prisma, file, mode);
  return {
    sha256, mode, totals: standardTotals(plan),
    rows: plan.map((r) => ({
      rowNumbers: r.rowNumbers, code: r.code, body: r.create?.body ?? r.body, title: r.title, edition: r.edition,
      action: r.action, errors: r.errors,
    })),
  };
}

const withCustomer = <T extends { customerId?: number | null }>({ customerId, ...rest }: T) => ({
  ...rest,
  ...(customerId === undefined ? {} : { customerId: customerId === null ? null : BigInt(customerId) }),
});

/** `expectedSha256` and `mode` come from the preview, so only what was reviewed is saved. */
export async function commitImport(
  actor: AuthUser, file: UploadedCsv, mode: ImportMode, expectedSha256: string, meta: RequestMeta,
) {
  const fileName = safeFileName(file.originalname);
  try {
    return await prisma.$transaction(async (db) => {
      const { plan, sha256 } = await check(db, file, mode);
      if (sha256 !== expectedSha256) throw conflict('The file is not the one that was previewed. Preview it again.');
      const totals = standardTotals(plan);
      if (totals.invalid) {
        throw badRequest(`${totals.invalid} standard(s) have errors, so nothing was imported. Preview the file again.`);
      }
      const source = `Imported from CSV: ${fileName}`;
      for (const row of plan) {
        if (row.action !== 'CREATE' && row.action !== 'UPDATE') continue;
        const customerId = row.action === 'CREATE' ? row.create!.customerId : row.changes.customerId;
        if (customerId) {
          // Keeps the customer from being deleted while the standard is linked to it.
          const live = await db.$queryRaw<{ id: bigint }[]>`
            SELECT id FROM customers WHERE id = ${BigInt(customerId)} AND deleted_at IS NULL FOR SHARE`;
          if (!live.length) throw conflict('A customer was removed meanwhile. Nothing was imported. Preview the file again.');
        }
        if (row.action === 'CREATE') {
          const data = row.create!;
          const created = await db.testStandard.create({
            data: { ...data, customerId: data.customerId === null ? null : BigInt(data.customerId) },
          });
          await writeAudit(db, meta, {
            userId: actor.id, action: 'CREATE', entityType: 'test_standard', entityId: Number(created.id),
            newValue: { source, ...data },
          });
        } else {
          const id = BigInt(row.existingId!);
          const before = await db.testStandard.findUniqueOrThrow({ where: { id } });
          await db.testStandard.update({ where: { id }, data: withCustomer(row.changes) });
          await writeAudit(db, meta, {
            userId: actor.id, action: 'UPDATE', entityType: 'test_standard', entityId: row.existingId,
            oldValue: {
              body: before.body, title: before.title, edition: before.edition, status: before.status,
              customerId: before.customerId === null ? null : Number(before.customerId),
            },
            newValue: { source, ...row.changes },
          });
        }
      }
      const result = { created: totals.create, updated: totals.update, skipped: totals.skip };
      await writeAudit(db, meta, {
        userId: actor.id, action: 'IMPORT', entityType: 'test_standard', entityId: null,
        newValue: { fileName, sha256, mode, ...result },
      });
      return result;
    }, { maxWait: 10_000, timeout: 120_000 });
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
      throw conflict('A standard number was added by someone else. Nothing was imported. Preview the file again.');
    }
    throw e;
  }
}
