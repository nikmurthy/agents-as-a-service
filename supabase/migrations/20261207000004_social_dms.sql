-- Facebook Messenger and Instagram direct messages: a business's Facebook Page and its linked Instagram account.
alter table channel_connections drop constraint channel_connections_kind_check;
alter table channel_connections add constraint channel_connections_kind_check
  check (kind in ('gmail', 'google_calendar', 'whatsapp', 'web_form', 'checkatrade_webhook', 'sms_relay',
                  'cliniko', 'halaxy', 'calendly', 'jobber', 'workable', 'outlook', 'outlook_calendar',
                  'facebook_page', 'instagram'));

-- A person on Messenger or Instagram is known by an ID Meta gives them for that Page (not a phone or email).
alter table contact_identities drop constraint contact_identities_kind_check;
alter table contact_identities add constraint contact_identities_kind_check check (kind in ('email', 'phone', 'facebook', 'instagram'));

-- Like WhatsApp, Meta only allows a free reply within 24 hours of the person's last message.
alter table conversations add column dm_window_closes_at timestamptz;
