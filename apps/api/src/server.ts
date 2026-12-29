import pg from 'pg'
import { buildApp } from './app.ts'
import { databaseUrl } from './db.ts'

const token = process.env.API_TOKEN?.trim()
if (!token) {
  console.error('Set API_TOKEN: the API does not start without a token.')
  process.exit(1)
}

// Without a timeout, requests would wait forever for a database that does not answer.
const db = new pg.Pool({ connectionString: databaseUrl, connectionTimeoutMillis: 5000 })
const app = buildApp({ db, token, log: process.stdout })

async function stop() {
  await app.close() // Refuses new requests and waits for open ones.
  await db.end()
}
process.once('SIGTERM', stop)
process.once('SIGINT', stop)

// All interfaces, so that a phone on the local network can reach it.
await app.listen({ host: '0.0.0.0', port: Number(process.env.PORT || 3000) })
