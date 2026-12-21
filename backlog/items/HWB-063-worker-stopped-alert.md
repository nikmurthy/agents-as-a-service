---
id: HWB-063
title: Worker heartbeat on /health and an admin alert when jobs are queued but nothing runs
status: in-review
pr: 143
type: fix
impact: 5
urgency: 5
effort: M
blocked_by: []
touches: [src/worker-watch.ts, src/app.ts, src/server.ts, src/env.ts, .github/workflows/deploy.yml]
source: issue #139
added: 2026-12-21
---

Source: issue #139. The worker machine sat stopped for weeks: messages arrived, no replies were drafted or sent.

**Done already (PR #140):** Deploy production starts a stopped worker and fails the run if it isn't up.

**This item:** `/health` reports the worker (`state`, `lastRunAt` from the worker's one-minute cron heartbeat in graphile-worker's tables, `overdueJobs`). The server checks every minute; jobs due more than 10 minutes ago that nothing has picked up make it email `ALERT_EMAILS` once per outage (and again on recovery). No schema change. `/health` still answers ok so Fly does not restart the server.

**Still for Charlotte:** set `ALERT_EMAILS` (comma-separated) in Bitwarden. Finding why the machine stopped needs Fly logs, which are not reachable from here.

**Acceptance:** with a job due 11 minutes ago and nothing running, `/health` shows `worker.state: stalled` and each admin address gets one email within a minute; a recovery email follows once the job is picked up. Tests in `test/worker-watch.test.ts`.
