# How this project is built with AI

AI agents (Claude Code) write most of the code here. A person, the owner, decides what gets built, answers the open
questions and approves the direction. This page describes the process and links to the evidence.

## Steps

1. **Classify.** A small fix goes straight to code. A feature gets a written spec first.
2. **Spec.** One agent writes the [spec](../specs/01-mvp/spec.md), [plan](../specs/01-mvp/plan.md) and
   [tasks](../specs/01-mvp/tasks.md). No code is written until the owner approves them.
3. **Build.** One agent takes one task, in its own git worktree and branch, and makes the smallest change that completes
   it.
4. **Review.** A different agent, which did not write the code, reviews the change in its own copy. It tries to
   reproduce each problem and tests its suggested fix.
5. **UI review.** Changes to a screen get a separate review of layout, states, wording and accessibility.
6. **Verify.** The checks are run again before the PR is merged. The PR says what was run and what was not.
7. **Merge.** The owner allowed the orchestrating agent to merge a PR after review and passing checks. It stops at the
   end of each phase so the owner can look at the result. Only the owner makes the repository public.

## Evidence

A row without a link is not added.

| What | Result | Link |
|---|---|---|
| Spec, plan and tasks | Approved by the owner before any code | [Spec](../specs/01-mvp/spec.md) |
| T01: workspaces, tooling, CI | Reviewed by a separate agent | [PR 1](https://github.com/jhonzito66/offline-receiving/pull/1) |
| T02: Expo app skeleton | The review found that build output broke lint, and that CI never bundled the app. Both fixed | [PR 3](https://github.com/jhonzito66/offline-receiving/pull/3) |
| T03: shared contract | The review found an ID format that could leave a scan without its result, and a missing test. Both fixed | [PR 4](https://github.com/jhonzito66/offline-receiving/pull/4) |
