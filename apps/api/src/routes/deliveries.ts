import {
  compare,
  type CloseRequest,
  type CloseResponse,
  type DeliveriesResponse,
  type Delivery,
  type ErrorResponse,
} from '@offline-receiving/shared'
import type { FastifyPluginAsync } from 'fastify'
import type pg from 'pg'

// The same format as a Date in JSON, which PostgreSQL does not use for a time inside json_agg.
const utc = (column: string) => `to_char(${column} AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')`

/** All deliveries, or only the one with this ID. One statement, so a box and its delivery's status always agree. */
async function readDeliveries(db: pg.Pool | pg.PoolClient, id: string | null = null) {
  const { rows } = await db.query<Delivery>(
    `SELECT id, supplier, status, expected_on::text AS "expectedOn", ${utc('closed_at')} AS "closedAt",
            closed_with_differences AS "closedWithDifferences",
            (SELECT coalesce(json_agg(json_build_object(
                      'productCode', code, 'productName', name, 'weightGrams', weight_grams
                    ) ORDER BY line_no), '[]')
             FROM invoice_lines JOIN products ON code = product_code
             WHERE delivery_id = d.id) AS "invoiceLines",
            (SELECT coalesce(json_agg(json_build_object(
                      'barcode', barcode, 'productCode', code, 'productName', name, 'weightGrams', weight_grams,
                      'receivedAt', ${utc('received_at')}
                    ) ORDER BY barcode), '[]')
             FROM packing_list_boxes JOIN products ON code = product_code
             LEFT JOIN received_boxes USING (delivery_id, barcode)
             WHERE delivery_id = d.id) AS boxes
     FROM deliveries d
     WHERE $1::text IS NULL OR id = $1
     ORDER BY id`,
    [id],
  )
  return rows
}

type CloseAnswer = { status: 200; body: CloseResponse } | { status: 404 | 409; body: ErrorResponse }

/** Runs inside the caller's transaction. */
async function close(client: pg.PoolClient, id: string, acceptDifferences: boolean): Promise<CloseAnswer> {
  const notFound = { status: 404, body: { error: 'not_found', message: 'There is no delivery with this ID.' } } as const
  // PostgreSQL refuses this character in text, with an error.
  if (id.includes('\0')) return notFound

  // Waits for scans in progress. The boxes are read in a later statement, which sees what those scans saved.
  await client.query('SELECT FROM deliveries WHERE id = $1 FOR UPDATE', [id])
  const [delivery] = await readDeliveries(client, id)
  if (!delivery) return notFound

  const { closedAt, closedWithDifferences, invoiceLines, boxes } = delivery
  if (closedAt !== null && closedWithDifferences !== null) {
    return { status: 200, body: { closedAt, closedWithDifferences } }
  }

  const differs =
    compare(invoiceLines, boxes).some(({ result }) => result !== 'match') ||
    boxes.some(({ receivedAt }) => receivedAt === null)
  if (differs && !acceptDifferences) {
    const message = 'The invoice and packing list differ, or boxes are missing.'
    return { status: 409, body: { error: 'differences_not_accepted', message } }
  }

  // Not now(): that is when the transaction started, which may be before the last scan it waited for.
  const { rows } = await client.query<{ closedAt: string }>(
    `UPDATE deliveries SET status = 'closed', closed_at = clock_timestamp(), closed_with_differences = $2
     WHERE id = $1 RETURNING ${utc('closed_at')} AS "closedAt"`,
    [id, differs],
  )
  return { status: 200, body: { closedAt: rows[0]!.closedAt, closedWithDifferences: differs } }
}

export const deliveriesRoutes: FastifyPluginAsync<{ db: pg.Pool }> = async (app, { db }) => {
  app.get('/deliveries', async (): Promise<DeliveriesResponse> => ({ deliveries: await readDeliveries(db) }))

  app.post<{ Params: { id: string }; Body: Partial<CloseRequest> | null | undefined }>(
    '/deliveries/:id/close',
    async (request, reply) => {
      // By hand, because a Fastify schema would turn "true" and 1 into true.
      const acceptDifferences = request.body?.acceptDifferences
      if (typeof acceptDifferences !== 'boolean') {
        const message = 'acceptDifferences must be true or false.'
        return reply.code(400).send({ error: 'invalid_request', message } satisfies ErrorResponse)
      }

      const client = await db.connect()
      let answer: CloseAnswer
      try {
        await client.query('BEGIN')
        answer = await close(client, request.params.id, acceptDifferences)
        await client.query('COMMIT')
      } catch (error) {
        client.release(true) // Ends the connection, which also rolls back.
        throw error
      }
      client.release()
      return reply.code(answer.status).send(answer.body)
    },
  )
}
