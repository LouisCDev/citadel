// Ticket storage. PostgreSQL in every deployed environment; memory for unit tests.
export function memoryStore() {
  const tickets = [];
  const users = new Map();
  return {
    migrate: async () => {},
    ping: async () => true,
    findUser: async (name) => users.get(name),
    saveUser: async (name, hash) => { users.set(name, hash); },
    list: async () => [...tickets].reverse(),
    create: async (title, priority, author) => { const t = { id: tickets.length + 1, title, priority, author, status: 'open' }; tickets.push(t); return t; },
    close: async (id) => { const t = tickets.find((x) => x.id === id); if (t) t.status = 'closed'; return Boolean(t); },
  };
}

export async function postgresStore(config) {
  const { default: pg } = await import('pg');
  const pool = new pg.Pool({ ...config, max: 10, connectionTimeoutMillis: 5000 });
  pool.on('error', (error) => console.error(JSON.stringify({ level: 'error', msg: error.message })));
  const q = (text, values) => pool.query(text, values);
  return {
    // An advisory lock stops two instances migrating at once
    async migrate() {
      const client = await pool.connect();
      try {
        await client.query('SELECT pg_advisory_lock(727274)');
        await client.query(`CREATE TABLE IF NOT EXISTS users (name text PRIMARY KEY, hash text NOT NULL);
          CREATE TABLE IF NOT EXISTS tickets (id serial PRIMARY KEY, title text NOT NULL, priority text NOT NULL, author text NOT NULL, status text NOT NULL DEFAULT 'open', created_at timestamptz NOT NULL DEFAULT now())`);
        await client.query('SELECT pg_advisory_unlock(727274)');
      } finally {
        client.release();
      }
    },
    ping: async () => (await q('SELECT 1')).rowCount === 1,
    findUser: async (name) => (await q('SELECT hash FROM users WHERE name = $1', [name])).rows[0]?.hash,
    saveUser: (name, hash) => q('INSERT INTO users (name, hash) VALUES ($1, $2) ON CONFLICT (name) DO UPDATE SET hash = $2', [name, hash]),
    list: async () => (await q('SELECT id, title, priority, author, status FROM tickets ORDER BY id DESC LIMIT 100')).rows,
    create: async (title, priority, author) => (await q('INSERT INTO tickets (title, priority, author) VALUES ($1, $2, $3) RETURNING *', [title, priority, author])).rows[0],
    close: async (id) => (await q(`UPDATE tickets SET status = 'closed' WHERE id = $1`, [id])).rowCount === 1,
  };
}
