-- A copy of each welcome email as it was sent, so the team can read exactly what a sign-up received (Sign-ups page).
-- Platform data (not a business's), so no tenant_id: only the server (withAdmin) reads or writes it.
-- Deleted with the sign-up, so "come off the free-trial list" also removes the copies.
-- Emails sent before this change have no copy; the Sign-ups page shows those as "no copy kept".

create table waitlist_emails (
  id uuid primary key default gen_random_uuid(),
  waitlist_id uuid not null references waitlist(id) on delete cascade,
  step smallint not null check (step between 1 and 3),
  subject text not null,
  body_text text not null,
  body_html text not null,
  provider_id text,                       -- Resend's id for the email, to find it in Resend's Emails log
  sent_at timestamptz not null default now(),
  unique (waitlist_id, step)
);

alter table waitlist_emails enable row level security;
alter table waitlist_emails force row level security;
do $$ begin
  execute format('create policy platform_admin on waitlist_emails for all to %I using (true) with check (true)', current_user);
end $$;
