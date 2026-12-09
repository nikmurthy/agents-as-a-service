-- Chief of staff: back-office jobs for the owner (competitor watch, morning brief, market research, reviews and
-- mentions). They run overnight or on demand and report to the owner only: nothing here reaches a customer.
-- The team switches it on per business (use case 'chief_of_staff'); web searches are capped per business per month.
alter table tenant_use_cases drop constraint if exists tenant_use_cases_use_case_check;
alter table tenant_use_cases add constraint tenant_use_cases_use_case_check
  check (use_case in ('answer_enquiries', 'book_appointments', 'chase_quotes', 'ask_feedback', 'regulation_watch', 'find_customers', 'chief_of_staff'));

-- A standing job: what to look into, and how often.
create table cos_jobs (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  kind text not null check (kind in ('morning_brief', 'competitor_watch', 'research', 'reviews')),
  title text not null,
  brief jsonb not null default '{}'::jsonb,       -- e.g. { competitors: [{ name, website }] } or { question }
  schedule text not null check (schedule in ('daily', 'weekly', 'once')),
  enabled boolean not null default true,
  next_run_at timestamptz,
  created_by uuid references tenant_members(id) on delete set null,
  created_at timestamptz not null default now()
);
create index on cos_jobs (tenant_id);
create index on cos_jobs (next_run_at) where enabled;

-- What one run found. Findings carry their sources; suggestions are for the owner to act on themselves.
create table cos_reports (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  job_id uuid references cos_jobs(id) on delete set null,
  kind text not null,
  title text not null,
  status text not null default 'running' check (status in ('running', 'done', 'failed', 'skipped')),
  summary text,
  body jsonb,
  searches int not null default 0,
  input_tokens int not null default 0,
  output_tokens int not null default 0,
  model text,
  error text,
  read_at timestamptz,
  created_at timestamptz not null default now(),
  finished_at timestamptz
);
create index on cos_reports (tenant_id, created_at desc);

do $$
declare t text;
begin
  foreach t in array array['cos_jobs', 'cos_reports'] loop
    execute format('alter table %I enable row level security', t);
    execute format('alter table %I force row level security', t);
    execute format('create policy tenant_isolation on %I for all to app_tenant using (tenant_id = app_current_tenant()) with check (tenant_id = app_current_tenant())', t);
    execute format('create policy platform_admin on %I for all to %I using (true) with check (true)', t, current_user);
    execute format('grant select, insert, update, delete on %I to app_tenant', t);
  end loop;
end $$;
