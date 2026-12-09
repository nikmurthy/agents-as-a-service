-- Renewals and paperwork for the office manager: insurance, registrations, certificates, MOTs. The owner adds
-- the name and due date once; the morning update mentions anything due within 30 days.
create table cos_renewals (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  name text not null check (length(name) between 2 and 120),
  due_on date not null,
  notes text check (notes is null or length(notes) <= 300),
  created_at timestamptz not null default now()
);
create index on cos_renewals (tenant_id, due_on);
alter table cos_renewals enable row level security;
alter table cos_renewals force row level security;
create policy tenant_isolation on cos_renewals for all to app_tenant
  using (tenant_id = app_current_tenant()) with check (tenant_id = app_current_tenant());
grant select, insert, update, delete on cos_renewals to app_tenant;
do $$ begin
  execute format('create policy platform_admin on cos_renewals for all to %I using (true) with check (true)', current_user);
end $$;
