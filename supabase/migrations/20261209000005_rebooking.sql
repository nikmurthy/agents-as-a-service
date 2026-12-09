-- Rebooking reminders and win-back messages from "Your team". They're drafts like any other reply: they wait for
-- the owner's OK unless the owner has chosen to send that kind automatically.
alter table drafts drop constraint drafts_kind_check;
alter table drafts add constraint drafts_kind_check check (kind in ('reply', 'chase', 'feedback', 'rebook', 'winback', 'invoice'));
alter table contacts add column rebook_reminded_at timestamptz;
alter table contacts add column winback_at timestamptz;
