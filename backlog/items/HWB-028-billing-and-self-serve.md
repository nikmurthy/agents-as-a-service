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

**Checked 19 Dec 2026:** not built. No Stripe code in `src/`; the README lists billing and self-serve sign-up under "Not built yet". Only the waitlist form and welcome emails exist (`src/web.ts`, `src/signup-emails.ts`). Still blocked on first-customer-live and needs a spec (pricing is Starter £49, Busy £99, £1 per extra enquiry, plus VAT, after a 2-week trial) before it can be `ready`; the owner must create the Stripe account.
