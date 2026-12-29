import pg from 'pg'
import { databaseUrl, setupDatabase } from './db.ts'

const client = new pg.Client({ connectionString: databaseUrl })
await client.connect()
try {
  await setupDatabase(client)
} finally {
  await client.end()
}
console.log('Database is ready.')
