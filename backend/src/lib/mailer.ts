import nodemailer from 'nodemailer';
import { env } from '../config/env';

const transport = env.SMTP_HOST
  ? nodemailer.createTransport({
      host: env.SMTP_HOST,
      port: env.SMTP_PORT,
      secure: env.SMTP_PORT === 465,
      auth: env.SMTP_USER ? { user: env.SMTP_USER, pass: env.SMTP_PASSWORD } : undefined,
    })
  : null;

export async function sendPasswordReset(to: string, link: string): Promise<void> {
  if (!transport) {
    // The link grants account access, so it is only printed outside production.
    if (env.NODE_ENV !== 'production') console.log(`[dev] Password reset link for ${to}: ${link}`);
    else console.warn('SMTP is not configured; password reset email was not sent.');
    return;
  }
  await transport.sendMail({
    from: env.SMTP_FROM,
    to,
    subject: 'TestLab password reset',
    text: `Use this link within 30 minutes to reset your password:\n${link}\n\nIf you did not ask for this, ignore this email.`,
  });
}
