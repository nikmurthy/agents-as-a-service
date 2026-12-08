# Security and personal data

## Personal data and the AI

The rules, from strictest to least strict:

1. **Never stored.** These identifiers are masked before a message is saved: NHS numbers (checked with the NHS number check digit), National Insurance numbers, card numbers (Luhn check), bank sort codes and account numbers, dates of birth, and hospital, patient or medical record numbers.
   - They never reach the database, backups, the AI or the audit trail.
   - The trail notes `identifiersRemoved` without saying what was removed.
2. **Kept for the business, hidden from the AI.** Before any agent sees a message, these are taken out:
   - email addresses and phone numbers
   - street addresses (the AI sees only the postcode area, e.g. "BS9")
   - doctors' names and GP practices
   - the customer's surname (it sees their first name)
   - form fields for address, date of birth, NHS number or GP
   - attachments (only their count is shown)
3. **Rules in every agent's instructions.** These are added in code (`PERSONAL_DATA_RULES` in `src/agents/runner.ts`), whichever AI provider runs the agent:
   - never rebuild hidden details;
   - first name only;
   - never ask for NHS or National Insurance numbers, dates of birth, card or bank details, or medical records by message;
   - keep health details out of reasons and notes;
   - nothing is carried between tasks.
4. **Enforced on the way out.** A reply that still has a placeholder, contains an identifier, or asks for sensitive details by message is held for the owner with the reason. It is never sent or automated.
5. **Deleted sooner.** Messages about someone's health or about a child have their text deleted after `sensitiveRetentionDays` (90 by default, set in Settings), along with the replies in those conversations. Everything else follows `retentionDays`. Who-wrote-what records stay; the wording goes.

## Signing in

- **Two-step sign-in for everyone.** Owners, staff and the HeyWorkBot team must enter a code from an authenticator app. Until they do, no business is visible and every business route refuses. `REQUIRE_TWO_STEP=off` turns this off for owners and staff only; the team always needs it.
- **Signed out after 30 minutes idle** in the browser.
- **Request limit:** 600 requests in 5 minutes per sign-in, so a stolen session or a script is stopped.
- **Already in place:**
  - Tokens are verified on every request.
  - Each business's data is separated by row-level security.
  - Secrets are encrypted at rest.
  - Webhooks are signature-checked.
  - The panels send strict security headers.

## Supabase settings to check (Authentication in the Supabase dashboard)

- **Multi-factor:** TOTP enabled.
- **Passwords:** minimum length 12; require letters and digits; turn on leaked password protection.
- **Sessions:** time-box sessions (e.g. 12 hours) and set an inactivity timeout (e.g. 1 hour).
- **Rate limits and CAPTCHA:** keep the sign-in rate limits on; turn on CAPTCHA if sign-in abuse appears.
- **Email confirmations:** on.
- **Sign-ups:** disabled, so only invited people can create accounts.
