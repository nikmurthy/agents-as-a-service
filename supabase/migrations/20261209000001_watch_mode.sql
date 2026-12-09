-- Watch mode: a business can let WorkBot read real enquiries and show what it would have done, and why,
-- without drafting anything to send, holding calendar times or sending. The owner switches it on and off.
alter table tenants drop constraint if exists tenants_status_check;
alter table tenants add constraint tenants_status_check check (status in ('onboarding', 'watching', 'active', 'paused', 'closed'));

-- What WorkBot would have done with one real message: the steps and their working, and the reply it would have written.
create table observations (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  message_id uuid not null references messages(id) on delete cascade,
  conversation_id uuid not null references conversations(id) on delete cascade,
  steps jsonb not null,
  reply text,
  route text,
  review jsonb,
  created_at timestamptz not null default now(),
  unique (message_id)
);
create index on observations (tenant_id, created_at desc);
create index on observations (conversation_id);

alter table observations enable row level security;
alter table observations force row level security;
create policy tenant_isolation on observations for all to app_tenant
  using (tenant_id = app_current_tenant()) with check (tenant_id = app_current_tenant());
grant select, insert, update, delete on observations to app_tenant;
do $$ begin
  execute format('create policy platform_admin on observations for all to %I using (true) with check (true)', current_user);
end $$;
