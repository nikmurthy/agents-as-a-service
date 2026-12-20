---
id: HWB-018
title: Pre-built page: show a real-looking audit trail entry
status: idea
type: site
impact: 3
urgency: 3
effort: S
blocked_by: [HWB-013]
touches: [apps/web/app]
source: sme-convincer-research (12 Dec 2026)
added: 2026-12-17
---

Answer accountability worries by showing "what it said and why" from the test chat's own trail.

**Note (19 Dec 2026):** `apps/web/app/trust/page.tsx` already shows a made-up enquiry start to finish as a log (`LOG`, "What gets written down"), and HWB-040 plans one example log line on the private page. Before building, check whether HWB-040 covers this; if so set this item `merged` with a note. If not, the remaining work is only to show the log of the page's own test chat (HWB-041), which needs that item first. Do not invent a "real" entry: label it as an example.
