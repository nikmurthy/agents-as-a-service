---
id: HWB-052
title: Plain-English help text on the "Your team (chief of staff)" card
status: merged
type: fix
impact: 2
urgency: 3
effort: S
blocked_by: []
touches: [apps/admin/src/pages/CosSwitch.tsx]
source: issue #84
added: 2026-12-20
pr: 106
---

Source: issue #84. The card's help text is one long run-on sentence that repeats "review checks" and mixes who the reports are for with how searches are priced.

**Fix:** rewrite in short, plain UK English, no jargon, same facts: WorkBot writes reports for the owner (a morning update, competitor and review checks, answers to questions from the marketing assistant and salesperson, things looked up online); it never contacts customers. Then a separate line: web searches cost about $10 per 1,000; used this month: X of Y. Keep the figures live from `budget`.

**Acceptance:** text no longer repeats "review checks", has no sentence over about 25 words, still shows used and cap; typecheck and admin build pass.
