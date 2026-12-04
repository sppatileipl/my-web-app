import { Router } from 'express';
import { asyncHandler, parse } from '../../lib/http';
import { requirePermission } from '../../middleware/auth';
import * as issued from './issued.service';
import { childParams, issuedListQuery } from './reports.validation';

const view = requirePermission('reports.view_issued');

export const issuedReportRoutes = Router();

issuedReportRoutes.get('/', view, asyncHandler(async (req, res) => {
  res.json(await issued.listIssued(req.user!, parse(issuedListQuery, req.query)));
}));
issuedReportRoutes.get('/:id/files/:childId', view, asyncHandler(async (req, res) => {
  const p = parse(childParams, req.params);
  const file = await issued.getIssuedFile(req.user!, p.id, p.childId);
  res.attachment(file.name);
  res.type(file.mimeType);
  res.send(file.content);
}));
