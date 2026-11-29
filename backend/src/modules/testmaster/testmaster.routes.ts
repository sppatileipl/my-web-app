import { Router, Request } from 'express';
import { z } from 'zod';
import { asyncHandler, idParam, parse } from '../../lib/http';
import { AuthUser, RequestMeta, requestMeta } from '../../lib/context';
import { requirePermission } from '../../middleware/auth';
import * as masters from './masters.service';
import * as templates from './templates.service';
import * as v from './testmaster.validation';

const view = requirePermission('testmaster.view');
const manage = requirePermission('testmaster.manage');
const idOf = (req: Request) => parse(idParam, req.params).id;

/** List, create, replace and soft delete for one master table. */
function masterRouter<S extends z.ZodTypeAny>(
  schema: S,
  list: (q: z.output<typeof v.masterListQuery>) => Promise<unknown>,
  save: (actor: AuthUser, id: number | null, input: z.output<S>, meta: RequestMeta) => Promise<unknown>,
  remove: (actor: AuthUser, id: number, meta: RequestMeta) => Promise<unknown>,
) {
  const router = Router();
  router.get('/', view, asyncHandler(async (req, res) => {
    res.json(await list(parse(v.masterListQuery, req.query)));
  }));
  router.post('/', view, manage, asyncHandler(async (req, res) => {
    res.status(201).json({ data: await save(req.user!, null, parse(schema, req.body), requestMeta(req)) });
  }));
  router.put('/:id', view, manage, asyncHandler(async (req, res) => {
    const id = idOf(req);
    res.json({ data: await save(req.user!, id, parse(schema, req.body), requestMeta(req)) });
  }));
  router.delete('/:id', view, manage, asyncHandler(async (req, res) => {
    await remove(req.user!, idOf(req), requestMeta(req));
    res.status(204).end();
  }));
  return router;
}

export const testTypeRoutes = masterRouter(v.typeSchema, masters.listTypes, masters.saveType, masters.deleteType);
export const testStandardRoutes =
  masterRouter(v.standardSchema, masters.listStandards, masters.saveStandard, masters.deleteStandard);
export const testMethodRoutes = masterRouter(v.methodSchema, masters.listMethods, masters.saveMethod, masters.deleteMethod);

export const testTemplateRoutes = Router();
testTemplateRoutes.get('/', view, asyncHandler(async (req, res) => {
  res.json(await templates.list(parse(v.templateListQuery, req.query)));
}));
testTemplateRoutes.get('/:id', view, asyncHandler(async (req, res) => {
  res.json({ data: await templates.get(idOf(req)) });
}));
testTemplateRoutes.post('/', view, manage, asyncHandler(async (req, res) => {
  const input = parse(v.createTemplateSchema, req.body);
  res.status(201).json({ data: await templates.create(req.user!, input, requestMeta(req)) });
}));
testTemplateRoutes.put('/:id', view, manage, asyncHandler(async (req, res) => {
  const id = idOf(req);
  const input = parse(v.updateTemplateSchema, req.body);
  res.json({ data: await templates.update(req.user!, id, input, requestMeta(req)) });
}));
testTemplateRoutes.post('/:id/evaluate', view, asyncHandler(async (req, res) => {
  const id = idOf(req);
  res.json({ data: await templates.tryOut(id, parse(v.evaluateSchema, req.body)) });
}));
testTemplateRoutes.post('/:id/activate', view, manage, asyncHandler(async (req, res) => {
  const id = idOf(req);
  const { version } = parse(v.versionSchema, req.body);
  res.json({ data: await templates.activate(req.user!, id, version, requestMeta(req)) });
}));
testTemplateRoutes.post('/:id/retire', view, manage, asyncHandler(async (req, res) => {
  const id = idOf(req);
  const { version } = parse(v.versionSchema, req.body);
  res.json({ data: await templates.retire(req.user!, id, version, requestMeta(req)) });
}));
testTemplateRoutes.post('/:id/revisions', view, manage, asyncHandler(async (req, res) => {
  res.status(201).json({ data: await templates.newRevision(req.user!, idOf(req), requestMeta(req)) });
}));
testTemplateRoutes.post('/:id/copy', view, manage, asyncHandler(async (req, res) => {
  const id = idOf(req);
  const input = parse(v.copySchema, req.body);
  res.status(201).json({ data: await templates.copy(req.user!, id, input, requestMeta(req)) });
}));
testTemplateRoutes.delete('/:id', view, manage, asyncHandler(async (req, res) => {
  const id = idOf(req);
  const { version } = parse(v.versionSchema, req.body);
  await templates.remove(req.user!, id, version, requestMeta(req));
  res.status(204).end();
}));
