import assert from 'node:assert/strict'
import { PassThrough } from 'node:stream'
import { after, beforeEach, test } from 'node:test'
import { setTimeout as sleep } from 'node:timers/promises'
import type { DeliveriesResponse } from '@offline-receiving/shared'
import type pg from 'pg'
import { buildApp } from '../src/app.ts'
import { openTestDatabase, resetTestDatabase } from './helpers.ts'

const headers = { authorization: 'Bearer test-token' }

const db = await openTestDatabase()
const app = buildApp({ db, token: 'test-token', log: new PassThrough().resume() })
after(async () => {
  await app.close()
  await db.end()
})
beforeEach(() => resetTestDatabase(db))

const receive = (client: pg.Pool | pg.PoolClient, deliveryId: string, barcodes: string[]) =>
  client.query(
    `INSERT INTO received_boxes (id, delivery_id, barcode, scanned_at)
     SELECT gen_random_uuid(), $1, unnest($2::text[]), now()`,
    [deliveryId, barcodes],
  )

const boxesOf1001 = [1, 2, 3, 4, 5, 6].map((n) => `BOX-00010${n}`)

async function getDeliveries() {
  const answer = await app.inject({ url: '/deliveries', headers })
  assert.equal(answer.statusCode, 200)
  return answer.json<DeliveriesResponse>().deliveries
}

async function getDelivery(id: string) {
  const delivery = (await getDeliveries()).find((d) => d.id === id)
  assert.ok(delivery)
  return delivery
}

const close = (id: string, payload?: unknown) =>
  app.inject({
    method: 'POST',
    url: `/deliveries/${id}/close`,
    headers: { ...headers, 'content-type': 'application/json' },
    payload: JSON.stringify(payload),
  })

async function closeRefused(id: string) {
  const answer = await close(id, { acceptDifferences: false })
  assert.equal(answer.statusCode, 409)
  assert.equal(answer.json().error, 'differences_not_accepted')
  assert.deepEqual(Object.keys(answer.json()), ['error', 'message'])
  const { status, closedAt, closedWithDifferences } = await getDelivery(id)
  assert.deepEqual([status, closedAt, closedWithDifferences], ['open', null, null])
}

test('GET /deliveries returns everything the phone needs, in a fixed order', async () => {
  // Rewritten rows move to the end of the table, and with statistics PostgreSQL reads tables this small without an
  // index. So the order can come only from the query.
  await db.query(`
    UPDATE deliveries SET supplier = supplier WHERE id = 'D-1001';
    UPDATE invoice_lines SET weight_grams = weight_grams WHERE line_no = 1;
    UPDATE packing_list_boxes SET weight_grams = weight_grams WHERE barcode = 'BOX-000201';
    ANALYZE`)
  await receive(db, 'D-1002', ['BOX-000202'])
  await db.query(`UPDATE received_boxes SET received_at = '2026-01-15T09:30:00.12Z'`)

  const deliveries = await getDeliveries()
  assert.deepEqual(
    deliveries.map(({ id }) => id),
    ['D-1001', 'D-1002', 'D-1003'],
  )
  const rice = { productCode: 'RICE-10', productName: 'Rice 10 kg' }
  const beans = { productCode: 'BEANS-5', productName: 'Black beans 5 kg', weightGrams: 5_000 }
  const sugar = { productCode: 'SUGAR-5', productName: 'Sugar 5 kg', weightGrams: 5_000 }
  assert.deepEqual(deliveries[1], {
    id: 'D-1002',
    supplier: 'Harbor Mill Co.',
    status: 'open',
    expectedOn: '2026-12-29',
    closedAt: null,
    closedWithDifferences: null,
    invoiceLines: [
      { ...rice, weightGrams: 40_000 },
      { productCode: 'FLOUR-10', productName: 'Wheat flour 10 kg', weightGrams: 10_000 },
      beans,
      sugar,
    ],
    boxes: [
      { barcode: 'BOX-000201', ...rice, weightGrams: 10_000, receivedAt: null },
      { barcode: 'BOX-000202', ...rice, weightGrams: 10_000, receivedAt: '2026-01-15T09:30:00.120Z' },
      { barcode: 'BOX-000203', ...rice, weightGrams: 10_000, receivedAt: null },
      { barcode: 'BOX-000204', ...rice, weightGrams: 9_500, receivedAt: null },
      { barcode: 'BOX-000205', ...beans, receivedAt: null },
      { barcode: 'BOX-000206', ...sugar, receivedAt: null },
      { barcode: 'BOX-000207', productCode: 'PASTA-6', productName: 'Pasta 6 kg', weightGrams: 6_000, receivedAt: null },
    ],
  })
})

test('a delivery with no invoice lines or boxes has empty lists', async () => {
  await db.query(`INSERT INTO deliveries (id, supplier, expected_on) VALUES ('D-2000', 'Empty Crate Ltd', '2026-12-30')`)
  const { invoiceLines, boxes } = await getDelivery('D-2000')
  assert.deepEqual([invoiceLines, boxes], [[], []])
})

test('a box listed in two deliveries is received only in the one that scanned it', async () => {
  await receive(db, 'D-1003', ['BOX-000104'])
  const receivedAt = async (id: string) =>
    (await getDelivery(id)).boxes.find(({ barcode }) => barcode === 'BOX-000104')?.receivedAt
  assert.equal(await receivedAt('D-1001'), null)
  assert.ok(await receivedAt('D-1003'))
})

test('a delivery with no differences closes without accepting any', async () => {
  await receive(db, 'D-1001', boxesOf1001)
  const answer = await close('D-1001', { acceptDifferences: false })
  assert.equal(answer.statusCode, 200)
  const { status, closedAt, closedWithDifferences } = await getDelivery('D-1001')
  assert.equal(status, 'closed')
  assert.equal(closedWithDifferences, false)
  assert.deepEqual(answer.json(), { closedAt, closedWithDifferences })
  assert.equal((await getDelivery('D-1002')).status, 'open')
})

test('accepting differences when there are none closes without differences', async () => {
  await receive(db, 'D-1001', boxesOf1001)
  assert.equal((await close('D-1001', { acceptDifferences: true })).json().closedWithDifferences, false)
  assert.equal((await getDelivery('D-1001')).closedWithDifferences, false)
})

test('one box not received is a difference', async () => {
  await receive(db, 'D-1001', boxesOf1001.slice(1))
  await closeRefused('D-1001')
})

test('paperwork that differs is refused until accepted, and closing again changes nothing', async () => {
  const { boxes } = await getDelivery('D-1002')
  await receive(
    db,
    'D-1002',
    boxes.map(({ barcode }) => barcode),
  )
  await closeRefused('D-1002')

  const first = await close('D-1002', { acceptDifferences: true })
  assert.equal(first.statusCode, 200)
  const closed = await getDelivery('D-1002')
  assert.equal(closed.status, 'closed')
  assert.deepEqual(first.json(), { closedAt: closed.closedAt, closedWithDifferences: true })

  for (const acceptDifferences of [true, false]) {
    const again = await close('D-1002', { acceptDifferences })
    assert.equal(again.statusCode, 200)
    assert.deepEqual(again.json(), first.json())
  }
  assert.deepEqual(await getDelivery('D-1002'), closed)
})

test('an unknown delivery is a 404 in the error format', async () => {
  for (const id of ['D-9999', 'D-1001%00']) {
    const answer = await close(id, { acceptDifferences: true })
    assert.equal(answer.statusCode, 404)
    assert.deepEqual(answer.json(), { error: 'not_found', message: 'There is no delivery with this ID.' })
  }
})

test('a body without a boolean acceptDifferences is refused', async () => {
  for (const body of [undefined, null, [], 'true', {}, ...[null, 'true', 1].map((v) => ({ acceptDifferences: v }))]) {
    const answer = await close('D-1001', body)
    assert.equal(answer.statusCode, 400, JSON.stringify(body))
    assert.equal(answer.json().error, 'invalid_request')
    assert.deepEqual(Object.keys(answer.json()), ['error', 'message'])
  }
  assert.equal((await getDelivery('D-1001')).status, 'open')
})

test('close waits for a scan in progress and counts its box', { timeout: 10_000 }, async () => {
  await receive(db, 'D-1001', boxesOf1001.slice(1))
  const scan = await db.connect()
  let closing: ReturnType<typeof close> | undefined
  try {
    // What POST /sync does for one scan.
    await scan.query('BEGIN')
    await scan.query(`SELECT status FROM deliveries WHERE id = 'D-1001' FOR SHARE`)
    let answered = false
    closing = close('D-1001', { acceptDifferences: false }).finally(() => (answered = true))

    const isWaiting = async () => {
      const { rowCount } = await db.query('SELECT FROM pg_stat_activity WHERE $1 = ANY (pg_blocking_pids(pid))', [
        (await scan.query<{ pid: number }>('SELECT pg_backend_pid() AS pid')).rows[0]?.pid,
      ])
      return rowCount === 1
    }
    const deadline = Date.now() + 4_000
    while (!(await isWaiting())) {
      assert.ok(!answered, 'close answered without waiting for the scan')
      assert.ok(Date.now() < deadline, 'close never waited for the scan')
      await sleep(20)
    }
    await receive(scan, 'D-1001', boxesOf1001.slice(0, 1))
    await sleep(20) // Puts the scan clearly after the start of the close transaction.
    await scan.query('UPDATE received_boxes SET received_at = clock_timestamp() WHERE barcode = $1', [boxesOf1001[0]])
    await scan.query('COMMIT')
  } finally {
    scan.release(true) // Also rolls back when the test failed, so that close and the next reset can go on.
    await closing
  }
  assert.equal((await closing).statusCode, 200)
  const { closedAt, closedWithDifferences, boxes } = await getDelivery('D-1001')
  assert.equal(closedWithDifferences, false)
  assert.ok(closedAt! >= boxes[0]!.receivedAt!, 'the delivery looks closed before its last box arrived')
})

test('two closes at the same time give the same answer', { timeout: 10_000 }, async () => {
  // Held until both are waiting. Otherwise the first can finish before the second starts.
  const holder = await db.connect()
  let closing: Promise<Awaited<ReturnType<typeof close>>[]>
  try {
    await holder.query(`BEGIN; SELECT FROM deliveries WHERE id = 'D-1002' FOR SHARE`)
    closing = Promise.all([1, 2].map(() => close('D-1002', { acceptDifferences: true })))
    const deadline = Date.now() + 3_000
    for (let waiting = 0; waiting !== 2; await sleep(10)) {
      assert.ok(Date.now() < deadline, `${waiting} of 2 closes are waiting for the lock`)
      const { rowCount } = await db.query(
        `SELECT FROM pg_stat_activity WHERE datname = current_database() AND wait_event_type = 'Lock'`,
      )
      waiting = rowCount ?? 0
    }
  } finally {
    holder.release(true)
  }
  const [one, two] = await closing
  assert.equal(one?.statusCode, 200)
  assert.equal(two?.statusCode, 200)
  assert.deepEqual(one?.json(), two?.json())
})

test('a failed close gives its connection back without the lock', async () => {
  await db.query('ALTER TABLE deliveries ADD CHECK (closed_at IS NULL)')
  assert.equal((await close('D-1002', { acceptDifferences: true })).statusCode, 500)
  assert.equal(db.idleCount, db.totalCount)
  assert.equal((await getDelivery('D-1002')).status, 'open')
})
