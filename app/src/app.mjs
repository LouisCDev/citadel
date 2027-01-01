import { createServer } from 'node:http';
import { checkCsrf, checkPassword, createSession, csrfToken, rateLimiter, readSession } from './security.mjs';
import { css, loginPage, ticketsPage } from './views.mjs';

const PRIORITIES = ['low', 'medium', 'high', 'critical'];
const HEADERS = {
  'x-content-type-options': 'nosniff', 'x-frame-options': 'DENY', 'referrer-policy': 'no-referrer',
  'content-security-policy': "default-src 'none'; style-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'",
};

async function readForm(req) {
  let body = '';
  for await (const chunk of req) {
    body += chunk;
    if (body.length > 4096) throw Object.assign(new Error('Too large'), { status: 413 });
  }
  return new URLSearchParams(body);
}

export function createApp({ store, metrics, sessionKey, secureCookies = false, notify = async () => {}, log = console.log }) {
  const allowLogin = rateLimiter({ limit: 10, windowMs: 60_000 });

  const server = createServer(async (req, res) => {
    const started = process.hrtime.bigint();
    const path = req.url.split('?')[0];
    const send = (status, body, headers = {}) => {
      res.writeHead(status, { ...HEADERS, 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', ...headers });
      res.end(body);
    };
    res.on('finish', () => {
      const seconds = Number(process.hrtime.bigint() - started) / 1e9;
      const route = /^\/tickets\/\d+\/close$/.test(path) ? '/tickets/:id/close' : ['/', '/login', '/tickets', '/health', '/ready', '/style.css', '/metrics'].includes(path) ? path : 'other';
      metrics.observe(req.method, route, res.statusCode, seconds);
      if (!['/health', '/ready', '/metrics'].includes(path)) log(JSON.stringify({ level: 'info', method: req.method, route, status: res.statusCode, ms: Math.round(seconds * 1000) }));
    });

    try {
      if (path === '/health') return send(200, 'ok', { 'content-type': 'text/plain' });
      if (path === '/ready') return (await store.ping()) ? send(200, 'ready', { 'content-type': 'text/plain' }) : send(503, 'no database');
      if (path === '/style.css') return send(200, css, { 'content-type': 'text/css' });

      const cookie = /(?:^|; )session=([^;]+)/.exec(req.headers.cookie ?? '')?.[1];
      const session = readSession(cookie, sessionKey);

      if (path === '/login' && req.method === 'POST') {
        const ip = String(req.headers['x-forwarded-for'] ?? req.socket.remoteAddress).split(',').pop().trim();
        if (!allowLogin(ip)) return send(429, loginPage('Too many attempts. Wait a minute.'));
        const form = await readForm(req);
        const name = form.get('username') ?? '';
        if (!(await checkPassword(form.get('password') ?? '', await store.findUser(name)))) {
          metrics.loginFailed();
          return send(401, loginPage('Wrong username or password.'));
        }
        const flags = `HttpOnly; SameSite=Strict; Path=/; Max-Age=3600${secureCookies ? '; Secure' : ''}`;
        return send(303, '', { location: '/', 'set-cookie': `session=${createSession(name, sessionKey)}; ${flags}` });
      }
      if (!session) return send(path === '/' ? 200 : 401, loginPage());

      if (path === '/' && req.method === 'GET') return send(200, ticketsPage(await store.list(), session.user, csrfToken(cookie, sessionKey)));

      const closing = /^\/tickets\/(\d+)\/close$/.exec(path);
      if (req.method === 'POST' && (path === '/tickets' || closing)) {
        const form = await readForm(req);
        if (!checkCsrf(form.get('csrf'), cookie, sessionKey)) return send(403, 'Forbidden');
        if (closing) {
          await store.close(Number(closing[1]));
        } else {
          const title = (form.get('title') ?? '').trim();
          const priority = form.get('priority');
          if (!title || title.length > 120 || !PRIORITIES.includes(priority)) return send(400, 'Invalid ticket');
          const ticket = await store.create(title, priority, session.user);
          metrics.ticketCreated();
          if (priority === 'critical') await notify(ticket).catch((error) => log(JSON.stringify({ level: 'error', msg: `notify: ${error.message}` })));
        }
        return send(303, '', { location: '/' });
      }
      return send(404, 'Not found');
    } catch (error) {
      log(JSON.stringify({ level: 'error', msg: error.message }));
      return send(error.status ?? 500, 'Something went wrong');
    }
  });
  return server;
}
