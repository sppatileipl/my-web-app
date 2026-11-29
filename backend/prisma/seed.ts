/**
 * Idempotent seed. Re-running never resets passwords or overwrites role grants
 * that an administrator has changed.
 */
import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';
import 'dotenv/config';
import { PERMISSIONS, ROLES, SUPER_ADMIN, grantsToApply } from '../src/config/permissions';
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
  console.log('Seed complete.');
}

main()
  .catch((e) => { console.error(e); process.exitCode = 1; })
  .finally(() => prisma.$disconnect());
