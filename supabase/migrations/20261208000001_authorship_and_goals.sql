-- Who wrote what was sent: every outgoing message records whether WorkBot wrote it and a person approved it
-- unchanged, a person edited WorkBot's draft, a person wrote it themselves, or it went automatically.
alter table drafts add column written_by text not null default 'agent' check (written_by in ('agent', 'human'));
update drafts set written_by = 'human' where id::text in (select entity_id from audit_log where action = 'reply.owner_written');

alter table messages add column authorship text check (authorship in ('agent', 'agent_edited', 'human', 'auto'));
alter table messages add column draft_id uuid references drafts(id) on delete set null;
alter table messages add column approved_by uuid references tenant_members(id) on delete set null;
alter table messages add column edit_ratio real check (edit_ratio between 0 and 1);   -- share of words changed, for agent_edited
create index on messages (tenant_id, direction, received_at);

-- Goals an owner sets for WorkBot: more revenue, fewer messages needing them, faster replies...
create table goals (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  kind text not null check (kind in ('revenue', 'fewer_tickets', 'faster_replies', 'more_bookings', 'win_quotes', 'more_feedback', 'custom')),
  title text not null,
  target numeric not null check (target >= 0),
  job_value numeric check (job_value >= 0),          -- revenue: average value of a job, to estimate from jobs done
  manual_value numeric,                              -- a figure the owner types in for this month (overrides the estimate)
  manual_month text,                                 -- YYYY-MM the manual figure is for
  due_on date,
  notes text,
  status text not null default 'active' check (status in ('active', 'achieved', 'archived')),
  created_by uuid references tenant_members(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on goals (tenant_id, status);

alter table goals enable row level security;
alter table goals force row level security;
create policy tenant_isolation on goals for all to app_tenant
  using (tenant_id = app_current_tenant()) with check (tenant_id = app_current_tenant());
grant select, insert, update, delete on goals to app_tenant;
do $$ begin
  execute format('create policy platform_admin on goals for all to %I using (true) with check (true)', current_user);
end $$;
