// Base de datos del servidor: Postgres de Supabase (rol lumina_server) en producción, PGlite en memoria en las pruebas.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const NUMERIC = 1700, INT8 = 20;

let driver; // { query(text, params) -> rows, tx(fn), raw }

async function crearDriver() {
  if (process.env.DATABASE_URL) {
    const pg = (await import('pg')).default;
    pg.types.setTypeParser(NUMERIC, (v) => (v === null ? null : parseFloat(v)));
    pg.types.setTypeParser(INT8, (v) => (v === null ? null : parseInt(v, 10)));
    const pool = new pg.Pool({
      connectionString: process.env.DATABASE_URL,
      max: 3,
      idleTimeoutMillis: 10_000,
      ssl: { rejectUnauthorized: false },
    });
    return {
      query: async (text, params = []) => (await pool.query(text, params)).rows,
      tx: async (fn) => {
        const client = await pool.connect();
        try {
          await client.query('begin');
          const r = await fn({ query: async (t, p = []) => (await client.query(t, p)).rows });
          await client.query('commit');
          return r;
        } catch (e) {
          await client.query('rollback').catch(() => {});
          throw e;
        } finally {
          client.release();
        }
      },
    };
  }

  // Pruebas: PGlite con el mismo esquema que Supabase
  const { PGlite } = await import('@electric-sql/pglite');
  const parsers = { [NUMERIC]: (v) => (v === null ? null : parseFloat(v)), [INT8]: (v) => (v === null ? null : parseInt(v, 10)) };
  const db = new PGlite();
  await db.exec(fs.readFileSync(path.join(__dirname, 'test', 'supabase-stub.sql'), 'utf8'));
  const dir = path.join(__dirname, '..', 'supabase', 'migrations');
  for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.sql')).sort()) {
    await db.exec(fs.readFileSync(path.join(dir, f), 'utf8'));
  }
  let cola = Promise.resolve(); // PGlite es una sola conexión: serializamos transacciones
  return {
    raw: db,
    query: async (text, params = []) => (await db.query(text, params, { parsers })).rows,
    tx: (fn) => {
      const run = cola.then(() => db.transaction(async (t) => fn({ query: async (q, p = []) => (await t.query(q, p, { parsers })).rows })));
      cola = run.catch(() => {});
      return run;
    },
  };
}

export async function getDb() {
  if (!driver) driver = await crearDriver();
  return driver;
}
