import type { ProductComparison } from '@offline-receiving/shared'
import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { StoredScan } from './db.ts'
import {
  count,
  describeDifference,
  describeRejection,
  describeSettled,
  describeSync,
  formatDateTime,
  formatDay,
  formatTime,
  formatWeight,
  speak,
  speakScanResult,
  speakSync,
  spoken,
  summarize,
  type SyncState,
} from './text.ts'

// Local times, so the tests pass in every time zone.
const NOW = new Date(2026, 11, 29, 9, 31)
const TODAY = new Date(2026, 11, 29, 9, 2).toISOString()

test('weights always have three decimals', () => {
  assert.equal(formatWeight(12_500), '12.500 kg')
  assert.equal(formatWeight(1), '0.001 kg')
})

test('times are local, with the day when it is not today', () => {
  assert.equal(formatTime(TODAY, NOW), '09:02')
  assert.equal(formatTime(new Date(2026, 11, 28, 23, 5).toISOString(), NOW), '28 Dec, 23:05')
  assert.equal(formatDateTime(TODAY), '29\u00a0Dec at\u00a009:02')
  assert.equal(formatDay('2026-03-01'), '1 Mar')
})

test('screen readers get whole words', () => {
  assert.equal(spoken('Rice 10 kg, 10.000 kg, 29 Dec at 09:02'), 'Rice 10 kilograms, 10.000 kilograms, 29 December at 09:02')
  assert.equal(spoken(formatDateTime(TODAY)), '29 December at 09:02')
  assert.equal(spoken('Can 5 Red'), 'Can 5 Red')
  assert.equal(spoken('Rice 10 kg\n10.000 kg'), 'Rice 10 kilograms, 10.000 kilograms')
})

test('the summary leaves out counts that are zero', () => {
  const counts = { received: 2, total: 6, pending: 0, rejected: 0, notReceived: 4 }
  assert.deepEqual(summarize(counts), ['2 of 6 received'])
  assert.deepEqual(summarize({ ...counts, pending: 3, rejected: 1 }), ['2 of 6 received', '3 pending', '1 rejected'])
  assert.equal(count('box', 'boxes', 1), '1 box')
  assert.equal(count('box', 'boxes', 0), '0 boxes')
})

test('every rejection and every difference has its own words', () => {
  const rejections: [NonNullable<StoredScan['rejection']>, string][] = [
    [
      { id: '1', status: 'rejected', reason: 'already_received', receivedAt: TODAY, deliveryId: 'D-1001' },
      'Already received in D-1001 on 29\u00a0Dec at\u00a009:02.',
    ],
    [
      { id: '1', status: 'rejected', reason: 'not_on_packing_list' },
      'The server does not have this box on this packing list.',
    ],
    [{ id: '1', status: 'rejected', reason: 'delivery_closed' }, 'The delivery was closed before this scan arrived.'],
    [{ id: '1', status: 'rejected', reason: 'invalid_scan' }, 'The server could not read this scan.'],
  ]
  for (const [rejection, text] of rejections) assert.equal(describeRejection(rejection), text)

  const differences: [ProductComparison['result'], number, string][] = [
    ['weight_mismatch', -500, 'Packing list is 0.500 kg lighter'],
    ['weight_mismatch', 1, 'Packing list is 0.001 kg heavier'],
    ['missing_on_packing_list', -1000, 'Only on the invoice'],
    ['missing_on_invoice', 1000, 'Only on the packing list'],
    ['match', 0, 'Match'],
  ]
  const product = { productCode: 'R', productName: 'Rice', invoiceGrams: 0, packingListGrams: 0 }
  for (const [result, differenceGrams, text] of differences) {
    assert.equal(describeDifference({ ...product, result, differenceGrams }), text)
  }
})

test('the sync bar uses the first state that applies', () => {
  const online: SyncState = {
    connected: true,
    syncing: false,
    problem: null,
    lastSync: TODAY,
    pending: 0,
    rejected: 0,
  }
  const cases: [Partial<SyncState>, string, string, string[]][] = [
    [{ syncing: true, pending: 1, connected: false }, 'plain', 'Sending 1 scan', ['Last sync 09:02']],
    [{ syncing: true, pending: 3, problem: 'timeout' }, 'plain', 'Sending 3 scans', ['Last sync 09:02']],
    [{ syncing: true, lastSync: null }, 'plain', 'Checking for updates', ['Not synced yet']],
    [
      { connected: false, problem: 'unreachable', pending: 3, rejected: 1 },
      'offline',
      'Offline · 3 pending · 1 rejected',
      ['Saved on this phone.', 'Last sync 09:02'],
    ],
    [{ connected: false }, 'offline', 'Offline', ['You can keep scanning.', 'Last sync 09:02']],
    [{ connected: false, lastSync: null }, 'offline', 'Offline', ['Not synced yet']],
    [
      { problem: 'timeout', pending: 3 },
      'failed',
      'Sync failed · 3 pending',
      ['The server did not answer. Your scans are safe on this phone.', 'Last sync 09:02'],
    ],
    [{ problem: 'server_error' }, 'failed', 'Sync failed', ['The server had a problem.', 'Last sync 09:02']],
    [{ pending: 3 }, 'plain', 'Online · 3 pending', ['Last sync 09:02']],
    [{ rejected: 1 }, 'plain', 'Online · 1 rejected', ['Last sync 09:02']],
    [{}, 'plain', 'Online', ['All scans synced.', 'Last sync 09:02']],
  ]
  for (const [changes, look, title, lines] of cases) {
    const bar = describeSync({ ...online, ...changes }, NOW)
    assert.deepEqual([bar.look, bar.title.join(' · ').replaceAll('\u00a0', ' '), bar.lines], [look, title, lines])
  }
})

test('a label has one full stop after each sentence and leaves out empty parts', () => {
  assert.equal(
    speak(['BOX-000101', 'Rice 10 kg · 10.000 kg', false, null, 'Tell your supervisor.']),
    'BOX-000101. Rice 10 kilograms, 10.000 kilograms. Tell your supervisor.',
  )
  assert.equal(speak([null, false]), '')
  assert.equal(
    speakSync({ look: 'offline', title: ['Offline', '3\u00a0pending'], lines: ['Saved on this phone.', 'Last sync 09:02'] }),
    'Offline, 3 pending. Saved on this phone. Last sync 09:02.',
  )
  assert.equal(
    speakScanResult({ tone: 'saved', title: 'Saved. Pending', code: 'BOX-000104', detail: 'Rice 10 kg · 10.000 kg' }),
    'Saved. Pending. BOX-000104. Rice 10 kilograms, 10.000 kilograms.',
  )
})

test('the end of a sync names only the scans settled since the last one', () => {
  const scans = (...statuses: StoredScan['status'][]) => statuses.map((status) => ({ status }) as StoredScan)
  const before = scans('rejected', 'pending', 'pending', 'pending')
  assert.equal(describeSettled(before, before), null)
  assert.equal(
    describeSettled(before, scans('rejected', 'synced', 'synced', 'rejected')),
    '2 scans synced. 1 rejected.',
  )
  assert.equal(describeSettled(before, scans('rejected', 'synced', 'pending', 'pending')), '1 scan synced.')
  assert.equal(describeSettled(before, scans('rejected', 'pending', 'rejected', 'pending')), '1 scan rejected.')
})
