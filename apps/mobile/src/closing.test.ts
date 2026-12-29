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

const ready: CloseState = {
  differing: 0,
  missing: 0,
  rejected: 0,
  pending: 0,
  connected: true,
  hasServer: true,
  problem: null,
  foundOpen: false,
}
const end = 'A closed delivery cannot be reopened.'

test('closing says why it is unavailable and when it needs a confirmation', () => {
  const offline = 'Connect to close this delivery. The comparison works offline.'
  const cases: [Partial<CloseState>, string, boolean, string | null][] = [
    [{}, 'Everything matches. All boxes received.', false, null],
    [
      { differing: 3, missing: 1 },
      '3 products differ. 1 box not received.',
      false,
      `3 products differ. 1 box was not received. ${end}`,
    ],
    [{ differing: 1 }, '1 product differs.', false, `1 product differs. ${end}`],
    [{ missing: 2 }, '2 boxes not received.', false, `2 boxes were not received. ${end}`],
    [
      { missing: 3, rejected: 1 },
      '3 boxes not received (1 rejected).',
      false,
      `3 boxes were not received (1 rejected). ${end}`,
    ],
    [{ pending: 3 }, 'Closing waits for 3 pending scans.', true, null],
    [{ pending: 3, connected: false }, 'Closing waits for 3 pending scans. Connect to send them.', true, null],
    [{ pending: 1, connected: false }, 'Closing waits for 1 pending scan. Connect to send it.', true, null],
    [{ connected: false }, offline, true, null],
    [{ hasServer: false }, 'This build was made without EXPO_PUBLIC_API_URL. Tell your supervisor.', true, null],
    // The phone still finds no difference: closing must ask anyway, and the screen must not say that all matches.
    [
      { problem: 'differences_not_accepted' },
      '',
      false,
      `The server found differences this phone did not show. ${end}`,
    ],
  ]
  for (const [changes, reason, blocked, confirmation] of cases) {
    const close = describeClose({ ...ready, ...changes })
    assert.deepEqual([close.reason, close.blocked, close.confirmation], [reason, blocked, confirmation])
  }
})

test('a failed close says what is known', () => {
  const maybe = 'The delivery may already be closed.'
  const cases: [Partial<CloseState>, string | null][] = [
    [{}, null],
    [{ problem: 'timeout' }, `Not confirmed. ${maybe} It is safe to try again.`],
    [{ problem: 'unreachable', connected: false }, `Not confirmed. ${maybe}`],
    [{ problem: 'invalid_response' }, `Not confirmed. ${maybe} It is safe to try again.`],
    [{ problem: 'timeout', foundOpen: true }, 'Not closed. The server did not answer.'],
    [{ problem: 'server_error' }, 'Not closed. The server had a problem.'],
    [
      { problem: 'differences_not_accepted', foundOpen: true },
      'Not closed. The server found differences this phone did not show. Check the list and try again.',
    ],
  ]
  for (const [changes, expected] of cases) {
    const { failure } = describeClose({ ...ready, ...changes })
    assert.equal(failure && `${failure.title} ${failure.text}`, expected)
  }
})
