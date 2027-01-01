---
id: HWB-018
title: Pre-built page: show a real-looking audit trail entry
status: in-review
pr: 186
type: site
impact: 3
urgency: 3
effort: S
blocked_by: [HWB-040, HWB-041]
touches: [src/prospect-chat.ts, src/prospect-page-html.ts, src/app.ts, test/prospect-chat.test.ts]
source: sme-convincer-research (12 Dec 2026)
added: 2026-12-17
---

Answer accountability worries by showing "what it said and why" from the test chat's own trail.


Specced 19 Dec 2026. Checked the code: the real audit trail (`src/audit.ts`) holds ids and decisions only, never message text, and HWB-041 stores no message text at all. So the example must be built from decisions, not from what the visitor typed.

**Plan:**
- In the test chat (HWB-041), each reply returns a small `trail` object built in code: time (IBM Plex Mono), what happened ("Drafted a reply, waiting for your OK" or "Passed to you: complaint"), and the reason code from the same code rules as HWB-039 (complaint, emergency, cannot price, or none). No message text, no contact details.
- The page shows the latest `trail` as a "What WorkBot did, and why" line under each reply, in the same wording the real Audit trail tab uses (reuse its action labels; do not invent new ones).
- Before the visitor has chatted, show one fixed example line, clearly labelled "Example". Never presented as a real customer's record, and no invented counts or stats.
- Nothing is written to `audit_log` for prospect chats (no tenant yet); only the per-page count HWB-041 already keeps.

**Acceptance:** a test sends a complaint and an ordinary enquiry through the chat and checks the first `trail` says "Passed to you" with reason `complaint`, the second says a draft is waiting for approval, neither contains any of the message text, and `audit_log` has no new rows.
**Note (19 Dec 2026):** `apps/web/app/trust/page.tsx` already shows a made-up enquiry start to finish as a log (`LOG`, "What gets written down"), and HWB-040 plans one example log line on the private page. Before building, check whether HWB-040 covers this; if so set this item `merged` with a note. If not, the remaining work is only to show the log of the page's own test chat (HWB-041), which needs that item first. Do not invent a "real" entry: label it as an example.
