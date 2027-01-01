-- HWB-015: a prospect can say "this is wrong" about a fact on their pre-built page. Platform data like prospect_pages:
-- no tenant_id, only the server (withAdmin) reads or writes it, nothing is granted to app_tenant. The page token is the only access.

create table prospect_corrections (
  id uuid primary key default gen_random_uuid(),
  page_id uuid not null references prospect_pages(id) on delete cascade,
  fact_key text not null,                                  -- the fact's position on the page, as text ("0", "1", ...)
  note text not null check (length(note) between 1 and 500),
  created_at timestamptz not null default now()
);
create index prospect_corrections_page_idx on prospect_corrections (page_id, created_at);

alter table prospect_corrections enable row level security;
alter table prospect_corrections force row level security;
do $$ begin
  execute format('create policy platform_admin on prospect_corrections for all to %I using (true) with check (true)', current_user);
end $$;
