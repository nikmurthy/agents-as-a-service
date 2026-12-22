---
id: HWB-016
title: Pre-built page: one-screen plain-English "how your data is handled" card
status: in-review
pr: 172
type: site
impact: 4
urgency: 3
effort: S
blocked_by: [HWB-040]
touches: [apps/web/app/trust/page.tsx, apps/web/components, apps/web/app/p, test/web.test.ts]
source: sme-convincer-research (12 Dec 2026)
added: 2026-12-17
---

The FSB's plain-English model card, for one business. **Owner rules:** do not claim data is stored or stays in the UK or London (message text goes to Claude/Anthropic); do not name service providers on the public site. So say what is true: encrypted, not used to train models, deleted on request. Owner to approve the wording.

**Spec (20 Dec 2026), checked against the code:** the wording the owner rules ask for is already live and approved. `apps/web/app/trust/page.tsx` has "How your data is looked after" with three points: "Your data stays yours alone" (encrypted tokens), "Deleted when you say", and "Not used to train AI" (it says the text may be processed in the United States, and names no provider). It makes no UK or London storage claim. Do not write new wording.
- Move that section into a shared component, for example `apps/web/components/DataCard.tsx`, used by `/trust` and by the private page (`/p/[token]`, HWB-040) near the bottom, before "Make this mine". `/trust` output must not change. Same extraction approach as HWB-014, so do the two together if both are ready.
- Keep it to one screen on a phone: the three points only, with a link to `/trust` for the rest. No "in the UK", "London", provider names, prices or stats.

**Acceptance:** a web test shows `/trust` and a valid `/p/<token>` page render the same three point titles, that neither contains "UK servers", "London" or a provider name, and that the `/trust` text is unchanged. No owner approval needed because the wording is reused unchanged; if anyone edits it, owner approves.
