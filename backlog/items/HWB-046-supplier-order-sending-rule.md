---
id: HWB-046
title: Order materials 2/3: decide how a supplier order may be sent (a supplier is not a customer)
status: idea
type: feature
impact: 3
urgency: 1
effort: S
blocked_by: [HWB-045]
needs_owner: true
touches: [src/automation.ts, src/outbox.ts]
source: Split from HWB-034 (triage 19 Dec 2026)
added: 2026-12-19
---

Needs Charlotte. CLAUDE.md says nothing reaches a customer without an approved draft; a supplier order goes to a third party, and it spends the owner's money. Decide: (a) always a draft the owner approves, never automatable (recommended: safest, matches how escalations and Checkatrade leads work); (b) offered for automation like other kinds. Also decide whether the order is sent by email only or can go by WhatsApp. Once decided, write the answer here and set `status: ready` and `needs_owner` off.

**Acceptance:** the decision is written in this file; if (a), `src/automation.ts` has a test that a draft with `category: 'supplier_order'` is never auto-approved and never offered for automation.
