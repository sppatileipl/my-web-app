import path from 'node:path';

/** A page address of the application, as opposed to an API call or a missing file. */
export const isPageRequest = (method: string, urlPath: string) =>
  method === 'GET' && !/^\/api(\/|$)/i.test(urlPath) && !path.posix.extname(urlPath);
