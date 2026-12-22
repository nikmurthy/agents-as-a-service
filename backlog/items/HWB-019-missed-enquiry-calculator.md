---
id: HWB-019
title: Pre-built page: "what a missed enquiry costs you" calculator using the owner's own figures
status: in-review
pr: 173
type: site
impact: 2
urgency: 2
effort: S
blocked_by: [HWB-040]
touches: [apps/web/components/TrustTools.tsx, apps/web/app/p, test/web.test.ts]
source: sme-convincer-research (12 Dec 2026)
added: 2026-12-17
---

Labelled as their assumptions. No invented stats.

**Spec (20 Dec 2026), checked against the code:** the calculator is already built. `MissedEnquiryCalculator` in `apps/web/components/TrustTools.tsx` is live on `/trust`: three boxes (enquiries missed a week, typical job value, % normally won), a sum shown as "about £X a week, or £Y over a year", and the line "These are your own numbers, not ours... we can't say how many of these you would win back." It runs in the browser only, stores nothing and has no stats. Do not write a second one.
- Show the same component on the private page (`/p/[token]`, HWB-040), below the sample enquiries and before "Make this mine". `/trust` output must not change. Boxes start empty: no pre-filled figures, because the prospect's own numbers are the point.
- Nothing is sent to the server and the figures are not recorded (HWB-020 may count that the box was used, never the numbers).
- Copy stays as it is: plain UK English, no prices, no invented stats.

**Acceptance:** a web test shows a valid `/p/<token>` page renders the calculator with empty boxes and the "your own numbers, not ours" line, that `/trust` still renders it unchanged, and that no request is made when the sum is worked out.
