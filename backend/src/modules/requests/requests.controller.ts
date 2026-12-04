import { Request, Response } from 'express';
import { idParam, parse } from '../../lib/http';
import { requestMeta } from '../../lib/context';
import * as service from './requests.service';
import * as v from './requests.validation';

const idOf = (req: Request) => parse(idParam, req.params).id;

export const list = async (req: Request, res: Response) => {
  res.json(await service.listRequests(req.user!, parse(v.requestListQuery, req.query)));
};
export const options = async (req: Request, res: Response) => {
  res.json({ data: await service.formOptions(req.user!) });
};
export const productOptions = async (req: Request, res: Response) => {
  const { q } = parse(v.productOptionsQuery, req.query);
  res.json({ data: await service.productOptions(q) });
};
export const get = async (req: Request, res: Response) => {
  res.json({ data: await service.getRequest(req.user!, idOf(req)) });
};
export const create = async (req: Request, res: Response) => {
  const input = parse(v.createRequestSchema, req.body);
  res.status(201).json({ data: await service.createRequest(req.user!, input, requestMeta(req)) });
};
export const update = async (req: Request, res: Response) => {
  const id = idOf(req);
  const input = parse(v.updateRequestSchema, req.body);
  res.json({ data: await service.updateRequest(req.user!, id, input, requestMeta(req)) });
};
export const action = async (req: Request, res: Response) => {
  const id = idOf(req);
  res.json({ data: await service.performAction(req.user!, id, parse(v.actionSchema, req.body), requestMeta(req)) });
};
export const remove = async (req: Request, res: Response) => {
  await service.deleteRequest(req.user!, idOf(req), requestMeta(req));
  res.status(204).end();
};
export const comment = async (req: Request, res: Response) => {
  const id = idOf(req);
  await service.addComment(req.user!, id, parse(v.commentSchema, req.body).body, requestMeta(req));
  res.status(201).end();
};
export const upload = async (req: Request, res: Response) => {
  const files = (req.files as Express.Multer.File[] | undefined) ?? [];
  await service.addAttachments(req.user!, idOf(req), files, requestMeta(req));
  res.status(201).end();
};
export const download = async (req: Request, res: Response) => {
  const p = parse(v.attachmentParams, req.params);
  const file = await service.getAttachment(req.user!, p.id, p.attachmentId);
  // Always sent as a download, never rendered inside the application origin.
  res.attachment(file.name);
  res.type(file.mimeType);
  await new Promise<void>((resolve, reject) => {
    res.sendFile(file.path, { dotfiles: 'allow' }, (err) => (err ? reject(err) : resolve()));
  });
};
export const removeAttachment = async (req: Request, res: Response) => {
  const p = parse(v.attachmentParams, req.params);
  await service.removeAttachment(req.user!, p.id, p.attachmentId, requestMeta(req));
  res.status(204).end();
};
