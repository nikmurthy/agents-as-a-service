-- Platform-wide settings changed from the master admin panel, such as which integrations businesses can see.
-- Not tenant data: only the platform's own role can read or change it; app_tenant has no grant.
create table platform_settings (
  key text primary key,
  value jsonb not null,
  updated_by text,
  updated_at timestamptz not null default now()
);

alter table platform_settings enable row level security;
alter table platform_settings force row level security;
do $$ begin
  execute format('create policy platform_admin on platform_settings for all to %I using (true) with check (true)', current_user);
end $$;
