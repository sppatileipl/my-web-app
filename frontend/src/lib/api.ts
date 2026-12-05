export interface Permissioned { permissions: string[] }
export interface SessionUser extends Permissioned {
  id: number; fullName: string; email: string; roleCode: string; roleName: string;
  departmentId: number | null; departmentName: string | null; language: 'en' | 'mr'; mustChangePassword: boolean;
}
export interface Page<T> { data: T[]; meta: { page: number; pageSize: number; total: number } }

export class ApiError extends Error {
  constructor(public status: number, public code: string, message: string, public details?: { field: string; message: string }[]) {
    super(message);
  }
}

/** The access token is held in memory only, never in browser storage. */
let accessToken: string | null = null;
let onSessionLost: () => void = () => {};
export const setSessionLostHandler = (fn: () => void) => { onSessionLost = fn; };
export const clearToken = () => { accessToken = null; };

function send(path: string, method: string, body?: unknown): Promise<Response> {
  // For file uploads the browser sets the multipart Content-Type itself.
  const isForm = body instanceof FormData;
  return fetch(`/api/v1${path}`, {
    method,
    credentials: 'same-origin',
    headers: {
      'X-Requested-With': 'testlab',
      ...(body !== undefined && !isForm ? { 'Content-Type': 'application/json' } : {}),
      ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
    },
    body: isForm ? body : body !== undefined ? JSON.stringify(body) : undefined,
  });
}

async function toError(res: Response): Promise<ApiError> {
  const json = await res.json().catch(() => null);
  return new ApiError(res.status, json?.error?.code ?? 'ERROR', json?.error?.message ?? 'Request failed', json?.error?.details);
}

async function raw<T>(path: string, method: string, body?: unknown): Promise<T> {
  const res = await send(path, method, body);
  if (!res.ok) throw await toError(res);
  // Some endpoints answer with an empty body (201 or 204).
  const text = await res.text();
  return (text ? JSON.parse(text) : undefined) as T;
}

let refreshing: Promise<SessionUser> | null = null;

/**
 * Refresh tokens are single-use. One in-flight promise (this tab) plus a Web Lock
 * (across tabs) prevents two refreshes from sending the same token.
 */
export function refreshSession(): Promise<SessionUser> {
  const run = async () => {
    const r = await raw<{ data: { accessToken: string; user: SessionUser } }>('/auth/refresh', 'POST');
    accessToken = r.data.accessToken;
    return r.data.user;
  };
  refreshing ??= (async () => (navigator.locks ? await navigator.locks.request('testlab-refresh', run) : await run()))()
    .finally(() => { refreshing = null; });
  return refreshing;
}

export async function api<T>(path: string, method = 'GET', body?: unknown): Promise<T> {
  try {
    return await raw<T>(path, method, body);
  } catch (e) {
    if (!(e instanceof ApiError) || e.status !== 401 || path.startsWith('/auth/login')) throw e;
    try { await refreshSession(); } catch (re) { onSessionLost(); throw re; }
    return raw<T>(path, method, body);
  }
}

/** Files need the Authorization header, so they cannot be plain links. */
export async function fetchFile(path: string): Promise<Blob> {
  let res = await send(path, 'GET');
  if (res.status === 401) {
    try { await refreshSession(); } catch (e) { onSessionLost(); throw e; }
    res = await send(path, 'GET');
  }
  if (!res.ok) throw await toError(res);
  return res.blob();
}

/** Saves a file to the user's downloads. */
export function saveBlob(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = fileName; a.click();
  URL.revokeObjectURL(url);
}

export async function downloadFile(path: string, fileName: string): Promise<void> {
  saveBlob(await fetchFile(path), fileName);
}

/** Loads every page of a list endpoint (100 rows per request). */
export async function fetchAll<T>(path: string, params: Record<string, string | number | undefined>): Promise<T[]> {
  const out: T[] = [];
  for (let page = 1; ; page++) {
    const r = await api<Page<T>>(`${path}?${qs({ ...params, page, pageSize: 100 })}`);
    out.push(...r.data);
    if (!r.data.length || out.length >= r.meta.total) return out;
  }
}

export async function login(email: string, password: string): Promise<SessionUser> {
  const r = await raw<{ data: { accessToken: string; user: SessionUser } }>('/auth/login', 'POST', { email, password });
  accessToken = r.data.accessToken;
  return r.data.user;
}

export const qs = (params: Record<string, string | number | undefined>) => {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== '') p.set(k, String(v));
  return p.toString();
};

export const errorText = (e: unknown) =>
  e instanceof ApiError
    ? [e.message, ...(e.details?.map((d) => `${d.field}: ${d.message}`) ?? [])].join(' — ')
    : 'Cannot reach the server';
