import { Request } from 'express';

export interface AuthUser {
  id: number;
  fullName: string;
  email: string;
  roleCode: string;
  roleName: string;
  departmentId: number | null;
  departmentName: string | null;
  language: string;
  mustChangePassword: boolean;
  sessionId: string;
  permissions: string[];
}

export interface RequestMeta { ip: string | null; userAgent: string | null }

export const requestMeta = (req: Request): RequestMeta => ({
  ip: req.ip?.slice(0, 45) ?? null,
  userAgent: req.get('user-agent')?.slice(0, 255) ?? null,
});

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request { user?: AuthUser }
  }
}
