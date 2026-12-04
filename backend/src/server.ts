import { app } from './app';
import { env } from './config/env';
import { prisma } from './lib/prisma';
import { startReminders } from './modules/notifications/reminders';

const server = app.listen(env.PORT, () => console.log(`TestLab API listening on port ${env.PORT}`));

if (env.NODE_ENV === 'production' && !env.COOKIE_SECURE) {
  console.warn('Warning: COOKIE_SECURE is false. Sign-in details travel unencrypted unless the site uses HTTPS.');
}

const stopReminders = startReminders();

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, () => (stopReminders(), server.close(() => prisma.$disconnect().then(() => process.exit(0)))));
}
