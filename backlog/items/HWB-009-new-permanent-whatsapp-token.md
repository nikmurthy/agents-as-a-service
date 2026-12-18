---
id: HWB-009
title: Generate a permanent WhatsApp token and enter it under Set-up for Test Business, then resend the failed reply
status: ready
type: owner-task
impact: 5
urgency: 5
effort: S
needs_owner: true
clears: [meta-account-restored]
blocked_by: [HWB-008]
touches: []
source: send-failure-fixes (17 Dec 2026)
added: 2026-12-17
---

The old token returns 401. Create a permanent system-user token, enter it under Set-up, then use "Write your own reply" on job #4E2A29 to resend. Retrying before the connection is fixed will fail again.
