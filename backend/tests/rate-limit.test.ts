import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import { AddressInfo } from 'node:net';
import { HEAVY_PATHS, userLimiter } from '../src/middleware/rate-limit';

async function withServer(limit: number, run: (url: string) => Promise<void>) {
  const app = express();
  // Stands in for authenticate(): the user id comes from a header in this test.
  app.use((req, _res, next) => { req.user = { id: Number(req.get('x-user')) } as Express.Request['user']; next(); });
  app.use(userLimiter(limit, 60_000, 'Slow down'));
  app.use(HEAVY_PATHS, (_req, res) => res.json({ heavy: true }));
  app.get('/ok', (_req, res) => res.json({ ok: true }));
  const server = app.listen(0);
  try { await run(`http://127.0.0.1:${(server.address() as AddressInfo).port}`); }
  finally { server.close(); }
}

test('each user has a separate budget and gets 429 with a JSON error when it runs out', async () => {
  await withServer(2, async (url) => {
    const call = (user: number) => fetch(`${url}/ok`, { headers: { 'x-user': String(user) } });
    assert.equal((await call(1)).status, 200);
    assert.equal((await call(1)).status, 200);
    const blocked = await call(1);
    assert.equal(blocked.status, 429);
    assert.deepEqual(await blocked.json(), { error: { code: 'TOO_MANY_REQUESTS', message: 'Slow down' } });
    assert.ok(blocked.headers.get('retry-after'));
    assert.equal((await call(2)).status, 200, 'another user on the same address is not blocked');
  });
});

test('heavy paths match report printing, QR labels, imports and exports', async () => {
  await withServer(100, async (url) => {
    for (const path of ['/reports/7/preview', '/reports/7/issue', '/reports/quick', '/samples/3/qr',
      '/analytics/export/jobs', '/audit-logs/export', '/equipment/import/preview', '/products/import', '/test-standards/import']) {
      const r = await fetch(url + path, { headers: { 'x-user': '1' } });
      assert.deepEqual(await r.json(), { heavy: true }, path);
    }
    const plain = await fetch(`${url}/ok`, { headers: { 'x-user': '1' } });
    assert.deepEqual(await plain.json(), { ok: true });
  });
});
