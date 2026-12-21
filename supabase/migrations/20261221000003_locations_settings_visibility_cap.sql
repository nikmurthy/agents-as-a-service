-- Locations 3/6, 4/6 and 5/6.
-- 3/6: a location can override the business's hours, booking link, slot length, phone/WhatsApp and calendar.
--      Empty means "use the business setting".
-- 4/6: staff can be attached to more than one location; the business says whether staff see only their own
--      location (default) or all of them.
-- 5/6: an optional monthly enquiry cap per location. Empty means no cap. Usage is still counted for the whole business.
alter table locations add column settings jsonb not null default '{}'::jsonb;
alter table locations add column monthly_cap integer check (monthly_cap is null or monthly_cap > 0);

alter table tenants add column staff_visibility text not null default 'own_location' check (staff_visibility in ('own_location', 'all_locations'));

alter table conversations add column over_cap boolean not null default false;

-- Extra locations for a member, on top of tenant_members.location_id (their main one).
create table member_locations (
  tenant_id uuid not null references tenants(id) on delete cascade,
  member_id uuid not null,
  location_id uuid not null,
  primary key (member_id, location_id),
  foreign key (member_id) references tenant_members(id) on delete cascade,
  foreign key (location_id, tenant_id) references locations (id, tenant_id) on delete cascade
);
create index on member_locations (tenant_id);

do $$
declare t text;
begin
  foreach t in array array['member_locations'] loop
    execute format('alter table %I enable row level security', t);
    execute format('alter table %I force row level security', t);
    execute format('create policy tenant_isolation on %I for all to app_tenant using (tenant_id = app_current_tenant()) with check (tenant_id = app_current_tenant())', t);
    execute format('create policy platform_admin on %I for all to %I using (true) with check (true)', t, current_user);
    execute format('grant select, insert, update, delete on %I to app_tenant', t);
  end loop;
end $$;

-- A hold made in a location's own calendar remembers which one, so confirming or releasing it uses the same calendar.
alter table holds add column calendar_id text;
