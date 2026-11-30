/** Turns the report HTML into a PDF with headless Chromium (Puppeteer). */
import fs from 'node:fs';
import path from 'node:path';
import { env } from '../../../config/env';
import { conflict } from '../../../lib/errors';
import { renderBody, renderFooter, renderHeader, RenderOptions, ReportBranding } from './report-html';
import { ReportData } from './report-types';

const logoFile = path.resolve('assets/report-logo.png');

export function branding(): ReportBranding {
  return {
    companyName: env.REPORT_COMPANY_NAME, labName: env.REPORT_LAB_NAME, address: env.REPORT_ADDRESS,
    formatNo: env.REPORT_FORMAT_NO, amendment: env.REPORT_AMENDMENT, disclaimer: env.REPORT_DISCLAIMER,
    decisionRule: env.REPORT_DECISION_RULE,
    logo: fs.existsSync(logoFile) ? `data:image/png;base64,${fs.readFileSync(logoFile).toString('base64')}` : null,
  };
}

/** One PDF at a time: a browser uses much memory. */
let queue: Promise<unknown> = Promise.resolve();

export function renderPdf(data: ReportData, options: RenderOptions): Promise<Buffer> {
  const job = queue.then(() => print(data, options));
  queue = job.catch(() => {});
  return job;
}

async function print(data: ReportData, options: RenderOptions): Promise<Buffer> {
  let browser: import('puppeteer').Browser | undefined;
  try {
    // Loaded only when needed, so the rest of the application starts without it.
    const { default: puppeteer } = await import('puppeteer');
    browser = await puppeteer.launch({
      headless: true,
      executablePath: env.PDF_BROWSER_PATH || undefined,
      args: env.PDF_BROWSER_NO_SANDBOX ? ['--no-sandbox'] : [],
    });
    const page = await browser.newPage();
    // The page needs neither scripts nor the network: everything is inline.
    await page.setJavaScriptEnabled(false);
    await page.setRequestInterception(true);
    page.on('request', (request) => {
      const url = request.url();
      void (url.startsWith('data:') || url === 'about:blank' ? request.continue() : request.abort());
    });
    await page.setContent(renderBody(data, options), { waitUntil: 'load', timeout: 60_000 });
    const pdf = await page.pdf({
      format: 'A4', printBackground: true, displayHeaderFooter: true, timeout: 60_000,
      headerTemplate: renderHeader(data, options), footerTemplate: renderFooter(options),
      margin: { top: '44mm', bottom: '27mm', left: '12mm', right: '12mm' },
    });
    return Buffer.from(pdf);
  } catch (e) {
    console.error('PDF generation failed:', e);
    throw conflict('The PDF could not be created. See the backend window for the reason (docs/PHASE7.md, "PDF engine").');
  } finally {
    await browser?.close().catch(() => {});
  }
}
