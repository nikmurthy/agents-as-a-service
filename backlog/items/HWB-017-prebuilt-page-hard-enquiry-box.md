---
id: HWB-017
title: Pre-built page: "Send it the hardest enquiry you get" box, and a test chat that needs no email address
status: in-review
pr: 186
type: site
impact: 4
urgency: 3
effort: M
blocked_by: [HWB-041]
touches: [src/prospect-chat.ts, src/prospect-page-html.ts, src/app.ts, test/prospect-chat.test.ts]
source: sme-convincer-research (12 Dec 2026)
added: 2026-12-17
---

Let sceptics try a haggler, a complaint or a vague "how much?". Show it handing the awkward ones back to the owner. Ask for details only when they press "Make this mine". Rate-limit and human-check it (src/integrations/human-check.ts).

**Spec (19 Dec 2026), checked against the code and the specs for HWB-038 to HWB-041:**
- This is the front of the HWB-041 test chat, not a second chat. `POST /p/:token/chat` (HWB-041) already gives the 10-message cap, no email address, the "passed to the owner" rule in code and the "a draft: you would see and approve this first" label. Do not add another endpoint or store.
- Page: a box headed "Send it the hardest enquiry you get", with three one-tap examples that fill the box (a customer haggling over the price, a complaint about earlier work, a vague "how much?") and room to type their own. Examples are plain text written for the page, with no invented customers or stats.
- Handed-back replies: when HWB-041 returns "passed to the owner", show the reason in plain words ("This sounds like a complaint, so WorkBot would not answer it. It would come to you.") and no drafted answer. A vague "how much?" with no job details gets a drafted question back asking what the job is, not a price.
- Abuse limits reuse what exists: `tryTooMany` per address, `overDailyLimit` for the day, and the human check (`clients.humanCheck.verify` in `src/integrations/index.ts`, `useHumanCheck` in `apps/web/lib/human-check.tsx`) on the first message of a page visit, the same pattern as `POST /try/draft`. Tests use the fake human check.
- Nothing is asked for except the message. Contact details come only with "Make this mine" (HWB-042). Message text is not saved or logged (HWB-041 rule).
- No migration, no new route beyond the page from HWB-040, no change to sending rules.

**Acceptance:** a web test shows the three examples render on a valid token's page and fill the box when pressed; a complaint example returns "passed to the owner" with the reason and no drafted reply; the vague "how much?" example returns a question, not a price; a request without a human-check token is refused when the check is on; the 11th message is refused (HWB-041); and the page asks for no email address.
