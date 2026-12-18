---
id: HWB-005
title: Alert the owner when a connection breaks, not only when a customer reply fails
status: in-review
type: feature
impact: 5
urgency: 4
effort: M
blocked_by: []
touches: [src/outbox.ts, src/integrations/whatsapp.ts, src/integrations/email.ts]
source: send-failure-fixes (17 Dec 2026)
added: 2026-12-17
pr: 82
---

Detect a broken channel (expired or invalid token, restricted account) from a failed send or a health check, and tell the owner by email or push once, with the fix link. Do not repeat the alert on every failure. Audit the alert.

**Acceptance:** a 401 from WhatsApp triggers exactly one owner alert and an audit entry; a later success clears it.
