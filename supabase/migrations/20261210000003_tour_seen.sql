-- The client panel's first-visit tour was remembered in the browser only, so it came back on every new
-- phone, computer or private window. Remember it against the person's login instead.
-- Not tenant data (one person can belong to several businesses), so no tenant_id: like platform_admins,
-- only the platform's own role can read or change it; app_tenant has no grant.
create table user_prefs (
  user_id uuid primary key,                 -- Supabase auth user
  tour_seen_at timestamptz,                 -- when the tour was first shown to them; null = not yet
  created_at timestamptz not null default now()
);

alter table user_prefs enable row level security;
alter table user_prefs force row level security;
do $$ begin
  execute format('create policy platform_admin on user_prefs for all to %I using (true) with check (true)', current_user);
end $$;
