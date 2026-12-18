---
id: HWB-002
title: Show the Meta error text on the Audit trail tab
status: in-review
type: fix
impact: 4
urgency: 4
effort: S
blocked_by: []
touches: [src/admin/feed.ts, src/outbox.ts, src/integrations/whatsapp.ts]
source: send-failure-fixes (17 Dec 2026)
added: 2026-12-17
pr: 82
---

The Audit trail says only "Couldn't send the reply"; the detail is only on the Messages tab. Add the error code and Meta's error text to the trail entry. Keep CLAUDE.md in mind: no message text or health details in audit detail, only the error.

**Acceptance:** trail entry for a failed WhatsApp send includes the status code and Meta error text, and no message body.
