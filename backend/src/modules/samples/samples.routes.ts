import { Router, RequestHandler, Request } from 'express';
import { asyncHandler, idParam, parse } from '../../lib/http';
import { requestMeta } from '../../lib/context';
import { requirePermission } from '../../middleware/auth';
import { receiveFiles } from '../requests/upload';
import { attachmentParams } from '../requests/requests.validation';
import * as s from './samples.service';
import * as v from './samples.validation';

const view = requirePermission('samples.view');
const manage = requirePermission('samples.manage');
const remove = requirePermission('samples.delete');
const idOf = (req: Request) => parse(idParam, req.params).id;

const mayAttach: RequestHandler = (req, _res, next) => {
  Promise.resolve()
    .then(() => s.assertSampleVisible(req.user!, idOf(req)))
    .then(() => next(), next);
};

export const sampleRoutes = Router();

sampleRoutes.get('/', view, asyncHandler(async (req, res) => {
  res.json(await s.listSamples(req.user!, parse(v.sampleListQuery, req.query)));
}));
sampleRoutes.get('/receivable-requests', manage, asyncHandler(async (req, res) => {
  res.json({ data: await s.receivableRequests(req.user!) });
}));
sampleRoutes.get('/by-code/:code', view, asyncHandler(async (req, res) => {
  res.json({ data: await s.findByCode(req.user!, parse(v.codeParam, req.params).code) });
}));
sampleRoutes.get('/:id', view, asyncHandler(async (req, res) => {
  res.json({ data: await s.getSample(req.user!, idOf(req)) });
}));
sampleRoutes.get('/:id/qr', view, asyncHandler(async (req, res) => {
  res.json({ data: await s.sampleQr(req.user!, idOf(req)) });
}));
sampleRoutes.post('/', view, manage, asyncHandler(async (req, res) => {
  const input = parse(v.createSampleSchema, req.body);
  res.status(201).json({ data: await s.registerSample(req.user!, input, requestMeta(req)) });
}));
sampleRoutes.put('/:id', view, manage, asyncHandler(async (req, res) => {
  const id = idOf(req);
  res.json({ data: await s.updateSample(req.user!, id, parse(v.updateSampleSchema, req.body), requestMeta(req)) });
}));
sampleRoutes.post('/:id/actions', view, manage, asyncHandler(async (req, res) => {
  const id = idOf(req);
  res.json({ data: await s.sampleAction(req.user!, id, parse(v.sampleActionSchema, req.body), requestMeta(req)) });
}));
sampleRoutes.delete('/:id', view, remove, asyncHandler(async (req, res) => {
  const id = idOf(req);
  const body = parse(v.deleteSampleSchema, req.body);
  await s.deleteSample(req.user!, id, body.reason, body.version, requestMeta(req));
  res.status(204).end();
}));
sampleRoutes.post('/:id/attachments', view, manage, mayAttach, receiveFiles, asyncHandler(async (req, res) => {
  const files = (req.files as Express.Multer.File[] | undefined) ?? [];
  await s.addSampleAttachments(req.user!, idOf(req), files, requestMeta(req));
  res.status(201).end();
}));
sampleRoutes.get('/:id/attachments/:attachmentId', view, asyncHandler(async (req, res) => {
  const p = parse(attachmentParams, req.params);
  const file = await s.getSampleAttachment(req.user!, p.id, p.attachmentId);
  res.attachment(file.name);
  res.type(file.mimeType);
  await new Promise<void>((resolve, reject) => {
    res.sendFile(file.path, { dotfiles: 'allow' }, (err) => (err ? reject(err) : resolve()));
  });
}));
sampleRoutes.delete('/:id/attachments/:attachmentId', view, manage, asyncHandler(async (req, res) => {
  const p = parse(attachmentParams, req.params);
  await s.removeSampleAttachment(req.user!, p.id, p.attachmentId, requestMeta(req));
  res.status(204).end();
}));
