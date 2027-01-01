import test from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../src/app.mjs';
import { createMetrics } from '../src/metrics.mjs';
import { createSession, hashPassword, readSession } from '../src/security.mjs';
import { memoryStore } from '../src/store.mjs';

async function start(t) {
  const store = memoryStore();
  await store.saveUser('admin', await hashPassword('correct-horse'));
  const notified = [];
  const metrics = createMetrics();
  const server = createApp({ store, metrics, sessionKey: 'test-key', notify: async (x) => notified.push(x), log: () => {} });
  await new Promise((r) => server.listen(0, r));
  t.after(() => server.close());
  const base = `http://127.0.0.1:${server.address().port}`;
  const post = (path, data, cookie) => fetch(base + path, { method: 'POST', redirect: 'manual', headers: cookie ? { cookie } : {}, body: new URLSearchParams(data) });
  return { base, post, store, metrics, notified };
}

const signIn = async ({ base, post }) => {
  const cookie = (await post('/login', { username: 'admin', password: 'correct-horse' })).headers.get('set-cookie').split(';')[0];
  const csrf = /name="csrf" value="([^"]+)"/.exec(await (await fetch(base, { headers: { cookie } })).text())[1];
  return { cookie, csrf };
};

test('a signed-in user can open and close tickets', async (t) => {
  const app = await start(t);
  const { cookie, csrf } = await signIn(app);
  assert.equal((await app.post('/tickets', { csrf, title: 'Disk <full>', priority: 'critical' }, cookie)).status, 303);
  const page = await (await fetch(app.base, { headers: { cookie } })).text();
  assert.match(page, /Disk &#60;full&#62;/);
  assert.equal(app.notified.length, 1);
  await app.post('/tickets/1/close', { csrf }, cookie);
  assert.equal((await app.store.list())[0].status, 'closed');
  assert.match(app.metrics.text(), /citadel_tickets_created_total 1/);
});

test('wrong passwords, missing sessions and forged requests are refused', async (t) => {
  const app = await start(t);
  assert.equal((await app.post('/login', { username: 'admin', password: 'nope' })).status, 401);
  assert.equal((await app.post('/tickets', { title: 'x', priority: 'low' })).status, 401);
  const { cookie } = await signIn(app);
  assert.equal((await app.post('/tickets', { csrf: 'forged', title: 'x', priority: 'low' }, cookie)).status, 403);
});

test('repeated logins are rate limited', async (t) => {
  const app = await start(t);
  let last;
  for (let i = 0; i < 11; i += 1) last = await app.post('/login', { username: 'admin', password: 'nope' });
  assert.equal(last.status, 429);
});

test('sessions expire and cannot be altered', () => {
  const cookie = createSession('admin', 'k', 0);
  assert.equal(readSession(cookie, 'k', 1000).user, 'admin');
  assert.equal(readSession(cookie, 'k', 3_600_001), null);
  assert.equal(readSession(cookie, 'other', 1000), null);
  assert.equal(readSession(`x${cookie}`, 'k', 1000), null);
});
