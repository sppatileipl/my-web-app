import { Router, Request, RequestHandler } from 'express';
import { asyncHandler, idParam, parse } from '../../lib/http';
import { requestMeta } from '../../lib/context';
import { requirePermission } from '../../middleware/auth';
import { receiveFiles } from '../requests/upload';
import * as jobs from './jobs.service';
import * as work from './work.service';
import * as files from './files.service';
import * as v from './jobs.validation';

const view = requirePermission('jobs.view');
const assign = requirePermission('jobs.assign');
// Services also check that an engineer works only on jobs assigned to them.
const perform = requirePermission('results.enter');
const idOf = (req: Request) => parse(idParam, req.params).id;
const childOf = (req: Request) => parse(v.childParams, req.params);

const mayAttach: RequestHandler = (req, _res, next) => {
  Promise.resolve().then(() => files.assertMayAttach(req.user!, idOf(req))).then(() => next(), next);
};

export const testJobRoutes = Router();

testJobRoutes.get('/', view, asyncHandler(async (req, res) => {
  res.json(await jobs.listJobs(req.user!, parse(v.jobListQuery, req.query)));
}));
testJobRoutes.get('/calendar', view, asyncHandler(async (req, res) => {
  res.json(await jobs.calendar(parse(v.calendarQuery, req.query)));
}));
testJobRoutes.get('/engineers', view, asyncHandler(async (_req, res) => {
  res.json({ data: await jobs.engineers() });
}));
testJobRoutes.get('/form-options', view, assign, asyncHandler(async (_req, res) => {
  res.json({ data: await jobs.formOptions() });
}));
testJobRoutes.get('/conflicts', view, assign, asyncHandler(async (req, res) => {
  res.json({ data: await jobs.conflicts(parse(v.conflictQuery, req.query)) });
}));
testJobRoutes.get('/:id', view, asyncHandler(async (req, res) => {
  res.json({ data: await jobs.getJob(req.user!, idOf(req)) });
}));
testJobRoutes.post('/', view, assign, asyncHandler(async (req, res) => {
  const input = parse(v.createJobSchema, req.body);
  res.status(201).json({ data: await jobs.createJob(req.user!, input, requestMeta(req)) });
}));
testJobRoutes.put('/:id', view, assign, asyncHandler(async (req, res) => {
  const id = idOf(req);
  await jobs.updateJob(req.user!, id, parse(v.updateJobSchema, req.body), requestMeta(req));
  res.status(204).end();
}));
testJobRoutes.post('/:id/cancel', view, assign, asyncHandler(async (req, res) => {
  const id = idOf(req);
  const b = parse(v.reasonSchema, req.body);
  await jobs.cancelJob(req.user!, id, b.reason, b.version, requestMeta(req));
  res.status(204).end();
}));
testJobRoutes.post('/:id/reopen', view, assign, asyncHandler(async (req, res) => {
  const id = idOf(req);
  const b = parse(v.reasonSchema, req.body);
  await jobs.reopenJob(req.user!, id, b.reason, b.version, requestMeta(req));
  res.status(204).end();
}));
testJobRoutes.delete('/:id', view, assign, asyncHandler(async (req, res) => {
  const id = idOf(req);
  const b = parse(v.reasonSchema, req.body);
  await jobs.deleteJob(req.user!, id, b.reason, b.version, requestMeta(req));
  res.status(204).end();
}));

testJobRoutes.post('/:id/timer', view, perform, asyncHandler(async (req, res) => {
  const id = idOf(req);
  await work.timer(req.user!, id, parse(v.timerSchema, req.body), requestMeta(req));
  res.status(204).end();
}));
testJobRoutes.put('/:id/results', view, perform, asyncHandler(async (req, res) => {
  const id = idOf(req);
  await work.saveResults(req.user!, id, parse(v.resultsSchema, req.body), requestMeta(req));
  res.status(204).end();
}));
testJobRoutes.post('/:id/submit', view, perform, asyncHandler(async (req, res) => {
  const id = idOf(req);
  await work.submit(req.user!, id, parse(v.versionSchema, req.body).version, requestMeta(req));
  res.status(204).end();
}));
testJobRoutes.post('/:id/logs', view, perform, asyncHandler(async (req, res) => {
  const id = idOf(req);
  await work.addLog(req.user!, id, parse(v.logSchema, req.body), requestMeta(req));
  res.status(201).end();
}));
testJobRoutes.delete('/:id/logs/:childId', view, perform, asyncHandler(async (req, res) => {
  const p = childOf(req);
  await work.removeLog(req.user!, p.id, p.childId, requestMeta(req));
  res.status(204).end();
}));
testJobRoutes.post('/:id/attachments', view, perform, mayAttach, receiveFiles, asyncHandler(async (req, res) => {
  const uploaded = (req.files as Express.Multer.File[] | undefined) ?? [];
  await files.addFiles(req.user!, idOf(req), uploaded, requestMeta(req));
  res.status(201).end();
}));
testJobRoutes.get('/:id/attachments/:childId', view, asyncHandler(async (req, res) => {
  const p = childOf(req);
  const file = await files.getFile(p.id, p.childId);
  // Always sent as a download, never rendered inside the application origin.
  res.attachment(file.name);
  res.type(file.mimeType);
  await new Promise<void>((resolve, reject) => {
    res.sendFile(file.path, { dotfiles: 'allow' }, (err) => (err ? reject(err) : resolve()));
  });
}));
testJobRoutes.delete('/:id/attachments/:childId', view, perform, asyncHandler(async (req, res) => {
  const p = childOf(req);
  await files.removeFile(req.user!, p.id, p.childId, requestMeta(req));
  res.status(204).end();
}));
