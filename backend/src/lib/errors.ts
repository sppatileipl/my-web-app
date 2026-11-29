export class AppError extends Error {
  constructor(public status: number, public code: string, message: string, public details?: unknown) {
    super(message);
  }
}
export const badRequest = (m: string, d?: unknown) => new AppError(400, 'BAD_REQUEST', m, d);
export const unauthorized = (m = 'Please sign in again') => new AppError(401, 'UNAUTHORIZED', m);
export const forbidden = (m = 'You do not have permission for this action') => new AppError(403, 'FORBIDDEN', m);
export const notFound = (what: string) => new AppError(404, 'NOT_FOUND', `${what} not found`);
export const conflict = (m: string) => new AppError(409, 'CONFLICT', m);
