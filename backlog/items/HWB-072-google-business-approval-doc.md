---
id: HWB-072
title: Write up the Google Business Profile approval steps and add the gate
status: in-review
pr: 160
type: compliance
impact: 3
urgency: 2
effort: S
blocked_by: []
touches: [docs/google-business-approval.md, backlog/gates.json, README.md]
source: issue #145
added: 2026-12-22
---

Source: issue #145. Write docs/google-business-approval.md: exact steps to request Business Profile API access for the Google Cloud project, what to write for the use case (reading the owner's own hours and services, replying to their reviews), and the OAuth consent screen and verification for the `business.manage` scope (do together with HWB-029). Link it from README. Add gate `google-business-approval` to backlog/gates.json (blocks any site claim about importing from Google). Docs only; the steps themselves are for Charlotte (the doc must not invent Google's current form wording: say to check the live Google pages).

**Acceptance:** the doc exists and is linked from README; the gate is in gates.json.
