// Password hashing, sessions, CSRF and rate limiting.
import { createHmac, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

const derive = promisify(scrypt);

export async function hashPassword(password, salt = randomBytes(16).toString('hex')) {
  return `${salt}:${(await derive(password, salt, 32)).toString('hex')}`;
}

export async function checkPassword(password, stored) {
  const [salt, hash] = String(stored).split(':');
  if (!salt || !hash) return false;
  const actual = await derive(password, salt, 32);
  const expected = Buffer.from(hash, 'hex');
  return expected.length === actual.length && timingSafeEqual(actual, expected);
}

const sign = (value, key) => createHmac('sha256', key).update(value).digest('base64url');
const same = (a, b) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

// Sessions are signed cookies, so any instance behind the load balancer can read them
export function createSession(user, key, now = Date.now()) {
  const body = Buffer.from(JSON.stringify({ user, exp: now + 3600_000 })).toString('base64url');
  return `${body}.${sign(body, key)}`;
}

export function readSession(cookie, key, now = Date.now()) {
  const [body, mac] = String(cookie ?? '').split('.');
  if (!body || !mac || !same(mac, sign(body, key))) return null;
  try {
    const session = JSON.parse(Buffer.from(body, 'base64url').toString());
    return session.exp > now ? session : null;
  } catch {
    return null;
  }
}

export const csrfToken = (cookie, key) => sign(`csrf:${cookie}`, key);
export const checkCsrf = (token, cookie, key) => same(String(token ?? ''), csrfToken(cookie, key));

export function rateLimiter({ limit, windowMs }) {
  const hits = new Map();
  return (id, now = Date.now()) => {
    const recent = (hits.get(id) ?? []).filter((t) => now - t < windowMs);
    recent.push(now);
    hits.set(id, recent);
    if (hits.size > 5000) hits.clear();
    return recent.length <= limit;
  };
}
