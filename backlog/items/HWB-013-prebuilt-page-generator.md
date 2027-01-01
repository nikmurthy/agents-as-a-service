---
id: HWB-013
title: Build the "We've already built yours" page generator
status: merged
type: growth
impact: 5
urgency: 5
effort: L
launch_gate: true
blocked_by: [HWB-038, HWB-039, HWB-040, HWB-041, HWB-042]
touches: [src/workflows, apps/web/app, src/leads.ts]
source: outreach-plan (Dec 2026)
added: 2026-12-17
---

An agent builds a draft WorkBot for a prospect from public information and a private page to try it: three sample enquiries in their tone, a 10-message test chat, the approval note and the log. "Make this mine" starts the trial and carries the draft into setup. Needs a spec: where the page lives, how prospects are identified, what is public-data only.

**Acceptance:** from a website URL, generate a private page with three sample enquiries and a working test chat; "Make this mine" creates a trial tenant with the draft.

**Split 18 Dec 2026:** this is now the umbrella. Build HWB-038 to HWB-042 in order (store, generator, page, test chat, Make this mine). Decisions already taken so no owner step is needed: drafts are built only from public text an admin pastes (no scraping yet), prospects live in a platform table with no tenant until they press "Make this mine", and the page is private, noindex and unlinked. Still for Charlotte before any bulk sending: the legitimate interests assessment for contacting limited companies (outreach plan), and whether to automate fetching a prospect's website later.

**Done (1 Jan 2027):** HWB-038 to HWB-042 are all merged and HWB-017/018 (PR 186) are live, so the umbrella is built as split: admin pastes public text, page, test chat and Make this mine all exist. Fetching a site from its URL stays a later decision for Charlotte (not built).
