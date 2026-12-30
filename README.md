# Offline goods receiving

**A phone app that receives boxes at a warehouse dock with no signal and syncs them later. The same box is never counted twice.**

<picture>
<source media="(prefers-reduced-motion: reduce) and (prefers-color-scheme: dark) and (max-width: 600px)" srcset="docs/media/hero-phone-dark.png">
<source media="(prefers-reduced-motion: reduce) and (prefers-color-scheme: dark)" srcset="docs/media/hero-dark.png">
<source media="(prefers-reduced-motion: reduce) and (prefers-color-scheme: light) and (max-width: 600px)" srcset="docs/media/hero-phone-light.png">
<source media="(prefers-reduced-motion: reduce) and (prefers-color-scheme: light)" srcset="docs/media/hero-light.png">
<source media="(prefers-color-scheme: dark) and (max-width: 600px)" srcset="docs/media/hero-phone-dark.svg">
<source media="(prefers-color-scheme: dark)" srcset="docs/media/hero-dark.svg">
<source media="(prefers-color-scheme: light) and (max-width: 600px)" srcset="docs/media/hero-phone-light.svg">
<source media="(prefers-color-scheme: light)" srcset="docs/media/hero-light.svg">
<img src="docs/media/hero-light.png" width="880" alt="Two phones scan the same box. It is counted once. Three app screens, linked by the code BOX-000104. 21:28, iPhone, no server: Saved. Pending. 21:39, Android, connected: the camera reads the label of the same box. Saved. Synced. 21:40, iPhone, after the sync: 1 of 6 received, 1 rejected.">
</picture>

*Real screens of one conflict, an iPhone simulator and an Android emulator, 29 December 2026. On the iPhone the code was typed. After
the sync, the iPhone gave the reason: "Already received in D-1003 on 29 December at 21:39".*

[![CI](https://github.com/jhonzito66/offline-receiving/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/jhonzito66/offline-receiving/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-1D4FB8)](LICENSE)

Expo and React Native, TypeScript, SQLite, Fastify, PostgreSQL, Docker, GitHub Actions.

**Documentation:** [Architecture](docs/architecture.md) · [Decisions](docs/decisions) · [Spec](specs/01-mvp/spec.md) · [Plan](specs/01-mvp/plan.md) · [Design guide](specs/01-mvp/design.md) · [AI workflow](docs/ai-workflow.md) · [Device checklist](docs/device-checklist.md)

<picture>
<source media="(max-width: 600px)" srcset="docs/media/offline-sync.gif">
<img src="docs/media/offline-sync-wide.gif" width="880" alt="Three boxes are added while the server cannot be reached, and each one shows Saved, Pending. After Sync now, two boxes are received and one is rejected, because it was already received in another delivery.">
</picture>

*The real app in an iOS simulator. The simulator has no camera, so the codes are typed. The server is started again just before
"Sync now". Waiting time is cut.*

## Three things to notice

- **A lost answer does no harm.** Each scan gets its ID on the phone. If the answer to an accepted scan is lost, the phone
  sends the scan again, and the server accepts it again and adds nothing. [Test](apps/api/test/sync.test.ts#L149), [decision](docs/decisions/0001-idempotency-by-scan-id.md)
- **The database decides which phone was first.** The barcode is unique in PostgreSQL, so two scans at the same moment cannot both
  count. [Constraint](apps/api/db/schema.sql#L36), [test](apps/api/test/sync.test.ts#L240),
  [decision](docs/decisions/0002-unique-constraint-and-one-transaction-per-scan.md)
- **"Saved" means saved.** The scan is in SQLite before the app says so, and the same table is the queue. Closing the app does
  not lose it. [Code](apps/mobile/src/db.ts#L47), [decision](docs/decisions/0003-scans-table-is-the-outbox.md)

## How it works

```mermaid
flowchart TB
  Scan["Scan a label or type its code"] --> Phone[("SQLite on the phone: saved, pending")]
  Phone -->|"when there is a connection"| Api["API: one transaction for each scan"]
  Api --> Db[("PostgreSQL: one row for each box")]
  Db -->|"new box, or the same scan again"| Yes["Accepted"]
  Db -->|"box already received"| No["Rejected, with the reason"]
```

Docks often have no signal, but the truck does not wait. If a phone saves scans and sends them later, an answer can get lost, two
phones can scan the same box, and a delivery can be closed while another phone still has unsent scans.

- A scan stays pending until the server answers for that exact scan.
- A rejected scan never disappears from the phone. It stays under "Needs attention", with what to do next, until the box is
  scanned again.
- Closing a delivery needs a connection and compares the invoice with the packing list. New scans that arrive later are rejected
  with the reason.

The [architecture page](docs/architecture.md) has the full diagrams and the data model.

## Quick start

You need Node.js 26, Docker, and an iOS simulator, an Android emulator or a phone with [Expo Go](https://expo.dev/go).

```sh
docker compose up -d --wait   # PostgreSQL and the API on port 3000, with demo data
npm install
npm run mobile                # then press i for iOS or a for Android, or scan the QR code
```

Scan the [demo labels](docs/demo-labels.svg) from paper or from another screen. Without a camera, type a code, such as
`BOX-000101` in delivery `D-1001`. A phone must be on the same network as the computer. The API port
is open to your local network, and the demo token is public.

<details>
<summary><b>See a conflict between two devices</b></summary>
<br>

Open the app on two devices and run `docker compose stop api`. Add `BOX-000104` in `D-1001` on one device and in `D-1003` on the
other. Then run `docker compose start api` and tap "Sync now" on both, or wait up to 30 seconds. The first one to sync wins.

</details>

<details>
<summary><b>Start again, change a port or the token</b></summary>
<br>

To start again, run `npm run db:reset` and also delete the app's data on the phone (with Expo Go, the data of Expo Go), because it
keeps its own copy.

To use your own token, copy [.env.example](.env.example) to `.env` and set `API_TOKEN`. If port 3000 (API) or 55432 (PostgreSQL) is taken, set `API_PORT` or
`DB_PORT` in the same file. The app does not read that file, so give it the same values:

```sh
EXPO_PUBLIC_API_URL=http://192.168.0.10:3001 EXPO_PUBLIC_API_TOKEN=your-token npm run mobile
```

</details>

## Tests

```sh
docker compose up -d --wait db
npm run typecheck && npm run lint && npm test
```

The tests run the API against a real PostgreSQL, with requests that arrive together, and the phone's SQL against Node's SQLite.
They also lose an answer, send the same scans again, and make the database fail in the middle of a batch.

The screens have no automated tests. An AI agent checked them in the running app. The
[device checklist](docs/device-checklist.md) says what passed, what failed and what was not checked.

## Known limits

- It was tested in an iOS simulator and an Android emulator with a virtual camera. **A real phone, a real camera and screen
  readers have not been checked yet.**
- This is a demo with invented data. It has no accounts, and a wrong scan or closing cannot be undone.
- Rejected scans are kept only on the phone. If a phone is lost, its unsent scans are lost too.
- It syncs only while the app is open, and each sync downloads every delivery.

## What each decision costs

| Decision | Cost |
|---|---|
| [A retry is recognised by its scan ID](docs/decisions/0001-idempotency-by-scan-id.md) | The server must check that a repeated ID has the same content, and it remembers only accepted scans |
| [A unique constraint and one transaction per scan](docs/decisions/0002-unique-constraint-and-one-transaction-per-scan.md) | Slower than one transaction for a whole batch, and a barcode can never be used again |
| [The scans table is the queue](docs/decisions/0003-scans-table-is-the-outbox.md) | It only grows |
| [One shared token](docs/decisions/0004-shared-token.md) | Nobody knows who scanned a box |
| [Closing only online](docs/decisions/0005-closing-only-online.md) | A delivery cannot be closed without a connection |

## Built with AI agents

AI agents wrote most of this code. A person approved the idea, the spec and the design.
[The AI workflow page](docs/ai-workflow.md) shows the process, what the reviews found, and what the agents got wrong.

By [João Pedro Barbosa](https://github.com/jhonzito66). See also [Invoice review](https://github.com/jhonzito66/invoice-review). License: [MIT](LICENSE).
