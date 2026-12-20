---
id: HWB-053
title: Call it "Admin" not "HeyWorkBot team", and keep platform-wide settings apart from business settings
status: in-review
pr: 118
type: fix
impact: 3
urgency: 3
effort: M
blocked_by: []
touches: [apps/admin/src/App.tsx, apps/admin/src/pages/Overview.tsx, apps/admin/src/pages/Map.tsx, apps/admin/src/panel.ts]
source: issue #85
added: 2026-12-20
---

Source: issue #85. Two asks:

1. Wording: sign-in page, page title and panel name say "HeyWorkBot team" (about 15 places in `apps/admin/src`; `App.tsx` lines 47, 101, 112, 128). The owner wants "Admin", e.g. "Admin sign-in".
2. Platform-wide status (e.g. "Claude key is set", the Keys and Map panels) shows alongside a single business's overview, so team-wide and business settings get mixed. Wants admin-wide settings and team/business settings clearly separate.

**Owner clarified (20 Dec 2026):** "team" means the HeyWorkBot admins (the platform owner's staff), not a business's own people. So:

1. Rename "HeyWorkBot team" to "Admin" everywhere it appears in the admin app (sign-in, page title, panel names, tests). Customer-facing copy is unchanged.
2. Anything platform-wide (Claude key status, Keys, Map, the chief-of-staff switch, welcome email) lives only in Admin screens, clearly labelled "Admin only" (reuse `TeamTag`, retitled "Admin only"), and never appears in a business's own overview. Business settings stay on the business screens.

**Acceptance:** no "HeyWorkBot team" text left in `apps/admin/src`; platform-wide cards are admin-only and tagged "Admin only"; owners see none of them; tests updated.
