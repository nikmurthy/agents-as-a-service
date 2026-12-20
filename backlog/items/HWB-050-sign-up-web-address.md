---
id: HWB-050
title: Adding a business fails when the web address isn't already tidy
status: merged
type: fix
impact: 5
urgency: 5
effort: S
blocked_by: []
touches: [src/settings-schema.ts, apps/admin/src/pages/Businesses.tsx, apps/admin/src/slug.ts, test/admin.test.ts]
source: issue #101
added: 2026-12-20
pr: 102
---

Issue #101: "Can't sign up any new business", with the message "3 to 40 lowercase letters, numbers or hyphens (slug)". The Short web address box was free text and the server refused anything with capitals, spaces or other characters, so a normal business name failed.

**Fix:** the server now tidies the address (`Smith Plumbing & Sons!` becomes `smith-plumbing-and-sons`) and only refuses one with under 3 letters or numbers. The form fills the address in from the business name as it is typed and cleans what is typed into it. Test covers both.

Deployed with the Deploy production workflow on 20 Dec 2026.
