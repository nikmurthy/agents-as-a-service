-- Other platforms: booking systems (Cliniko, Halaxy, Calendly) and job / candidate systems (Jobber, Workable).

alter table channel_connections drop constraint channel_connections_kind_check;
alter table channel_connections add constraint channel_connections_kind_check
  check (kind in ('gmail', 'google_calendar', 'whatsapp', 'web_form', 'checkatrade_webhook', 'sms_relay',
                  'cliniko', 'halaxy', 'calendly', 'jobber', 'workable'));

-- A hold can live in the business's own booking system instead of (or as well as) Google Calendar.
alter table holds add column booking_connection_id uuid references channel_connections(id) on delete set null;
alter table holds add column external_type_id text;       -- the appointment type / event type used in that system
alter table holds add column external_booking_id text;    -- set once the booking is made there

-- What we've already created in another system for a contact or conversation, so nothing is added twice.
create table external_records (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  connection_id uuid not null references channel_connections(id) on delete cascade,
  entity text not null check (entity in ('contact', 'conversation')),
  entity_id uuid not null,
  external_id text not null,
  created_at timestamptz not null default now(),
  unique (connection_id, entity, entity_id)
);
create index on external_records (tenant_id);

alter table external_records enable row level security;
alter table external_records force row level security;
create policy tenant_isolation on external_records for all to app_tenant
  using (tenant_id = app_current_tenant()) with check (tenant_id = app_current_tenant());
grant select, insert, update, delete on external_records to app_tenant;
do $$ begin
  execute format('create policy platform_admin on external_records for all to %I using (true) with check (true)', current_user);
end $$;
