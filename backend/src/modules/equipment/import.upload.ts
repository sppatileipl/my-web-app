import { RequestHandler } from 'express';
import multer from 'multer';
import { badRequest } from '../../lib/errors';
import { extensionOf, safeFileName } from '../requests/file-rules';

const MAX_BYTES = 1024 * 1024;

/** The CSV is read in memory and is never written to disk. */
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_BYTES, files: 1, fields: 0 },
  fileFilter: (_req, file, cb) => {
    if (extensionOf(safeFileName(file.originalname)) === 'csv') cb(null, true);
    else cb(badRequest('Choose a .csv file'));
  },
}).single('file');

export const receiveCsv: RequestHandler = (req, res, next) => {
  upload(req, res, (err: unknown) => {
    if (err instanceof multer.MulterError) {
      return next(badRequest(err.code === 'LIMIT_FILE_SIZE'
        ? 'The CSV file must be 1 MB or smaller'
        : 'Upload one CSV file in the "file" field'));
    }
    if (err) return next(err);
    if (!req.file) return next(badRequest('Choose a .csv file'));
    next();
  });
};
