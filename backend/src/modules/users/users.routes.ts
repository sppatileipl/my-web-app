import { Router } from 'express';
import { asyncHandler } from '../../lib/http';
import { requirePermission } from '../../middleware/auth';
import * as c from './users.controller';

export const userRoutes = Router();
const view = requirePermission('users.view');
const manage = requirePermission('users.manage');

userRoutes.get('/', view, asyncHandler(c.list));
userRoutes.get('/:id', view, asyncHandler(c.get));
userRoutes.post('/', manage, asyncHandler(c.create));
userRoutes.patch('/:id', manage, asyncHandler(c.update));
userRoutes.patch('/:id/status', manage, asyncHandler(c.status));
userRoutes.post('/:id/reset-password', manage, asyncHandler(c.resetPassword));
userRoutes.delete('/:id', manage, asyncHandler(c.remove));
