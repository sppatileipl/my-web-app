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
const upload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, uploadRoot),
    filename: (_req, _file, cb) => cb(null, crypto.randomUUID()),
  }),
  limits: { fileSize: env.MAX_UPLOAD_MB * 1024 * 1024, files: MAX_FILES_PER_UPLOAD, fields: 0, parts: MAX_FILES_PER_UPLOAD },
  fileFilter: (_req, file, cb) => {
    if (FILE_TYPES[extensionOf(safeFileName(file.originalname))]) cb(null, true);
    else cb(badRequest(`File type not allowed. Allowed: ${Object.keys(FILE_TYPES).join(', ')}`));
  },
}).array('files', MAX_FILES_PER_UPLOAD);

export const receiveFiles: RequestHandler = (req, res, next) => {
  upload(req, res, (err: unknown) => {
    if (!err) return next();
    if (err instanceof multer.MulterError) {
      return next(badRequest(err.code === 'LIMIT_FILE_SIZE'
        ? `Each file must be ${env.MAX_UPLOAD_MB} MB or smaller`
        : `Upload at most ${MAX_FILES_PER_UPLOAD} files at a time using the "files" field`));
    }
    next(err);
  });
};

export const filePath = (storedName: string) => path.join(uploadRoot, path.basename(storedName));

export const removeFiles = (files: { path: string }[]) =>
  Promise.all(files.map((f) => fs.promises.unlink(f.path).catch(() => {})));
