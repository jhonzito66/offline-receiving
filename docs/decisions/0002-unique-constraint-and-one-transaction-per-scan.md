# 0002: A unique constraint, and one transaction per scan

## Context

Two phones can scan the same box offline and sync at the same moment. If the code first checks "is this box received?" and
then inserts, both requests can see "no" and both can insert. Also, one bad scan in a batch must not block the good ones.

## Decision

**The database decides who wins.** `barcode` is [`UNIQUE` in `received_boxes`](../../apps/api/db/schema.sql#L36), across
all deliveries. The API runs [`INSERT ... ON CONFLICT DO NOTHING`](../../apps/api/src/routes/sync.ts#L77). When two
inserts compete, PostgreSQL makes the second one wait for the first. If no row was inserted, the API looks up the scan ID.
If it finds it, the answer is `accepted`, or [`invalid_scan`](../../apps/api/test/sync.test.ts#L255) when the ID was used
for another box. If not, it looks up the barcode and answers `already_received`.

**Each scan has [its own transaction](../../apps/api/src/routes/sync.ts#L37)**, not each batch.

Tests on a real PostgreSQL. The concurrent ones hold a lock until every request is waiting, so they do not depend on
lucky timing:

- [Two simultaneous scans of one box](../../apps/api/test/sync.test.ts#L240): one accepted, one already received, one row.
- [PostgreSQL itself refuses](../../apps/api/test/db.test.ts#L48) a second row for a box listed in two deliveries.
- [A mixed batch](../../apps/api/test/sync.test.ts#L118) saves exactly the valid scans.
- [Batches with the same boxes in opposite order](../../apps/api/test/sync.test.ts#L267) do not deadlock.
- [A database failure halfway](../../apps/api/test/sync.test.ts#L224) keeps the scans already saved, and a retry
  finishes the batch.

## Consequences

- The rule holds even if the application code has a bug or a second API server is added.
- A batch of 100 scans needs up to 100 transactions, one after another. This is slower than one large insert, so a batch
  is limited to 100 scans.
- A failed request may have saved part of its batch. This is safe only because of [0001](0001-idempotency-by-scan-id.md).
- `ON CONFLICT DO NOTHING` does not say which constraint stopped the insert. The code needs extra queries to find out.
- A barcode can never be used again, not even by another supplier or in another year.

**When to choose otherwise:** if barcodes are unique only for each supplier, the constraint must include the supplier.
If a batch must be saved completely or not at all, use one transaction for the batch and insert in a fixed order to avoid
deadlocks.
