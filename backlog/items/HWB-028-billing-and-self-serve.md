---
id: HWB-028
title: Billing (Stripe) and self-serve sign-up
status: idea
type: feature
impact: 4
urgency: 2
effort: L
launch_gate: true
blocked_by: [first-customer-live]
touches: [src/tenants.ts, src/onboarding.ts, apps/web/app]
source: README Next build / launch-plan (3 Dec 2026, check still open)
added: 2026-12-17
---

Before more customers. Owner currently sets each business up by hand. Check README and src for what already exists (sign-ups and welcome emails are built).

**Verified 19 Dec 2026:** no billing code exists (nothing for Stripe in `src` or `package.json`); only sign-ups and welcome emails are built. Still `idea`, still blocked on first-customer-live. Needs the owner's Stripe account and a decision on how plans and the VAT line work before it can be specced.
Checked 20 Dec 2026: still open. No Stripe code or billing tables in `src/` or `apps/`; README lists billing and self-serve sign-up as not built. Stays blocked on first-customer-live. When unblocked it needs a spec first (prices in CLAUDE.md, billing touches money so owner review) before it can be `ready`.
