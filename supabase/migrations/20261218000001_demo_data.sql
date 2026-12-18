-- Demo data for showing HeyWorkBot to someone: made-up customers that can never be messaged, and "demo" connections that
-- look connected in the app but are never used.

-- A demo customer: everything about them is made up. Sending to one is pretended (outbox), and reports leave them out.
alter table contacts add column demo boolean not null default false;

-- 'demo' = shown on the Connections page as connected, never read from or sent through. Every real query asks for
-- status = 'active' or 'error', so a demo row is invisible to them.
alter table channel_connections drop constraint channel_connections_status_check;
alter table channel_connections add constraint channel_connections_status_check
  check (status in ('active', 'error', 'disconnected', 'demo'));
