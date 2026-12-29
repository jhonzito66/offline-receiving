# 01 - MVP: plan

## Architecture

```mermaid
flowchart LR
  subgraph Phone
    UI[4 screens] --> DB[(SQLite: deliveries, scans)]
    Sync[Sync engine] --> DB
  end
  Sync -- "POST /sync, GET /deliveries" --> API[Fastify API]
  UI -- "POST /deliveries/:id/close" --> API
  API --> PG[(PostgreSQL)]
  Shared[packages/shared: types, compare, validateScan] -.-> UI
  Shared -.-> API
```

One repository with three npm workspaces. The shared package exists because the phone and the API must run the same
comparison and validation.

### Decisions

| # | Decision | Reason | Cost accepted |
|---|---|---|---|
| D1 | The phone creates the scan UUID, which is the primary key on the server. | A retry is recognised by its ID, with no separate idempotency table. | The server must check that a repeated ID has the same content. |
| D2 | `UNIQUE (barcode)` on `received_boxes`. | PostgreSQL settles the race between two phones. A check in code cannot. | A barcode can never be reused. |
| D3 | One short transaction per scan, not one per batch. | Good scans survive bad ones, and two batches with the same boxes in opposite order cannot deadlock. | More round trips. Batches are limited to 100. |
| D4 | The local `scans` table is also the outbox: pending rows are the queue. | One write saves the scan and queues it, so the two cannot disagree. | None at this size. |
| D5 | Plain SQL with `pg`, no ORM. | The interesting part is the SQL: constraints, locks, `ON CONFLICT`. | Row types are written by hand. |
| D6 | Downloaded deliveries are stored as one JSON document per row. | They are read-only on the phone and always replaced whole. | Not suited to thousands of boxes per delivery. |
| D7 | One shared bearer token. | Smallest honest option. See the limit in `spec.md`. | No identity, no per-phone revocation. |
| D8 | Closing needs a connection. | Closing is a decision about shared state. Queuing it offline would create conflicts between people. | The operator must find signal to close. |
| D9 | One `schema.sql`, no migration tool. | There is no deployed data to migrate. | The first schema change after a real deployment needs one. |

D1 to D3, D4, D7 and D8 become short ADRs. The rest are listed in the README.

### Versions

Checked on npm, the Expo docs and Docker Hub on 2026-12-29.

| Tool | Version | Note |
|---|---|---|
| Node.js | 26 (LTS) | Runs TypeScript directly, so the API has no build step. |
| Expo SDK | 58 (`expo` 58.1.5) | Pins React Native 0.88.2 and React 19.3.0. Use `npx expo install`, not npm's latest. SDK 59 is on the `next` tag. Do not use it. |
| TypeScript | `~6.0.3` | npm's latest is 7.1.2, but `typescript-eslint` 8.79 requires `<6.1.0`, and the SDK 58 template uses 6.0. |
| Fastify, pg | 5.12, 8.23 | The only API runtime dependencies. |
| PostgreSQL | 18 (`postgres:18-alpine`) | |
| ESLint, typescript-eslint | 10.17, 8.79 | Plus `eslint-plugin-react-hooks`. |

Mobile dependencies: `expo-router`, `expo-sqlite`, `expo-camera`, `expo-network`, `expo-crypto`, `expo-constants`,
`expo-build-properties`, and the peers `expo install` asks for. The Expo docs list camera, SQLite, network and crypto as
included in Expo Go. No UI kit, state library or data-fetching library.

Tests use `node:test`. Local database tests use `node:sqlite`, which ships with Node, so the phone's SQL runs against a
real SQLite. Two assumptions were tried with Node 26 before writing this plan and worked: importing a TypeScript file
from a symlinked workspace, and a partial unique index in `node:sqlite`.

There are no component tests. Screens hold little logic and are covered by the UI review and device checklist. The
README lists this as a limit.

## Data model

### PostgreSQL (`apps/api/db/schema.sql`)

```sql
products            (code text PK, name text)
deliveries          (id text PK, supplier text, status text CHECK IN ('open','closed'),
                     expected_on date, closed_at timestamptz, closed_with_differences boolean)
invoice_lines       (delivery_id FK, line_no int, product_code FK, weight_grams int CHECK > 0,
                     PK (delivery_id, line_no))
packing_list_boxes  (delivery_id FK, barcode text, product_code FK, weight_grams int CHECK > 0,
                     PK (delivery_id, barcode))
received_boxes      (id uuid PK,                      -- scan ID created on the phone
                     delivery_id text, barcode text,
                     scanned_at timestamptz,          -- phone clock, for display only
                     received_at timestamptz DEFAULT now(),
                     UNIQUE (barcode),                -- a box enters stock once
                     FK (delivery_id, barcode) -> packing_list_boxes)
```

### SQLite (`apps/mobile/src/db.ts`)

```sql
deliveries (id TEXT PRIMARY KEY, data TEXT NOT NULL)            -- JSON
meta       (key TEXT PRIMARY KEY, value TEXT NOT NULL)          -- last successful sync
scans      (id TEXT PRIMARY KEY, delivery_id TEXT, barcode TEXT, scanned_at TEXT,
            status TEXT CHECK (status IN ('pending','synced','rejected')),
            reject_reason TEXT, reject_detail TEXT)
UNIQUE INDEX ON scans (barcode) WHERE status <> 'rejected'
```

Keep SQLite's default journal settings. Relaxing them for speed could lose the last scan on power loss.

### Seed (invented)

| Delivery | Shows |
|---|---|
| `D-1001` | Everything matches. 6 boxes. |
| `D-1002` | One weight mismatch, one product only on the invoice, one only on the packing list. |
| `D-1003` | Matches, but one barcode is also listed in `D-1001`, so a second scan is rejected. |

Barcodes look like `BOX-000101` and use Code 128.

## API

Four endpoints. JSON only. Errors are `{ "error": "<code>", "message": "<text>" }`.

| Endpoint | Purpose |
|---|---|
| `GET /health` | Runs `SELECT 1`. No token. Used by Compose and CI. |
| `GET /deliveries` | Every delivery with invoice lines, packing list boxes and each box's `receivedAt`. One call gives the phone all it needs offline. |
| `POST /sync` | Sends 1 to 100 scans. |
| `POST /deliveries/:id/close` | Body `{ "acceptDifferences": boolean }`. |

### `POST /sync`

```jsonc
// request
{ "scans": [{ "id": "uuid", "deliveryId": "D-1001", "barcode": "BOX-000101", "scannedAt": "2026-01-15T09:30:00Z" }] }
// 200
{ "results": [
  { "id": "uuid", "status": "accepted" },
  { "id": "uuid", "status": "rejected", "reason": "already_received",
    "receivedAt": "2026-01-15T09:12:00Z", "deliveryId": "D-1001" } ] }
```

The request gets 400 only when it cannot be answered item by item: not JSON, no `scans` array, wrong size, or an item
without a UUID `id`. Any other bad field gives that scan `invalid_scan`.

For each scan, in its own transaction at the default READ COMMITTED level:

1. `SELECT status FROM deliveries WHERE id = $1 FOR SHARE`. No row: `not_on_packing_list`.
2. Look up the scan ID. Same delivery and barcode: `accepted`. Different content: `invalid_scan`.
3. Delivery closed: `delivery_closed`.
4. Barcode not on this packing list: `not_on_packing_list`.
5. `INSERT ... ON CONFLICT DO NOTHING RETURNING id`. A row came back: `accepted`.
6. No row: look up by ID first (a simultaneous retry, `accepted`), then by barcode (`already_received`).

The order matters. The lock comes before the ID lookup so that a retry racing with a close still finds the first
attempt. The ID lookup comes before the closed check so that a late retry is not rejected. In step 5 PostgreSQL waits
for a competing insert to finish, so step 6 sees the committed winner.

If the database fails halfway, the API returns 500. Scans already saved stay saved, and the retry is safe.

### `POST /deliveries/:id/close`

Lock the row with `FOR UPDATE`, which waits for scans in progress. Already closed: 200. Otherwise run `compare` and count
missing boxes. If anything differs and `acceptDifferences` is not true, return 409 `differences_not_accepted`. Unknown
delivery: 404.

## Sync on the phone (`apps/mobile/src/sync.ts`)

1. If a sync is already running, return it.
2. Read up to 100 pending scans, oldest first, and send them with a 15 second timeout.
3. Validate the response. Apply results by scan ID in one SQLite transaction. Ignore unknown IDs.
4. Repeat until nothing is pending. Stop on any error, or if a round settled no scans.
5. Download deliveries, replace the local copy in one transaction, and store the sync time.

Only an explicit result changes a scan's state. There is no other path out of `pending`.

## Files

```
package.json  tsconfig.base.json  eslint.config.js  compose.yaml  .dockerignore  .env.example
CLAUDE.md  README.md  LICENSE  .github/workflows/ci.yml
packages/shared/src/   types.ts  compare.ts  validate-scan.ts  index.ts  (+ *.test.ts)
apps/api/              Dockerfile  db/schema.sql  db/seed.sql
apps/api/src/          server.ts  app.ts  db.ts  setup-db.ts  routes/sync.ts  routes/deliveries.ts
apps/api/test/         helpers.ts  app.test.ts  sync.test.ts  deliveries.test.ts
apps/mobile/           app.config.ts
apps/mobile/app/       _layout.tsx  index.tsx  delivery/[id]/index.tsx  delivery/[id]/scan.tsx
                       delivery/[id]/review.tsx
apps/mobile/src/       db.ts  api.ts  sync.ts  use-app-data.ts  theme.ts  components/  (+ *.test.ts)
docs/                  architecture.md  ai-workflow.md  decisions/  device-checklist.md  demo-labels.svg  media/
```

## Running it

- **API**: `docker compose up`. The API container applies the schema and seed (both safe to repeat), then starts.
  Compose supplies a demo token. PostgreSQL is published on `127.0.0.1` only. The API port is open to the local network
  so that a real phone can reach it.
- **App**: `npm install`, then `npm run mobile`, then press `i` or `a`. In development the app takes the computer's
  address from the Expo dev server. `EXPO_PUBLIC_API_URL` overrides it.
- **Tests**: `docker compose up -d db`, then `npm test`. Integration tests use a separate `receiving_test` database and
  refuse to run against a name that does not end in `_test`, because they empty tables.
- **Reset**: `npm run db:reset`. The app's data must be cleared too, or the phone will remember scans the server forgot.

## Sequence

Phase 0 foundation, then Phase 1 with API and mobile data in parallel, Phase 2 screens, Phase 3 review and device checks,
Phase 4 documentation and publishing. Phase 5, deployment, is optional. Details are in `tasks.md`.

## Risks

| Risk | Handling |
|---|---|
| A development build loads its code from the computer, so a cold start in airplane mode fails for reasons unrelated to the app. | Check cold starts with a release build (`npx expo run:android --variant release`). |
| Release builds block plain HTTP on Android 9 and later. | `app.config.ts` enables it through `expo-build-properties` only when `ALLOW_HTTP=1`. Never the default. |
| A release build has no dev server to take the API address from. | `EXPO_PUBLIC_API_URL` is required for release builds. The app shows a clear error without it. |
| Simulators cannot check the camera. | Manual entry is a full path. The camera is checked on a phone. |
| Parallel branches conflict on `package-lock.json`. | Every dependency is installed in Phase 0. |
| Metro may not accept the `.ts` import extensions that Node requires. | T02 proves this before anything depends on it. |
| `expo-sqlite` and `node:sqlite` behave differently. | `db.ts` uses a very small set of calls, and the device checklist repeats the critical cases. |
| Concurrency tests that pass by luck. | Hold a real lock from a second connection and assert that the request waits. Also prove the test fails without the constraint. |
| The scope grows. | Anything outside `spec.md` becomes a note, not code. |
