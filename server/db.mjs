// Kết nối CSDL dùng chung cho mọi API.
//  • Mặc định: Neon/PostgreSQL qua DATABASE_URL (pg Pool; Neon dùng pooler nên mọi giao dịch đi trọn trong một client).
//  • DB_DRIVER=pglite: Postgres chạy ngay trong tiến trình (PGlite) — dùng cho kiểm thử và chạy thử trên máy, không đụng dữ liệu thật.
// API: q(sql, params) → rows · one(sql, params) → row|null · tx(async (t) => …) với t.q / t.one.
import fs from 'node:fs';
import path from 'node:path';

let driver = null, initializing = null;

export function configured() {
  return !!driver || !!process.env.DATABASE_URL || process.env.DB_DRIVER === 'pglite';
}

// sslmode=require|prefer → verify-full: pg hiện vẫn hiểu như verify-full nhưng in cảnh báo mỗi lần chạy, và pg v9 sẽ đổi sang kiểm tra lỏng hơn.
export function strictSsl(url) {
  try { const u = new URL(url); if (['require', 'prefer', 'verify-ca'].includes(u.searchParams.get('sslmode'))) u.searchParams.set('sslmode', 'verify-full'); return u.href; } catch { return url; }
}
async function makePg() {
  const { default: pg } = await import('pg');
  const pool = new pg.Pool({ connectionString: strictSsl(process.env.DATABASE_URL), max: 4, idleTimeoutMillis: 10000, connectionTimeoutMillis: 5000 });
  pool.on('error', (error) => console.error('[db] idle connection', error.code || error.name));
  return {
    name: 'pg',
    query: (text, params) => pool.query(text, params),
    async tx(fn) {
      const c = await pool.connect();
      try {
        await c.query('begin');
        const out = await fn({ query: (t, p) => c.query(t, p) });
        await c.query('commit');
        return out;
      } catch (e) { await c.query('rollback').catch(() => {}); throw e; }
      finally { c.release(); }
    },
    end: () => pool.end(),
  };
}

// PGlite: dataDir rỗng = trong bộ nhớ (kiểm thử); có đường dẫn = lưu trên đĩa (chạy thử local).
export async function makePglite(dataDir) {
  const { PGlite } = await import('@electric-sql/pglite');
  const db = dataDir ? new PGlite(dataDir) : new PGlite();
  await db.waitReady;
  const exists = await db.query("select to_regclass('public.accounts') as t");
  if (!exists.rows[0].t) await db.exec(fs.readFileSync(path.resolve(import.meta.dirname, '..', 'docs', 'db', 'schema.sql'), 'utf8'));
  return {
    name: 'pglite', raw: db,
    query: (text, params) => db.query(text, params),
    tx: (fn) => db.transaction((t) => fn({ query: (q, p) => t.query(q, p) })),
    end: () => db.close(),
  };
}

export function setDriver(d) { driver = d; }
async function get() {
  if (driver) return driver;
  initializing ||= (process.env.DB_DRIVER === 'pglite'
    ? makePglite(process.env.PGLITE_DIR || path.resolve(import.meta.dirname, '..', 'data', 'pglite'))
    : makePg())
    .then((created) => (driver = created))
    .finally(() => { initializing = null; });
  return initializing;
}

const wrap = (query) => ({
  q: async (text, params = []) => (await query(text, params)).rows,
  one: async (text, params = []) => (await query(text, params)).rows[0] || null,
});
export const q = async (text, params) => wrap((await get()).query).q(text, params);
export const one = async (text, params) => wrap((await get()).query).one(text, params);
export async function tx(fn) {
  const d = await get();
  return d.tx((c) => fn(wrap(c.query)));
}
