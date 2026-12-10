-- Pictures for link previews on heyworkbot.com, uploaded by the team from the Website SEO page. Platform data,
-- not a business's: only the platform (admin) role can read or write it; the site serves them at /site-images/.
create table site_images (
  id uuid primary key default gen_random_uuid(),
  content_type text not null check (content_type = 'image/jpeg'),
  data bytea not null check (octet_length(data) <= 1500000),
  created_by text not null,
  created_at timestamptz not null default now()
);
alter table site_images enable row level security;
alter table site_images force row level security;
do $$ begin
  execute format('create policy platform_admin on site_images for all to %I using (true) with check (true)', current_user);
end $$;
