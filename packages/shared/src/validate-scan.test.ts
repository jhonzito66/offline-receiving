import assert from 'node:assert/strict'
import { test } from 'node:test'
import { validateScan } from './validate-scan.ts'

const scan = {
  id: '3f2b8c1e-5d4a-4e6f-9a7b-0c1d2e3f4a5b',
  deliveryId: 'D-1001',
  barcode: 'BOX-000101',
  scannedAt: '2026-01-15T09:30:00Z',
}

test('a valid scan is returned without unknown fields', () => {
  assert.deepEqual(validateScan({ ...scan, extra: 1 }), { id: scan.id, scan })
  const withMilliseconds = { ...scan, scannedAt: new Date(0).toISOString() }
  assert.deepEqual(validateScan(withMilliseconds).scan, withMilliseconds)
  const innerSpace = { ...scan, barcode: 'BOX 000101' }
  assert.deepEqual(validateScan(innerSpace).scan, innerSpace)
})

test('without a UUID there is no ID to answer to', () => {
  const values = [null, undefined, 'text', 7, [], {}]
  const ids = [undefined, null, 7, '', 'abc', `${scan.id}0`, `${scan.id}\n`, scan.id.replaceAll('-', ''), scan.id.toUpperCase()]
  for (const value of [...values, ...ids.map((id) => ({ ...scan, id }))]) {
    assert.deepEqual(validateScan(value), { id: null, scan: null }, JSON.stringify(value))
  }
})

const invalid = {
  // PostgreSQL text cannot store a NUL character.
  barcode: [undefined, null, 101, '', ' ', ' BOX-000101', 'BOX-000101\n', 'BOX\u0000101', 'BOX-É'],
  deliveryId: [undefined, null, 1001, '', ' ', 'D-1001\u0000'],
  scannedAt: [
    undefined,
    null,
    1768469400000,
    '',
    'yesterday',
    '2026-01-15',
    '2026-01-15T09:30:00',
    '2026-01-15T09:30:00+02:00',
    '2026-02-30T09:30:00Z',
    '2026-13-01T09:30:00Z',
    '2026-01-15T24:00:00Z',
    '0000-01-01T00:00:00Z',
  ],
}

for (const [field, values] of Object.entries(invalid)) {
  test(`an invalid ${field} keeps the ID, so the scan can be rejected on its own`, () => {
    for (const value of values) {
      assert.deepEqual(validateScan({ ...scan, [field]: value }), { id: scan.id, scan: null }, JSON.stringify(value))
    }
  })
}
