---
id: HWB-051
title: "Preview in dark mode" on the Sign-ups page does nothing
status: merged
type: fix
impact: 2
urgency: 4
effort: S
blocked_by: []
touches: [apps/admin/src/pages/Signups.tsx]
source: issue #100
added: 2026-12-20
pr: 105
---

Source: issue #100. On Sign-ups, ticking "Preview in dark mode" changes nothing in the welcome-email preview.

**Cause (from the code):** `SentEmails` only sets `colorScheme` and a black background on the iframe. The email's dark colours (`src/signup-emails.ts`) sit inside `@media (prefers-color-scheme:dark)`, which follows the viewer's device, not the iframe style, so the tick has no effect.

**Fix:** before giving the HTML to the iframe, rewrite that media query: dark ticked becomes `@media all`, unticked becomes `@media not all`, so the tick decides the look whatever the device setting is. Admin page only; the emails sent are unchanged.

**Acceptance:** a small test of the rewrite helper (dark on and off, no `prefers-color-scheme` left in the output); on the page the tick switches the preview between the light and dark look.
