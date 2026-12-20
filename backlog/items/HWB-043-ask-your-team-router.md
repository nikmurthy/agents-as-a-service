---
id: HWB-043
title: "Ask your team" one box: a router picks the right team member, code checks the choice
status: in-review
pr: 90
type: feature
impact: 3
urgency: 2
effort: M
blocked_by: []
touches: [config/agents, src/admin/routes.ts, src/workflows/chief-of-staff.ts, apps/admin/src/client/ChiefOfStaff.tsx, test/cos.test.ts]
source: split from HWB-027 (checked against the code, 18 Dec 2026)
added: 2026-12-18
---

What exists already: the team members, their scheduled duties, and per-member "asks" (one-off questions to marketing or sales, `research` jobs with `brief.role`). The owner has to know which person to ask. This adds a single box at the top of "Your team".

Change:
- New agent `config/agents/team_router.json` v1: input is the question text only (masked with `maskForModel`); output `{ member: "marketing" | "sales" | "unsure", reason }`. Never edit a published version.
- In `src/workflows/chief-of-staff.ts`, `routeAsk()` calls the agent. Code decides: anything other than `marketing` or `sales` becomes `unsure`, and the box then shows the two people as buttons ("Ask your marketing assistant" / "Ask your salesperson"). Nothing is guessed silently.
- Route in `src/admin/routes.ts`: `POST /businesses/:id/cos/ask { question }` returns `{ member }`. The client then creates the existing `research` job with that role through the existing `POST /cos/jobs`, so the monthly search cap and audit are unchanged. Owner or manager only, like the other cos routes.
- Audit entry `cos.ask_routed` with detail `{ member }` only, no question text.
- UI wording: "Ask your team", plain UK English, one line saying who it went to ("Sent to your marketing assistant").

Acceptance: a test in `test/cos.test.ts` with the mock agent: a pricing question routes to sales, a competitor question to marketing, nonsense returns `unsure`, an out-of-set agent answer is treated as `unsure`, the audit detail holds no question text, staff get 403, and another business cannot see the routed job.
