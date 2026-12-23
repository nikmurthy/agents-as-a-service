---
id: HWB-041
title: Pre-built page 4/5: a 10-message test chat on the page, no email address needed
status: in-review
pr: 181
type: feature
impact: 5
urgency: 4
effort: M
blocked_by: [HWB-040]
touches: [src/prospect-chat.ts, src/app.ts, apps/web/app/p, test/prospect-chat.test.ts]
source: split from HWB-013 (18 Dec 2026)
added: 2026-12-18
---

Fourth piece of HWB-013. Checked 18 Dec: no chat endpoint exists. PR 79 adds `POST /try/draft` with `tryTooMany` and `overDailyLimit` (in `src/try-draft.ts`), which is the pattern to reuse, so this item waits for PR 79 to be merged or imports from it after it lands.

**Plan:**
- `POST /p/:token/chat`: the visitor types as a customer; the reply is what WorkBot would draft from that page's facts. Hard cap of 10 customer messages per page and a per-address limit; the page's daily AI limit shares `overDailyLimit`.
- Nothing stored except a count per page (for HWB-020). Message text is not saved or logged; contact details are stripped before the model.
- The same code rules as HWB-039: complaints, emergencies and anything it cannot price come back as "passed to the owner" with the reason shown, never answered. This is code, not prompt.
- Each reply is labelled "a draft: you would see and approve this first".
- No email address asked for anywhere on the page; that comes only with "Make this mine" (HWB-042).

**Acceptance:** a test sends 11 messages and the 11th is refused with a friendly message, a complaint message returns "passed to the owner" without a drafted answer, no email address is needed at any point, and no message text appears in the database or logs.
