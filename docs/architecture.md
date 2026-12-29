# Architecture

A warehouse dock often has no signal, but boxes still have to be received. The phone must save each scan without a
network and send it later. That creates three problems. An answer can get lost, so the phone sends the same scan twice.
Two phones can scan the same box while both are offline. A delivery can be closed while another phone still has unsent
scans. This page shows how the code handles each one, and what it does not handle.

This is a demo with invented data. The reasons behind the main choices are in five short [decision records](#decisions).

## Components

```mermaid
flowchart LR
  subgraph Phone["Phone (Expo app)"]
    Screens["4 screens"] --> Data["use-app-data.ts<br/>state and sync triggers"]
    Data --> LocalDb["db.ts"]
    Data --> Sync["sync.ts"]
    Sync --> LocalDb
    LocalDb --> SQLite[("SQLite")]
    Sync --> Client["api.ts<br/>HTTP, 15 s timeout"]
    Screens -- "close a delivery" --> Client
  end
  Client -- "POST /sync<br/>GET /deliveries<br/>POST /deliveries/:id/close" --> Api["Fastify API"]
  Api --> Postgres[("PostgreSQL")]
```

A small shared package holds the request types, the check of a scan and the comparison of invoice and packing list. The
phone and the API run [the same comparison](../packages/shared/src/compare.ts#L16), so the phone can show differences
offline and the API can check them again.

## Where the data lives

**PostgreSQL is the truth about stock.** A row in `received_boxes` means that a box was received. Its `id` is the scan
ID created on the phone. The full definition is in [`schema.sql`](../apps/api/db/schema.sql).

```mermaid
erDiagram
  deliveries ||--o{ invoice_lines : has
  deliveries ||--o{ packing_list_boxes : has
  products ||--o{ invoice_lines : "listed in"
  products ||--o{ packing_list_boxes : "listed in"
  packing_list_boxes ||--o| received_boxes : "received as"
  products {
    text code PK
    text name
  }
  deliveries {
    text id PK
    text supplier
    text status "open or closed"
    date expected_on
    timestamptz closed_at
    boolean closed_with_differences
  }
  invoice_lines {
    text delivery_id PK, FK
    int line_no PK
    text product_code FK
    int weight_grams
  }
  packing_list_boxes {
    text delivery_id PK, FK
    text barcode PK
    text product_code FK
    int weight_grams
  }
  received_boxes {
    uuid id PK "scan ID from the phone"
    text delivery_id FK
    text barcode FK, UK "unique in all deliveries"
    timestamptz scanned_at "phone clock"
    timestamptz received_at "server clock"
  }
```

**SQLite is the truth about what this phone scanned.** It has [three tables](../apps/mobile/src/db.ts#L28) with no
foreign keys between them.

```mermaid
erDiagram
  scans {
    TEXT id PK "UUID created on the phone"
    TEXT delivery_id
    TEXT barcode "unique unless rejected"
    TEXT scanned_at
    TEXT status "pending, synced or rejected"
    TEXT reject_reason
    TEXT reject_detail "JSON"
  }
  deliveries {
    TEXT id PK
    TEXT data "one delivery as JSON"
  }
  meta {
    TEXT key PK "last_sync"
    TEXT value
  }
```

`deliveries` is a copy of the server's data, replaced only when a sync succeeds. A delivery that is missing from the
download [stays while it has pending or rejected scans](../apps/mobile/src/db.test.ts#L250). `scans` is original data. Until
the server saves a scan, it exists only on that phone. A rejected scan stays only there.

## The path of one scan

1. The camera reads a Code 128 label, or the operator types the code. The camera reads the same label many times a
   second, and [`isNewRead`](../apps/mobile/src/scan.ts#L35) answers it once while it stays in view. A
   code that is not on the packing list must be the only one read for half a second, because a moving label can be misread.
2. [`saveScan`](../apps/mobile/src/db.ts#L47) looks for the barcode in the stored packing list. It refuses a box that is
   not listed, was already scanned or received, or belongs to a closed delivery. A refusal leaves no record.
3. The scan is written to SQLite as `pending`. Only then does the screen say "Saved". If the write fails, it says
   ["Not saved"](../apps/mobile/src/scan.test.ts#L57).
4. If the phone has a network, [a sync starts](../apps/mobile/src/use-app-data.ts#L161). With a network, a sync also
   starts when the app opens or returns to the foreground, when the network returns, and every 30 seconds while scans
   are pending and the app is open. The "Sync now" button and
   [every attempt to close a delivery](../apps/mobile/app/delivery/%5Bid%5D/review.tsx#L94) start one too.
5. [`sync`](../apps/mobile/src/sync.ts#L15) sends pending scans, oldest first, up to 100 in each request.
6. The API handles [each scan in its own transaction](../apps/api/src/routes/sync.ts#L53) and returns one result for
   each: `accepted`, or `rejected` with a reason.
7. The phone [applies the results by scan ID](../apps/mobile/src/db.ts#L108), all of them or none. When no scan is
   pending, it downloads the deliveries again.

Only a result for that scan ID moves a scan out of `pending`. [A timeout](../apps/mobile/src/sync.test.ts#L161), or
[an error or an answer without that ID](../apps/mobile/src/sync.test.ts#L128), leaves it pending.

## Sync, step by step

```mermaid
sequenceDiagram
  participant A as Phone A
  participant B as Phone B
  participant API
  participant DB as PostgreSQL

  Note over A,DB: (a) Normal case
  A->>API: POST /sync, scan 1, box X
  API->>DB: Lock the delivery, insert scan 1
  DB-->>API: Inserted
  API-->>A: scan 1 accepted
  Note over A: scan 1 is synced
  A->>API: GET /deliveries
  API-->>A: All deliveries

  Note over A,DB: (b) The answer is lost
  A->>API: POST /sync, scan 2, box Y
  API->>DB: Lock the delivery, insert scan 2
  DB-->>API: Inserted
  API--xA: Answer lost
  Note over A: scan 2 is still pending
  A->>API: POST /sync, scan 2 again, same ID
  API->>DB: Look up scan 2
  DB-->>API: Already stored, same box
  API-->>A: scan 2 accepted, no new row

  Note over A,DB: (c) Two phones, the same box
  par
    A->>API: POST /sync, scan 3, box Z
  and
    B->>API: POST /sync, scan 4, box Z
  end
  API->>DB: Insert scan 3
  API->>DB: Insert scan 4, waits for scan 3
  DB-->>API: scan 3 inserted, scan 4 not
  API-->>A: scan 3 accepted
  API-->>B: scan 4 rejected, already_received
  Note over B: scan 4 stays visible with its reason
```

In (c) either phone can win. The rejected phone is told when and in which delivery the box was received.

| Case | API test | Phone test |
|---|---|---|
| (a) | [A mixed batch](../apps/api/test/sync.test.ts#L118) | [Send, then download](../apps/mobile/src/sync.test.ts#L96) |
| (b) | [The same batch twice](../apps/api/test/sync.test.ts#L149) | [Retry after a lost answer](../apps/mobile/src/sync.test.ts#L180) |
| (c) | [Two simultaneous scans](../apps/api/test/sync.test.ts#L240) | [A rejection is stored and a new scan is allowed](../apps/mobile/src/db.test.ts#L163) |

## Closing and late scans

Closing needs a connection. The phone also blocks it while [it has pending scans](../apps/mobile/src/closing.ts#L57) for
that delivery. It cannot know about pending scans on other phones, and neither can the API.

A close and a scan [lock the same delivery row](../apps/api/src/routes/deliveries.ts#L49), so one waits for the other:

- **The scan came first.** The close waits, then [counts that box](../apps/api/test/deliveries.test.ts#L179).
- **The close came first.** The scan waits, then is [rejected as `delivery_closed`](../apps/api/test/sync.test.ts#L280).
  It stays visible on the phone, which tells the operator to set the box aside and tell a supervisor.
- **The scan was accepted before the close, but its answer was lost.** The retry is
  [still accepted](../apps/api/test/sync.test.ts#L159), because the API looks up the scan ID before it checks the status.

The API checks the status before it looks for the box. So a late scan gets `delivery_closed` even when another phone had
already received that box. When the phone knows that this delivery already counts the box, it says "It is already counted
in this delivery." instead of "Set this box aside",
[whatever the reason](../apps/mobile/src/components/box-row.tsx#L16). For `delivery_closed`, it knows this from the last
download.

## What is not handled

- **No accounts.** One shared token protects the API, and no scan records who made it.
- **Rejected scans are not stored on the server.** They are visible only on the phone that made them, and people must
  handle them outside the app.
- **The app makes no backup of pending scans.** If the phone is lost before a sync, they are lost too.
- **No sync while the app is closed.**
- **The comparison on the phone can be out of date.** Offline, it uses the last download. The API compares again when
  closing.
- **Long waits fail.** A wait for a lock [ends after 5 seconds](../apps/api/src/server.ts#L17). The request then fails.
  Scans without an answer stay pending, and a failed close can be tried again.
- **No undo and no reopening.** A wrong scan or close cannot be corrected in the app.
- **No check of the real box.** The weight comes from the packing list.
- **No paging.** Each sync downloads every delivery, including closed ones. This suits a small demo only.
- **No schema migrations**, on the server or on the phone. The tables are created if they do not exist.
- **Test limits.** Phone database tests run the same SQL on Node's SQLite, not on `expo-sqlite`. Screens have no
  automated tests.
- **Not checked on a real phone.** A real camera has never read a label. The screens were checked in an iOS
  simulator and in an Android emulator with a virtual camera, not with a screen reader. See the [device checklist](device-checklist.md).

## Decisions

1. [Recognise a retry by its scan ID](decisions/0001-idempotency-by-scan-id.md)
2. [A unique constraint, and one transaction per scan](decisions/0002-unique-constraint-and-one-transaction-per-scan.md)
3. [The scans table is the outbox](decisions/0003-scans-table-is-the-outbox.md)
4. [One shared token](decisions/0004-shared-token.md)
5. [Closing only online](decisions/0005-closing-only-online.md)
