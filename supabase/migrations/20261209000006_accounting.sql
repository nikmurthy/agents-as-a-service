-- Accounting connections (Xero, FreeAgent, QuickBooks) for the bookkeeper on "Your team", and Google Business
-- Profile for reviews. Read-only. Plus a record of which payment reminders have gone, so each invoice gets
-- at most one reminder per stage (7, 14 and 30 days overdue).
alter table channel_connections drop constraint channel_connections_kind_check;
alter table channel_connections add constraint channel_connections_kind_check
  check (kind in ('gmail', 'google_calendar', 'whatsapp', 'web_form', 'checkatrade_webhook', 'sms_relay',
                  'cliniko', 'halaxy', 'calendly', 'jobber', 'workable', 'outlook', 'outlook_calendar',
                  'facebook_page', 'instagram', 'xero', 'freeagent', 'quickbooks', 'google_business'));

create table invoice_reminders (
  tenant_id uuid not null references tenants(id) on delete cascade,
  connection_id uuid not null references channel_connections(id) on delete cascade,
  invoice_ref text not null,
  stage int not null check (stage in (7, 14, 30)),
  draft_id uuid references drafts(id) on delete set null,
  created_at timestamptz not null default now(),
  primary key (tenant_id, connection_id, invoice_ref, stage)
);
alter table invoice_reminders enable row level security;
alter table invoice_reminders force row level security;
create policy tenant_isolation on invoice_reminders for all to app_tenant
  using (tenant_id = app_current_tenant()) with check (tenant_id = app_current_tenant());
grant select, insert, update, delete on invoice_reminders to app_tenant;
do $$ begin
  execute format('create policy platform_admin on invoice_reminders for all to %I using (true) with check (true)', current_user);
end $$;
