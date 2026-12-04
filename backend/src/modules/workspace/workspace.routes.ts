import { Router } from 'express';
import { asyncHandler, parse } from '../../lib/http';
import { search } from './search.service';
import { myWork } from './mywork.service';
import { searchQuery } from './workspace.validation';

/** Every signed-in user may call these; each part of the answer follows the user's permissions. */
export const searchRoutes = Router();
searchRoutes.get('/', asyncHandler(async (req, res) => {
  const { q } = parse(searchQuery, req.query);
  res.json({ data: await search(req.user!, q) });
}));

export const myWorkRoutes = Router();
myWorkRoutes.get('/', asyncHandler(async (req, res) => {
  res.json({ data: await myWork(req.user!) });
}));
