-- Pre-built pages for prospects (HWB-038): a draft made from a business's own public details, shown at a private link.
-- A prospect is not a business yet, so this is platform data: no tenant_id, only the server (withAdmin) reads or writes it,
-- and nothing is granted to app_tenant, so a business's own session cannot see any of it.
-- The token in the link is the only access. Pages expire (30 days by default) and stop working once claimed.

create table prospect_pages (
  id uuid primary key default gen_random_uuid(),
  token text not null unique check (length(token) >= 24),
  business_name text not null,
  trade text not null,
  facts jsonb not null default '[]'::jsonb,              -- [{ value, source }], e.g. "from your website"
  sample_enquiries jsonb not null default '[]'::jsonb,
  status text not null default 'draft' check (status in ('draft', 'sent', 'claimed', 'expired')),
  expires_at timestamptz not null default now() + interval '30 days',
  claimed_tenant_id uuid references tenants(id) on delete set null,
  created_by text not null,
  created_at timestamptz not null default now()
);

alter table prospect_pages enable row level security;
alter table prospect_pages force row level security;
do $$ begin
  execute format('create policy platform_admin on prospect_pages for all to %I using (true) with check (true)', current_user);
end $$;
