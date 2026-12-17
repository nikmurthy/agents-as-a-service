# Backlog

One place for every change HeyWorkBot needs, written so people can add to it from a phone and agents can rank and build from it.

## How it flows

1. **Capture.** Anyone adds a plain sentence. Two ways, both fine from a phone:
   - Open a GitHub issue with the **Idea** form (one box, no fields to fill in), or
   - Add a line to `backlog/INBOX.md`.
2. **Triage** (scheduled nightly agent run). For every new issue or INBOX line it:
   - checks it isn't a duplicate of an existing item;
   - writes `backlog/items/HWB-NNN-short-name.md` with the fields below, guessing `touches` by reading the code;
   - sets `status: ready` only if it can write a clear `acceptance` test, otherwise `idea` and says what is missing;
   - removes the INBOX line (or comments on and closes the issue, linking the item);
   - runs `node backlog/rank.mjs` and commits the updated `QUEUE.md`.
3. **Build** (scheduled agent run, any hour). It reads `QUEUE.md`, takes the top group under "Build next", works on one branch, opens one PR, and sets the items to `in-review`. A merged PR sets them to `merged` (and the ids go in the PR title).
4. **You** review PRs and clear the "Needs you" list in `QUEUE.md`. Clearing a gate (for example Meta approval) means setting `"cleared": true` in `gates.json`, which unblocks everything waiting on it.

## Item fields

```yaml
id: HWB-014                  # next free number; file is HWB-014-short-name.md
title: Show failure reason on home banner
status: idea | ready | in-progress | in-review | merged | parked
type: fix | feature | tech-debt | compliance | site | growth | owner-task
impact: 1-5                  # effect on customers or the 100-trials goal
urgency: 1-5                 # 5 = blocks live trials or launch now
effort: S | M | L            # S under half a day, M about a day, L several days
launch_gate: true            # optional: must be done before more customers
blocked_by: [HWB-009, dpia]  # item ids or gate names from gates.json
needs_owner: true            # optional: needs a decision or account access from Charlotte
touches: [src/outbox.ts]     # files likely changed; items sharing a file are built in one branch
source: where it came from
```

Below the fields, the body says what to change and ends with an **Acceptance** line: how to tell it's done (ideally a test that can be written).

Rules for the ranking script: `node backlog/rank.mjs --check` validates every item; without `--check` it rewrites `QUEUE.md`. Don't edit `QUEUE.md` by hand.

## Rules for agents working from the queue

- Follow `CLAUDE.md` in every change (tenancy, secrets, audit, drafts approved before sending, brand and copy rules, prices stay off the public site).
- Never pick an item with `needs_owner: true`, an `owner-task`, or anything with an open blocker.
- Never merge a PR yourself. Open it, make sure `npm run typecheck` and `npm test` pass, and stop.
- Items touching authentication, secrets, billing, customer messaging rules or migrations get a PR description that says so in the first line.
- If an item turns out bigger than its effort, split it into new items instead of widening the PR.
- Never invent stats, testimonials or logos. Ask before adding pages or paid tools.
- If something in an item looks wrong (a file has moved, the thing is already built), set `status: parked`, add a line to the body saying why, and move on.
