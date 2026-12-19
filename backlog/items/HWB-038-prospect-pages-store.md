---
id: HWB-038
title: Pre-built page 1/5: store a prospect's draft and give it a private link (admin only)
status: in-review
pr: 90
type: feature
impact: 5
urgency: 5
effort: M
blocked_by: []
touches: [supabase/migrations, src/prospect-pages.ts, src/admin/routes.ts, test/prospect-pages.test.ts]
source: split from HWB-013 (18 Dec 2026)
added: 2026-12-18
---

First of five pieces of HWB-013. A prospect is not a business yet, so the draft cannot live in a tenant table. Checked 18 Dec: no prospect code exists; `src/test-business.ts` and `src/onboarding.ts` `createTenant` are the nearest patterns.

**Plan:**
- New migration (never edit an applied one): table `prospect_pages` with `id`, `token` (random, 24+ characters from `randomToken`, unique), `business_name`, `trade`, `facts jsonb` (each fact has a `value` and a `source` label such as "from your website"), `sample_enquiries jsonb`, `status` (`draft`, `sent`, `claimed`, `expired`), `expires_at` (default 30 days), `claimed_tenant_id uuid null`, `created_by`, `created_at`. It is a platform table with **no `tenant_id`**: RLS enabled and forced, one `platform_admin` policy, and **no grant to `app_tenant`**. Say this on the first line of the PR (migration).
- `src/prospect-pages.ts`: `createProspectPage(by, input)`, `pageByToken(token)` (returns nothing once expired or claimed), `expireOldPages()`. Reads and writes go through `withAdmin`; `audit()` the creation with ids only (no business text).
- An admin route to create one from pasted text fields and list pages with their links. The token is the only access; the public page is built in HWB-040.
- Public data only: the input is text an admin pastes from the prospect's own public website or listing, with the source label typed alongside. No scraping in this item.

**Acceptance:** a test shows that a tenant session (`withTenant`) cannot select from `prospect_pages`, that `pageByToken` returns the page for a valid token and nothing for an expired one, and that creating a page writes an audit row without the business text.
