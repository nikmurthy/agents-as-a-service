-- Free-trial sign-ups get a short welcome series from hello@heyworkbot.com (sendDueWelcomes in src/web.ts).
-- Platform data (not a business's), so no tenant_id: only the server (withAdmin) reads or writes it, as before.
-- People who signed up before this change have welcome_next_at = null, so they're left alone and get no emails.

alter table waitlist
  add column welcome_step smallint not null default 0 check (welcome_step between 0 and 3),
  add column welcome_next_at timestamptz,                     -- when the next welcome email is due; null = nothing due
  add column unsubscribed_at timestamptz;

create index waitlist_welcome_due on waitlist (welcome_next_at) where welcome_next_at is not null;
