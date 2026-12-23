---
id: HWB-015
title: Pre-built page: label where each fact came from and add "this is wrong" buttons
status: in-review
pr: 179
type: site
impact: 4
urgency: 3
effort: M
blocked_by: [HWB-040]
touches: [supabase/migrations, src/prospect-pages.ts, src/app.ts, apps/web/app/p, test/prospect-pages.test.ts]
source: sme-convincer-research (12 Dec 2026)
added: 2026-12-17
---

Each fact shows its source ("from your website", "from your Checkatrade page"). A correction button lets the owner fix it and makes them a participant.

**Spec (19 Dec 2026), checked against the code and the specs for HWB-038 to HWB-040:**
- Source labels are already covered: HWB-038 stores `facts` as `value` plus `source` (for example "from your website"), HWB-039 drops any fact with no source, and HWB-040 shows where each fact came from. Do not rebuild that; this item adds the correction buttons only.
- Migration (say so on the first line of the PR): table `prospect_corrections` with `id`, `page_id` (references `prospect_pages`), `fact_key`, `note` (text, max 500 characters), `created_at`. Platform table with no `tenant_id`, RLS enabled and forced, `platform_admin` policy only, no grant to `app_tenant`. The prospect is not signed in, so the page token is the only access.
- `addCorrection(token, factKey, note)` in `src/prospect-pages.ts`: refuses an unknown, expired or claimed token and a `fact_key` that is not on the page; at most 20 corrections per page. `audit()` with ids only, never the note text.
- `POST /p/:token/corrections` in `src/app.ts`: rate limited like `tryTooMany`, human-checked with `src/integrations/human-check.ts`, same "this link has ended" answer for bad tokens.
- Page: a "This is wrong" button beside each fact opens a one-line box. After sending, that fact shows "Thanks, we will use your version" with their note. Notes are shown back as plain text, never as HTML. No account and no email address needed.
- Corrections are not applied to the draft by code. They are listed against the page in the admin view (HWB-038), and `buildProspectDraft` passes them to the model as the owner's own words when "Make this mine" carries the draft into setup (HWB-042). Agents judge; code decides what is kept.
- Plain UK English, no prices, stats or testimonials.

**Acceptance:** a test shows a valid token can add a correction for a fact on its page, an expired token, an unknown `fact_key` and the 21st correction are refused, a tenant session (`withTenant`) cannot read `prospect_corrections`, the audit row holds ids and no note text, and the rendered page shows the "This is wrong" button for every fact.
