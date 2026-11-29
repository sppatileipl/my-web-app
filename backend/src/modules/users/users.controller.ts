import { Request, Response } from 'express';
import { idParam, parse } from '../../lib/http';
import { requestMeta } from '../../lib/context';
import * as service from './users.service';
import * as v from './users.validation';

const idOf = (req: Request) => parse(idParam, req.params).id;

export const list = async (req: Request, res: Response) => {
  res.json(await service.listUsers(req.user!, parse(v.userListQuery, req.query)));
};
export const get = async (req: Request, res: Response) => {
  res.json({ data: await service.getUser(req.user!, idOf(req)) });
};
export const create = async (req: Request, res: Response) => {
  res.status(201).json({ data: await service.createUser(req.user!, parse(v.createUserSchema, req.body), requestMeta(req)) });
};
export const update = async (req: Request, res: Response) => {
  res.json({ data: await service.updateUser(req.user!, idOf(req), parse(v.updateUserSchema, req.body), requestMeta(req)) });
};
export const status = async (req: Request, res: Response) => {
  const body = parse(v.statusSchema, req.body);
  res.json({ data: await service.setStatus(req.user!, idOf(req), body.status, requestMeta(req)) });
};
export const resetPassword = async (req: Request, res: Response) => {
  const body = parse(v.adminResetSchema, req.body);
  await service.adminResetPassword(req.user!, idOf(req), body.password, requestMeta(req));
  res.status(204).end();
};
export const remove = async (req: Request, res: Response) => {
  await service.deleteUser(req.user!, idOf(req), requestMeta(req));
  res.status(204).end();
};
