---
id: HWB-033
title: Tune the Checkatrade lead reader on a real lead email
status: idea
type: fix
impact: 4
urgency: 3
effort: S
needs_owner: true
blocked_by: []
touches: [src/channels/parse.ts]
source: README Next build / launch-plan (3 Dec 2026, check still open)
added: 2026-12-17
---

Needs a real Checkatrade lead email from the owner (remove customer details). Never auto-send Checkatrade drafts (CLAUDE.md).

**Checked 19 Dec 2026:** the reader already exists (`parseCheckatradeEmail` via `src/channels/parse.ts`, tests in `test/checkatrade.test.ts`) and drafts are never auto-sent. What is open is tuning against a real lead email, which only the owner can supply, so this stays `needs_owner`.
