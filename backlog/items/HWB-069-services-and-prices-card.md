---
id: HWB-069
title: Settings: one "Services and prices" card instead of Services plus Price guide
status: in-review
pr: 161
type: feature
impact: 3
urgency: 3
effort: M
blocked_by: []
touches: [apps/admin/src/pages/Settings.tsx, src/settings-schema.ts, src/agents/runner.ts, src/settings-import.ts, src/types.ts, test/settings-import.test.ts]
source: issue #148
added: 2026-12-22
---

Source: issue #148. One card, each line: name, optional price or range ("£12–£18 per m²", "from £45", "Free"), minutes only when diary booking is on. Old price-guide items merge into services on load (no duplicates by name, case-insensitive); saving writes `settings.services` and stops writing `settings.priceGuide`. `tenantSummary` in src/agents/runner.ts lists each service with its price, keeps "ranges only, never a firm quote", and still reads an old `priceGuide`. The "Fill this in from your website or Google" import adds suggested prices into the same list. No migration (settings are JSON).

Held-for-Charlotte note: this changes what agents are told about prices (customer messaging), so the PR is held.

**Acceptance:** an old business with a `priceGuide` still gets the ranges in the agent's business summary; a merged save has no duplicates; Settings shows one card.
