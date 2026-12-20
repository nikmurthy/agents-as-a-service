---
id: HWB-053
title: Call it "Admin" not "HeyWorkBot team", and keep platform-wide settings apart from business settings
status: idea
type: tech-debt
impact: 3
urgency: 2
effort: M
blocked_by: []
touches: [apps/admin/src/App.tsx, apps/admin/src/pages/Overview.tsx, apps/admin/src/pages/Map.tsx, apps/admin/src/panel.ts]
source: issue #85
added: 2026-12-20
---

Source: issue #85. Two asks:

1. Wording: sign-in page, page title and panel name say "HeyWorkBot team" (about 15 places in `apps/admin/src`; `App.tsx` lines 47, 101, 112, 128). The owner wants "Admin", e.g. "Admin sign-in".
2. Platform-wide status (e.g. "Claude key is set", the Keys and Map panels) shows alongside a single business's overview, so team-wide and business settings get mixed. Wants admin-wide settings and team/business settings clearly separate.

**Missing before it is ready:** which screen she means by "the overview screen" (the Map's "Claude API + Agent SDK" chip says "No Claude key yet" and is platform-wide; Overview.tsx is per business) and whether "team settings" means the business's own team (People) or the HeyWorkBot staff. Part 1 alone is small and could be split into its own ready item once she confirms "Admin" is the word she wants in customer-facing copy too (customers see "Your business" sign-in, which is unaffected).

**Acceptance (part 1):** no "HeyWorkBot team" in the sign-in, title or panel text; tests that mention it updated.
