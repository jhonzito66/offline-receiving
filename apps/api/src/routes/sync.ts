import {
  MAX_SCANS_PER_SYNC,
  validateScan,
  type ErrorResponse,
  type Scan,
  type ScanResult,
  type SyncResponse,
} from '@offline-receiving/shared'
import type { FastifyPluginAsync } from 'fastify'
import type pg from 'pg'

export const syncRoutes: FastifyPluginAsync<{ db: pg.Pool }> = async (app, { db }) => {
  app.post('/sync', async (request, reply) => {
    const refuse = (message: string) =>
      reply.code(400).send({ error: 'invalid_request', message } satisfies ErrorResponse)

    const scans = (request.body as { scans?: unknown } | null | undefined)?.scans
    if (!Array.isArray(scans) || scans.length < 1 || scans.length > MAX_SCANS_PER_SYNC) {
      return refuse(`Send 1 to ${MAX_SCANS_PER_SYNC} scans.`)
    }
    // All of them before the first is saved: a refused request must change nothing.
    const items: { id: string; scan: Scan | null }[] = []
    for (const { id, scan } of scans.map(validateScan)) {
      if (id === null) return refuse('Every scan needs a lowercase UUID as its id.')
      items.push({ id, scan })
    }

    const client = await db.connect()
    let finished = false
    try {
      const results: ScanResult[] = []
      for (const { id, scan } of items) {
        if (!scan) {
          results.push({ id, status: 'rejected', reason: 'invalid_scan' })
          continue
        }
        // One transaction per scan: earlier scans stay saved, and opposite batches cannot deadlock.
        await client.query('BEGIN')
        const result = await receive(client, scan)
        await client.query('COMMIT')
        results.push(result)
      }
      finished = true
      return { results } satisfies SyncResponse
    } finally {
      // After an error the connection is closed, which rolls back and frees its locks even if it is broken.
      client.release(!finished)
    }
  })
}

/** The order of the steps matters. See `POST /sync` in specs/01-mvp/plan.md. */
async function receive(client: pg.PoolClient, scan: Scan): Promise<ScanResult> {
  const { id, deliveryId, barcode, scannedAt } = scan

  // The lock makes a close wait for this scan, and this scan wait for a close.
  const delivery = await client.query<{ status: 'open' | 'closed' }>(
    'SELECT status FROM deliveries WHERE id = $1 FOR SHARE',
    [deliveryId],
  )
  const status = delivery.rows[0]?.status
  if (!status) return { id, status: 'rejected', reason: 'not_on_packing_list' }

  const repeated = await findRepeated(client, scan)
  if (repeated) return repeated

  if (status === 'closed') return { id, status: 'rejected', reason: 'delivery_closed' }

  const listed = await client.query('SELECT FROM packing_list_boxes WHERE delivery_id = $1 AND barcode = $2', [
    deliveryId,
    barcode,
  ])
  if (!listed.rowCount) return { id, status: 'rejected', reason: 'not_on_packing_list' }

  // Waits for a competing insert to finish, so the queries after it see the winner.
  const inserted = await client.query(
    `INSERT INTO received_boxes (id, delivery_id, barcode, scanned_at) VALUES ($1, $2, $3, $4)
     ON CONFLICT DO NOTHING RETURNING id`,
    [id, deliveryId, barcode, scannedAt],
  )
  if (inserted.rowCount) return { id, status: 'accepted' }

  const simultaneous = await findRepeated(client, scan)
  if (simultaneous) return simultaneous

  const { rows } = await client.query<{ delivery_id: string; received_at: Date }>(
    'SELECT delivery_id, received_at FROM received_boxes WHERE barcode = $1',
    [barcode],
  )
  const winner = rows[0]
  if (!winner) throw new Error('The insert found a conflict, but no row has this scan ID or barcode')
  return {
    id,
    status: 'rejected',
    reason: 'already_received',
    receivedAt: winner.received_at.toISOString(),
    deliveryId: winner.delivery_id,
  }
}

/** The answer when this scan ID is already stored, otherwise null. */
async function findRepeated(client: pg.PoolClient, scan: Scan): Promise<ScanResult | null> {
  const { rows } = await client.query<{ delivery_id: string; barcode: string }>(
    'SELECT delivery_id, barcode FROM received_boxes WHERE id = $1',
    [scan.id],
  )
  const stored = rows[0]
  if (!stored) return null
  return stored.delivery_id === scan.deliveryId && stored.barcode === scan.barcode
    ? { id: scan.id, status: 'accepted' }
    : { id: scan.id, status: 'rejected', reason: 'invalid_scan' }
}
