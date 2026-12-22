---
id: HWB-070
title: Owners can remove a set-aside (spam) message, or mark it as a customer
status: in-review
pr: 162
type: feature
impact: 3
urgency: 3
effort: M
blocked_by: []
touches: [src/clear-history.ts, src/data-rights.ts, src/admin/routes.ts, apps/admin/src/client/Trail.tsx, apps/admin/src/pages/Inbox.tsx, test/clear-history.test.ts]
source: issue #149
added: 2026-12-22
---

Source: issue #149, with Charlotte's placement comment: the buttons go on the job page itself, in both tabs: the Audit trail tab (on the "A message was set aside..." line) and the Messages tab (on the set-aside message).

- "Remove" (owners and team), with confirm ("Remove this message? It can't be undone."): deletes that one conversation's messages, drafts and the contact if it has no other conversations (reusing the delete path from src/clear-history.ts / data-rights, scoped to one contact), audit `message.removed` with no message text.
- "It's a customer": re-runs the enquiry so a reply is drafted (reverse of "Not a customer?"); the draft goes through `approveOrAsk()` + `queueNext()` with a deliberate `category`.

Touches deletion and drafting, so the PR is held for Charlotte.

**Acceptance:** a set-aside message can be removed and no longer shows in Inbox; audit lines for it are hidden; other conversations untouched; "It's a customer" produces a draft.
