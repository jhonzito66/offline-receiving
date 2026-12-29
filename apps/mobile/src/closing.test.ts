import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { Box } from './boxes.ts'
import { type CloseState, describeClose, getMissingBoxes } from './closing.ts'

test('a box rejected here and not received in this delivery is missing', () => {
  const listed = { barcode: '', productCode: 'R', productName: 'Rice', weightGrams: 1, receivedAt: null }
  const boxes: Box[] = [
    { barcode: 'shared', listed, cell: 'rejected', status: 'rejected', rejection: null },
    { barcode: 'pending', listed, cell: 'pending', status: 'pending', rejection: null },
    { barcode: 'empty', listed, cell: 'not_received', status: 'not_received', rejection: null },
    // Rejected here because another phone received it in this delivery.
    { barcode: 'received', listed, cell: 'received', status: 'rejected', rejection: null },
    { barcode: 'unlisted', listed: null, cell: 'rejected', status: 'rejected', rejection: null },
  ]
  assert.deepEqual(getMissingBoxes(boxes).map(({ barcode }) => barcode), ['shared', 'pending', 'empty'])
})

test('closing says why it is unavailable, what failed, and when it needs a confirmation', () => {
  const ready: CloseState = { differing: 0, missing: 0, pending: 0, connected: true, hasServer: true, problem: null }
  const end = 'A closed delivery cannot be reopened.'
  const unconfirmed = 'Not confirmed. The delivery may already be closed. It is safe to try again.'
  const cases: [Partial<CloseState>, string, boolean, string | null][] = [
    [{}, 'Everything matches. All boxes received.', false, null],
    [{ problem: 'invalid_response' }, unconfirmed, false, null],
    [
      { differing: 3, missing: 1 },
      '3 products differ. 1 box not received.',
      false,
      `3 products differ. 1 box was not received. ${end}`,
    ],
    [{ differing: 1 }, '1 product differs.', false, `1 product differs. ${end}`],
    [{ missing: 2 }, '2 boxes not received.', false, `2 boxes were not received. ${end}`],
    [{ pending: 3 }, 'Closing waits for 3 pending scans.', true, null],
    [{ pending: 1, connected: false }, 'Closing waits for 1 pending scan. Connect to send it.', true, null],
    [{ connected: false }, 'Connect to close this delivery. The comparison works offline.', true, null],
    [{ hasServer: false }, 'This build was made without EXPO_PUBLIC_API_URL. Tell your supervisor.', true, null],
    [{ problem: 'timeout' }, unconfirmed, false, null],
    [
      { problem: 'unreachable', connected: false },
      `${unconfirmed} Connect to close this delivery. The comparison works offline.`,
      true,
      null,
    ],
    [{ problem: 'server_error' }, 'Not closed. The server had a problem.', false, null],
    // The phone still finds no difference, and closing must ask anyway.
    [
      { problem: 'differences_not_accepted' },
      'Not closed. The server found differences this phone did not show. Check the list and try again.',
      false,
      `The server found differences this phone did not show. ${end}`,
    ],
  ]
  for (const [changes, reason, blocked, confirmation] of cases) {
    assert.deepEqual(describeClose({ ...ready, ...changes }), { reason, blocked, confirmation })
  }
})
