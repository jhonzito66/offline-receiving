import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { StoredScan } from './db.ts'
import { answerScan, describeScan, findTypedCode, isNewRead, noReads, type ScanAnswer } from './scan.ts'

test('a label is answered once, until it has been out of view for 1.5 seconds', () => {
  const reads = noReads()
  const answers = [0, 500, 1700, 2200, 3699, 5198, 5200, 6700, 6800].filter((now) => isNewRead(reads, 'A', now, true))
  assert.deepEqual(answers, [500, 6800])
})

test('a wrong read of a moving label is not answered', () => {
  // The order that the camera of an Android emulator gave for one label in 2.4 seconds. T is the wrong code.
  const order = 'TTTTXXXXXTXTXXXXXXTTTTTTXXXXTXXXXXXXTTTXXXTXXXTXXXXXXXXXXXXXXX'
  const reads = noReads()
  const answers = [...order].filter((code, index) => isNewRead(reads, code, index * 40, code === 'X'))
  assert.deepEqual(answers, ['X'])
})

test('a label that is not on the list is refused when it is the only one for half a second', () => {
  const reads = noReads()
  const answers = [0, 100, 200, 300, 400, 499, 500, 600].filter((now) => isNewRead(reads, 'B', now, false))
  assert.deepEqual(answers, [500])
  // The camera library repeats a label that does not move at all only every 500 ms.
  const still = noReads()
  assert.deepEqual([0, 510, 1020].filter((now) => isNewRead(still, 'B', now, false)), [510])
})

test('two labels in view do not take turns', () => {
  const reads = noReads()
  const answers = [0, 10, 20, 30, 40, 50].filter((now) => isNewRead(reads, now % 20 ? 'B' : 'A', now, true))
  assert.deepEqual(answers, [20, 30])
})

test('while paused, a new label waits and an answered one stays answered', () => {
  const reads = noReads()
  reads.answered.set('A', 0)
  for (let now = 100; now <= 3000; now += 100) {
    assert.equal(isNewRead(reads, 'A', now, true, true), false)
    assert.equal(isNewRead(reads, 'B', now, true, true), false)
  }
  assert.equal(isNewRead(reads, 'A', 3100, true), false)
  assert.equal(isNewRead(reads, 'B', 3100, true), true)
})

const box = { barcode: 'BOX-1a', productCode: 'R', productName: 'Rice 10 kg', weightGrams: 10_000, receivedAt: null }
const receivedAt = new Date(2026, 11, 29, 9, 20).toISOString()
const setAside = 'Set this box aside and tell your supervisor.'

test('a typed code may differ in case, but an exact match comes first', () => {
  const boxes = [box, { ...box, barcode: 'box-1A' }]
  assert.equal(findTypedCode('box-1A', boxes), 'box-1A')
  assert.equal(findTypedCode('BOX-1A', boxes), 'BOX-1a')
  assert.equal(findTypedCode('BOX-2', boxes), 'BOX-2')
})

test('a write that fails is never shown as saved', () => {
  const failed = answerScan('A', false, () => {
    throw new Error('disk full')
  })
  assert.deepEqual(describeScan(failed, undefined, 'D-1', false), {
    tone: 'stop',
    mark: 'rejected',
    title: 'Not saved',
    code: 'A',
    detail: 'The phone could not save this box. Move the camera away, then scan it again.',
    next: 'If this repeats, tell your supervisor.',
  })
  assert.match(describeScan({ ...failed, typed: true }, undefined, 'D-1', false).detail ?? '', /Try again\.$/)
})

test('a saved scan follows its status after a sync', () => {
  const saved = answerScan('A', false, () => ({ status: 'saved', box }))
  const stored = { id: '1', deliveryId: 'D-1', barcode: 'A', scannedAt: receivedAt, status: 'pending', rejection: null } as const
  const product = { tone: 'saved', code: 'A', detail: 'Rice 10 kg · 10.000 kg' }
  const describe = (scan: StoredScan) => describeScan(saved, scan, 'D-1', false)
  assert.deepEqual(describe(stored), { ...product, mark: 'pending', title: 'Saved. Pending' })
  assert.deepEqual(describe({ ...stored, status: 'synced' }), { ...product, mark: 'synced', title: 'Saved. Synced' })
  const rejection = { id: '1', status: 'rejected', reason: 'already_received', receivedAt, deliveryId: 'D-2' } as const
  assert.deepEqual(describe({ ...stored, status: 'rejected', rejection }), {
    tone: 'stop',
    mark: 'rejected',
    title: 'Rejected',
    code: 'A',
    detail: 'Already received in D-2 on 29\u00a0Dec at\u00a009:20.',
    next: setAside,
  })
  // Another phone received it in this same delivery: the box is fine.
  const counted = describeScan(saved, { ...stored, status: 'rejected', rejection }, 'D-1', false, true)
  assert.equal(counted.next, 'It is already counted in this delivery.')
})

test('each refusal has its own panel', () => {
  const stop = { tone: 'stop', mark: 'rejected', code: 'A', next: setAside }
  const cases: [ScanAnswer['result'], object][] = [
    [
      { status: 'refused', reason: 'already_scanned', deliveryId: 'D-1' },
      { tone: 'notice', title: 'Already scanned', code: 'A', detail: 'You do not need to scan it again.' },
    ],
    [
      { status: 'refused', reason: 'already_scanned', deliveryId: 'D-2' },
      { ...stop, title: 'Already scanned for D-2' },
    ],
    [
      { status: 'refused', reason: 'already_received', deliveryId: 'D-1', receivedAt },
      { tone: 'notice', title: 'Already received', code: 'A', detail: 'Received on 29\u00a0Dec at\u00a009:20.' },
    ],
    [
      { status: 'refused', reason: 'already_received', deliveryId: 'D-2', receivedAt },
      { ...stop, title: 'Already received in D-2' },
    ],
    [{ status: 'refused', reason: 'not_on_packing_list' }, { ...stop, title: 'Not on this packing list' }],
    [
      { status: 'refused', reason: 'delivery_closed' },
      { ...stop, title: 'Delivery closed', detail: 'No more boxes can be added.' },
    ],
    [
      { status: 'refused', reason: 'empty_code' },
      { tone: 'notice', title: 'No code entered', detail: 'Type the code printed on the box label.' },
    ],
  ]
  for (const [result, panel] of cases) {
    assert.deepEqual(describeScan({ code: 'A', typed: false, result }, undefined, 'D-1', false), panel)
  }
  const typed = { code: 'A', typed: true, result: { status: 'refused', reason: 'not_on_packing_list' } } as const
  assert.deepEqual(describeScan(typed, undefined, 'D-1', false), {
    ...stop,
    title: 'Not on this packing list',
    detail: 'Check the code.',
    next: 'If it is right, set this box aside and tell your supervisor.',
  })
})
