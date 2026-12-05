import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { api, ApiError, errorText, login, qs, setSessionLostHandler } from '../lib/api';

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const user = { id: 1, fullName: 'A', email: 'a@x.test', permissions: [] };

describe('qs', () => {
  it('drops empty and undefined values and encodes the rest', () => {
    expect(qs({ a: 1, b: '', c: undefined, d: 'x y&z' })).toBe('a=1&d=x+y%26z');
  });
});

describe('errorText', () => {
  it('joins the message and field details', () => {
    const e = new ApiError(400, 'VALIDATION', 'Invalid input', [{ field: 'email', message: 'Required' }]);
    expect(errorText(e)).toBe('Invalid input — email: Required');
  });

  it('reports network errors plainly', () => {
    expect(errorText(new TypeError('fetch failed'))).toBe('Cannot reach the server');
  });
});

describe('api', () => {
  const fetchMock = vi.fn<typeof fetch>();
  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
    vi.stubGlobal('navigator', {}); // no Web Locks: the in-tab promise is used
  });
  afterEach(() => vi.unstubAllGlobals());

  it('sends the CSRF header and the access token', async () => {
    fetchMock.mockResolvedValueOnce(json(200, { data: { accessToken: 'tok1', user } }));
    await login('a@x.test', 'pw');
    fetchMock.mockResolvedValueOnce(json(200, { data: 1 }));
    await api('/things');
    const headers = fetchMock.mock.calls[1][1]!.headers as Record<string, string>;
    expect(headers['X-Requested-With']).toBe('testlab');
    expect(headers.Authorization).toBe('Bearer tok1');
  });

  it('refreshes once after a 401 and repeats the request with the new token', async () => {
    fetchMock
      .mockResolvedValueOnce(json(401, { error: { code: 'UNAUTHORIZED', message: 'Expired' } }))
      .mockResolvedValueOnce(json(200, { data: { accessToken: 'tok2', user } }))
      .mockResolvedValueOnce(json(200, { data: 'ok' }));
    await expect(api('/things')).resolves.toEqual({ data: 'ok' });
    expect(fetchMock.mock.calls.map((c) => c[0])).toEqual(['/api/v1/things', '/api/v1/auth/refresh', '/api/v1/things']);
    expect((fetchMock.mock.calls[2][1]!.headers as Record<string, string>).Authorization).toBe('Bearer tok2');
  });

  it('calls the session-lost handler when the refresh fails', async () => {
    const lost = vi.fn();
    setSessionLostHandler(lost);
    fetchMock
      .mockResolvedValueOnce(json(401, { error: { code: 'UNAUTHORIZED', message: 'Expired' } }))
      .mockResolvedValueOnce(json(401, { error: { code: 'UNAUTHORIZED', message: 'No session' } }));
    await expect(api('/things')).rejects.toBeInstanceOf(ApiError);
    expect(lost).toHaveBeenCalledOnce();
  });

  it('does not try to refresh after a failed sign-in', async () => {
    fetchMock.mockResolvedValueOnce(json(401, { error: { code: 'INVALID_CREDENTIALS', message: 'Wrong password' } }));
    await expect(api('/auth/login', 'POST', {})).rejects.toMatchObject({ status: 401, code: 'INVALID_CREDENTIALS' });
    expect(fetchMock).toHaveBeenCalledOnce();
  });

  it('accepts an empty success body', async () => {
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 204 }));
    await expect(api('/things/1', 'DELETE')).resolves.toBeUndefined();
  });
});
