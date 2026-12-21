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

**Triage note (21 Dec 2026):** checked the code. In `Flows.tsx` each use case's toggle sits inside its own hand-written form (chase quotes has a delay picker, booking has three modes and a system picker, reply has tone presets), so a registry-driven list would save one line per use case and could not drive the screens. Suggest dropping this item unless Charlotte wants Canvas boxes generated from the registry; left as an idea, not built. Needs Charlotte: drop it, or say the Canvas-only version is wanted.
