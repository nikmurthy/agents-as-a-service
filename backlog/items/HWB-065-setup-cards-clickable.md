---
id: HWB-065
title: Every "Get set up" card opens its set-up screen
status: in-review
pr: 155
type: feature
impact: 2
urgency: 3
effort: S
blocked_by: []
touches: [apps/admin/src/pages/Setup.tsx, apps/admin/src/styles.css]
source: Charlotte, live chat 21 Dec 2026
added: 2026-12-21
---

In Set-up, only the title of a "Get set up" step was a link, and only while the step was still to do. The whole row now opens the screen for that step (including done steps, so they can be changed). "Switch on" has no screen and stays as it was; admin-only steps stay plain text for owners.

**Acceptance:** each step row with a target is a single link to it.
