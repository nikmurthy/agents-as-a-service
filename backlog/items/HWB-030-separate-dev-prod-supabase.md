---
id: HWB-030
title: Separate development and production Supabase projects; restrict database network access to the app host
status: idea
type: tech-debt
impact: 3
urgency: 2
effort: M
launch_gate: true
needs_owner: true
blocked_by: [owner-decision]
touches: [supabase, fly.toml, .github/workflows/migrate.yml]
source: README Next build / launch-plan (3 Dec 2026, check still open)
added: 2026-12-17
---

From the README "Before more customers" list. Check what is already done before starting.

Checked 18 Dec 2026: still open. `fly.toml` points at the one project (`xptofrfhnxqbnhfinidb`), and README line 289 says network restrictions are not set. Nothing in the repo can do this; it is Supabase dashboard work.

**Needs Charlotte:**
1. Create a second Supabase project in London (eu-west-2) for development and testing, and keep its pooler connection string in Bitwarden under a development name.
2. Decide how migrations run once the production database only allows the app host. GitHub Actions addresses change, so `migrate.yml` would stop working. Options: run migrations from a Fly release command on the app host, or keep Actions and leave the network open to the Actions ranges. Pick one and record it here, then this becomes a small build item (`fly.toml`, `migrate.yml`, README).

**Acceptance:** `.env.example` and the README say development uses its own project; production accepts connections only from the app host; a Deploy production run still migrates and passes `/health`.
