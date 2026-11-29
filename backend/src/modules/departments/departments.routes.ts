import { Router } from 'express';
import { asyncHandler, idParam, parse } from '../../lib/http';
import { requestMeta } from '../../lib/context';
import { requirePermission } from '../../middleware/auth';
import * as s from './departments.service';
import * as v from './departments.validation';

export const departmentRoutes = Router();
const view = requirePermission('departments.view');
const manage = requirePermission('departments.manage');

departmentRoutes.get('/', view, asyncHandler(async (req, res) => {
  res.json(await s.listDepartments(parse(v.departmentListQuery, req.query)));
}));
departmentRoutes.post('/', manage, asyncHandler(async (req, res) => {
  res.status(201).json({ data: await s.createDepartment(req.user!, parse(v.createDepartmentSchema, req.body), requestMeta(req)) });
}));
departmentRoutes.patch('/:id', manage, asyncHandler(async (req, res) => {
  const { id } = parse(idParam, req.params);
  res.json({ data: await s.updateDepartment(req.user!, id, parse(v.updateDepartmentSchema, req.body), requestMeta(req)) });
}));
departmentRoutes.delete('/:id', manage, asyncHandler(async (req, res) => {
  await s.deleteDepartment(req.user!, parse(idParam, req.params).id, requestMeta(req));
  res.status(204).end();
}));
