import { Router, RequestHandler } from 'express';
import { asyncHandler, idParam, parse } from '../../lib/http';
import { requirePermission } from '../../middleware/auth';
import { forbidden } from '../../lib/errors';
import { receiveFiles } from './upload';
import { canViewAny } from './requests.policy';
import { assertCanAttach } from './requests.service';
import * as c from './requests.controller';

const view: RequestHandler = (req, _res, next) => (canViewAny(req.user!) ? next() : next(forbidden()));
const create = requirePermission('requests.create');

const mayAttach: RequestHandler = (req, _res, next) => {
  Promise.resolve()
    .then(() => assertCanAttach(req.user!, parse(idParam, req.params).id))
    .then(() => next(), next);
};

export const requestRoutes = Router();
requestRoutes.get('/', view, asyncHandler(c.list));
requestRoutes.get('/options', create, asyncHandler(c.options));
requestRoutes.get('/product-options', create, asyncHandler(c.productOptions));
requestRoutes.get('/:id', view, asyncHandler(c.get));
requestRoutes.post('/', create, asyncHandler(c.create));
requestRoutes.put('/:id', create, asyncHandler(c.update));
// Each action is authorised against the workflow rules in the service.
requestRoutes.post('/:id/actions', view, asyncHandler(c.action));
requestRoutes.delete('/:id', view, asyncHandler(c.remove));
requestRoutes.post('/:id/comments', view, requirePermission('requests.comment'), asyncHandler(c.comment));
requestRoutes.post('/:id/attachments', view, create, mayAttach, receiveFiles, asyncHandler(c.upload));
requestRoutes.get('/:id/attachments/:attachmentId', view, asyncHandler(c.download));
requestRoutes.delete('/:id/attachments/:attachmentId', view, create, asyncHandler(c.removeAttachment));
