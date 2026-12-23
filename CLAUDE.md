# Rules for this codebase

Multi-tenant platform: each business is a tenant. Keep to these rules in every change.

## Tenancy and data
- All tenant work goes through `withTenant` (short) or `withTenantSession` (agent runs). These switch to the `app_tenant` role and set `app.tenant_id`, so row-level security limits every query to one business. Never query tenant tables through `withAdmin` except to route an incoming webhook to its tenant or for platform-wide sweeps, and then hand over to `withTenant`.
- Every new tenant table: `tenant_id uuid not null`, RLS enabled and forced, the `tenant_isolation` and `platform_admin` policies, grants to `app_tenant`. Add it to the arrays in the migration pattern. Add a test that business B can't see business A's rows.
- Secrets (tokens) only ever stored via `encryptJson`. Never log them.
- Agents see `modelView` only: no email addresses or phone numbers.
- `audit()` for every decision and every send. No message text or health details in audit detail.
- New schema changes go in a new file in `supabase/migrations/`; never edit an applied migration.

## Agents and use cases
- Agents are versioned JSON in `config/agents/`. Change = bump `version`, then `npm run agents:sync`. Never edit a published version.
- Agents judge; code decides. Escalation, slot validation, reply routes and sending rules live in TypeScript, not prompts.
- Nothing reaches a customer without an approved draft, except kinds of reply the owner has said yes to automating (`src/automation.ts`). Automation is only ever offered, never switched on by code; it keeps spot checks, tells the owner each time, and never covers drafts without a `category` (escalations, flagged, Checkatrade leads, moving bookings) or manual routes. New draft-creating code must set `category` deliberately and go through `approveOrAsk()` + `queueNext()` after commit.
- A new use case = a workflow in `src/workflows/`, a task in `src/jobs/tasks.ts`, a value in the `tenant_use_cases` check constraint, and tests.
- A new channel = a parser in `src/channels/parse.ts`, a route into `ingest()`, and tests. Nothing downstream changes.

## Testing
- `npm run typecheck` and `npm test` must pass. Tests wipe the database in TEST_DATABASE_URL: never point it at a real one.
- External APIs (Google, WhatsApp) go through `clients` in `src/integrations/index.ts` so tests can use fakes.

## Brand: HeyWorkBot
The platform is being rebranded HeyWorkBot. The approved look is `design/landing.html` (colours, fonts, spacing); match it unless the owner asks for a change. In December 2026 the owner changed the landing page copy and flow (problem-first hero, example conversation, outcomes list, data reassurance, pricing): `apps/web` is now the reference for copy and section order. Say "sole traders and small teams", not "one to three people".
- Message (22 Dec 2026, same as LinkedIn and Instagram): "You do the work you love. Your AI team does the admin." A team of assistants, one central record. Buttons say "Join free"; the small print keeps the real terms (2 weeks, up to 20 enquiries). WhatsApp, Instagram and Facebook messages are "coming soon" until `meta-approval` is cleared in `backlog/gates.json`.
- Never say where data is stored or hosted (London, UK, EU) anywhere a customer can see: site, terms, app, emails, posts (owner, 23 Dec 2026).
- Name HeyWorkBot. The wordmark is "HeyWork" in ink (#0F2A24) and "Bot" in green (#1F7A5C), bold, letter-spacing -0.03em.
- Domain always lowercase: heyworkbot.com. Wake word: "Hey WorkBot"; the assistant on its own is "WorkBot".
- Tone: warm, plain UK English, no jargon.
- Fonts: Inter for everything; IBM Plex Mono for timestamps, job numbers and step numbers.
- Colours: ink #0F2A24, green #1F7A5C, mint #8FD6B4 (on dark panels), background #F4F6F3, cards #FFFFFF. Body text #3E4C48, muted #5A6662, nav #23332F; on dark: #E4EEEA, muted #C9D8D2. Borders #DDE3DF (section rules), #E1E6E2 (cards), #C9D2CD (inputs), #D5DBD7 (secondary buttons).
- Prices are set by the owner: Starter £49 (40 enquiries), Busy £99 (100 enquiries), £1 per extra enquiry, plus VAT, after a 2-week free trial (up to 20 enquiries, no card, starts once the owner has set the business up; was "first 5 enquiries free"). An enquiry is one whole conversation with a customer (earlier copy said "job"). Since 10 Dec 2026 the owner keeps prices off the public site until a business is on its trial: /pricing exists but is unlinked, not in the sitemap or llms.txt, and set to noindex; the home page and FAQ say "Join free" and "Free for 2 weeks, up to 20 enquiries" instead. Change them only when the owner asks. No invented stats, testimonials or logos. Ask before adding pages or paid tools.
