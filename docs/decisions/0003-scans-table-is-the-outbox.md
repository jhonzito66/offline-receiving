# 0003: The scans table is the outbox

## Context

The phone must remember two things: what was scanned, and what still has to be sent. A common design has a table for the
data and a separate outbox table for the messages. Those two can disagree, for example when a scan is shown as saved but
was never queued.

## Decision

There is one table, [`scans`](../../apps/mobile/src/db.ts#L32), with a `status`: `pending`, `synced` or `rejected`. The
rows that are `pending` [are the queue](../../apps/mobile/src/db.ts#L80). One insert saves the scan and queues it.

Only [`applyResults`](../../apps/mobile/src/db.ts#L108) changes the status, and only for a pending scan that the server
named in its answer. No code deletes a scan.

Tests, which run the phone's SQL on Node's SQLite:

- [Everything survives reopening the database file](../../apps/mobile/src/db.test.ts#L274).
- [Results settle only the scans they name](../../apps/mobile/src/db.test.ts#L194), and
  [all of them are applied or none](../../apps/mobile/src/db.test.ts#L213).
- [A download leaves scans alone](../../apps/mobile/src/db.test.ts#L225).
- [A failed request or an unusable answer](../../apps/mobile/src/sync.test.ts#L128) and
  [a timeout](../../apps/mobile/src/sync.test.ts#L161) leave the scan pending.

## Consequences

- There is no second record that could disagree with the scan. The screens show a copy in memory, read from this table.
- The table only grows. Old synced scans stay on the phone and are read each time the screens refresh. This is fine for a
  demo, but a real app would need a cleanup rule.
- The oldest scans go first. If a batch fails, the newer scans wait behind it. The phone prevents one cause: it
  [does not save a malformed scan](../../apps/mobile/src/db.test.ts#L140). A scan that makes the API answer 500 every time
  would still block its batch and everything behind it.
- Until the server saves a scan, it exists only on that phone. A rejected scan stays only there. Losing the phone loses
  them.
- If the server's database is reset, the phone still remembers its synced scans and refuses those boxes. Its app data
  must be cleared too.

**When to choose otherwise:** when the app must queue several kinds of actions, such as scans, photos and closes,
and send them in order. Then a separate outbox table, written in the same transaction as the data, is clearer.
