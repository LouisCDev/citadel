import { createServer } from 'node:http';
import { createApp } from './app.mjs';
import { createMetrics } from './metrics.mjs';
import { hashPassword } from './security.mjs';
import { postgresStore } from './store.mjs';

const env = process.env;
for (const name of ['DB_HOST', 'DB_USER', 'SESSION_KEY', 'ADMIN_PASSWORD']) {
  if (!env[name]) throw new Error(`${name} is required`);
}

let password = env.DB_PASSWORD;
if (env.DB_SECRET_ARN) {
  const { GetSecretValueCommand, SecretsManagerClient } = await import('@aws-sdk/client-secrets-manager');
  const secrets = new SecretsManagerClient({});
  password = async () => JSON.parse((await secrets.send(new GetSecretValueCommand({ SecretId: env.DB_SECRET_ARN }))).SecretString).password;
}
if (!password) throw new Error('DB_PASSWORD or DB_SECRET_ARN is required');

const store = await postgresStore({
  host: env.DB_HOST, user: env.DB_USER, password, database: env.DB_NAME ?? 'citadel',
  // RDS requires TLS and its certificate is verified against the bundled authority
  ssl: env.DB_CA ? { ca: (await import('node:fs')).readFileSync(env.DB_CA, 'utf8') } : false,
});
for (let attempt = 1; ; attempt += 1) {
  try { await store.migrate(); break; } catch (error) {
    if (attempt === 30) throw error;
    await new Promise((r) => setTimeout(r, 2000));
  }
}
await store.saveUser('admin', await hashPassword(env.ADMIN_PASSWORD));

let notify;
if (env.QUEUE_URL) {
  const { SendMessageCommand, SQSClient } = await import('@aws-sdk/client-sqs');
  const sqs = new SQSClient({});
  notify = (ticket) => sqs.send(new SendMessageCommand({ QueueUrl: env.QUEUE_URL, MessageBody: JSON.stringify(ticket) }));
}

const metrics = createMetrics();
const server = createApp({ store, metrics, notify, sessionKey: env.SESSION_KEY, secureCookies: env.SECURE_COOKIES === 'true' });
server.listen(Number(env.PORT ?? 8080));
// Metrics have their own port, which the load balancer never reaches
createServer((req, res) => { res.writeHead(200, { 'content-type': 'text/plain; version=0.0.4' }); res.end(metrics.text()); }).listen(Number(env.METRICS_PORT ?? 9091));
process.once('SIGTERM', () => { server.close(() => process.exit(0)); server.closeIdleConnections(); });
