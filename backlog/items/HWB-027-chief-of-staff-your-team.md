---
id: HWB-027
title: "Your team" layer: a coordinator agent that directs other agents and works overnight
status: merged
type: feature
impact: 4
urgency: 2
effort: L
blocked_by: [HWB-043, HWB-044]
touches: [config/agents, src/workflows, apps/admin/src/client]
source: agent-workforce notes (Dec 2026)
added: 2026-12-17
---

Built as working code in the repo, for the owner's own use first, then as a customer feature. Present it to owners as "Your team" with roles ("ask your marketing assistant", "ask your salesperson about pricing"), not "chief of staff". Follow CLAUDE.md: agents judge, code decides; agent changes bump the version. Needs a spec.


Checked 18 Dec 2026: the team members, personas, overnight duties (06:00 scheduler), per-member asks, search cap and morning update are already built (`src/workflows/chief-of-staff.ts`, PRs 73 and 75). What was left, "a coordinator that directs the others", is split into HWB-043 (one box that routes a question) and HWB-044 (the morning update suggests duties). Both keep the owner in control. Mark this merged once both are.

**Closed 24 Dec 2026:** HWB-043 and HWB-044 are both merged, so the coordinator layer is done.
