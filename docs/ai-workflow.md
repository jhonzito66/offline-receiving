# How this project is built with AI

AI agents (Claude Code) write most of the code here. A person, the owner, decides what gets built, answers the open
questions and approves the direction. This page describes the process and links to the evidence.

## Steps

1. **Classify.** A small fix goes straight to code. A feature gets a written spec first.
2. **Spec.** One agent writes the [spec](../specs/01-mvp/spec.md), [plan](../specs/01-mvp/plan.md) and
   [tasks](../specs/01-mvp/tasks.md). No code is written until the owner approves them.
3. **Build.** One agent takes one task, in its own git worktree and branch, and makes the smallest change that completes
   it.
4. **Review.** A different agent, which did not write the code, reviews the change in its own copy. It
   usually runs the code to reproduce problems. Each PR says what the review did not check. Some documentation changes had
   no separate review.
5. **UI review.** Changes to a screen get a separate review of layout, states, wording and accessibility.
6. **Verify.** The checks are run again before the PR is merged. The PR says what was run and what was not.
7. **Merge.** The owner allowed the orchestrating agent to merge a PR after review and passing checks. It stopped after
   the first phase so the owner could look at the result. The owner then asked it to continue to the end without
   stopping, with the same reviews. This replaced the rule in the spec. Only the owner makes the repository public.

## Tools and skills

The owner set up this workflow in Claude Code before the project: one command that runs the steps, and agents for the
spec, the code and the reviews. A general agent did the design. Most agents load a skill, a file of instructions for one kind of work.

| Step | Agent | Skill or format | What it adds |
|---|---|---|---|
| Spec | Spec writer | The three files of [Spec Kit](https://github.com/github/spec-kit): spec, plan, tasks | No code before the owner approves what will be built |
| Build | Implementer | [ponytail](https://github.com/DietrichGebert/ponytail) | The smallest change that solves the whole task |
| Code review | Reviewer, never the author | ponytail-review | Looks for errors, security problems, missing tests and code that nobody needs |
| Design and UI review | Designer and UI reviewer | [impeccable](https://github.com/pbakaus/impeccable) | Layout, states, wording and accessibility of the screens |

The skills are the work of their authors, not part of this repository. Spec Kit gave the format; its command line tool was not used.

## Evidence

A row without a link is not added.

| What | Result | Link |
|---|---|---|
| Spec, plan and tasks | Approved by the owner before any code | [Spec](../specs/01-mvp/spec.md) |
| T01: workspaces, tooling, CI | Reviewed by a separate agent | [PR 1](https://github.com/jhonzito66/offline-receiving/pull/1) |
| T02: Expo app skeleton | The review found that build output broke lint, and that CI never bundled the app. Both fixed | [PR 3](https://github.com/jhonzito66/offline-receiving/pull/3) |
| T03: shared contract | The review found an ID format that could leave a scan without its result, and a missing test. Both fixed | [PR 4](https://github.com/jhonzito66/offline-receiving/pull/4) |
| T04: this page | No separate review | [PR 5](https://github.com/jhonzito66/offline-receiving/pull/5) |
| T05: schema and seed | The review found that two test runs at once dropped each other's database. Fixed | [PR 6](https://github.com/jhonzito66/offline-receiving/pull/6) |
| T06: API server | The review found that a database that stopped answering left requests waiting forever. Fixed | [PR 8](https://github.com/jhonzito66/offline-receiving/pull/8) |
| T07: sync endpoint | No box counted twice in 859 random rounds. The review found that one stuck lock could take down every route. Fixed | [PR 10](https://github.com/jhonzito66/offline-receiving/pull/10) |
| T08: list and close deliveries | No box added after a close in 1,149 random rounds. The review found a test that passed without the lock it was meant to prove. Fixed | [PR 11](https://github.com/jhonzito66/offline-receiving/pull/11) |
| T09: phone database | The review found that a box received in another delivery was confirmed as saved. Fixed | [PR 7](https://github.com/jhonzito66/offline-receiving/pull/7) |
| T10: sync engine | No scan lost in 400 random rounds. The review found up to 199 requests in one run when the API refused a batch. Fixed | [PR 9](https://github.com/jhonzito66/offline-receiving/pull/9) |
| T11: deliveries screen | The review found that a sync asked for during a dying request was not tried again. Fixed | [PR 13](https://github.com/jhonzito66/offline-receiving/pull/13) |
| T12, T14: delivery and closing screens | The review found that a person could accept differences not yet on the screen. Fixed | [PR 14](https://github.com/jhonzito66/offline-receiving/pull/14) |
| T13: scan screen | The review found that "Saved" for one label could at once replace "Set this box aside" for another. Fixed | [PR 15](https://github.com/jhonzito66/offline-receiving/pull/15) |
| T15: simulator checklist | Typing fast, as a barcode reader does, lost the last character. Fixed | [PR 16](https://github.com/jhonzito66/offline-receiving/pull/16), [checklist](device-checklist.md) |
| T15: Android checklist | The camera read a moving label as another code, and the app told the person to set a good box aside. Fixed | [PR 19](https://github.com/jhonzito66/offline-receiving/pull/19) |
| T17: the four screens together | The app asked to set aside a box that was already counted. Fixed | [PR 17](https://github.com/jhonzito66/offline-receiving/pull/17) |
| T18: architecture and decisions | The review found claims that were true only in some cases. Fixed | [PR 18](https://github.com/jhonzito66/offline-receiving/pull/18) |

The reviewing agents ran the random rounds. The PR comments describe them; the scripts are not in this repository.

## Three findings that changed the code

- **A box confirmed as saved, but already received elsewhere.** The phone already had the data to know it. The review
  found this, and the app now refuses the box at once ([PR 7](https://github.com/jhonzito66/offline-receiving/pull/7)).
- **A test that did not prove its point.** The test with two closes at the same time passed even without the lock it was meant to
  check. It now makes both closes wait at the lock first ([PR 11](https://github.com/jhonzito66/offline-receiving/pull/11)).
- **An instruction that was wrong for the person.** If another phone had received a box in the same delivery, the app said "Set
  this box aside". The spec asked for that text after every rejection. The UI review of the four
  screens found it. The first fix was incomplete: the code review found that the wrong text still appeared when the delivery had
  closed before the scan arrived ([PR 17](https://github.com/jhonzito66/offline-receiving/pull/17)).

## What the agents got wrong

- **147 passing tests and two reviews missed a lost character.** Until then, typing had only been simulated by
  calling the app's functions. With real key events sent very fast, the field showed `BOX-000101` but the app checked
  `BOX-00010` ([PR 16](https://github.com/jhonzito66/offline-receiving/pull/16)).
- **Reviews of separate PRs missed problems between screens.** The blank "synced" mark and the wrong instruction passed those
  reviews. They were found later, when all four screens were checked together ([PR 17](https://github.com/jhonzito66/offline-receiving/pull/17)).
- **The first fix for a misread label did not work.** Asking for two equal reads looked right and passed its test. In the emulator
  the wrong code still came back in 2 of 13 passes. A log of 400 reads showed why, and the rule was changed
  ([PR 19](https://github.com/jhonzito66/offline-receiving/pull/19)).

## What the owner decided

The [open questions](../specs/01-mvp/spec.md#open-questions) list the answers. The owner saw preview images and
approved the direction of the [design guide](../specs/01-mvp/design.md) before the four real screens were built. Deployment and publishing wait for the owner.
