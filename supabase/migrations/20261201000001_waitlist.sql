-- The HeyWorkBot waitlist (heyworkbot.com). The one table the public site writes to directly, with Supabase's
-- public key: it can add an email, and nothing else. It can't read, change or delete anything, here or elsewhere.
-- consent_at and created_at are always set by the database, so the browser can't backdate them.

create table waitlist (
  id uuid primary key default gen_random_uuid(),
  email text not null unique
    check (email = lower(btrim(email)) and length(email) <= 254 and email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  utm_source text check (length(utm_source) <= 100),
  utm_medium text check (length(utm_medium) <= 100),
  utm_campaign text check (length(utm_campaign) <= 100),
  consent_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

alter table waitlist enable row level security;
alter table waitlist force row level security;
do $$ begin
  execute format('create policy platform_admin on waitlist for all to %I using (true) with check (true)', current_user);
  if exists (select 1 from pg_roles where rolname = 'anon') then
    -- Insert only, and only these four columns. No select policy, so nobody outside can read the list.
    create policy waitlist_join on waitlist for insert to anon with check (true);
    grant insert (email, utm_source, utm_medium, utm_campaign) on waitlist to anon;
  end if;
end $$;
