/** Turns the report HTML into a PDF with headless Chromium (Puppeteer). */
import fs from 'node:fs';
import path from 'node:path';
import { ReportTexts } from '../../settings/settings.policy';
import { env } from '../../../config/env';
import { conflict } from '../../../lib/errors';
import { renderBody, renderFooter, renderHeader, RenderOptions, ReportBranding } from './report-html';
import { ReportData } from './report-types';

const logoFile = path.resolve('assets/report-logo.png');
const nablLogoFile = path.resolve('assets/report-nabl-logo.png');

const dataUri = (file: string) =>
  (fs.existsSync(file) ? `data:image/png;base64,${fs.readFileSync(file).toString('base64')}` : null);

export function branding(texts: ReportTexts): ReportBranding {
  return { ...texts, logo: dataUri(logoFile), nablLogo: dataUri(nablLogoFile) };
}

/** One PDF at a time: a browser uses much memory. */
let queue: Promise<unknown> = Promise.resolve();

export const renderPdf = (data: ReportData, options: RenderOptions): Promise<Buffer> =>
  htmlToPdf(renderBody(data, options), {
    format: 'A4', printBackground: true, displayHeaderFooter: true,
    headerTemplate: renderHeader(data, options), footerTemplate: renderFooter(options, data.printFormat),
    margin: { top: '50mm', bottom: '28mm', left: '12mm', right: '12mm' },
  });

/** Prints self-contained HTML. Also used for exported tables. */
export function htmlToPdf(html: string, pdfOptions: import('puppeteer').PDFOptions): Promise<Buffer> {
  const job = queue.then(() => print(html, pdfOptions));
  queue = job.catch(() => {});
  return job;
}

async function print(html: string, pdfOptions: import('puppeteer').PDFOptions): Promise<Buffer> {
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
    await page.setContent(html, { waitUntil: 'load', timeout: 60_000 });
    const pdf = await page.pdf({ ...pdfOptions, timeout: 60_000 });
    return Buffer.from(pdf);
  } catch (e) {
    console.error('PDF generation failed:', e);
    throw conflict('The PDF could not be created. See the backend window for the reason (docs/PHASE7.md, "PDF engine").');
  } finally {
    await browser?.close().catch(() => {});
  }
}
