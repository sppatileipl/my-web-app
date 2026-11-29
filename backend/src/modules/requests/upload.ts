import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { RequestHandler } from 'express';
import multer from 'multer';
import { env } from '../../config/env';
import { badRequest } from '../../lib/errors';
import { extensionOf, FILE_TYPES, MAX_FILES_PER_UPLOAD, safeFileName } from './file-rules';

export const uploadRoot = path.resolve(env.UPLOAD_DIR);
fs.mkdirSync(uploadRoot, { recursive: true });

/** Files are saved under random names, so user input never forms a path. */
const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, uploadRoot),
  filename: (_req, _file, cb) => cb(null, crypto.randomUUID()),
});

interface ReceiverOptions { maxFiles: number; fields: number; extensions: string[] }

/** Multer middleware for the "files" field with a limit on count, size, text fields and type. */
export function createReceiver({ maxFiles, fields, extensions }: ReceiverOptions): RequestHandler {
  const upload = multer({
    storage,
    limits: { fileSize: env.MAX_UPLOAD_MB * 1024 * 1024, files: maxFiles, fields, fieldSize: 4096 },
    fileFilter: (_req, file, cb) => {
      if (extensions.includes(extensionOf(safeFileName(file.originalname)))) cb(null, true);
      else cb(badRequest(`File type not allowed. Allowed: ${extensions.join(', ')}`));
    },
  }).array('files', maxFiles);

  return (req, res, next) => {
    upload(req, res, (err: unknown) => {
      if (!err) return next();
      if (err instanceof multer.MulterError) {
        return next(badRequest(err.code === 'LIMIT_FILE_SIZE'
          ? `Each file must be ${env.MAX_UPLOAD_MB} MB or smaller`
          : `Upload at most ${maxFiles} files at a time using the "files" field`));
      }
      next(err);
    });
  };
}

export const receiveFiles = createReceiver({ maxFiles: MAX_FILES_PER_UPLOAD, fields: 0, extensions: Object.keys(FILE_TYPES) });

export const filePath = (storedName: string) => path.join(uploadRoot, path.basename(storedName));

export const removeFiles = (files: { path: string }[]) =>
  Promise.all(files.map((f) => fs.promises.unlink(f.path).catch(() => {})));
