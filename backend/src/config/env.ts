import 'dotenv/config';
import { z } from 'zod';

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().default(4000),
  DATABASE_URL: z.string().min(1),
  JWT_ACCESS_SECRET: z.string().min(32, 'JWT_ACCESS_SECRET must be at least 32 characters'),
  ACCESS_TOKEN_TTL_MINUTES: z.coerce.number().int().positive().default(15),
  REFRESH_TOKEN_TTL_DAYS: z.coerce.number().int().positive().default(7),
  APP_URL: z.string().url().default('http://localhost:5173'),
  COOKIE_SECURE: z.enum(['true', 'false']).default('false').transform((v) => v === 'true'),
  TRUST_PROXY: z.coerce.number().int().min(0).default(0),
  // Folder of the built frontend (frontend/dist). Leave unset in development and with Docker.
  SERVE_FRONTEND_DIR: z.string().optional(),
  UPLOAD_DIR: z.string().min(1).default('storage/uploads'),
  // Requests per signed-in user. Raise them if busy users see 'Too many requests'.
  API_RATE_LIMIT_PER_MINUTE: z.coerce.number().int().min(10).default(600),
  HEAVY_RATE_LIMIT_PER_5_MINUTES: z.coerce.number().int().min(1).default(30),
  MAX_UPLOAD_MB: z.coerce.number().int().min(1).max(50).default(10),
  // Fixed text of digital reports. Change it in .env to match the controlled report format.
  REPORT_COMPANY_NAME: z.string().max(150).default('ELCOM International PVT LTD'),
  REPORT_LAB_NAME: z.string().max(100).default('Testing Laboratory'),
  REPORT_ADDRESS: z.string().max(300).default('Plot E-4, Kagal Five Star MIDC, Kagal, Kolhapur, MH - 416236, India'),
  REPORT_FORMAT_NO: z.string().max(60).default(''),
  REPORT_AMENDMENT: z.string().max(60).default(''),
  REPORT_DISCLAIMER: z.string().max(1000).default("You can't copy or share this report with anyone else or use our name or trademark without our permission. The findings in this report only relate to the specific samples provided by you. They don't necessarily represent the quality of the entire batch unless we say so. We've done all the tests you asked for based on the information you gave us. The results only apply to the samples tested, which we'll keep for 2 years. You need our approval to reproduce this document, and it must be reproduced in full."),
  REPORT_DECISION_RULE: z.string().max(1000).default("If we don't agree otherwise, PASS or FAIL decisions are made solely based on the measured values without considering any possible errors in measurement. The laboratory evaluates these uncertainties separately, and you can ask for details if needed. Considering uncertainties could sometimes mean a passing result might actually fail, or a failing result might actually pass."),
  // Optional: use an installed Chrome or Edge instead of the browser downloaded with Puppeteer.
  PDF_BROWSER_PATH: z.string().optional(),
  PDF_BROWSER_NO_SANDBOX: z.enum(['true', 'false']).default('false').transform((v) => v === 'true'),
  SMTP_HOST: z.string().optional(),
  SMTP_PORT: z.coerce.number().int().default(587),
  SMTP_USER: z.string().optional(),
  SMTP_PASSWORD: z.string().optional(),
  SMTP_FROM: z.string().default('TestLab <no-reply@testlab.local>'),
});

const parsed = schema.safeParse(process.env);
if (!parsed.success) {
  console.error('Invalid environment configuration:', parsed.error.flatten().fieldErrors);
  process.exit(1);
}
export const env = parsed.data;
