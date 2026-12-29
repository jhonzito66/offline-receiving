# 01 - MVP: tasks

21 tasks in five phases, plus 2 optional ones in Phase 5. One task is one branch and one PR, except that the checks
in T15 and T16 are done by hand and their PRs only record results. PRs are merged after review by
a separate agent and passing checks; the owner approves each phase (see the answers in `spec.md`).

**Every PR description has a Workflow section**: spec link, review findings and what changed, UI review ("no screen" if
none), commands run with their results, what was not verified, and what the owner decided. `docs/ai-workflow.md` is
written from these, so they are filled in as the work happens.

**Parallel work**: tasks marked with the same letter can run together in separate worktrees. They share no files. No
task after T02 changes `package.json` or the lockfile. If one must, it runs alone.

| Phase | Tasks | Parallel |
|---|---|---|
| 0 Foundation | T01, T02, T03, T04 | T03 and T04 (A) |
| 1 Core | API: T05, T06, T07, T08. Mobile: T09, T10 | The two tracks (B). Within the API, T07 and T08 (C) |
| 2 Screens | T11, T12, T13, T14 | T12, T13 and T14 (D) |
| 3 Checks | T15, T16, T17 | None |
| 4 Documentation | T18, T19, T20, T21 | T18 and T19 (E) |
| 5 Optional | T22, T23 | None |

## Phase 0: foundation

### T01 - Repository, tooling and CI
- **Files**: root config files from `plan.md`, `CLAUDE.md`, `LICENSE`, `.gitignore`, `.env.example`,
  `.github/workflows/ci.yml`, `package.json` and an empty entry file for `packages/shared` and `apps/api`.
- **What**: npm workspaces, strict TypeScript, ESLint, `node:test`. Install all API and tooling dependencies. CI runs
  typecheck, lint and tests on Node 26 with a PostgreSQL 18 service. `CLAUDE.md` is one short page: English only,
  smallest change, invented data only, saved before confirmed, never drop a pending scan, how to run checks, PR format.
- **Done when**: typecheck, lint and test pass locally and in CI, with one test importing the shared package from the API.
- **Depends on**: owner's approval of this spec and answers to Q1 to Q6.

### T02 - Expo app skeleton
- **Files**: `apps/mobile/` (`package.json`, `app.config.ts`, `tsconfig.json`, `app/_layout.tsx`, `app/index.tsx`),
  root `package.json` and lockfile.
- **What**: Expo SDK 58 with Expo Router. Install every mobile dependency in `plan.md`. Add `npm run mobile`. Show one
  placeholder screen that uses a value from `packages/shared`.
- **Done when**: the app opens on an iOS simulator and an Android emulator, `npx expo-doctor` passes, and shared
  TypeScript with `.ts` imports works in both Metro and Node.
- **Depends on**: T01

### T03 - Shared contract (A)
- **Files**: `packages/shared/src/*`
- **What**: request and response types, `compare(invoiceLines, boxes)` and `validateScan(value)`.
- **Design note**: a difference is the packing list weight minus the invoice weight.
- **Done when**: unit tests cover criterion 8, and invalid ID, barcode and date values.
- **Depends on**: T02

### T04 - AI workflow log, first entry (A)
- **Files**: `docs/ai-workflow.md`
- **What**: describe the steps (classify, spec, smallest change in an isolated worktree, review by a separate agent, UI
  review, verification with evidence, owner approval at spec and merge). Add an evidence table with only what exists so
  far: this spec, the owner's answers to the open questions, and the Phase 0 PRs. State the rule that a row without a
  link is not added.
- **Done when**: every row has a working link and nothing describes future work as done.
- **Depends on**: T02

## Phase 1: core

### T05 - Schema and seed (B, API)
- **Files**: `apps/api/db/*`, `apps/api/src/db.ts`, `apps/api/src/setup-db.ts`, `apps/api/test/helpers.ts`
- **What**: tables, constraints and seed from `plan.md`. Test helper that creates and empties the test database, with
  the `_test` name guard.
- **Design note**: `D-1003` has at least five boxes, for the README recording.
- **Done when**: setup can run twice with no error or duplicate, and a direct duplicate barcode insert is refused by
  PostgreSQL in a test.
- **Depends on**: T03

### T06 - API server and Compose (B, API)
- **Files**: `apps/api/src/app.ts`, `apps/api/src/server.ts`, empty route modules `routes/sync.ts` and
  `routes/deliveries.ts` (already registered), `apps/api/test/app.test.ts`, `apps/api/Dockerfile`, `compose.yaml`,
  `.dockerignore`, `.github/workflows/ci.yml`
- **What**: health check, constant-time token check, error format, body size limit, clean shutdown. Refuse to start
  without a token. Add a CI job that starts Compose and calls the API.
- **Done when**: criterion 7 is tested, and the CI job gets a healthy answer from a fresh `docker compose up`.
- **Depends on**: T05

### T07 - `POST /sync` (C)
- **Files**: `apps/api/src/routes/sync.ts`, `apps/api/test/sync.test.ts`
- **What**: the six steps in `plan.md`, in that order.
- **Done when**: criteria 1 to 4 pass, plus: a reused ID with different content, two batches with the same boxes in
  opposite order, and a scan that waits for a close held open by another connection. The PR shows the output of the
  concurrency test failing with the unique constraint removed.
- **Depends on**: T06

### T08 - `GET /deliveries` and close (C)
- **Files**: `apps/api/src/routes/deliveries.ts`, `apps/api/test/deliveries.test.ts`
- **What**: both endpoints as in `plan.md`.
- **Design note**: match `receivedAt` on delivery and barcode, or the box shared by `D-1001` and `D-1003` looks
  received in both.
- **Contract note**: select `expected_on::text`, because `pg` turns a date into a local midnight that can show the wrong
  day. Return invoice lines and boxes in a fixed order: the array order is part of the contract.
- **Done when**: criterion 6 passes, an unknown delivery returns 404, and a test shows that close waits for a scan held
  open by another connection. With T07, this covers criterion 5.
- **Depends on**: T06

### T09 - Local database (B, mobile)
- **Files**: `apps/mobile/src/db.ts`, `apps/mobile/src/db.test.ts`
- **What**: create tables, save a scan with the refusal rules, list pending scans, apply results, replace deliveries.
- **Design note**: when a box was already scanned for another delivery, the refusal includes that delivery's ID.
- **Done when**: tests on `node:sqlite` cover every refusal, scanning again after a rejection, results applied in one
  transaction, and pending scans surviving a delivery download and a reopened database file.
- **Depends on**: T03

### T10 - Sync engine (B, mobile)
- **Files**: `apps/mobile/src/api.ts`, `apps/mobile/src/sync.ts`, `apps/mobile/src/sync.test.ts`
- **What**: the five steps in `plan.md`, plus API address and token settings, and the close call.
- **Design note**: expose the kind of sync error, not only its text, so the sync bar can word it.
- **Done when**: criterion 9 passes, and tests cover more than 100 pending scans, a retry with the same IDs after a lost
  answer, two simultaneous calls sharing one run, and no endless loop when nothing settles.
- **Depends on**: T09

## Phase 2: screens

### T11 - Deliveries screen and shared UI
- **Files**: `apps/mobile/app/_layout.tsx`, `apps/mobile/app/index.tsx`, `apps/mobile/src/theme.ts`,
  `apps/mobile/src/use-app-data.ts`, `apps/mobile/src/components/*`
- **What**: colors and text sizes, button, status label (icon and text), sync bar, sync triggers, deliveries list. Every
  shared component the next three tasks need is made here.
- **Design**: follow `design.md`.
- **Note**: count pending scans with `getScans`. `getPendingScans` returns one batch, so it stops at 100.
- **Sync note**: `sync()` rejects when the local database fails, so every trigger catches it. Read the database again
  during a run to tell "Sending" from "Checking for updates".
- **Done when**: loading, empty, offline, error and filled states are shown in PR screenshots against the real API.
- **Depends on**: T08, T10

### T12 - Delivery screen (D)
- **Files**: `apps/mobile/app/delivery/[id]/index.tsx`
- **What**: progress and box list, with rejected boxes first and their reason in plain words.
- **Design**: follow `design.md`.
- **Done when**: pending, synced, rejected, received by another phone, not received and closed states are in PR
  screenshots.
- **Depends on**: T11

### T13 - Scan screen (D)
- **Files**: `apps/mobile/app/delivery/[id]/scan.tsx`
- **What**: Code 128 camera scanning, permission states, manual entry, feedback by text, vibration and announcement.
  Ignore repeated reads of a label that is still in view.
- **Design**: follow `design.md`.
- **Note**: when `already_received` names another delivery, use the "Already received in D-1001" copy in `design.md`.
- **Done when**: every refusal message except "Delivery closed" is reachable by manual entry on a simulator, closing the
  delivery from another client removes the input, and confirmation appears only after the write finishes. The camera
  itself is left to T16.
- **Depends on**: T11

### T14 - Review and close screen (D)
- **Files**: `apps/mobile/app/delivery/[id]/review.tsx`
- **What**: differences first, then missing boxes, then matches. Explain why closing is unavailable when offline or when
  scans are pending. Ask for confirmation when closing with differences.
- **Design**: follow `design.md`.
- **Close note**: show the closed state from the `closeDelivery` answer, without waiting for a sync. After `timeout` or
  `unreachable`, say "Not confirmed", because the delivery may already be closed.
- **Done when**: `D-1001` with every box received closes directly, `D-1002` needs the confirmation, and a 409 or lost
  connection shows a message and allows another try.
- **Depends on**: T11

## Phase 3: checks

### T15 - Simulator checklist (by hand)
- **Files**: `docs/device-checklist.md`
- **What**: write the checklist and record date, device, result and evidence for each line. On an Android emulator,
  airplane mode can be switched with `adb shell cmd connectivity airplane-mode enable`. The iOS simulator has no
  airplane mode, so stop the API container there, which checks "API unreachable".
  - Full happy path with manual entry on iOS and Android.
  - Airplane mode, scan, force close, reopen, reconnect, sync. Android **release** build.
  - API stopped while scans are pending, then started again. (The exact lost-answer case is covered by tests in T07 and
    T10, because it cannot be timed reliably by hand.)
  - Two emulators scan the same box offline, then reconnect together.
  - One phone closes while the other still has scans.
  - Largest font, screen rotation, Android back button, keyboard over the manual field.
- **Done when**: every line has a result. Failures become fixes in T17.
- **Depends on**: T12, T13, T14

### T16 - Real phone checklist (owner)
- **Files**: `docs/device-checklist.md`, `docs/demo-labels.svg`
- **What**: make a printable Code 128 sheet with a one-off command, with no new dependency. Then check what a simulator
  cannot: camera reading from paper and screen, low light, one label giving one scan, permission denied then allowed,
  vibration, TalkBack or VoiceOver, whether the camera keeps running at zero height while typing and reads at once
  when the keyboard closes, real airplane mode, leaving Wi-Fi range, one-handed use.
- **Done when**: every line has a result, or is marked "not verified" with the reason.
- **Depends on**: T15 and Q7

### T17 - UI review and fixes
- **Files**: `apps/mobile/**`, `docs/device-checklist.md`
- **What**: a separate agent reviews all four screens with the `impeccable` skill: hierarchy, states, large font,
  contrast, targets, screen reader. Fix real findings and the failures from T15 and T16.
- **Design**: follow `design.md`.
- **Done when**: each finding is fixed or has a written reason in the PR, before and after screenshots are attached, and
  the checklist lines affected were run again.
- **Depends on**: T15, T16

## Phase 4: documentation and publishing

### T18 - Architecture and decision records (E)
- **Files**: `docs/architecture.md`, `docs/decisions/*.md`
- **What**: component diagram, sync sequence diagram including the lost answer and the two-phone conflict, and the data
  model. Five ADRs of at most one page (context, decision, consequences): idempotency by scan ID, unique constraint with
  one transaction per scan, scans table as outbox, shared token, closing only online.
- **Done when**: the diagrams render on GitHub and match the merged code, not this plan.
- **Depends on**: T17

### T19 - README and media (E)
- **Files**: `README.md`, `docs/media/*`
- **What**: one-line description and GIF first, then the problem, how it works, quick start, tests, decisions and
  trade-offs, known limits, and links. Record scanning offline, then sync with one rejection. Keep it to about two
  screens of text.
- **Done when**: criterion 16 is met, the GIF comes from the real app, images have alt text, and there is no claim about
  users, metrics, production or seniority.
- **Depends on**: T17

### T20 - Finish the AI workflow document
- **Files**: `docs/ai-workflow.md`
- **What**: complete the evidence table from the PR Workflow sections. Pick three to five real review findings and show
  what changed. Include what the owner decided or rejected, and what the agents got wrong.
- **Done when**: criterion 17 is met, and the owner confirms that the document matches what happened.
- **Depends on**: T18, T19

### T21 - Fresh clone check and publishing
- **Files**: fixes to documentation only
- **What**: an agent with no context follows the README in a new folder. Run the full suite once. Search the files and
  the whole git history for secrets, client names and non-English text. The owner then makes the repository public.
- **Done when**: criteria 14, 15 and 18 have evidence in the PR, and the owner can explain the six sync steps and each
  ADR without notes.
- **Depends on**: T20 and Q5

## Phase 5: optional deployment

Only if the owner says yes to Q8. The MVP is complete without it. Prices were checked on 2026-12-29 (AWS Lightsail page,
RDS price list for us-east-1, AWS Free Tier page). Check them again before starting.

| Option | Approximate cost |
|---|---|
| Lightsail, 1 GB, running the same Compose file | 7 USD per month (0.5 GB is 5 USD, probably tight with PostgreSQL) |
| RDS `db.t4g.micro` PostgreSQL, single zone, database only | 0.016 USD per hour, about 12 USD per month, plus storage and somewhere to run the API |
| New AWS account credits | 100 USD at sign-up, up to 200 USD, for at most 6 months. Not checked for this owner's account. |

Recommendation: Lightsail, because it reuses `compose.yaml`. HTTPS also needs a domain name, which is not priced here.

### T22 - Deploy the API
- **Files**: `compose.prod.yaml`, `docs/deployment.md`
- **What**: one instance, HTTPS, a private database, a token that is not the demo one, a request limit and a budget alert.
  The owner creates the account and enters the credentials.
- **Done when**: `/health` answers over HTTPS from outside, PostgreSQL is not reachable, and teardown steps are written.
- **Depends on**: T21 and Q8

### T23 - Point the app at it
- **Files**: `README.md`, `docs/deployment.md`
- **What**: document a release build that uses the deployed address, and say how the demo data is reset.
- **Done when**: the release build syncs over mobile data on a real phone.
- **Depends on**: T22
