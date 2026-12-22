---
id: HWB-014
title: Pre-built page: lead with the owner's risk ("Nothing is sent without your OK", "If it gets something wrong")
status: in-review
pr: 172
type: site
impact: 4
urgency: 4
effort: S
blocked_by: [HWB-040]
touches: [apps/web/app/trust/page.tsx, apps/web/components, apps/web/app/p, test/web.test.ts]
source: sme-convincer-research (12 Dec 2026)
added: 2026-12-17
---

Put the approval promise and what it never answers (complaints, quotes it can't price, anything awkward goes to the owner) above the features.

**Spec (19 Dec 2026), checked against the code:** most of this copy already exists. `apps/web/app/trust/page.tsx` (merged in #78) has "Nothing goes out without your OK" (three cards: you approve every reply, the tricky ones come to you, everything is written down) and "If it gets something wrong", and it already says the true thing about automation (a kind of reply the owner has switched on still comes back as a spot check and they are told each time; they can turn it off or pause). Do not write new wording and do not repeat the promise in a second voice.
- Move those two sections into a shared component, for example `apps/web/components/ApprovalPromise.tsx`, used by `/trust` and by the private page (`/p/[token]`, HWB-040) as its first section, above the sample enquiries. `/trust` output must not change.
- Keep the wording honest about automation: never say "every reply is approved" on its own without the spot-check sentence.
- No prices, stats, testimonials or provider names. Plain UK English.
- HWB-040's page order already puts this first; this item is the extraction so the two pages cannot drift apart. If HWB-040 has landed with its own copy, replace that copy with the shared component.

**Acceptance:** a web test shows both `/trust` and a valid `/p/<token>` page render the same "Nothing goes out without your OK" heading and the three card titles, that the "If it gets something wrong" section appears before the sample enquiries on the private page, and that the `/trust` text is unchanged.
