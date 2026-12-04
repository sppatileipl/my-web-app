import { Router } from 'express';
import { Customer, Product } from '@prisma/client';
import { prisma, Db } from '../../lib/prisma';
import { asyncHandler, idParam, parse } from '../../lib/http';
import { requestMeta } from '../../lib/context';
import { requirePermission } from '../../middleware/auth';
import { badRequest, conflict, notFound } from '../../lib/errors';
import { writeAudit } from '../audit/audit.service';
import * as v from './masters.validation';
import { receiveCsv } from '../equipment/import.upload';
import * as productImport from './product-import.service';

const view = requirePermission('masters.view');
const manage = requirePermission('masters.manage');

const customerDto = (c: Customer) => ({
  id: Number(c.id), code: c.code, name: c.name, contactPerson: c.contactPerson, email: c.email, phone: c.phone, status: c.status,
});
const productDto = (p: Product) => ({ id: Number(p.id), code: p.code, name: p.name, category: p.category, status: p.status });

const searchWhere = (q: { status?: string; search?: string }) => ({
  deletedAt: null,
  status: q.status,
  OR: q.search
    ? [
        { code: { contains: q.search, mode: 'insensitive' as const } },
        { name: { contains: q.search, mode: 'insensitive' as const } },
      ]
    : undefined,
});

const duplicate = (what: string) => conflict(`A ${what} with this code already exists`);
const sameCode = (code: string, excludeId?: number) => ({
  deletedAt: null,
  code: { equals: code, mode: 'insensitive' as const },
  NOT: excludeId ? { id: BigInt(excludeId) } : undefined,
});

// ---------- customers ----------
export const customerRoutes = Router();

async function liveCustomer(db: Db, id: number) {
  const row = await db.customer.findFirst({ where: { id: BigInt(id), deletedAt: null } });
  if (!row) throw notFound('Customer');
  return row;
}

customerRoutes.get('/', view, asyncHandler(async (req, res) => {
  const q = parse(v.masterListQuery, req.query);
  const where = searchWhere(q);
  const [rows, total] = await Promise.all([
    prisma.customer.findMany({ where, orderBy: { [q.sortBy]: q.sortDir }, skip: (q.page - 1) * q.pageSize, take: q.pageSize }),
    prisma.customer.count({ where }),
  ]);
  res.json({ data: rows.map(customerDto), meta: { page: q.page, pageSize: q.pageSize, total } });
}));

customerRoutes.post('/', manage, asyncHandler(async (req, res) => {
  const input = parse(v.createCustomerSchema, req.body);
  const dto = await prisma.$transaction(async (db) => {
    if (await db.customer.findFirst({ where: sameCode(input.code) })) throw duplicate('customer');
    const out = customerDto(await db.customer.create({ data: input }));
    await writeAudit(db, requestMeta(req), { userId: req.user!.id, action: 'CREATE', entityType: 'customer', entityId: out.id, newValue: out });
    return out;
  });
  res.status(201).json({ data: dto });
}));

customerRoutes.patch('/:id', manage, asyncHandler(async (req, res) => {
  const { id } = parse(idParam, req.params);
  const input = parse(v.updateCustomerSchema, req.body);
  if (!Object.keys(input).length) throw badRequest('Nothing to update');
  const dto = await prisma.$transaction(async (db) => {
    const before = customerDto(await liveCustomer(db, id));
    if (input.code && (await db.customer.findFirst({ where: sameCode(input.code, id) }))) throw duplicate('customer');
    const out = customerDto(await db.customer.update({ where: { id: BigInt(id) }, data: input }));
    await writeAudit(db, requestMeta(req), { userId: req.user!.id, action: 'UPDATE', entityType: 'customer', entityId: id, oldValue: before, newValue: out });
    return out;
  });
  res.json({ data: dto });
}));

customerRoutes.delete('/:id', manage, asyncHandler(async (req, res) => {
  const { id } = parse(idParam, req.params);
  await prisma.$transaction(async (db) => {
    const before = customerDto(await liveCustomer(db, id));
    // Soft delete: existing requests keep their reference.
    await db.customer.update({ where: { id: BigInt(id) }, data: { deletedAt: new Date(), status: 'INACTIVE' } });
    await writeAudit(db, requestMeta(req), { userId: req.user!.id, action: 'DELETE', entityType: 'customer', entityId: id, oldValue: before });
  });
  res.status(204).end();
}));

// ---------- products ----------
export const productRoutes = Router();

async function liveProduct(db: Db, id: number) {
  const row = await db.product.findFirst({ where: { id: BigInt(id), deletedAt: null } });
  if (!row) throw notFound('Product');
  return row;
}

productRoutes.get('/', view, asyncHandler(async (req, res) => {
  const q = parse(v.masterListQuery, req.query);
  const where = searchWhere(q);
  const [rows, total] = await Promise.all([
    prisma.product.findMany({ where, orderBy: { [q.sortBy]: q.sortDir }, skip: (q.page - 1) * q.pageSize, take: q.pageSize }),
    prisma.product.count({ where }),
  ]);
  res.json({ data: rows.map(productDto), meta: { page: q.page, pageSize: q.pageSize, total } });
}));

const bulkImport = requirePermission('masters.import');
productRoutes.post('/import/preview', view, bulkImport, receiveCsv, asyncHandler(async (req, res) => {
  const { mode } = parse(v.productImportQuery, req.query);
  res.json({ data: await productImport.previewImport(req.file!, mode) });
}));
productRoutes.post('/import', view, bulkImport, receiveCsv, asyncHandler(async (req, res) => {
  const { mode, sha256 } = parse(v.productCommitQuery, req.query);
  res.status(201).json({ data: await productImport.commitImport(req.user!, req.file!, mode, sha256, requestMeta(req)) });
}));

productRoutes.post('/', manage, asyncHandler(async (req, res) => {
  const input = parse(v.createProductSchema, req.body);
  const dto = await prisma.$transaction(async (db) => {
    if (await db.product.findFirst({ where: sameCode(input.code) })) throw duplicate('product');
    const out = productDto(await db.product.create({ data: input }));
    await writeAudit(db, requestMeta(req), { userId: req.user!.id, action: 'CREATE', entityType: 'product', entityId: out.id, newValue: out });
    return out;
  });
  res.status(201).json({ data: dto });
}));

productRoutes.patch('/:id', manage, asyncHandler(async (req, res) => {
  const { id } = parse(idParam, req.params);
  const input = parse(v.updateProductSchema, req.body);
  if (!Object.keys(input).length) throw badRequest('Nothing to update');
  const dto = await prisma.$transaction(async (db) => {
    const before = productDto(await liveProduct(db, id));
    if (input.code && (await db.product.findFirst({ where: sameCode(input.code, id) }))) throw duplicate('product');
    const out = productDto(await db.product.update({ where: { id: BigInt(id) }, data: input }));
    await writeAudit(db, requestMeta(req), { userId: req.user!.id, action: 'UPDATE', entityType: 'product', entityId: id, oldValue: before, newValue: out });
    return out;
  });
  res.json({ data: dto });
}));

productRoutes.delete('/:id', manage, asyncHandler(async (req, res) => {
  const { id } = parse(idParam, req.params);
  await prisma.$transaction(async (db) => {
    const before = productDto(await liveProduct(db, id));
    await db.product.update({ where: { id: BigInt(id) }, data: { deletedAt: new Date(), status: 'INACTIVE' } });
    await writeAudit(db, requestMeta(req), { userId: req.user!.id, action: 'DELETE', entityType: 'product', entityId: id, oldValue: before });
  });
  res.status(204).end();
}));
