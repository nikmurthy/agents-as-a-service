---
id: HWB-068
title: Worker heartbeat in the team panel and an alert on the admin screen when it stops
status: in-review
pr: 159
type: fix
impact: 4
urgency: 4
effort: S
blocked_by: []
touches: [src/worker-watch.ts, src/admin/routes.ts, apps/admin/src/pages/Platform.tsx, apps/admin/src/pages/Overview.tsx]
source: issue #146
added: 2026-12-22
---

Source: issue #146 (follow-up to #139, HWB-063). HWB-063 already made `/health` report the worker (`state`, `lastRunAt`, `overdueJobs`) and email `ALERT_EMAILS`. What is left from the issue: show the heartbeat in the team panel, and an alert on the admin screen (not email) when jobs are queued and nothing has run for 10 minutes.

Change: an admin-only endpoint returns `workerStatus()`; the admin Overview/Platform page shows "Worker last ran <time>" and a red banner "WorkBot's worker has stopped: N jobs are waiting" when `state` is `stalled`.

**Not buildable here:** finding why the machine stopped in late November needs Fly logs (not reachable from this environment). Charlotte to check Fly logs, or say if she wants a separate owner-task.

**Acceptance:** with a job due 11 minutes ago and nothing running, the admin screen shows the banner and last-run time; with the worker healthy it shows only the last-run time. Test the endpoint's output.
