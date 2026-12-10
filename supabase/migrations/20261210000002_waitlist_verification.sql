-- Sign-ups confirm their email with a 6-digit code, then get a short welcome series from hello@heyworkbot.com.
-- Platform data (not a business's), so no tenant_id: only the server (withAdmin) reads or writes it, as before.
--
-- The code itself is never stored: only a keyed hash of it, which runs out after 15 minutes or 5 wrong tries.
-- People who signed up before this change keep verify_required = false: they're left alone and get no emails.

alter table waitlist
  add column verify_required boolean not null default false,
  add column verified_at timestamptz,
  add column code_hash text,
  add column code_expires_at timestamptz,
  add column code_attempts smallint not null default 0,
  add column code_sent_at timestamptz,
  add column codes_sent smallint not null default 0,          -- in the 24 hours since codes_window_at
  add column codes_window_at timestamptz,
  add column welcome_step smallint not null default 0 check (welcome_step between 0 and 3),
  add column welcome_next_at timestamptz,                     -- when the next welcome email is due; null = nothing due
  add column unsubscribed_at timestamptz;

-- New rows need checking from now on; the rows already here keep false.
alter table waitlist alter column verify_required set default true;

create index waitlist_welcome_due on waitlist (welcome_next_at) where welcome_next_at is not null;
