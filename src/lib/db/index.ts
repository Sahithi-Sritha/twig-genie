import fs from 'node:fs';
import path from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import type { PgDatabase, PgQueryResultHKT } from 'drizzle-orm/pg-core';
import { drizzle as drizzlePglite } from 'drizzle-orm/pglite';
import { drizzle as drizzlePostgres } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import * as schema from './schema';
import { DDL } from './ddl';

export type Db = PgDatabase<PgQueryResultHKT, typeof schema>;

type GlobalDb = {
  __twiggyDb?: Promise<Db>;
  __twiggyPglite?: PGlite;
};

const g = globalThis as unknown as GlobalDb;

async function runDdl(db: Db) {
  for (const stmt of DDL) {
    await db.execute(stmt as unknown as Parameters<Db['execute']>[0]);
  }
}

async function initDb(): Promise<Db> {
  const url = process.env.DATABASE_URL;
  if (url) {
    const client = postgres(url, { prepare: false, max: 5 });
    const db = drizzlePostgres(client, { schema }) as unknown as Db;
    await runDdl(db);
    return db;
  }

  // Local development: embedded Postgres (PGlite), data kept in .data/pg.
  const dir = process.env.TWIGGY_DB_DIR ?? path.join(process.cwd(), '.data', 'pg');
  fs.mkdirSync(dir, { recursive: true });
  const pglite = new PGlite(dir);
  g.__twiggyPglite = pglite;
  const db = drizzlePglite(pglite, { schema }) as unknown as Db;
  await runDdl(db);
  return db;
}

/** Returns the shared database handle. Creates the schema if it is missing. */
export async function getDb(): Promise<Db> {
  if (!g.__twiggyDb) {
    g.__twiggyDb = initDb().catch((err) => {
      g.__twiggyDb = undefined;
      throw err;
    });
  }
  return g.__twiggyDb;
}

/** Runs a transaction. The callback receives the same query API as `getDb`. */
export async function withTx<T>(fn: (tx: Db) => Promise<T>): Promise<T> {
  const db = await getDb();
  return db.transaction(async (tx) => fn(tx as unknown as Db));
}
