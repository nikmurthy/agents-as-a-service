---
id: HWB-006
title: Prefer a permanent token in onboarding and warn when a temporary one is in use
status: idea
type: feature
impact: 4
urgency: 3
effort: M
blocked_by: []
touches: [docs/whatsapp-setup.md, src/integrations/whatsapp.ts, src/onboarding.ts]
source: send-failure-fixes (17 Dec 2026)
added: 2026-12-17
---

Onboarding should steer to a permanent system-user token and warn when a temporary test token is entered (they expire, which caused the 26 Nov failures). Needs a way to tell the token type; check what Meta's debug_token endpoint returns before promising detection. Embedded Signup may make this moot for customers' own numbers.

**Acceptance:** entering a temporary token shows a visible warning with the expiry; docs describe the permanent flow.
