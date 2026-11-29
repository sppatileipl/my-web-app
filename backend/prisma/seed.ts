/**
 * Idempotent seed. Re-running never resets passwords or overwrites role grants
 * that an administrator has changed.
 */
import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';
import 'dotenv/config';
import { PERMISSIONS, ROLES, SUPER_ADMIN, grantsToApply } from '../src/config/permissions';
import { SEED_METHODS, SEED_STANDARDS, SEED_TEMPLATES, SEED_TYPES } from './test-master-seed';
import { passwordSchema } from '../src/lib/password-policy';

const prisma = new PrismaClient();

const DEPARTMENTS: [string, string, boolean][] = [
  ['LAB', 'TestLab', false],
  ['RND', 'Research & Development', true],
  ['QA', 'Quality Assurance', true],
  ['PROD', 'Production', true],
  ['PUR', 'Purchase / Incoming Inspection', true],
  ['DES', 'Design Engineering', true],
];

const DEMO_USERS: [string, string, string, string][] = [
  ['lab.manager@testlab.local', 'Demo Lab Manager', 'LAB_MANAGER', 'LAB'],
  ['lab.engineer@testlab.local', 'Demo Lab Engineer', 'LAB_ENGINEER', 'LAB'],
  ['qa.engineer@testlab.local', 'Demo QA Engineer', 'QA_ENGINEER', 'QA'],
  ['requester@testlab.local', 'Demo Requester', 'DEPT_REQUESTER', 'RND'],
  ['dept.head@testlab.local', 'Demo Department Head', 'DEPT_HEAD', 'RND'],
  ['auditor@testlab.local', 'Demo Auditor', 'AUDITOR', 'QA'],
];

/** Optional examples (SEED_SAMPLE_EQUIPMENT=true). They start without calibration records. */
const SAMPLE_EQUIPMENT: [string, string, string, number | null, number | null][] = [
  ['DEMO-IRT-01', 'Insulation Resistance Tester', 'Electrical', 12, 6],
  ['DEMO-HVT-01', 'High Voltage Breakdown Tester', 'Electrical', 12, 6],
  ['DEMO-DMM-01', 'Digital Multimeter', 'Measurement', 12, null],
  ['DEMO-ENV-01', 'Temperature and Humidity Chamber', 'Environmental', 12, 3],
  ['DEMO-VIB-01', 'Vibration Test System', 'Mechanical', 12, 6],
];

/**
 * Adds missing test types, standards, methods and draft templates. A code that was ever
 * used is skipped, so edited or deleted records are not recreated.
 */
async function seedTestMaster() {
  // Templates need an author.
  const author = await prisma.user.findFirst({ where: { role: { code: SUPER_ADMIN }, deletedAt: null }, orderBy: { id: 'asc' } });
  if (!author) return;
  const same = (code: string) => ({ equals: code, mode: 'insensitive' as const });
  await prisma.$transaction(async (db) => {
    for (const [code, name, discipline] of SEED_TYPES) {
      if (!(await db.testType.findFirst({ where: { code: same(code) } }))) await db.testType.create({ data: { code, name, discipline } });
    }
    for (const [code, body, title] of SEED_STANDARDS) {
      if (!(await db.testStandard.findFirst({ where: { code: same(code) } }))) await db.testStandard.create({ data: { code, body, title } });
    }
    for (const [code, name, typeCode, standardCode] of SEED_METHODS) {
      if (await db.testMethod.findFirst({ where: { code: same(code) } })) continue;
      const type = await db.testType.findFirst({ where: { code: typeCode, deletedAt: null } });
      if (!type) continue;
      const standard = standardCode ? await db.testStandard.findFirst({ where: { code: standardCode, deletedAt: null } }) : null;
      await db.testMethod.create({ data: { code, name, testTypeId: type.id, standardId: standard?.id ?? null } });
    }
    for (const t of SEED_TEMPLATES) {
      if (await db.testTemplate.findFirst({ where: { code: t.code } })) continue;
      const method = await db.testMethod.findFirst({ where: { code: t.method, deletedAt: null } });
      if (!method) continue;
      const row = await db.testTemplate.create({
        data: {
          code: t.code, revision: 1, name: t.name, methodId: method.id, layout: t.layout, rowHeading: t.rowHeading,
          defaultRows: t.defaultRows.join('\n'), procedureText: t.procedureText, createdBy: author.id,
        },
      });
      await db.testTemplateParameter.createMany({
        data: t.parameters.map((p, sortOrder) => ({
          templateId: row.id, sortOrder, paramKey: p.key, name: p.name, clauseNo: p.clauseNo,
          specification: p.specification, kind: p.kind, scope: p.scope, unit: p.unit, decimals: p.decimals,
          minValue: p.min, maxValue: p.max, nominalValue: p.nominal, formula: p.formula, required: p.required,
        })),
      });
      console.log(`Created draft test template ${t.code}`);
    }
  }, { timeout: 60_000 });
}

async function main() {
  // One transaction: a half-finished run must not hide which permissions are new.
  await prisma.$transaction(async (db) => {
    const known = new Set((await db.permission.findMany({ select: { code: true } })).map((p) => p.code));
    const added = new Set<string>(PERMISSIONS.map((p) => p.code).filter((c) => !known.has(c)));
    for (const p of PERMISSIONS) {
      await db.permission.upsert({ where: { code: p.code }, update: { module: p.module, description: p.description }, create: { ...p } });
    }
    for (const r of ROLES) {
      const existing = await db.role.findUnique({ where: { code: r.code } });
      const role = existing ?? (await db.role.create({ data: { code: r.code, name: r.name, description: r.description } }));
      const codes = grantsToApply(r.code, r.permissions, !existing, added);
      if (!codes.length) continue;
      const perms = await db.permission.findMany({ where: { code: { in: codes } } });
      await db.rolePermission.createMany({
        data: perms.map((p) => ({ roleId: role.id, permissionId: p.id })),
        skipDuplicates: true,
      });
    }
  }, { timeout: 30_000 });

  for (const [code, name, requiresHeadApproval] of DEPARTMENTS) {
    const found = await prisma.department.findFirst({ where: { code, deletedAt: null } });
    if (!found) await prisma.department.create({ data: { code, name, requiresHeadApproval } });
  }

  async function ensureUser(email: string, fullName: string, roleCode: string, deptCode: string, password: string) {
    if (await prisma.user.findFirst({ where: { email, deletedAt: null } })) return;
    const role = await prisma.role.findUniqueOrThrow({ where: { code: roleCode } });
    const dept = await prisma.department.findFirstOrThrow({ where: { code: deptCode, deletedAt: null } });
    await prisma.user.create({
      data: { email, fullName, roleId: role.id, departmentId: dept.id, passwordHash: await bcrypt.hash(password, 12) },
    });
    console.log(`Created user ${email} (${roleCode})`);
  }

  const hasAdmin = await prisma.user.count({ where: { role: { code: SUPER_ADMIN }, deletedAt: null } });
  if (!hasAdmin) {
    const email = process.env.SEED_ADMIN_EMAIL?.trim().toLowerCase();
    if (!email) throw new Error('SEED_ADMIN_EMAIL is required for the first seed');
    const adminPassword = passwordSchema.parse(process.env.SEED_ADMIN_PASSWORD);
    await ensureUser(email, 'System Administrator', SUPER_ADMIN, 'LAB', adminPassword);
  }

  if (process.env.SEED_DEMO_PASSWORD) {
    if (process.env.NODE_ENV === 'production') throw new Error('Demo users are not allowed in production. Clear SEED_DEMO_PASSWORD.');
    const demoPassword = passwordSchema.parse(process.env.SEED_DEMO_PASSWORD);
    for (const [e, n, r, d] of DEMO_USERS) await ensureUser(e, n, r, d, demoPassword);
  }
  if (process.env.SEED_SAMPLE_EQUIPMENT === 'true') {
    if (process.env.NODE_ENV === 'production') throw new Error('Sample equipment is not allowed in production.');
    for (const [equipmentCode, name, category, calibration, maintenance] of SAMPLE_EQUIPMENT) {
      if (await prisma.equipment.findUnique({ where: { equipmentCode } })) continue;
      await prisma.equipment.create({
        data: {
          equipmentCode, name, category, make: 'Demo', model: 'Demo', serialNumber: equipmentCode,
          location: 'TestLab', remarks: 'Demo record created by the seed script',
          calibrationRequired: true, calibrationIntervalMonths: calibration, maintenanceIntervalMonths: maintenance,
        },
      });
      console.log(`Created demo equipment ${equipmentCode}`);
    }
  }
  await seedTestMaster();
  console.log('Seed complete.');
}

main()
  .catch((e) => { console.error(e); process.exitCode = 1; })
  .finally(() => prisma.$disconnect());
