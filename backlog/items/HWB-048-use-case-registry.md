---
id: HWB-048
title: One use-case registry in code so a new use case is one entry, with a test that catches a missed place
status: in-review
pr: 123
type: tech-debt
impact: 3
urgency: 1
effort: S
blocked_by: []
touches: [src/use-cases.ts, src/settings-schema.ts, src/jobs/tasks.ts, test/use-cases.test.ts]
source: split from HWB-035
added: 2026-12-19
---

Add `src/use-cases.ts` exporting `USE_CASE_REGISTRY`: for each use case an `id`, a plain-English `label`, the scheduled `task` name if it has one (for example `chase_quotes`, `ask_feedback`), and `cron` if scheduled. Make `USE_CASES` in `src/settings-schema.ts` derive from it (same values, same order, still a `const` tuple so the zod enums keep working). Build the matching `crontab` lines in `src/jobs/tasks.ts` from the registry entries rather than writing them twice. No behaviour change, no migration, no change to any agent JSON, sending rule or prompt.

Not in scope: the check constraint itself stays as it is (a new use case still needs its own migration, per `CLAUDE.md`); the admin screens (HWB-049).

**Acceptance:** `test/use-cases.test.ts` (1) reads the `tenant_use_cases_use_case_check` definition from `pg_constraint` and fails if a registry id is not allowed by it; (2) fails if a registry entry names a task that is not in `taskList`; (3) fails if a scheduled task in `crontab` has no registry entry. `npm run typecheck` and `npm test` pass with all existing tests unchanged.
