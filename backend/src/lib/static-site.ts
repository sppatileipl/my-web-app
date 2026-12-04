/**
 * Serves the built frontend from the API server, for an installation without nginx (for example one
 * Windows computer). Used only when SERVE_FRONTEND_DIR is set.
 */
import fs from 'node:fs';
import path from 'node:path';
import express, { Express } from 'express';
import { isPageRequest } from './page-request';

export function serveFrontend(app: Express, directory: string) {
  const root = path.resolve(directory);
  const index = path.join(root, 'index.html');
  if (!fs.existsSync(index)) {
    throw new Error(`SERVE_FRONTEND_DIR: ${index} was not found. Run "npm run build" in the frontend folder.`);
  }
  app.use(express.static(root, { index: false, dotfiles: 'ignore' }));
  app.use((req, res, next) => (isPageRequest(req.method, req.path) ? res.sendFile(index) : next()));
}
