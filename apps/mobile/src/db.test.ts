import type { Delivery, ScanResult } from '@offline-receiving/shared'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync, type SQLInputValue } from 'node:sqlite'
import { test } from 'node:test'
import {
  applyResults,
  closeLocalDelivery,
  createTables,
  type Database,
  getDeliveries,
  getLastSync,
  getPendingScans,
  getScans,
  replaceDeliveries,
  saveScan,
} from './db.ts'

const NOW = '2026-01-15T09:30:00.000Z'
const LATER = '2026-01-15T10:00:00.000Z'

/** The few expo-sqlite calls that db.ts uses, on Node's SQLite. */
function open(path = ':memory:') {
  const sqlite = new DatabaseSync(path)
  const db = {
    execSync: (source: string) => sqlite.exec(source),
    runSync: (source: string, params: SQLInputValue[] = []) => sqlite.prepare(source).run(...params),
    getAllSync: (source: string, params: SQLInputValue[] = []) =>
      sqlite.prepare(source).all(...params).map((row) => ({ ...row })),
    getFirstSync: (source: string, params: SQLInputValue[] = []) => sqlite.prepare(source).get(...params) ?? null,
    // The same steps as expo-sqlite.
    withTransactionSync(task: () => void) {
      try {
        sqlite.exec('BEGIN')
        task()
        sqlite.exec('COMMIT')
      } catch (error) {
        try {
          sqlite.exec('ROLLBACK')
        } catch {
          // SQLite may already have rolled back.
        }
        throw error
      }
    },
  } as unknown as Database
  createTables(db)
  return { db, close: () => sqlite.close() }
}

function delivery(id: string, barcodes: string[], changes: Partial<Delivery> = {}): Delivery {
  return {
    id,
    supplier: 'Northpine Foods',
    status: 'open',
    expectedOn: '2026-01-15',
    closedAt: null,
    closedWithDifferences: null,
    invoiceLines: [],
    boxes: barcodes.map((barcode) => box(barcode)),
    ...changes,
  }
}

function box(barcode: string, receivedAt: string | null = null) {
  return { barcode, productCode: 'RICE-10', productName: 'Rice 10 kg', weightGrams: 10_000, receivedAt }
}

const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const scan = (n: number, barcode: string, deliveryId = 'D-1') => ({ id: uuid(n), deliveryId, barcode, scannedAt: NOW })
const accepted = (n: number): ScanResult => ({ id: uuid(n), status: 'accepted' })
const statuses = (db: Database) => getScans(db).map(({ status }) => status)

/** D-1 and D-2 both list box C. */
function openWithDeliveries() {
  const { db } = open()
  replaceDeliveries(db, [delivery('D-1', ['A', 'B', 'C']), delivery('D-2', ['C', 'D'])], NOW)
  return db
}

test('a saved scan is pending and returns its box', () => {
  const db = openWithDeliveries()
  assert.deepEqual(saveScan(db, scan(1, ' A\n')), { status: 'saved', box: box('A') })
  assert.deepEqual(getPendingScans(db), [scan(1, 'A')])
  assert.deepEqual(getScans(db), [{ ...scan(1, 'A'), status: 'pending', rejection: null }])
})

test('each refusal has its reason and leaves no record', () => {
  const { db } = open()
  replaceDeliveries(
    db,
    [
      delivery('D-1', [], { boxes: [box('A'), box('R', LATER)] }),
      delivery('D-2', ['D']),
      delivery('D-3', [], {
        status: 'closed',
        closedAt: NOW,
        closedWithDifferences: false,
        boxes: [box('E'), box('F', LATER)],
      }),
    ],
    NOW,
  )
  const refused = (reason: string, detail = {}) => ({ status: 'refused', reason, ...detail })
  assert.deepEqual(saveScan(db, scan(1, '')), refused('empty_code'))
  assert.deepEqual(saveScan(db, scan(1, ' \n')), refused('empty_code'))
  assert.deepEqual(saveScan(db, scan(1, 'D')), refused('not_on_packing_list'))
  assert.deepEqual(saveScan(db, scan(1, 'A', 'D-9')), refused('not_on_packing_list'))
  assert.deepEqual(saveScan(db, scan(1, 'R')), refused('already_received', { receivedAt: LATER, deliveryId: 'D-1' }))
  // Received comes before closed: the operator has nothing to do.
  assert.deepEqual(
    saveScan(db, scan(1, 'F', 'D-3')),
    refused('already_received', { receivedAt: LATER, deliveryId: 'D-3' }),
  )
  assert.deepEqual(saveScan(db, scan(1, 'E', 'D-3')), refused('delivery_closed'))
  assert.deepEqual(getScans(db), [])
})

test('a box already scanned on this phone is refused with the delivery it was scanned for', () => {
  const db = openWithDeliveries()
  saveScan(db, scan(1, 'C', 'D-1'))
  const refusal = { status: 'refused', reason: 'already_scanned', deliveryId: 'D-1' }
  assert.deepEqual(saveScan(db, scan(2, 'C', 'D-1')), refusal)
  assert.deepEqual(saveScan(db, scan(2, 'C', 'D-2')), refusal)
  applyResults(db, [accepted(1)])
  assert.deepEqual(saveScan(db, scan(2, 'C', 'D-2')), refusal)
  assert.equal(getScans(db).length, 1)
})

test('a box received in another delivery is refused with that delivery', () => {
  const { db } = open()
  replaceDeliveries(db, [delivery('D-1', [], { boxes: [box('C', LATER)] }), delivery('D-3', ['C'])], NOW)
  const refusal = { status: 'refused', reason: 'already_received', receivedAt: LATER, deliveryId: 'D-1' }
  assert.deepEqual(saveScan(db, scan(1, 'C', 'D-3')), refusal)
  assert.deepEqual(getScans(db), [])
})

test('a scan the API would refuse is not saved', () => {
  const db = openWithDeliveries()
  const valid = scan(1, 'A')
  for (const bad of [{ ...valid, id: 'ABCDEF00-0000-4000-8000-000000000001' }, { ...valid, scannedAt: 'today' }]) {
    assert.throws(() => saveScan(db, bad), /invalid scan/i)
  }
  assert.deepEqual(getScans(db), [])
})

test('SQLite itself refuses a second active scan of a box', () => {
  const db = openWithDeliveries()
  saveScan(db, scan(1, 'A'))
  const insert = "INSERT INTO scans (id, delivery_id, barcode, scanned_at, status) VALUES ('x', 'D-1', 'A', '', 'pending')"
  assert.throws(() => db.execSync(insert), /UNIQUE/)
})

test('a failed write throws instead of reporting a saved scan', () => {
  const db = openWithDeliveries()
  db.execSync("CREATE TRIGGER disk_full BEFORE INSERT ON scans BEGIN SELECT RAISE(ABORT, 'disk full'); END")
  assert.throws(() => saveScan(db, scan(1, 'A')), /disk full/)
  assert.deepEqual(getScans(db), [])
})

test('a rejected box can be scanned again, and the rejection stays', () => {
  const db = openWithDeliveries()
  // The second scan has the lower ID, so only the order of saving puts it last.
  saveScan(db, scan(2, 'C'))
  const rejection: ScanResult = {
    id: uuid(2),
    status: 'rejected',
    reason: 'already_received',
    receivedAt: LATER,
    deliveryId: 'D-2',
  }
  assert.equal(applyResults(db, [rejection]), 1)
  assert.equal(saveScan(db, scan(1, 'C')).status, 'saved')
  assert.deepEqual(getScans(db), [
    { ...scan(2, 'C'), status: 'rejected', rejection },
    { ...scan(1, 'C'), status: 'pending', rejection: null },
  ])
  assert.deepEqual(getPendingScans(db), [scan(1, 'C')])
})

test('pending scans come oldest first, 100 at a time', () => {
  const { db } = open()
  const barcodes = Array.from({ length: 101 }, (_, i) => `BOX-${i}`)
  replaceDeliveries(db, [delivery('D-1', barcodes)], NOW)
  // Descending IDs and times: only the order of saving counts, because the phone's clock can change.
  barcodes.forEach((barcode, i) =>
    saveScan(db, { ...scan(999 - i, barcode), scannedAt: new Date(1e12 - i).toISOString() }),
  )
  assert.deepEqual(getPendingScans(db).map(({ barcode }) => barcode), barcodes.slice(0, 100))
})

test('results settle only the scans they name', () => {
  const db = openWithDeliveries()
  for (const [i, barcode] of ['A', 'B', 'C'].entries()) saveScan(db, scan(i + 1, barcode))
  const rejection: ScanResult = { id: uuid(2), status: 'rejected', reason: 'delivery_closed' }
  assert.equal(applyResults(db, [accepted(1), rejection, accepted(99)]), 2)
  assert.deepEqual(statuses(db), ['synced', 'rejected', 'pending'])
  assert.deepEqual(getScans(db)[1]?.rejection, rejection)
})

test('a settled scan is not changed by a later result', () => {
  const db = openWithDeliveries()
  saveScan(db, scan(1, 'A'))
  saveScan(db, scan(2, 'B'))
  const reject = (n: number): ScanResult => ({ id: uuid(n), status: 'rejected', reason: 'invalid_scan' })
  applyResults(db, [accepted(1), reject(2)])
  assert.equal(applyResults(db, [reject(1), accepted(2)]), 0)
  assert.deepEqual(statuses(db), ['synced', 'rejected'])
})

test('when one result fails, none is applied', () => {
  const db = openWithDeliveries()
  saveScan(db, scan(1, 'A'))
  saveScan(db, scan(2, 'B'))
  // Not accepted and without a reason, so the CHECK on the table refuses it.
  const broken = { id: uuid(2), status: 'unknown' } as unknown as ScanResult
  assert.throws(() => applyResults(db, [accepted(1), broken]), /CHECK/)
  assert.deepEqual(statuses(db), ['pending', 'pending'])
  // The transaction was closed, so the next one works.
  assert.equal(applyResults(db, [accepted(1), accepted(2)]), 2)
})

test('a download replaces deliveries, keeps their order and leaves scans alone', () => {
  const { db } = open()
  assert.equal(getLastSync(db), null)
  assert.deepEqual(getDeliveries(db), [])
  replaceDeliveries(db, [delivery('D-1', ['A']), delivery('D-2', ['B'])], NOW)
  saveScan(db, scan(1, 'A'))

  const updated = [delivery('D-3', ['E']), delivery('D-1', ['A'], { status: 'closed', closedAt: LATER })]
  replaceDeliveries(db, updated, LATER)
  assert.deepEqual(getDeliveries(db), updated)
  assert.equal(getLastSync(db), LATER)
  assert.deepEqual(getPendingScans(db), [scan(1, 'A')])
})

test('a confirmed close is kept until the next download, and refuses new scans', () => {
  const db = openWithDeliveries()
  closeLocalDelivery(db, 'D-1', { closedAt: LATER, closedWithDifferences: true })
  assert.deepEqual(getDeliveries(db), [
    delivery('D-1', ['A', 'B', 'C'], { status: 'closed', closedAt: LATER, closedWithDifferences: true }),
    delivery('D-2', ['C', 'D']),
  ])
  assert.deepEqual(saveScan(db, scan(1, 'A')), { status: 'refused', reason: 'delivery_closed' })
  assert.equal(saveScan(db, scan(1, 'D', 'D-2')).status, 'saved')
})

test('a delivery missing from the download stays until its scans are synced', () => {
  const db = openWithDeliveries()
  const stored = () => getDeliveries(db).map(({ id }) => id)
  saveScan(db, scan(1, 'A', 'D-1'))
  saveScan(db, scan(2, 'D', 'D-2'))
  replaceDeliveries(db, [], NOW)
  assert.deepEqual(stored(), ['D-1', 'D-2'])
  assert.equal(getPendingScans(db).length, 2)

  applyResults(db, [accepted(1), { id: uuid(2), status: 'rejected', reason: 'not_on_packing_list' }])
  replaceDeliveries(db, [], NOW)
  assert.deepEqual(stored(), ['D-2'])
  assert.deepEqual(statuses(db), ['synced', 'rejected'])
})

test('a download that fails midway changes nothing', () => {
  const db = openWithDeliveries()
  const before = getDeliveries(db)
  const broken = { ...delivery('D-4', []), id: null } as unknown as Delivery
  assert.throws(() => replaceDeliveries(db, [delivery('D-3', ['E']), broken], LATER), /NOT NULL/)
  assert.deepEqual(getDeliveries(db), before)
  assert.equal(getLastSync(db), NOW)
})

test('everything survives reopening the database file', (t) => {
  const folder = mkdtempSync(join(tmpdir(), 'receiving-'))
  t.after(() => rmSync(folder, { recursive: true }))
  const path = join(folder, 'test.db')
  const first = open(path)
  replaceDeliveries(first.db, [delivery('D-1', ['A'])], NOW)
  saveScan(first.db, scan(1, 'A'))

  // Read by a second connection before the first one closes, as after a killed app.
  const second = open(path)
  assert.deepEqual(getPendingScans(second.db), [scan(1, 'A')])
  assert.deepEqual(getDeliveries(second.db), [delivery('D-1', ['A'])])
  assert.equal(getLastSync(second.db), NOW)
  first.close()
  second.close()
})
