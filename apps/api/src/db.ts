import { readFile } from 'node:fs/promises'
import type pg from 'pg'

/** The default is the database in compose.yaml. */
export const databaseUrl =
  process.env.DATABASE_URL || `postgres://postgres:postgres@127.0.0.1:${process.env.DB_PORT || 55432}/receiving`

/** Creates the tables and the demo data. Safe to repeat. */
export async function setupDatabase(db: pg.Client | pg.Pool) {
  const files = ['schema.sql', 'seed.sql'].map((name) => readFile(new URL(`../db/${name}`, import.meta.url), 'utf8'))
  // PostgreSQL runs several statements sent as one query in one transaction: all of it applies, or none.
  // The lock is for servers that start together: CREATE TABLE IF NOT EXISTS can fail when two run at once.
  await db.query(['SELECT pg_advisory_xact_lock(2);', ...(await Promise.all(files))].join('\n'))
}
