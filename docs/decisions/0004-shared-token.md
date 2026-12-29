# 0004: One shared token

## Context

The API needs some protection from strangers. Real accounts would add a login screen, user tables, token refresh and
rules for a login that expires while the phone is offline. None of that helps to show offline scanning and safe sync,
which is the point of this demo.

## Decision

Every route except `/health` needs [one shared bearer token](../../apps/api/src/app.ts#L45). The comparison takes
constant time. The server [does not start without a token](../../apps/api/src/server.ts#L5).

The token is [built into the app](../../apps/mobile/src/api.ts#L49), so it is not a secret. Anyone who has the app can
extract it. The default, `demo-token`, is public in this repository and is for local use only.

Tests:

- [Each route refuses a missing or wrong token](../../apps/api/test/app.test.ts#L60).
- [The server refuses to start without a token](../../apps/api/test/app.test.ts#L149).
- [A 401 leaves the scan pending](../../apps/mobile/src/sync.test.ts#L130) on the phone.

## Consequences

This is a deliberate limit of a demo. It is **not** enough for real stock:

- The API does not know who made a scan or closed a delivery.
- One phone cannot be blocked alone. A new token locks out every phone until it gets a new build. Pending scans stay on
  each phone during that time.
- Anyone with the token can read every delivery, add scans and close deliveries.
- The local setup uses plain HTTP, so others on the same network could read the token.

**When to choose otherwise:** for any real use. Give each person an account and each phone its own token that can be
revoked, store both the person and the phone with each scan, and use HTTPS. Also decide what happens to pending scans when
a login expires offline.
