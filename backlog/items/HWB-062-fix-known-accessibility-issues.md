---
id: HWB-062
title: Fix the 21 accessibility problems the new scan found on the public site
status: merged
type: tech-debt
impact: 3
urgency: 2
effort: S
blocked_by: []
touches: [apps/web/app/globals.css, apps/web/app/ai-cheat-sheet/read]
source: HWB-032 first scan (21 Dec 2026)
added: 2026-12-21
---

The accessibility check (HWB-032) found, at 375px:
- 20 x `link-in-text-block`: inline links in body text (FAQ, blog and pricing links, and the data link on the home page) are told apart from the text by colour only. Fix with an underline (or similar non-colour cue) on links inside paragraphs, keeping the approved colours.
- 1 x `color-contrast` on `/ai-cheat-sheet/read` (second card, 15px text).

Remove each fixed line from `KNOWN_ISSUES` in `scripts/a11y-scan.mjs`. This changes how the public site looks (underlines), so check the look against `design/landing.html` and ask Charlotte if unsure.

**Acceptance:** `KNOWN_ISSUES` is empty and the Accessibility check passes.

Built in PR #127 (merged).
