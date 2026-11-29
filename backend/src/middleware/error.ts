import { ErrorRequestHandler } from 'express';
import { ZodError } from 'zod';
import { Prisma } from '@prisma/client';
import { AppError } from '../lib/errors';

export const errorHandler: ErrorRequestHandler = (err, _req, res, next) => {
  // A failed file download may already have started; let Express close the connection.
  if (res.headersSent) return next(err);
  const send = (status: number, code: string, message: string, details?: unknown) =>
    res.status(status).json({ error: { code, message, details } });

  if (err instanceof ZodError) {
    return send(400, 'VALIDATION_ERROR', 'Please correct the highlighted fields',
      err.issues.map((i) => ({ field: i.path.join('.'), message: i.message })));
  }
  if (err instanceof AppError) return send(err.status, err.code, err.message, err.details);
  if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
    return send(409, 'CONFLICT', 'A record with the same unique value already exists');
  }
  if (err?.type === 'entity.parse.failed') return send(400, 'BAD_REQUEST', 'Invalid JSON body');
  if (err?.type === 'entity.too.large') return send(413, 'PAYLOAD_TOO_LARGE', 'Request body is too large');
  console.error(err);
  return send(500, 'INTERNAL_ERROR', 'Something went wrong. Please try again.');
};
