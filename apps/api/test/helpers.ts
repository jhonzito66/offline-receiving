import pg from 'pg'
import { databaseUrl, setupDatabase } from '../src/db.ts'

/** A pool on `receiving_test`, created if needed and reset. Call `end()` on it when the tests finish. */
export async function openTestDatabase() {
  const admin = new pg.Pool({ connectionString: databaseUrl, max: 1, idleTimeoutMillis: 0, allowExitOnIdle: true })
  // Held until this process exits, so other test processes wait instead of sharing the database.
  await admin.query('SELECT pg_advisory_lock(1)')
  const { rowCount } = await admin.query("SELECT FROM pg_database WHERE datname = 'receiving_test'")
  if (!rowCount) await admin.query('CREATE DATABASE receiving_test')

  const url = new URL(databaseUrl)
  url.pathname = '/receiving_test'
  // Not UTC, so that a missing time zone conversion fails a test.
  const db = new pg.Pool({ connectionString: url.href, options: '-c timezone=Asia/Tokyo' })
  try {
    await resetTestDatabase(db)
  } catch (error) {
    await db.end()
    throw error
  }
  return db
}

/** Deletes everything, then creates the current schema and demo data again. */
export async function resetTestDatabase(db: pg.Pool) {
  // Ask the server: a URL can name one database and connect to another.
  const { rows } = await db.query<{ name: string }>('SELECT current_database() AS name')
  const name = rows[0]?.name
  if (!name?.endsWith('_test')) throw new Error(`Refusing to empty "${name}": its name does not end in _test`)

  // The limit turns a transaction that a failed test left open into an error instead of a hang.
  await db.query("SET LOCAL lock_timeout = '5s'; DROP SCHEMA public CASCADE; CREATE SCHEMA public")
  await setupDatabase(db)
}
