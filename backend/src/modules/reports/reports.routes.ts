import { Router, Request, RequestHandler } from 'express';
import { asyncHandler, idParam, parse } from '../../lib/http';
import { requestMeta } from '../../lib/context';
import { requirePermission } from '../../middleware/auth';
import { createReceiver } from '../requests/upload';
import * as reports from './reports.service';
import * as files from './files.service';
import * as digital from './digital/digital.service';
import * as v from './reports.validation';
import { MAX_REVISION_FILES, REPORT_EXTENSIONS } from './reports.policy';

const view = requirePermission('reports.view');
// Services also check that an engineer changes only their own reports.
const prepare = requirePermission('reports.prepare');
const idOf = (req: Request) => parse(idParam, req.params).id;

const mayUpload: RequestHandler = (req, _res, next) => {
  Promise.resolve().then(() => files.assertMayUpload(req.user!, idOf(req))).then(() => next(), next);
};
const receiveRevision = createReceiver({ maxFiles: MAX_REVISION_FILES, fields: 2, extensions: REPORT_EXTENSIONS });

export const reportRoutes = Router();

reportRoutes.get('/', view, asyncHandler(async (req, res) => {
  res.json(await reports.listReports(req.user!, parse(v.reportListQuery, req.query)));
}));
reportRoutes.get('/form-options', view, prepare, asyncHandler(async (_req, res) => {
  res.json({ data: await reports.formOptions() });
}));
reportRoutes.get('/sample-jobs/:id', view, prepare, asyncHandler(async (req, res) => {
  res.json({ data: await reports.sampleJobs(idOf(req)) });
}));
reportRoutes.get('/:id', view, asyncHandler(async (req, res) => {
  res.json({ data: await reports.getReport(req.user!, idOf(req)) });
}));
reportRoutes.post('/', view, prepare, asyncHandler(async (req, res) => {
  const input = parse(v.createReportSchema, req.body);
  res.status(201).json({ data: await reports.createReport(req.user!, input, requestMeta(req)) });
}));
reportRoutes.put('/:id', view, prepare, asyncHandler(async (req, res) => {
  const id = idOf(req);
  await reports.updateReport(req.user!, id, parse(v.updateReportSchema, req.body), requestMeta(req));
  res.status(204).end();
}));
reportRoutes.post('/:id/versions', view, prepare, mayUpload, receiveRevision, asyncHandler(async (req, res) => {
  const uploaded = (req.files as Express.Multer.File[] | undefined) ?? [];
  await files.addRevision(req.user!, idOf(req), uploaded, req.body ?? {}, requestMeta(req));
  res.status(201).end();
}));
reportRoutes.get('/:id/preview', view, prepare, asyncHandler(async (req, res) => {
  const out = await digital.preview(req.user!, idOf(req));
  res.attachment(out.name);
  res.type('application/pdf');
  res.send(out.pdf);
}));
reportRoutes.post('/:id/generate', view, prepare, asyncHandler(async (req, res) => {
  const id = idOf(req);
  await digital.generate(req.user!, id, parse(v.generateSchema, req.body), requestMeta(req));
  res.status(201).end();
}));
reportRoutes.get('/:id/files/:childId', view, asyncHandler(async (req, res) => {
  const p = parse(v.childParams, req.params);
  const file = await files.getFile(p.id, p.childId);
  // Always sent as a download, never rendered inside the application origin.
  res.attachment(file.name);
  res.type(file.mimeType);
  await new Promise<void>((resolve, reject) => {
    res.sendFile(file.path, { dotfiles: 'allow' }, (err) => (err ? reject(err) : resolve()));
  });
}));

for (const [path, permission, run] of [
  ['return', 'reports.review', reports.returnReport],
  ['cancel', 'reports.manage_all', reports.cancelReport],
] as const) {
  reportRoutes.post(`/:id/${path}`, view, requirePermission(permission), asyncHandler(async (req, res) => {
    const id = idOf(req);
    const b = parse(v.reasonSchema, req.body);
    await run(req.user!, id, b.reason, b.version, requestMeta(req));
    res.status(204).end();
  }));
}
reportRoutes.post('/:id/submit', view, prepare, asyncHandler(async (req, res) => {
  const id = idOf(req);
  await reports.submitReport(req.user!, id, parse(v.versionSchema, req.body).version, requestMeta(req));
  res.status(204).end();
}));
reportRoutes.delete('/:id', view, requirePermission('reports.manage_all'), asyncHandler(async (req, res) => {
  const id = idOf(req);
  const b = parse(v.reasonSchema, req.body);
  await reports.deleteReport(req.user!, id, b.reason, b.version, requestMeta(req));
  res.status(204).end();
}));
