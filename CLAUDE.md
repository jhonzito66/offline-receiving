# Offline goods receiving

An Expo app scans boxes at a dock with no signal and syncs them safely to a Fastify and PostgreSQL API.
Start with `specs/01-mvp/`: `spec.md` (behavior), `plan.md` (design), `tasks.md` (one task, one branch, one PR).
For screens, the visual reference is `specs/01-mvp/design.md`.

## Rules

- **English only**: code, comments, commits, PRs and documents.
- **Smallest change** that completes the task. Anything outside `spec.md` becomes a note in the PR, not code.
- **Invented data only**: no real suppliers, customers, barcodes or secrets, in files or in git history.
- **Saved before confirmed**: the app confirms a scan only after SQLite has written it.
- **Never drop a pending scan**: only an explicit server result for that scan ID changes its state.
- No new dependency without a reason in the PR. After T02, a task that changes a `package.json` or the lockfile runs
  alone.

## Code

- npm workspaces: `packages/shared`, `apps/api` and `apps/mobile`.
- Node 26 runs TypeScript directly. Write `.ts` in relative imports, and avoid syntax that needs compiling, such as
  enums.
- Weights are integers in grams.

## Checks

```sh
npm install
docker compose up -d --wait db   # PostgreSQL on 127.0.0.1:55432, or DB_PORT
npm run typecheck
npm run lint
npm test
```

Fix a bug with a test that fails without the fix.

## Commits and pull requests

- Conventional commits, such as `feat: reject scans for closed deliveries`.
- Fill in every line of the Workflow section in the PR template. Use real results, and say what was not verified.
- A PR is merged after a separate agent has reviewed it and the checks pass. The owner approved the work up to
  the last phase, and only the owner makes the repository public.
