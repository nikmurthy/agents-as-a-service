---
id: HWB-042
title: Pre-built page 5/5: "Make this mine" starts the trial and carries the draft into setup
status: in-review
pr: 180
type: feature
impact: 5
urgency: 5
effort: M
blocked_by: [HWB-040]
touches: [src/onboarding.ts, src/prospect-pages.ts, src/app.ts, apps/web/app/p, test/prospect-pages.test.ts]
source: split from HWB-013 (18 Dec 2026)
added: 2026-12-18
---

Last piece of HWB-013. Touches tenant creation and sign-up, so say so on the PR's first line. Checked 18 Dec: `createTenant` in `src/onboarding.ts` builds a tenant from a pack template plus `settings`, and `src/signup-emails.ts` sends the welcome emails; this item reuses both.

**Plan:**
- Button on the page asks only for the owner's name and email, with a one-line plain-English note on what happens next (a 2-week free trial, no card, starts once set up).
- `claimProspectPage(token, owner)`: in one transaction, `createTenant` from the closest pack, with services, area and hours from the page's `facts` merged into `settings`; set the page to `claimed` with `claimed_tenant_id`; `audit()` it (ids only). A page can be claimed once; a second press shows "already set up".
- The tenant starts in `watching` status exactly like a normal sign-up. Nothing is sent to customers; no automation is switched on. The sample enquiries are not copied in as real conversations.
- Welcome email goes through the existing sign-up path, so unsubscribe and the privacy notice link behave as today.
- Reuse the sign-up rate limit; no card, no billing.

**Acceptance:** a test claims a page and finds one new tenant in `watching` with the page's services and hours in its settings, the page marked `claimed`, an audit row, and no messages or drafts in the tenant; a second claim creates nothing.
