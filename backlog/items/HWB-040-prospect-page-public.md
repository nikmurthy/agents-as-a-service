---
id: HWB-040
title: Pre-built page 3/5: the private page itself (samples, approval note, log example), noindex
status: in-review
pr: PRNUM
type: site
impact: 5
urgency: 5
effort: M
blocked_by: [HWB-038, HWB-039]
touches: [apps/web/app/p, src/app.ts, test/web.test.ts]
source: split from HWB-013 (18 Dec 2026)
added: 2026-12-18
---

Third piece of HWB-013. Checked 18 Dec: `apps/web/app` has `for/[slug]`, `pricing` and others but nothing per-prospect. The brief says ask before adding pages: this page is the one the owner asked for in the outreach plan ("We've already built yours"), but name it in the PR so Charlotte can veto the route.

**Plan:**
- Route `apps/web/app/p/[token]/page.tsx`, server-rendered from a small read-only API route in `src/app.ts` (`GET /p/:token`, token lookup only, rate limited like `tryTooMany`). Unknown, expired or claimed tokens show a plain "this link has ended" page, not a 404 that hints which tokens exist.
- Page order, following the owner's problem-first copy and the HWB-014 to HWB-018 notes: "Nothing is sent without your OK" first, the three sample enquiries with replies, where each fact came from, the approval note, one example log line. Copy in plain UK English; no prices, stats or testimonials.
- `noindex`, not in the sitemap, not in `llms.txt`, no link from the public site (same treatment as `/pricing`). `Referrer-Policy: no-referrer`.
- Brand: match `design/landing.html` and `CLAUDE.md` colours and fonts.

**Acceptance:** a web test shows a valid token renders the three samples and the "Nothing is sent without your OK" line, the response carries `noindex`, an expired token shows the ended page, and the sitemap does not list `/p/`.

**Built (21 Dec 2026):** the website is a static export, so a per-token Next route can't work. The page is rendered by the server instead: `GET /p/:token` in `src/app.ts`, HTML from `src/prospect-page-html.ts`. Route name `/p/<token>` is the one to veto.
