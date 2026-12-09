-- Test businesses: pretend businesses in the live app where new features are switched on first. Nothing they
-- draft is ever sent to anyone (the outbox refuses), and they're left out of platform numbers.
-- Referrals: each business gets a link to pass on. A sign-up through it is recorded against the business that
-- referred it; once the new business starts paying, both get extra free enquiries (the number is set by the
-- HeyWorkBot team in Platform settings).
alter table tenants add column is_test boolean not null default false;
alter table tenants add column paying_since timestamptz;
alter table tenants add column bonus_enquiries int not null default 0 check (bonus_enquiries >= 0);
alter table tenants add column referral_code text unique check (referral_code ~ '^[a-z0-9]{6,12}$');
update tenants set referral_code = substr(md5(id::text || random()::text), 1, 8) where referral_code is null;
alter table tenants alter column referral_code set default substr(md5(gen_random_uuid()::text), 1, 8);
alter table tenants alter column referral_code set not null;

alter table waitlist add column ref text check (ref ~ '^[a-z0-9]{6,12}$');

create table referrals (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,          -- the business that referred
  waitlist_id uuid references waitlist(id) on delete set null,
  referred_tenant_id uuid references tenants(id) on delete set null,          -- once the team sets them up
  status text not null default 'signed_up' check (status in ('signed_up', 'set_up', 'paying')),
  reward_enquiries int check (reward_enquiries >= 0),
  rewarded_at timestamptz,
  created_at timestamptz not null default now()
);
create unique index on referrals (waitlist_id);
create unique index on referrals (referred_tenant_id);
create index on referrals (tenant_id);
alter table referrals enable row level security;
alter table referrals force row level security;
create policy tenant_isolation on referrals for all to app_tenant
  using (tenant_id = app_current_tenant()) with check (tenant_id = app_current_tenant());
grant select, insert, update, delete on referrals to app_tenant;
do $$ begin
  execute format('create policy platform_admin on referrals for all to %I using (true) with check (true)', current_user);
end $$;
