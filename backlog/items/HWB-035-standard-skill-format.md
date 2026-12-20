---
id: HWB-035
title: A standard skill format (trigger, agents, tools, approval rule) so new use cases are mostly configuration
status: parked
type: tech-debt
impact: 3
urgency: 1
effort: L
blocked_by: []
touches: [config/agents, src/workflows, src/jobs/tasks.ts]
source: README Next build / launch-plan (3 Dec 2026, check still open)
added: 2026-12-17
---

From the README. Do after one or two more use cases exist so the format is not guessed.

**Triage, 19 Dec 2026:** now there are four use cases (answer enquiries, book appointments, chase quotes, ask feedback) plus chief of staff and weekly summary, so the shape is no longer a guess. The use-case id is listed by hand in five places: the `tenant_use_cases` check constraint (migration `20261121000001_flows.sql`), `USE_CASES` in `src/settings-schema.ts`, the task and `crontab` in `src/jobs/tasks.ts`, the toggles in `apps/admin/src/pages/Flows.tsx`, and the boxes in `apps/admin/src/client/Canvas.tsx`. Split into HWB-048 (one registry in code, guarded by a test) and HWB-049 (admin screens read the registry). Parked as the parent; do not build it directly. Agent JSON stays as it is: `CLAUDE.md` already makes it versioned configuration.
