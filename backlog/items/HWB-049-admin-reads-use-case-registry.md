---
id: HWB-049
title: Admin Flows and Canvas list use cases from the registry instead of by hand
status: idea
type: tech-debt
impact: 2
urgency: 1
effort: M
blocked_by: [HWB-048]
touches: [apps/admin/src/pages/Flows.tsx, apps/admin/src/client/Canvas.tsx, src/admin/routes.ts]
source: split from HWB-035
added: 2026-12-19
---

After HWB-048, serve the registry's id and label through the existing admin data route, and have the toggles in `Flows.tsx` and the boxes in `Canvas.tsx` take them from it. Needs a decision before it is `ready`: Flows has per-use-case settings forms (feedback delay, review link) that are not generic, so say which parts stay hand-written. Do not change what an owner sees. A use case with no screen yet must simply not appear.

**Acceptance (draft):** adding a registry entry shows its label in the Flows list without editing `Flows.tsx`; existing admin tests pass and the page looks the same.
