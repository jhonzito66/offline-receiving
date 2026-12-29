# 0005: Closing only online

## Context

A scan is a fact: this box arrived. It can wait and be sent later. Closing is different. It is a decision about data that
all phones share, and it is final. A phone that is offline does not know what the other phones have scanned. If it could
queue a close, two people could make decisions that conflict, and the app would have to resolve them later.

## Decision

Closing is one request, and it is never queued. The phone [blocks it](../../apps/mobile/src/closing.ts#L57) when it is
offline or has pending scans for that delivery. Comparing the invoice and packing list still works offline, with the data
from the last download.

The API makes the decision:

1. It [locks the delivery](../../apps/api/src/routes/deliveries.ts#L49) and waits for scans in progress.
2. It repeats the comparison and looks for missing boxes.
3. If something differs, it answers 409 until the operator accepts the differences.

Tests:

- [Close waits for a scan in progress and counts its box](../../apps/api/test/deliveries.test.ts#L179).
- [A scan waits for a close, and is then rejected](../../apps/api/test/sync.test.ts#L280).
- [Differences are refused until accepted, and closing again changes nothing](../../apps/api/test/deliveries.test.ts#L138).
- [The phone says why closing is unavailable](../../apps/mobile/src/closing.test.ts#L31).

## Consequences

- No box is added after a close, and there is no close conflict to resolve in the app.
- The operator must find signal to close.
- The phone knows only its own pending scans. Another phone may still have some. They are rejected as `delivery_closed`
  when they arrive, and there is no way to reopen the delivery.
- The API does not store those rejected scans. Only the phone that made them shows them, so a person has to act.
- The answer to a close can get lost. The phone then says "Not confirmed". Trying again is safe, because closing a closed
  delivery returns the first answer.

**When to choose otherwise:** if a site has no signal for days. Then queue a request to close, let the server confirm it
later, and add a step where a supervisor reviews late scans.
