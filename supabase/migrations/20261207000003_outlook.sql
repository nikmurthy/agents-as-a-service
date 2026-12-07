-- Microsoft 365 / Outlook: mail and calendar, like Gmail and Google Calendar.
alter table channel_connections drop constraint channel_connections_kind_check;
alter table channel_connections add constraint channel_connections_kind_check
  check (kind in ('gmail', 'google_calendar', 'whatsapp', 'web_form', 'checkatrade_webhook', 'sms_relay',
                  'cliniko', 'halaxy', 'calendly', 'jobber', 'workable', 'outlook', 'outlook_calendar'));
