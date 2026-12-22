---
id: HWB-020
title: Track opens, test-chat starts and "Make this mine" presses per pre-built page
status: in-review
pr: 175
type: growth
impact: 4
urgency: 4
effort: S
blocked_by: [HWB-040]
touches: [apps/web/lib/analytics.ts, apps/web/app/p, apps/web/components, src/web.ts, test/web.test.ts]
source: sme-convincer-research (12 Dec 2026)
added: 2026-12-17
---

The research found no solid evidence the pre-built page converts, so treat it as a hypothesis and measure it before spending on postcards. PostHog is already in use.

**Spec (19 Dec 2026), checked against the code:** `apps/web/lib/analytics.ts` already has `track(event, props)` (PostHog EU, nothing stored on the device, nobody identified) and `src/web.ts` serves the key at `/analytics.json`. Nothing per-page exists yet. Do not send events from the private page as things stand: `capture_pageview: "history_change"` records the full URL, and on `/p/<token>` that URL **is** the private link. So:
- On `/p/*` the page must not auto-capture the URL. Either start analytics with `capture_pageview: false` on that route, or pass `sanitize_properties` that strips `$current_url`, `$pathname` and `$referrer` when the path starts with `/p/`. The token never reaches PostHog.
- Instead each event carries `page: <prospect_pages.id>` (the row id, not the token; it means nothing outside the admin) and nothing else. No business name, trade, text typed into the test chat, or email.
- Three events, fired from the HWB-040 to HWB-042 components with `track()`: `prospect_page_opened` (once per load), `prospect_chat_started` (first message sent in the test chat, HWB-041), `prospect_make_mine_pressed` (HWB-042). Each is a no-op when analytics is off.
- No new tool and no new account: PostHog is already in use. The admin reads the counts in PostHog; building a table for them is out of scope.
- Brief copy for the owner: the existing visit-count notice stays accurate (no cookies, nobody identified), so no banner change.

**Acceptance:** a web test (or component test) shows that on a `/p/<token>` page the analytics config strips the URL so the token string appears in no event payload, and that the three events are sent with only the `page` id as a property. If HWB-041 or HWB-042 have not landed, build the first event and the stripping, and leave the others as a follow-up line in the PR.

**Progress (22 Dec 2026):** `prospect_page_opened` built in PR 175 (the private page is server-rendered in `src/prospect-page-html.ts`, not `apps/web`). `prospect_chat_started` and `prospect_make_mine_pressed` follow with HWB-041 and HWB-042 via `window.hwbTrack`.
