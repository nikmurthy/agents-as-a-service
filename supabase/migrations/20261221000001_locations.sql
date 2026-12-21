-- Locations 1/6: one business (the parent) has many named locations (its branches). Every conversation, booking
-- (hold) and person (team member) belongs to the business AND one location. Every business gets one default
-- location named after the business, so a single-site business behaves exactly as before.
create table locations (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  name text not null check (length(btrim(name)) > 0),   -- shown in the admin panel and to staff, e.g. 'Westbury Park'
  slug text not null check (slug ~ '^[a-z0-9-]{1,40}$'),
  timezone text not null default 'Europe/London',
  active boolean not null default true,
  is_default boolean not null default false,
  created_at timestamptz not null default now(),
  unique (tenant_id, slug),
  unique (id, tenant_id)
);
create unique index locations_one_default on locations (tenant_id) where is_default;

do $$
declare t text;
begin
  foreach t in array array['locations'] loop
    execute format('alter table %I enable row level security', t);
    execute format('alter table %I force row level security', t);
    execute format('create policy tenant_isolation on %I for all to app_tenant using (tenant_id = app_current_tenant()) with check (tenant_id = app_current_tenant())', t);
    execute format('create policy platform_admin on %I for all to %I using (true) with check (true)', t, current_user);
    execute format('grant select, insert, update, delete on %I to app_tenant', t);
  end loop;
end $$;

-- Every existing business gets its default location.
insert into locations (tenant_id, name, slug, timezone, is_default)
select id, name, 'main', coalesce(nullif(settings->>'timezone', ''), 'Europe/London'), true from tenants;

-- A new business gets its default location the moment it is created.
create function locations_default_for_tenant() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into locations (tenant_id, name, slug, timezone, is_default)
  values (new.id, new.name, 'main', coalesce(nullif(new.settings->>'timezone', ''), 'Europe/London'), true);
  return new;
end $$;
create trigger tenants_default_location after insert on tenants for each row execute function locations_default_for_tenant();

-- Nullable first, backfilled to the default location, then required. The composite key stops a row pointing at
-- another business's location.
alter table conversations add column location_id uuid;
alter table holds add column location_id uuid;
alter table tenant_members add column location_id uuid;

update conversations x set location_id = l.id from locations l where l.tenant_id = x.tenant_id and l.is_default;
update holds x set location_id = l.id from locations l where l.tenant_id = x.tenant_id and l.is_default;
update tenant_members x set location_id = l.id from locations l where l.tenant_id = x.tenant_id and l.is_default;

alter table conversations alter column location_id set not null;
alter table holds alter column location_id set not null;
alter table tenant_members alter column location_id set not null;

alter table conversations add foreign key (location_id, tenant_id) references locations (id, tenant_id);
alter table holds add foreign key (location_id, tenant_id) references locations (id, tenant_id);
alter table tenant_members add foreign key (location_id, tenant_id) references locations (id, tenant_id);
create index on conversations (location_id);
create index on holds (location_id);
create index on tenant_members (location_id);

-- Until routing (a later item) chooses a location, a new row with none given takes the business's default.
create function location_default_for_row() returns trigger
language plpgsql as $$
begin
  if new.location_id is null then
    select id into new.location_id from locations where tenant_id = new.tenant_id and is_default;
  end if;
  return new;
end $$;
create trigger conversations_default_location before insert on conversations for each row execute function location_default_for_row();
create trigger holds_default_location before insert on holds for each row execute function location_default_for_row();
create trigger tenant_members_default_location before insert on tenant_members for each row execute function location_default_for_row();
