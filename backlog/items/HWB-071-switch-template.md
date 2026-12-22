---
id: HWB-071
title: Admin: switch a demo business to another template
status: in-review
pr: 163
type: feature
impact: 2
urgency: 3
effort: M
blocked_by: []
touches: [src/admin/routes.ts, src/clear-history.ts, src/test-business.ts, apps/admin/src/pages/Platform.tsx, config/packs/flooring.template.json]
source: issue #144
added: 2026-12-22
---

Source: issue #144 plus Charlotte's correction: Test Business is on the practitioner template; services, hours, price guide, tone and reply guidance were switched to flooring by hand in Settings, so what is left is the pack (sector rules).

Admin-only action "Switch template" on a business that has never paid (same guard as Clear history): replaces its pack and pack rules with the chosen template in config/packs; people, connections and the WhatsApp number stay; audited with the template name only. Then the owner switches Test Business to flooring from the admin screen. Replacing pack rules changes how replies are written, so the PR is held.

**Acceptance:** after switching, Test Business uses the flooring pack; a business that has paid is refused. Test both.
