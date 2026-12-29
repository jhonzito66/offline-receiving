# 0001: Recognise a retry by its scan ID

## Context

The API can save a batch and the connection can drop before the answer arrives. The phone cannot tell this apart from a
request that never arrived. Its only safe choice is to send the same scans again. The API must not count a box twice, and
must not tell the operator that a good scan failed.

## Decision

The phone [creates a UUID](../../apps/mobile/src/use-app-data.ts#L163) when it saves a scan. The UUID never changes. It is
the [primary key of `received_boxes`](../../apps/api/db/schema.sql#L34), so the saved scan is also the record that the
request was handled.

[`findRepeated`](../../apps/api/src/routes/sync.ts#L102) looks up the ID before the API checks whether the delivery is
closed:

- Same ID, delivery and barcode: `accepted` again, with no new row.
- Same ID with another delivery or barcode: `invalid_scan`. The first scan stays.

The delivery is read before the ID. So the same ID with an unknown delivery gets `not_on_packing_list`.

Tests on a real PostgreSQL:

- [The same batch sent twice](../../apps/api/test/sync.test.ts#L149) gives the same results and the same rows.
- [A retry after the delivery was closed](../../apps/api/test/sync.test.ts#L159) is still accepted.
- [Two copies of one scan at the same time](../../apps/api/test/sync.test.ts#L249) are both accepted and stored once.
- [A reused ID with other content](../../apps/api/test/sync.test.ts#L168) is invalid.

On the phone, a test checks that [a retry sends the same IDs](../../apps/mobile/src/sync.test.ts#L180).

## Consequences

- There is no separate table of handled requests. Nothing expires.
- The API must trust IDs made by the phone, so it has to compare the content too.
- `scannedAt` is not compared. If it differs, the first time is kept and the answer is still `accepted`.
- Only accepted scans are remembered. A rejected scan that is sent again is checked again from the start, and could get a
  different answer if the data has changed.

**When to choose otherwise:** when one request does several things, or when a retry must get exactly the first
answer, including a rejection. Then the server should store an idempotency key together with the answer.
