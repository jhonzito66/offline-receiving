import { createHash, timingSafeEqual } from 'node:crypto'
import { MAX_SCANS_PER_SYNC, type ErrorResponse } from '@offline-receiving/shared'
import fastify, { type FastifyError, type FastifyReply } from 'fastify'
import type pg from 'pg'
import { deliveriesRoutes } from './routes/deliveries.ts'
import { syncRoutes } from './routes/sync.ts'

const errorBody = (error: string, message: string): ErrorResponse => ({ error, message })

// Digests have the same length, which timingSafeEqual requires, so the token's length stays hidden too.
const digest = (text: string) => createHash('sha256').update(text).digest()

/** The caller closes `db`, after the app. */
export function buildApp({ db, token, log }: { db: pg.Pool; token: string; log: NodeJS.WritableStream }) {
  const app = fastify({
    // About 1 KB for each scan. A real one is under 200 bytes.
    bodyLimit: MAX_SCANS_PER_SYNC * 1024,
    logger: {
      stream: log,
      // Only these fields: a stack or the details PostgreSQL attaches could put SQL and data in the log.
      serializers: { err: ({ name, code, message }: FastifyError) => ({ type: name, code, message, stack: '' }) },
    },
    // Errors found before routing, such as a malformed URL, do not reach the error handler.
    frameworkErrors: (error, _request, reply: FastifyReply) => {
      reply.code(error.statusCode ?? 400).send(errorBody('invalid_request', error.message))
    },
  })

  db.on('error', (err) => app.log.error({ err }, 'Lost an idle database connection'))
  // The pool does not listen to a connection in use, and an unheard error stops the process. Its query fails anyway.
  db.on('connect', (client) => client.on('error', () => {}))

  app.setErrorHandler((err: FastifyError, request, reply) => {
    if (err.statusCode && err.statusCode < 500) {
      return reply.code(err.statusCode).send(errorBody('invalid_request', err.message))
    }
    request.log.error({ err }, 'Request failed')
    return reply.code(500).send(errorBody('internal_error', 'Something went wrong on the server.'))
  })
  app.setNotFoundHandler((_request, reply) =>
    reply.code(404).send(errorBody('not_found', 'There is nothing at this address.')),
  )

  const expected = digest(`Bearer ${token}`)
  app.addHook('onRequest', async (request, reply) => {
    if (request.routeOptions.url === '/health') return
    if (timingSafeEqual(digest(request.headers.authorization ?? ''), expected)) return
    return reply
      .code(401)
      .header('www-authenticate', 'Bearer')
      .send(errorBody('unauthorized', 'A valid token is required.'))
  })

  // While stopping, a kept-alive connection would delay the exit after its last answer.
  app.addHook('onSend', async (_request, reply) => {
    if (!app.server.listening) reply.header('connection', 'close')
  })

  app.get('/health', async () => {
    await db.query('SELECT 1')
    return { status: 'ok' }
  })
  app.register(syncRoutes, { db })
  app.register(deliveriesRoutes, { db })

  return app
}
