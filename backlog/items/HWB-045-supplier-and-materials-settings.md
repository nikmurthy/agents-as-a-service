---
id: HWB-045
title: Order materials 1/3: save a supplier and a usual materials list per service (settings only, nothing sent)
status: in-review
pr: 123
type: feature
impact: 2
urgency: 1
effort: M
blocked_by: []
touches: [src/settings-schema.ts, src/admin/routes.ts, test/platform.test.ts]
source: Split from HWB-034 (triage 19 Dec 2026)
added: 2026-12-19
---

Add to business settings (`src/settings-schema.ts`, validated like the other settings): `suppliers: [{ id, name, orderEmail }]` and, per service name, `materials: [{ item, quantity, unit, supplierId }]`. Editable in the admin settings view. The supplier email is the supplier's business address, stored in settings only; agents never see it (modelView stays free of emails). No new table, no migration, no use case value yet. Every change writes `audit()` with ids only (no item text).

**Acceptance:** a test saves a supplier and a materials list for a service, reads them back through `loadTenant`, rejects an unknown `supplierId` and a malformed email, and shows business B cannot read business A's settings; `modelView` output for a tenant contains no supplier email.
