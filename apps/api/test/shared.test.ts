import assert from 'node:assert/strict'
import { test } from 'node:test'
import { MAX_SCANS_PER_SYNC } from '@offline-receiving/shared'

test('the API can import the shared package', () => {
  assert.equal(MAX_SCANS_PER_SYNC, 100)
})
