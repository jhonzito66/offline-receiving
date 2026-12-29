import pg from 'pg'
import { databaseUrl, setupDatabase } from '../src/db.ts'

/** A pool on `receiving_test`, created if needed and reset. Call `end()` on it when the tests finish. */
export async function openTestDatabase() {
  const admin = new pg.Client({ connectionString: databaseUrl })
  await admin.connect()
  try {
    await admin.query('CREATE DATABASE receiving_test')
  } catch (error) {
    if ((error as pg.DatabaseError).code !== '42P04') throw error // 42P04: it already exists
  } finally {
    await admin.end()
  }

  const url = new URL(databaseUrl)
  url.pathname = '/receiving_test'
  const db = new pg.Pool({ connectionString: url.href })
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

  await db.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public')
  await setupDatabase(db)
}
