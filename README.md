# Offline goods receiving

A mobile app that receives boxes at a warehouse dock with no signal, and syncs them later without losing one or counting one
twice.

<img src="docs/media/offline-sync.gif" width="300" alt="Three boxes are added while the server cannot be reached, and each one shows Saved, Pending. After Sync now, two boxes are received and one is rejected, because it was already received in another delivery.">

*The real app in an iOS simulator. The simulator has no camera, so the codes are typed. The server is off until "Sync now".*

## The problem

Docks often have no signal, but the truck does not wait. If the phone saves scans and sends them later, three things go wrong:

- **An answer gets lost.** The phone does not know if the server received the scan, so it sends the scan again.
- **Two phones scan the same box** while both are offline.
- **The delivery is closed** while another phone still has unsent scans.

## How it works

1. The app writes each scan to SQLite and only then says "Saved". Closing the app does not lose it.
2. The same table is the queue. A scan stays pending until the server answers for that exact scan.
3. Each scan has an ID created on the phone. If it arrives again, the server gives the same answer and adds nothing.
4. A unique constraint in PostgreSQL decides which phone was first. The other one sees where the box was received.
5. Closing a delivery needs a connection and compares the invoice with the packing list. Later scans are rejected with the
   reason.

A rejected box never disappears from the phone: it stays under "Needs attention" with what to do next.

**Stack:** Expo and React Native, TypeScript, SQLite, Fastify, PostgreSQL, Docker, GitHub Actions.
See [architecture](docs/architecture.md) for the diagrams and the data model.

## Quick start

You need Node.js 26, Docker, and an iOS simulator, an Android emulator or a phone with
[Expo Go](https://expo.dev/go).

```sh
docker compose up -d --wait   # PostgreSQL and the API on port 3000, with demo data
npm install
npm run mobile                # then press i for iOS or a for Android, or scan the QR code
```

On a phone, scan the [demo labels](docs/demo-labels.svg) from paper or from another screen. Without a camera, type a code, such as
`BOX-000101` in delivery `D-1001`. To see a conflict, add `BOX-000104`
in `D-1001` and then in `D-1003`, from two devices.

To start again, run `npm run db:reset` and also delete the app's data on the phone, because it keeps its own copy.

The API port is open to your local network, so that a phone can reach it. The demo token is public. Set `API_TOKEN` for anything
else ([.env.example](.env.example)).

## Tests

```sh
docker compose up -d --wait db
npm run typecheck && npm run lint && npm test
```

The tests run the API against a real PostgreSQL, with requests that arrive together, and the phone's SQL against Node's SQLite.
They lose answers, repeat requests and stop in the middle on purpose. The screens have no automated tests. They were checked by
hand, and the [device checklist](docs/device-checklist.md) says what passed, what failed and what was not checked.

## Decisions and trade-offs

| Decision | What it costs |
|---|---|
| [A retry is recognised by its scan ID](docs/decisions/0001-idempotency-by-scan-id.md) | The phone must keep the ID until it has an answer |
| [A unique constraint and one transaction per scan](docs/decisions/0002-unique-constraint-and-one-transaction-per-scan.md) | Slower than one transaction for a whole batch |
| [The scans table is the queue](docs/decisions/0003-scans-table-is-the-outbox.md) | It only grows |
| [One shared token](docs/decisions/0004-shared-token.md) | Nobody knows who scanned a box |
| [Closing only online](docs/decisions/0005-closing-only-online.md) | A delivery cannot be finished at the dock |

## Known limits

- This is a demo with invented data. It has no accounts, and a wrong scan or closing cannot be undone.
- It was tested in an iOS simulator only. **Android, a real phone, the camera and screen readers have not been checked yet.**
- It syncs only while the app is open, and each sync downloads every delivery.

## Built with AI agents

AI agents wrote most of this code. A person chose the product, approved the design and set the rules.
[docs/ai-workflow.md](docs/ai-workflow.md) shows the process, what the reviews found, and what the agents got wrong.

License: [MIT](LICENSE).
