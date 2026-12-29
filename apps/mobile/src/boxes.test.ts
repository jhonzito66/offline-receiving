import type { Delivery, PackingListBox, RejectReason } from '@offline-receiving/shared'
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { countBoxes, countScans, getBoxes, getCellDelays, sortDeliveries } from './boxes.ts'
import type { StoredScan } from './db.ts'

const NOW = '2026-01-15T09:30:00.000Z'

function delivery(boxes: Record<string, string | null>, changes: Partial<Delivery> = {}): Delivery {
  return {
    id: 'D-1',
    supplier: 'Northpine Foods',
    status: 'open',
    expectedOn: '2026-01-15',
    closedAt: null,
    closedWithDifferences: null,
    invoiceLines: [],
    boxes: Object.entries(boxes).map(
      ([barcode, receivedAt]): PackingListBox => ({
        barcode,
        receivedAt,
        productCode: 'RICE-10',
        productName: 'Rice 10 kg',
        weightGrams: 10_000,
      }),
    ),
    ...changes,
  }
}

function scan(
  barcode: string,
  status: StoredScan['status'],
  deliveryId = 'D-1',
  reason: Exclude<RejectReason, 'already_received'> = 'delivery_closed',
): StoredScan {
  const id = `${deliveryId}-${barcode}-${status}`
  return {
    id,
    deliveryId,
    barcode,
    scannedAt: NOW,
    status,
    rejection: status === 'rejected' ? { id, status, reason } : null,
  }
}

const states = (boxes: ReturnType<typeof getBoxes>) => boxes.map(({ barcode, cell, status }) => [barcode, cell, status])

test('each box has its state, in packing list order', () => {
  const boxes = getBoxes(delivery({ E: null, D: null, C: null, B: NOW, A: null }), [
    scan('A', 'pending'),
    scan('C', 'rejected'),
    scan('D', 'synced'),
    scan('E', 'pending', 'D-2'),
  ])
  assert.deepEqual(states(boxes), [
    ['E', 'not_received', 'not_received'],
    ['D', 'received', 'synced'],
    ['C', 'rejected', 'rejected'],
    ['B', 'received', 'received'],
    ['A', 'pending', 'pending'],
  ])
  assert.deepEqual(countBoxes(boxes), { received: 2, total: 5, pending: 1, rejected: 1, notReceived: 1 })
})

test('a pending scan is never counted as received', () => {
  const boxes = getBoxes(delivery({ A: null }), [scan('A', 'pending')])
  assert.equal(countBoxes(boxes).received, 0)
})

test('a box received by another phone is full in the strip and still needs attention', () => {
  const boxes = getBoxes(delivery({ A: NOW }), [scan('A', 'rejected')])
  assert.deepEqual(states(boxes), [['A', 'received', 'rejected']])
  assert.deepEqual(countBoxes(boxes), { received: 1, total: 1, pending: 0, rejected: 1, notReceived: 0 })
})

test('the answer to a scan shows a box as received before the next download', () => {
  const answered = (deliveryId: string): StoredScan => ({
    ...scan('A', 'rejected'),
    rejection: { id: '1', status: 'rejected', reason: 'already_received', receivedAt: NOW, deliveryId },
  })
  assert.deepEqual(states(getBoxes(delivery({ A: null }), [answered('D-1')])), [['A', 'received', 'rejected']])
  assert.deepEqual(states(getBoxes(delivery({ A: null }), [answered('D-2')])), [['A', 'rejected', 'rejected']])
})

test('a box scanned again keeps its earlier rejection', () => {
  const scans = [scan('A', 'rejected'), scan('A', 'pending')]
  const [box] = getBoxes(delivery({ A: null }), scans)
  assert.equal(box?.status, 'pending')
  assert.equal(box?.rejection?.reason, 'delivery_closed')
  assert.deepEqual(countScans(scans), { pending: 1, rejected: 0 })
})

test('a scanned box that left the packing list is still shown, but not in the total', () => {
  const boxes = getBoxes(delivery({ A: null }), [scan('X', 'rejected')])
  assert.equal(boxes[1]?.barcode, 'X')
  assert.equal(boxes[1]?.listed, null)
  assert.deepEqual(countBoxes(boxes), { received: 0, total: 1, pending: 0, rejected: 1, notReceived: 1 })
})

test('a synced box that left the packing list is not counted as received', () => {
  const boxes = getBoxes(delivery({ A: null }), [scan('X', 'synced')])
  assert.deepEqual(states(boxes), [
    ['A', 'not_received', 'not_received'],
    ['X', 'received', 'synced'],
  ])
  assert.deepEqual(countBoxes(boxes), { received: 0, total: 1, pending: 0, rejected: 0, notReceived: 1 })
})

test('a box received by another phone keeps its pending scan', () => {
  const boxes = getBoxes(delivery({ A: NOW }), [scan('A', 'pending')])
  assert.deepEqual(states(boxes), [['A', 'received', 'pending']])
  assert.deepEqual(countBoxes(boxes), { received: 1, total: 1, pending: 1, rejected: 0, notReceived: 0 })
})

test('a box rejected twice shows the last reason', () => {
  const scans = [scan('A', 'rejected'), scan('A', 'rejected', 'D-1', 'invalid_scan')]
  assert.equal(getBoxes(delivery({ A: null }), scans)[0]?.rejection?.reason, 'invalid_scan')
})

test('boxes of different deliveries never share a count, whatever their codes', () => {
  assert.deepEqual(countScans([scan('B C', 'pending', 'A'), scan('C', 'rejected', 'A B')]), { pending: 1, rejected: 1 })
})

test('the sync bar counts the same barcode once for each delivery, and more than one batch', () => {
  const many = Array.from({ length: 150 }, (_, index) => scan(`P${index}`, 'pending'))
  assert.deepEqual(countScans([scan('A', 'rejected'), scan('A', 'pending', 'D-2'), ...many]), {
    pending: 151,
    rejected: 1,
  })
})

test('open deliveries come first, then by expected date', () => {
  const sorted = sortDeliveries([
    delivery({}, { id: 'closed', status: 'closed', expectedOn: '2026-01-01' }),
    delivery({}, { id: 'late', expectedOn: '2026-02-01' }),
    delivery({}, { id: 'early', expectedOn: '2026-01-20' }),
  ])
  assert.deepEqual(sorted.map(({ id }) => id), ['early', 'late', 'closed'])
})

test('changed cells settle from left to right, all started within 600 ms', () => {
  assert.deepEqual(
    getCellDelays(
      ['pending', 'received', 'pending', 'pending'],
      ['received', 'received', 'received', 'rejected'],
    ),
    [0, 0, 60, 120],
  )
  const delays = getCellDelays(Array(30).fill('pending'), Array(30).fill('received'))
  assert.equal(Math.round(Math.max(...delays)), 600)
})
