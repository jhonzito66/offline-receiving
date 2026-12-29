import pg from 'pg'
import { buildApp } from './app.ts'
import { databaseUrl } from './db.ts'

const token = process.env.API_TOKEN?.trim()
if (!token) {
  console.error('Set API_TOKEN: the API does not start without a token.')
  process.exit(1)
}

// Without these limits, requests would wait forever for a connection, an answer or a lock. The phone gives up after 15 s.
const db = new pg.Pool({
  connectionString: databaseUrl,
  connectionTimeoutMillis: 5_000,
  query_timeout: 10_000,
  // PostgreSQL itself stops waiting. After query_timeout alone, it would keep an abandoned connection in the queue.
  lock_timeout: 5_000,
})
const app = buildApp({ db, token, log: process.stdout })

async function stop() {
  // A client that stopped sending would otherwise block the exit until Docker kills the process, after 10 s.
  setTimeout(() => app.server.closeAllConnections(), 5_000).unref()
  await app.close() // Refuses new requests and waits for open ones.
  await db.end()
}
process.once('SIGTERM', stop)
process.once('SIGINT', stop)

// All interfaces, so that a phone on the local network can reach it.
await app.listen({ host: '0.0.0.0', port: Number(process.env.PORT || 3000) })
