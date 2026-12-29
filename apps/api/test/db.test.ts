import assert from 'node:assert/strict'
import { after, beforeEach, test } from 'node:test'
import { compare, validateScan, type ProductWeight } from '@offline-receiving/shared'
import pg from 'pg'
import { databaseUrl, setupDatabase } from '../src/db.ts'
import { openTestDatabase, resetTestDatabase } from './helpers.ts'

const db = await openTestDatabase()
after(() => db.end())
beforeEach(() => resetTestDatabase(db))

const receive = (deliveryId: string, barcode: string, id: string = crypto.randomUUID()) =>
  db.query('INSERT INTO received_boxes (id, delivery_id, barcode, scanned_at) VALUES ($1, $2, $3, now())', [
    id,
    deliveryId,
    barcode,
  ])

test('the reset refuses a database whose name does not end in _test', async () => {
  // Read-only, so a broken guard fails this test instead of emptying the database.
  const real = new pg.Pool({ connectionString: databaseUrl, options: '-c default_transaction_read_only=on' })
  try {
    await assert.rejects(resetTestDatabase(real), /does not end in _test/)
  } finally {
    await real.end()
  }
})

test('running the setup again adds nothing and keeps the current state', async () => {
  const tables = ['products', 'deliveries', 'invoice_lines', 'packing_list_boxes', 'received_boxes']
  const readAll = () => Promise.all(tables.map(async (table) => (await db.query(`TABLE ${table}`)).rows))

  await receive('D-1001', 'BOX-000101')
  await db.query(`UPDATE deliveries SET status = 'closed', closed_at = now(), closed_with_differences = true
                  WHERE id = 'D-1001'`)
  const before = await readAll()
  await setupDatabase(db)
  assert.deepEqual(await readAll(), before)
})

test('two servers can set up an empty database at the same time', async () => {
  for (let round = 0; round < 5; round++) {
    await db.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public')
    await Promise.all([setupDatabase(db), setupDatabase(db)])
  }
})

test('a box listed in two deliveries is received only once', async () => {
  await receive('D-1001', 'BOX-000104')
  await assert.rejects(receive('D-1003', 'BOX-000104'), { constraint: 'received_boxes_barcode_key' })
})

test('a scan ID is stored only once', async () => {
  const id = crypto.randomUUID()
  await receive('D-1001', 'BOX-000101', id)
  await assert.rejects(receive('D-1001', 'BOX-000102', id), { constraint: 'received_boxes_pkey' })
})

test('a box is received only in a delivery that lists it', async () => {
  await assert.rejects(receive('D-1002', 'BOX-000101'), { constraint: 'received_boxes_delivery_id_barcode_fkey' })
})

const refused = {
  deliveries_status_check: `UPDATE deliveries SET status = 'lost'`,
  invoice_lines_weight_grams_check: 'UPDATE invoice_lines SET weight_grams = 0',
  packing_list_boxes_weight_grams_check: 'UPDATE packing_list_boxes SET weight_grams = 0',
  invoice_lines_pkey: 'UPDATE invoice_lines SET line_no = 1',
  packing_list_boxes_pkey: `UPDATE packing_list_boxes SET barcode = 'BOX-000101'`,
  invoice_lines_delivery_id_fkey: `UPDATE invoice_lines SET delivery_id = 'X' || delivery_id`,
  invoice_lines_product_code_fkey: `UPDATE invoice_lines SET product_code = 'NONE'`,
  packing_list_boxes_delivery_id_fkey: `UPDATE packing_list_boxes SET delivery_id = 'X' || delivery_id`,
  packing_list_boxes_product_code_fkey: `UPDATE packing_list_boxes SET product_code = 'NONE'`,
}

for (const [constraint, sql] of Object.entries(refused)) {
  test(`PostgreSQL enforces ${constraint}`, () => assert.rejects(db.query(sql), { constraint }))
}

test('the demo data has the cases the spec describes', async () => {
  const { rows: boxes } = await db.query<ProductWeight & { deliveryId: string; barcode: string }>(`
    SELECT delivery_id AS "deliveryId", barcode, product_code AS "productCode", name AS "productName",
           weight_grams AS "weightGrams"
    FROM packing_list_boxes JOIN products ON code = product_code ORDER BY delivery_id, barcode`)
  const { rows: lines } = await db.query<ProductWeight & { deliveryId: string }>(`
    SELECT delivery_id AS "deliveryId", product_code AS "productCode", name AS "productName",
           weight_grams AS "weightGrams"
    FROM invoice_lines JOIN products ON code = product_code ORDER BY delivery_id, line_no`)

  for (const { deliveryId, barcode } of boxes) {
    const scan = { id: crypto.randomUUID(), deliveryId, barcode, scannedAt: '2026-01-15T09:30:00Z' }
    assert.deepEqual(validateScan(scan).scan, scan)
  }

  const inDelivery = (id: string) => (item: { deliveryId: string }) => item.deliveryId === id
  const results = (id: string) =>
    compare(lines.filter(inDelivery(id)), boxes.filter(inDelivery(id))).map((p) => [
      p.productCode,
      p.result,
      p.differenceGrams,
    ])
  assert.deepEqual(results('D-1001'), [
    ['RICE-10', 'match', 0],
    ['BEANS-5', 'match', 0],
  ])
  assert.deepEqual(results('D-1002'), [
    ['RICE-10', 'weight_mismatch', -500],
    ['FLOUR-10', 'missing_on_packing_list', -10_000],
    ['BEANS-5', 'match', 0],
    ['SUGAR-5', 'match', 0],
    ['PASTA-6', 'missing_on_invoice', 6_000],
  ])
  assert.deepEqual(results('D-1003'), [
    ['RICE-10', 'match', 0],
    ['SUGAR-5', 'match', 0],
    ['PASTA-6', 'match', 0],
  ])

  assert.equal(boxes.filter(inDelivery('D-1001')).length, 6)
  assert.ok(boxes.filter(inDelivery('D-1003')).length >= 5)
  const listedTwice = boxes.filter((box, i) => boxes.findIndex((b) => b.barcode === box.barcode) !== i)
  assert.deepEqual(
    listedTwice.map((box) => [box.deliveryId, box.barcode]),
    [['D-1003', 'BOX-000104']],
  )
  assert.ok(boxes.some((box) => box.deliveryId === 'D-1001' && box.barcode === 'BOX-000104'))
})
