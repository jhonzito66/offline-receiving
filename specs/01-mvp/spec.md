# 01 - MVP: offline goods receiving

Status: **approved by the owner on 2026-12-29**. The answers to the open questions are at the end of this file.

## Problem

Warehouse docks often have poor signal. An app that needs the network for every scan either stops the operator or
loses work. Offline scanning brings its own problems:

- The phone sends a batch, the server saves it, and the connection drops before the answer arrives. The phone sends
  the batch again.
- Two phones scan the same box while both are offline. Only one of those scans may enter stock.
- One bad scan in a batch must not block the good ones.

There is also a paperwork problem. The supplier's invoice and packing list may disagree, and that is cheapest to notice
before the delivery is closed.

## Goal

A small, finished, public project that receives a delivery with no signal, syncs safely, and shows paperwork
differences before closing. A recruiter should understand it from the top of the README. An engineer should be able to
run it, read it, and question the owner about any part of it.

## Users and context

- **Operator** (the only app user): stands at the dock, one hand on the box, possibly wearing gloves. Needs large
  targets, instant feedback, and certainty that a scan was saved.
- **Reviewer** (recruiter or engineer): reads the README, may run the project on a Mac or Linux machine, usually on a
  simulator with no useful camera.

All suppliers, products, deliveries and barcodes are invented. The project makes no claim of real users, metrics or
production use.

## Terms

| Term | Meaning |
|---|---|
| Delivery | One truck arrival. Has one invoice and one packing list. Is `open` or `closed`. |
| Invoice line | Product and total weight the supplier charged for. |
| Packing list box | One physical box the supplier says it sent: barcode, product, weight. |
| Scan | The operator's record that a box arrived. Its UUID is created on the phone and never changes. |
| Received box | A scan the server accepted. This is the stock entry. |

Weights are integers in grams everywhere. The UI shows kilograms.

## Behavior

### Screens (4)

1. **Deliveries**: all deliveries, with supplier, status, and boxes received out of boxes expected.
2. **Delivery**: progress, the box list with a state for each box, and two actions: "Scan boxes" and "Review and close".
3. **Scan**: camera preview with a manual code field below it. The field works when there is no camera or no permission.
4. **Review and close**: invoice against packing list by product, boxes not received, and the close action.

A **sync bar** appears on screens 1, 2 and 4. It shows online or offline, how many scans are pending or rejected, the
time of the last successful sync, any sync error, and a "Sync now" button.

### Happy path

1. With signal, the app downloads the deliveries and stores them on the phone.
2. The signal drops. The operator opens a delivery and scans a box, or types its code.
3. The app finds the barcode on that delivery's stored packing list, which gives the product and weight.
4. The scan is written to SQLite. Only then does the app confirm it, with text, vibration and a screen reader
   announcement. The box shows **Pending**.
5. The signal returns. The app sends pending scans, and each one becomes **Synced** or **Rejected** with a reason.
6. The operator opens the review, sees differences and missing boxes, and closes the delivery.

### Rules on the phone

- A scan is saved before it is confirmed. If the write fails, the app says the box was not saved.
- A pending scan is never deleted or hidden, whatever the server or network does.
- These are refused immediately, with a clear message and no record: empty code, box not on this packing list, box
  already scanned on this phone, box already received according to the last download, delivery closed.
- A rejected scan stays visible with its reason and what to do next ("Set this box aside and tell
  your supervisor", or that this delivery already counts the box).
- The same barcode can be scanned again after a rejection. This is needed when a box is listed in two deliveries.
- Sync runs when the app opens or returns to the foreground, when the network returns, after a scan while online, every
  30 seconds while scans are pending and the app is open, and on "Sync now". Only one sync runs at a time.

### Rules on the server

- One result per scan, in request order: `accepted`, or `rejected` with a reason.
- Reasons: `invalid_scan`, `not_on_packing_list`, `delivery_closed`, `already_received`.
- Repeating a scan ID that was accepted returns `accepted` again and creates nothing, even if the delivery has been
  closed since.
- A barcode can be received once across all deliveries. A database unique constraint enforces this, not application code.
- `already_received` says when and in which delivery the box was received.

### Comparison and closing

- For each product, invoice weight is compared with the sum of its packing list boxes. The result is `match`,
  `weight_mismatch`, `missing_on_invoice` or `missing_on_packing_list`, with the difference in grams.
- There is no tolerance: one gram is a difference.
- The comparison works offline. Closing does not: it needs a connection and no pending scans for that delivery.
- The server repeats the comparison. If there are differences or missing boxes, closing requires an explicit
  "Close with differences" confirmation.
- Closing an already closed delivery succeeds and changes nothing.

### Edge cases

| Case | Expected result |
|---|---|
| Answer lost after the server saved the batch | Same IDs are sent again. All return `accepted`. No new rows. |
| Two phones scan the same box offline and sync together | One `accepted`, one `already_received`. |
| Batch with valid and invalid scans | Valid ones are saved. Each invalid one has its own reason. |
| Phone A closes while phone B still has offline scans | B's scans return `delivery_closed` and stay visible on B. |
| The box is listed in two deliveries (supplier error) | The first scan wins. The second returns `already_received`. |
| App killed with pending scans | They are still there on the next launch and still sync. |
| Wi-Fi connected but API unreachable | The request times out, scans stay pending, the bar shows the error. |
| Wrong token, malformed batch or server error | Nothing is marked synced. Scans stay pending, the bar shows the error. |
| Response has no result for a scan | That scan stays pending. |
| Camera sees the same label many times a second | One scan. |
| Camera misreads a moving label | A code on the packing list counts at its second read. Any other code is refused only when it is the only one read for half a second. |
| Camera permission denied, or no camera | Manual entry works. The app explains how to enable the camera. |
| First launch with no signal | Empty state explains that one connection is needed, with a retry button. |

## Authentication and its limit

Every endpoint except `/health` requires one shared bearer token. The token ships inside the app, so anyone with the app
can extract it. It keeps strangers and scanners off a demo API. It does **not** identify the operator, support revoking
one phone, or make the API safe for real stock. The README says so.

## Out of scope

Document parsing and AI (a sibling project covers those), user accounts and roles, web panel, creating or editing
deliveries, weighing boxes, damaged-box handling, undoing a scan, reopening a delivery, resolving conflicts in the app,
sync while the app is closed, push notifications, translations, app store release, multiple warehouses.

## Acceptance criteria

Each one names how it is checked: **[unit]**, **[integration]** (real PostgreSQL), **[ci]**, **[simulator]**,
**[phone]** or **[review]**.

1. The same batch sent twice returns the same results and leaves the same rows. [integration]
2. A batch retried after its delivery was closed still returns `accepted`. [integration]
3. Two simultaneous requests with different scan IDs and the same barcode give one `accepted`, one `already_received`
   and one row. Removing the unique constraint makes this test fail. [integration]
4. A batch with one scan of each rejection reason plus valid scans saves exactly the valid ones. [integration]
5. A sync and a close on the same delivery cannot interleave so that a box is added after closing. [integration]
6. Closing with differences is refused until they are accepted. Closing twice succeeds. [integration]
7. Every endpoint except `/health` returns 401 without the right token. [integration]
8. The comparison covers match, mismatch, product on one side only, repeated invoice lines and empty input. [unit]
9. A timeout, 401, 400, 500, unreadable body or missing result leaves the scans pending. [unit]
10. Scans saved in airplane mode survive force-closing the app and sync later. [simulator, release build]
11. All four screens can be used with manual entry only. [simulator]
12. Scanning a printed or displayed label with the camera adds one box. [phone]
13. Screens have loading, empty, error and offline states, work with the largest system font, have 48 dp targets and
    screen reader labels, and never use color alone. [simulator, phone for the screen reader]
14. From a fresh clone, `docker compose up` gives a seeded, healthy API. One more documented command, after
    `npm install`, starts the app. [ci for the API, simulator for the app]
15. Typecheck, lint and all tests pass in GitHub Actions. [ci]
16. The README has the problem, a GIF, how it works, quick start, decisions and trade-offs, and known limits. [review]
17. Every claim in `docs/ai-workflow.md` links to a spec, PR, commit or comment in this repository. [review]
18. The repository is entirely in English and contains no client name, real data or secret. [review]

## Open questions

Each has a recommended default. Q1 to Q4 change behavior. Q5 to Q8 affect publishing and planning.

- **Q1. Is a scan only a barcode, with product and weight taken from the packing list?** Default: yes. It keeps offline
  scanning to one step. The app then does not detect a box whose real weight differs from its label.
- **Q2. What happens to an offline scan that arrives after the delivery was closed?** Default: reject it and show it
  on the phone. Accepting it would change a delivery someone has already signed off.
- **Q3. May the operator close a delivery that has differences?** Default: yes, after an explicit confirmation. Real
  paperwork is often wrong, and blocking would need a supervisor role.
- **Q4. Is one shared token acceptable, with its limit stated openly?** Default: yes. Real login would add screens,
  tables and token refresh without improving the offline story.
- **Q5. When does the repository become public, and under which license?** Default: private until Phase 4 is finished,
  then public with its full PR history, under the MIT license.
- **Q6. Should commits keep the AI co-author line?** Default: yes. It agrees with `docs/ai-workflow.md`.
- **Q7. Which real phone is available, iPhone or Android?** Default: Android if there is one, because a release build
  can be installed without a paid developer account. Without a phone, criterion 12 stays unverified and the README
  says so.
- **Q8. Deploy the API to AWS?** Default: no. Reviewers can run it locally, and the GIF shows it working. If yes, see
  Phase 5 in `tasks.md` for costs.

### Owner's answers (2026-12-29)

- **Q1 to Q6**: recommended defaults accepted. The repository is `jhonzito66/offline-receiving`, private until the owner
  publishes it, under the MIT license. Commits use a GitHub no-reply email and credit the AI agent.
- **Q7**: open. Needed before T16.
- **Q8**: not now. The MVP ships without a deployment.
- **Merging**: a pull request may be merged by the orchestrating agent once a separate agent has reviewed it and the
  checks pass. The owner reviews the result at the end of each phase before the next one starts. This replaces the
  "merged only with the owner's approval" rule for each task in `tasks.md`.
