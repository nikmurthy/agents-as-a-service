---
id: HWB-003
title: Map known send errors to plain-English fixes with a button
status: in-review
type: fix
impact: 5
urgency: 4
effort: M
blocked_by: []
touches: [apps/admin/src/client/Today.tsx, src/integrations/whatsapp.ts, src/outbox.ts]
source: send-failure-fixes (17 Dec 2026)
added: 2026-12-17
pr: 82
---

401 gives "Reconnect WhatsApp" (links to Set-up). A restricted account gives "Check your Meta account" with a help link. Unknown errors keep a generic message plus the raw reason. Build after HWB-001 (same branch).

**Acceptance:** each known error shows the right wording and button; unknown error falls back safely.
