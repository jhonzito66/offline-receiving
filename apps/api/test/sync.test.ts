import assert from 'node:assert/strict'
import { PassThrough } from 'node:stream'
import { after, beforeEach, test } from 'node:test'
import { setTimeout as sleep } from 'node:timers/promises'
import { MAX_SCANS_PER_SYNC, type Scan, type ScanResult, type SyncResponse } from '@offline-receiving/shared'
import pg from 'pg'
import { buildApp } from '../src/app.ts'
import { openTestDatabase, resetTestDatabase } from './helpers.ts'

// The tests hold locks through `db`. The app has its own connections, one for each request in progress.
const db = await openTestDatabase()
const appDb = new pg.Pool({ ...db.options })
const app = buildApp({ db: appDb, token: 'test-token', log: new PassThrough().resume() })

after(async () => {
  await app.close()
  await appDb.end()
  await db.end()
})
beforeEach(() => resetTestDatabase(db))

const scan = (barcode: string, deliveryId = 'D-1001', id: string = crypto.randomUUID()): Scan => ({
  id,
  deliveryId,
  barcode,
  scannedAt: '2026-01-15T09:30:00Z',
})

// Async, because inject() sends nothing until it is awaited.
const post = async (body: unknown) =>
  await app.inject({
    method: 'POST',
    url: '/sync',
    headers: { authorization: 'Bearer test-token', 'content-type': 'application/json' },
    payload: JSON.stringify(body),
  })

async function sync(...scans: unknown[]) {
  const answer = await post({ scans })
  assert.equal(answer.statusCode, 200, answer.body)
  return answer.json<SyncResponse>().results
}

const accepted = ({ id }: Scan): ScanResult => ({ id, status: 'accepted' })
const rejected = ({ id }: Scan, reason: 'invalid_scan' | 'not_on_packing_list' | 'delivery_closed'): ScanResult => ({
  id,
  status: 'rejected',
  reason,
})

interface Row {
  id: string
  delivery_id: string
  barcode: string
  scanned_at: Date
  received_at: Date
}
const received = async () => (await db.query<Row>('SELECT * FROM received_boxes ORDER BY barcode, id')).rows
const receivedIds = async () => (await received()).map((row) => row.id)

/** The expected answer to `scan` when its box was received by `winner`. */
async function alreadyReceived({ id }: Scan, winner: Scan): Promise<ScanResult> {
  const row = (await received()).find((row) => row.id === winner.id)
  assert.ok(row, 'the winner is stored')
  return {
    id,
    status: 'rejected',
    reason: 'already_received',
    receivedAt: row.received_at.toISOString(),
    deliveryId: winner.deliveryId,
  }
}

const insert = (client: pg.PoolClient, { id, deliveryId, barcode, scannedAt }: Scan) =>
  client.query('INSERT INTO received_boxes (id, delivery_id, barcode, scanned_at) VALUES ($1, $2, $3, $4)', [
    id,
    deliveryId,
    barcode,
    scannedAt,
  ])
const close = (client: pg.Pool | pg.PoolClient, deliveryId: string) =>
  client.query(
    `UPDATE deliveries SET status = 'closed', closed_at = now(), closed_with_differences = true WHERE id = $1`,
    [deliveryId],
  )

/**
 * Sends the batches while another connection holds what `hold` did in an open transaction.
 * That transaction is committed only when every batch, each on its own connection, is waiting for a lock.
 */
async function syncWhileHeld(hold: (client: pg.PoolClient) => Promise<unknown>, ...batches: Scan[][]) {
  const holder = await db.connect()
  let answers: Promise<ScanResult[][]> | undefined
  try {
    await holder.query('BEGIN')
    await hold(holder)
    answers = Promise.all(batches.map((scans) => sync(...scans)))
    answers.catch(() => {}) // Reported below, where it is awaited.
    const deadline = Date.now() + 3_000
    for (let waiting = 0; waiting !== batches.length; await sleep(10)) {
      assert.ok(Date.now() < deadline, `${waiting} of ${batches.length} requests are waiting for a lock`)
      const { rowCount } = await db.query(
        `SELECT FROM pg_stat_activity WHERE datname = current_database() AND wait_event_type = 'Lock'`,
      )
      waiting = rowCount ?? 0
    }
    await holder.query('COMMIT')
    return await answers
  } finally {
    holder.release(true) // Closes the connection, which also ends a transaction still open.
    await answers?.catch(() => {})
  }
}

// Inserts wait, reads do not: every request finishes its checks before any of them can insert.
const blockInserts = (client: pg.PoolClient) => client.query('LOCK TABLE received_boxes IN SHARE MODE')

test('a mixed batch saves exactly the valid scans and answers in request order', async () => {
  const earlier = scan('BOX-000104')
  assert.deepEqual(await sync(earlier), [accepted(earlier)])
  await close(db, 'D-1002')

  const first = scan('BOX-000101')
  const invalid = { ...scan('BOX-000103'), scannedAt: 'yesterday' }
  const notListed = scan('BOX-000301')
  const unknownDelivery = scan('BOX-000101', 'D-9999')
  const closed = scan('BOX-000201', 'D-1002')
  const closedAndNotListed = scan('BOX-000999', 'D-1002')
  const inAnotherDelivery = scan('BOX-000104', 'D-1003')
  const last = scan('BOX-000301', 'D-1003')

  const batch = [first, invalid, notListed, unknownDelivery, closed, closedAndNotListed, inAnotherDelivery, last]
  assert.deepEqual(await sync(...batch), [
    accepted(first),
    rejected(invalid, 'invalid_scan'),
    rejected(notListed, 'not_on_packing_list'),
    rejected(unknownDelivery, 'not_on_packing_list'),
    rejected(closed, 'delivery_closed'),
    rejected(closedAndNotListed, 'delivery_closed'),
    await alreadyReceived(inAnotherDelivery, earlier),
    accepted(last),
  ])
  assert.deepEqual(
    (await received()).map((row) => [row.id, row.delivery_id, row.barcode, row.scanned_at.toISOString()]),
    [first, earlier, last].map((s) => [s.id, s.deliveryId, s.barcode, '2026-01-15T09:30:00.000Z']),
  )
})

test('the same batch sent twice has the same results and the same rows', async () => {
  const winner = scan('BOX-000104')
  const batch = [winner, scan('BOX-000104', 'D-1003'), scan('BOX-000999'), scan('BOX-000102')]
  const results = await sync(...batch)
  const rows = await received()
  assert.equal(rows.length, 2)
  assert.deepEqual(await sync(...batch), results)
  assert.deepEqual(await received(), rows)
})

test('a batch retried after its delivery was closed is still accepted', async () => {
  const batch = [scan('BOX-000101'), scan('BOX-000102')]
  await sync(...batch)
  await close(db, 'D-1001')
  const late = scan('BOX-000103')
  assert.deepEqual(await sync(...batch, late), [...batch.map(accepted), rejected(late, 'delivery_closed')])
  assert.equal((await received()).length, 2)
})

test('a reused ID with another box or delivery is invalid, and the first scan stays', async () => {
  const first = scan('BOX-000104')
  await sync(first)
  const rows = await received()
  const otherBox = { ...first, barcode: 'BOX-000105' }
  const otherDelivery = { ...first, deliveryId: 'D-1003' }
  assert.deepEqual(await sync(otherBox, otherDelivery), [
    rejected(otherBox, 'invalid_scan'),
    rejected(otherDelivery, 'invalid_scan'),
  ])
  assert.deepEqual(await received(), rows)
})

test('repeats inside one batch are answered as if they came in separate batches', async () => {
  const first = scan('BOX-000101')
  const sameBox = scan('BOX-000101')
  const sameId = { ...first, barcode: 'BOX-000102' }
  assert.deepEqual(await sync(first, first, sameBox, sameId), [
    accepted(first),
    accepted(first),
    await alreadyReceived(sameBox, first),
    rejected(sameId, 'invalid_scan'),
  ])
  assert.deepEqual(await receivedIds(), [first.id])
})

test('a request that cannot be answered scan by scan is refused and saves nothing', async () => {
  const good = scan('BOX-000101')
  const tooMany = Array.from({ length: MAX_SCANS_PER_SYNC + 1 }, () => scan('BOX-000999'))
  const bodies = [
    null,
    [],
    {},
    { scans: null },
    { scans: { length: 1 } },
    { scans: [] },
    { scans: [good, ...tooMany.slice(1)] },
    { scans: [good, null] },
    { scans: [good, { ...good, id: undefined }] },
    { scans: [good, { ...good, id: good.id.toUpperCase().replace(/^./, 'A') }] },
  ]
  for (const body of bodies) {
    const answer = await post(body)
    assert.equal(answer.statusCode, 400, JSON.stringify(body))
    assert.deepEqual(Object.keys(answer.json()), ['error', 'message'])
    assert.equal(answer.json().error, 'invalid_request')
  }
  assert.deepEqual(await received(), [])

  const largest = tooMany.slice(1)
  assert.deepEqual(
    await sync(...largest),
    largest.map((s) => rejected(s, 'not_on_packing_list')),
  )
})

test('when the database fails halfway, saved scans stay saved and a retry finishes the batch', async () => {
  const batch = [scan('BOX-000101'), scan('BOX-000102'), scan('BOX-000103')]
  await db.query(`ALTER TABLE received_boxes ADD CONSTRAINT broken CHECK (barcode <> 'BOX-000102')`)
  assert.equal((await post({ scans: batch })).statusCode, 500)
  assert.deepEqual(await receivedIds(), [batch[0]?.id])

  await db.query('ALTER TABLE received_boxes DROP CONSTRAINT broken')
  assert.deepEqual(await sync(...batch), batch.map(accepted))
  assert.equal((await received()).length, 3)
})

test('a received box always has a time', async () => {
  await sync(scan('BOX-000101'))
  await assert.rejects(db.query('UPDATE received_boxes SET received_at = NULL'), { code: '23502' })
})

test('two simultaneous scans of one box: one is accepted, one is already received', async () => {
  const scans = [scan('BOX-000104'), scan('BOX-000104', 'D-1003')] as const
  const [[a], [b]] = (await syncWhileHeld(blockInserts, [scans[0]], [scans[1]])) as [ScanResult[], ScanResult[]]
  const [winner, loser] = a?.status === 'accepted' ? scans : [scans[1], scans[0]]
  const results = winner === scans[0] ? [a, b] : [b, a]
  assert.deepEqual(results, [accepted(winner), await alreadyReceived(loser, winner)])
  assert.deepEqual(await receivedIds(), [winner.id])
})

test('a simultaneous retry of one scan is accepted twice and stored once', async () => {
  const batch = [scan('BOX-000101')]
  assert.deepEqual(await syncWhileHeld(blockInserts, batch, batch), [batch.map(accepted), batch.map(accepted)])
  assert.equal((await received()).length, 1)
})

test('one ID used for two boxes at once is accepted for one and invalid for the other', async () => {
  const one = scan('BOX-000101')
  const other = { ...one, barcode: 'BOX-000102' }
  const results = (await syncWhileHeld(blockInserts, [one], [other])).flat()
  const [row, ...more] = await received()
  assert.deepEqual(more, [])
  assert.deepEqual(
    results,
    [one, other].map((s) => (s.barcode === row?.barcode ? accepted(s) : rejected(s, 'invalid_scan'))),
  )
})

test('batches with the same boxes in opposite order do not deadlock', async () => {
  // Both stop at the middle box, each after its own first box. One transaction per batch would deadlock from here.
  const middle = scan('BOX-000102')
  const up = [scan('BOX-000101'), scan('BOX-000102'), scan('BOX-000103')] as const
  const down = [scan('BOX-000103'), scan('BOX-000102'), scan('BOX-000101')] as const
  const results = await syncWhileHeld((client) => insert(client, middle), [...up], [...down])
  assert.deepEqual(results, [
    [accepted(up[0]), await alreadyReceived(up[1], middle), await alreadyReceived(up[2], down[0])],
    [accepted(down[0]), await alreadyReceived(down[1], middle), await alreadyReceived(down[2], up[0])],
  ])
  assert.equal((await received()).length, 3)
})

test('a scan waits for a close in progress, and is then rejected', async () => {
  const late = scan('BOX-000101')
  assert.deepEqual(await syncWhileHeld((client) => close(client, 'D-1001'), [late]), [
    [rejected(late, 'delivery_closed')],
  ])
  assert.deepEqual(await received(), [])
})

test('a retry that waits for a close still finds its first attempt', async () => {
  const retried = scan('BOX-000101')
  const saveAndClose = async (client: pg.PoolClient) => {
    await insert(client, retried)
    await close(client, 'D-1001')
  }
  assert.deepEqual(await syncWhileHeld(saveAndClose, [retried]), [[accepted(retried)]])
  assert.deepEqual(await receivedIds(), [retried.id])
})
