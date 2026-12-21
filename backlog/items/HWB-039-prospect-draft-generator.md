---
id: HWB-039
title: Pre-built page 2/5: turn pasted public facts into three sample enquiries with replies in the owner's tone
status: in-review
pr: PRNUM
type: feature
impact: 5
urgency: 5
effort: M
blocked_by: [HWB-038]
touches: [config/agents, src/prospect-draft.ts, src/prospect-pages.ts, test/prospect-draft.test.ts]
source: split from HWB-013 (18 Dec 2026)
added: 2026-12-18
---

Second piece of HWB-013. Checked 18 Dec: `src/workflows/try-enquiry.ts` runs a dry run for a real tenant (needs tenant rows), and `src/try-draft.ts` on PR 79 (`cheat-sheet-try-it`, not merged) drafts one reply with no tenant. Neither makes a three-enquiry page, so this is new, but it should reuse the `try-draft` approach (no tenant, nothing logged, contact details stripped before the model).

**Plan:**
- New agent `config/agents/prospect_builder.json` version 1, then `npm run agents:sync`. Input: business name, trade, and the pasted facts with sources. Output: services, area, hours, tone notes (each with its source), and three sample enquiries with the reply WorkBot would draft. Judgement only: sending, escalation and routing stay in TypeScript.
- Rules in code, not the prompt: one of the three samples must be an awkward one (a complaint or a "how much?" it cannot price) and its reply must be "passed to the owner", never an answer. A fact with no source in the pasted text is dropped. No prices unless the pasted text states them. Names, emails and phone numbers are stripped before the model sees anything.
- `buildProspectDraft(pageId)` fills `facts` and `sample_enquiries` on the page from HWB-038. Writes use `withAdmin` for the page only.
- AI cost: use the same cheap model as `TRY_MODEL`, and cap one build per page per run. No new paid tool.

**Acceptance:** with a fake model client (`clients` in `src/integrations/index.ts`), a test builds a page from pasted text and gets exactly three sample enquiries, one of them handed to the owner, every fact carrying a source, and no email address or phone number reaching the model input.

**Built (21 Dec 2026):** followed the `try-draft` approach (prompt in code, `TRY_MODEL`, no tenant) instead of a new `config/agents` file, so nothing needs an agents sync. Not wired to a button yet: HWB-040 calls `buildProspectDraft(pageId)`.
