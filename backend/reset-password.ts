/**
 * Server-console password recovery. It needs the backend .env (database access),
 * so only someone who administers the server can run it. The password is typed
 * hidden and is never taken from the command line, printed or logged.
 *
 * Run from the backend folder:  npx tsx scripts/reset-password.ts user@example.com
 */
import 'dotenv/config';
import readline from 'node:readline';
import { Writable } from 'node:stream';
import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';
import { passwordSchema } from '../src/lib/password-policy';

const prisma = new PrismaClient();

function askHidden(rl: readline.Interface, label: string): Promise<string> {
  process.stdout.write(label);
  return new Promise((resolve) => rl.question('', (answer) => { process.stdout.write('\n'); resolve(answer); }));
}

async function main() {
  const email = process.argv[2]?.trim().toLowerCase();
  if (!email) throw new Error('Give the email: npx tsx scripts/reset-password.ts user@example.com');

  const user = await prisma.user.findFirst({ where: { email, deletedAt: null }, include: { role: true } });
  if (!user) {
    const admins = await prisma.user.findMany({
      where: { role: { code: 'SUPER_ADMIN' }, deletedAt: null }, select: { email: true },
    });
    throw new Error(`No user with email ${email}. Super Admin accounts: ${admins.map((a) => a.email).join(', ') || 'none'}`);
  }
  const locked = !!user.lockedUntil && user.lockedUntil > new Date();
  console.log(`User   : ${user.email}`);
  console.log(`Role   : ${user.role.name}`);
  console.log(`Status : ${user.status}`);
  console.log(`Locked : ${locked ? 'Yes' : 'No'}`);
  if (user.status !== 'ACTIVE') throw new Error('This account is inactive. Ask another administrator to activate it.');
  if (!process.stdin.isTTY) throw new Error('Run this in an interactive terminal.');

  // Nothing typed is echoed.
  const muted = new Writable({ write: (_chunk, _encoding, done) => done() });
  const rl = readline.createInterface({ input: process.stdin, output: muted, terminal: true });
  rl.on('SIGINT', () => { process.stdout.write('\nCancelled.\n'); process.exit(1); });
  let password: string;
  try {
    console.log('\nRules: 10+ characters with upper and lower case, a number and a special character.');
    console.log('Nothing appears while you type.');
    password = await askHidden(rl, 'New password    : ');
    if (password !== (await askHidden(rl, 'Repeat password : '))) throw new Error('The passwords do not match. Run the command again.');
  } finally {
    rl.close();
  }
  const checked = passwordSchema.safeParse(password);
  if (!checked.success) throw new Error(checked.error.issues.map((i) => i.message).join('; '));

  const passwordHash = await bcrypt.hash(password, 12);
  await prisma.$transaction(async (db) => {
    await db.user.update({
      where: { id: user.id },
      data: { passwordHash, mustChangePassword: false, failedLoginAttempts: 0, lockedUntil: null },
    });
    // Existing sessions and reset links stop working.
    await db.refreshToken.updateMany({ where: { userId: user.id, revokedAt: null }, data: { revokedAt: new Date() } });
    await db.passwordResetToken.updateMany({ where: { userId: user.id, usedAt: null }, data: { usedAt: new Date() } });
    await db.auditLog.create({
      data: {
        userId: user.id, action: 'PASSWORD_RESET', entityType: 'user', entityId: user.id,
        newValue: { via: 'server console script' },
      },
    });
  });
  console.log('\nPassword changed and account unlocked. You can sign in now.');
}

main()
  .catch((e) => { console.error(`\n${e instanceof Error ? e.message : e}`); process.exitCode = 1; })
  .finally(() => prisma.$disconnect());
