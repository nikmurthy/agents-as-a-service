-- Locations 2/6: each channel connection (WhatsApp number, web form, mailbox...) can belong to one location.
-- Null means "the business's default location", so everything that exists today behaves as before.
alter table channel_connections add column location_id uuid;
alter table channel_connections add foreign key (location_id, tenant_id) references locations (id, tenant_id);
create index on channel_connections (location_id);
