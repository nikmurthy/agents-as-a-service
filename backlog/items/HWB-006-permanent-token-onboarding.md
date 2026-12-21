---
id: HWB-006
title: Prefer a permanent token in onboarding and warn when a temporary one is in use
status: in-review
pr: 126
type: feature
impact: 4
urgency: 3
effort: M
blocked_by: []
touches: [docs/whatsapp-setup.md, src/integrations/whatsapp.ts, src/onboarding.ts]
source: send-failure-fixes (17 Dec 2026)
added: 2026-12-17
---

Onboarding should steer to a permanent system-user token and warn when a temporary test token is entered (they expire, which caused the 26 Nov failures).

**Plan**
- Add `inspectToken(token)` to the `WhatsApp` client in `src/integrations/whatsapp.ts` (so tests use a fake): Graph `GET debug_token?input_token=<token>` authorised with the app token (`metaAppId|metaAppSecret`). Use `data.is_valid` and `data.expires_at` (0 means it never expires). Return `{ valid, expiresAt: Date | null }`. If the call fails or app credentials are missing, return `unknown` and never block saving.
- In `connectWhatsApp` (`src/onboarding.ts`) call it before storing and return `{ tokenWarning }` when `expiresAt` is set: "This token expires on <date>. Replies will stop sending then. Use a system-user token that doesn't expire." Save the token anyway (the owner may be testing). Do not log or audit the token; audit detail only says `token_expires: true|false`.
- Show the warning in the admin Set-up screen next to the connect form.
- `docs/whatsapp-setup.md` already has the permanent-token steps (step 4); add a short "how to tell which you have" line.
- Confirm the debug_token field names against Meta's docs before coding; if they differ, adjust the plan rather than guess.

**Acceptance:** with a fake client returning `expires_at` in the future, `connectWhatsApp` saves the token and returns a warning containing the date; with `expires_at: 0` no warning; with the call failing, no warning and no error; the token never appears in logs or audit. Tests in `test/` cover all three.
