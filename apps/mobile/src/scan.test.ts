import assert from 'node:assert/strict'
import { test } from 'node:test'
import { describeScan, isNewRead, type ScanAnswer } from './scan.ts'

test('a label in view is answered once, until it has been out of view for 1.5 seconds', () => {
  const reads = new Map<string, number>()
  assert.equal(isNewRead(reads, 'A', 0), true)
  for (let now = 100; now <= 5000; now += 100) assert.equal(isNewRead(reads, 'A', now), false)
  assert.equal(isNewRead(reads, 'A', 6499), false)
  assert.equal(isNewRead(reads, 'A', 7999), true)
})

test('a different label is answered at once, and two labels in view do not take turns', () => {
  const reads = new Map<string, number>()
  assert.equal(isNewRead(reads, 'A', 0), true)
  assert.equal(isNewRead(reads, 'B', 10), true)
  assert.equal(isNewRead(reads, 'A', 20), false)
  assert.equal(isNewRead(reads, 'B', 30), false)
})

test('while paused, a new label waits and an answered one stays answered', () => {
  const reads = new Map([['A', 0]])
  for (let now = 100; now <= 3000; now += 100) {
    assert.equal(isNewRead(reads, 'A', now, true), false)
    assert.equal(isNewRead(reads, 'B', now, true), false)
  }
  assert.equal(isNewRead(reads, 'A', 3100), false)
  assert.equal(isNewRead(reads, 'B', 3100), true)
})

test('each answer has its own panel', () => {
  const box = { barcode: 'A', productCode: 'R', productName: 'Rice 10 kg', weightGrams: 10_000, receivedAt: null }
  const receivedAt = new Date(2026, 11, 29, 9, 20).toISOString()
  const setAside = 'Set this box aside and tell your supervisor.'
  const cases: [ScanAnswer, string, string, string][] = [
    [{ status: 'saved', box }, 'saved', 'Saved. Pending', 'Rice 10 kg · 10.000 kg'],
    [
      { status: 'refused', reason: 'already_scanned', deliveryId: 'D-1' },
      'notice',
      'Already scanned',
      'You do not need to scan it again.',
    ],
    [{ status: 'refused', reason: 'already_scanned', deliveryId: 'D-2' }, 'stop', 'Already scanned for D-2', setAside],
    [
      { status: 'refused', reason: 'already_received', deliveryId: 'D-1', receivedAt },
      'notice',
      'Already received',
      'Received on 29 Dec at 09:20.',
    ],
    [
      { status: 'refused', reason: 'already_received', deliveryId: 'D-2', receivedAt },
      'stop',
      'Already received in D-2',
      setAside,
    ],
    [{ status: 'refused', reason: 'not_on_packing_list' }, 'stop', 'Not on this packing list', setAside],
    [
      { status: 'refused', reason: 'delivery_closed' },
      'stop',
      'Delivery closed',
      `No more boxes can be added. ${setAside}`,
    ],
    [
      { status: 'failed' },
      'stop',
      'Not saved',
      'The phone could not save this box. Scan it again. If this repeats, tell your supervisor.',
    ],
  ]
  for (const [answer, tone, title, detail] of cases) {
    assert.deepEqual(describeScan(answer, 'A', 'D-1', false), { tone, title, code: 'A', detail })
  }
  assert.deepEqual(describeScan({ status: 'refused', reason: 'empty_code' }, '', 'D-1', false), {
    tone: 'notice',
    title: 'No code entered',
    detail: 'Type the code printed on the box label.',
  })
})
