/** Bulk loading of the product master from CSV. All changes are saved, or none. */
import crypto from 'node:crypto';
import { Prisma } from '@prisma/client';
import { prisma, Db } from '../../lib/prisma';
import { badRequest, conflict } from '../../lib/errors';
import { AuthUser, RequestMeta } from '../../lib/context';
import { writeAudit } from '../audit/audit.service';
import { safeFileName } from '../requests/file-rules';
import { ImportFileError, ImportMode, planImport, ProductRow, readProducts, totalsOf } from './product-import.rules';

export interface UploadedCsv { originalname: string; buffer: Buffer }

/** Reads the file and compares it with the saved products. Nothing is written. */
async function check(db: Db, file: UploadedCsv, mode: ImportMode) {
  let rows: ProductRow[];
  try {
    rows = readProducts(file.buffer);
  } catch (e) {
    if (e instanceof ImportFileError) throw badRequest(e.message);
    throw e;
  }
  const existing = await db.product.findMany({
    where: { deletedAt: null }, select: { id: true, code: true, name: true, category: true, status: true },
    orderBy: { id: 'asc' },
  });
  return {
    plan: planImport(rows, existing.map((p) => ({ ...p, id: Number(p.id) })), mode),
    sha256: crypto.createHash('sha256').update(file.buffer).digest('hex'),
  };
}

export async function previewImport(file: UploadedCsv, mode: ImportMode) {
  const { plan, sha256 } = await check(prisma, file, mode);
  return {
    sha256, mode, totals: totalsOf(plan),
    rows: plan.map((r) => ({
      rowNumbers: r.rowNumbers, code: r.code, name: r.name, category: r.category, action: r.action, errors: r.errors,
    })),
  };
}

/** `expectedSha256` and `mode` come from the preview, so only what was reviewed is saved. */
export async function commitImport(
  actor: AuthUser, file: UploadedCsv, mode: ImportMode, expectedSha256: string, meta: RequestMeta,
) {
  const fileName = safeFileName(file.originalname);
  try {
    return await prisma.$transaction(async (db) => {
      const { plan, sha256 } = await check(db, file, mode);
      if (sha256 !== expectedSha256) throw conflict('The file is not the one that was previewed. Preview it again.');
      const totals = totalsOf(plan);
      if (totals.invalid) {
        throw badRequest(`${totals.invalid} product(s) have errors, so nothing was imported. Preview the file again.`);
      }
      const source = `Imported from CSV: ${fileName}`;
      for (const row of plan) {
        if (row.action === 'CREATE') {
          const data = {
            code: row.code, name: row.name || row.code, category: row.category || null, status: row.status || 'ACTIVE',
          };
          const created = await db.product.create({ data });
          await writeAudit(db, meta, {
            userId: actor.id, action: 'CREATE', entityType: 'product', entityId: Number(created.id),
            newValue: { source, ...data },
          });
        } else if (row.action === 'UPDATE') {
          const id = BigInt(row.existingId!);
          const before = await db.product.findUniqueOrThrow({ where: { id } });
          await db.product.update({ where: { id }, data: row.changes });
          await writeAudit(db, meta, {
            userId: actor.id, action: 'UPDATE', entityType: 'product', entityId: row.existingId,
            oldValue: { name: before.name, category: before.category, status: before.status },
            newValue: { source, ...row.changes },
          });
        }
      }
      const result = { created: totals.create, updated: totals.update, skipped: totals.skip };
      await writeAudit(db, meta, {
        userId: actor.id, action: 'IMPORT', entityType: 'product', entityId: null,
        newValue: { fileName, sha256, mode, ...result },
      });
      return result;
    }, { maxWait: 10_000, timeout: 180_000 });
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
      throw conflict('A product code was added by someone else. Nothing was imported. Preview the file again.');
    }
    throw e;
  }
}
