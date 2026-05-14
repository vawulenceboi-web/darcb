import { Pool } from 'pg';

let pool: Pool | null = null;

const getPool = () => {
  if (!pool) {
    const connectionString = process.env.DATABASE_URL;
    if (!connectionString) {
      throw new Error('DATABASE_URL is not set');
    }

    pool = new Pool({
      connectionString,
      ssl: process.env.DATABASE_SSL === 'true' ? { rejectUnauthorized: false } : undefined,
    });
  }
  return pool;
};

export async function query<T = Record<string, unknown>>(
  text: string,
  params: Array<string | number | boolean | null> = []
) {
  const { rows } = await getPool().query<T>(text, params);
  return rows;
}

export async function queryOne<T = Record<string, unknown>>(
  text: string,
  params: Array<string | number | boolean | null> = []
) {
  const rows = await query<T>(text, params);
  return rows[0] ?? null;
}
