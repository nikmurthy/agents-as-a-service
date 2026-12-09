-- Google Business Profile reviews for the marketing assistant on "Your team". Each new review becomes a
-- conversation with the review as the incoming message, and a reply draft (kind 'review', route 'google_review')
-- that goes through the usual approval. Posted replies are public on Google.
alter table drafts drop constraint drafts_kind_check;
alter table drafts add constraint drafts_kind_check check (kind in ('reply', 'chase', 'feedback', 'rebook', 'winback', 'invoice', 'review'));

create table google_reviews (
  tenant_id uuid not null references tenants(id) on delete cascade,
  connection_id uuid not null references channel_connections(id) on delete cascade,
  review_name text not null,                  -- accounts/{a}/locations/{l}/reviews/{r}
  stars int not null check (stars between 0 and 5),
  conversation_id uuid references conversations(id) on delete set null,
  draft_id uuid references drafts(id) on delete set null,
  created_at timestamptz not null default now(),
  primary key (tenant_id, review_name)
);
create index on google_reviews (conversation_id);
alter table google_reviews enable row level security;
alter table google_reviews force row level security;
create policy tenant_isolation on google_reviews for all to app_tenant
  using (tenant_id = app_current_tenant()) with check (tenant_id = app_current_tenant());
grant select, insert, update, delete on google_reviews to app_tenant;
do $$ begin
  execute format('create policy platform_admin on google_reviews for all to %I using (true) with check (true)', current_user);
end $$;

alter table cos_jobs drop constraint if exists cos_jobs_kind_check;
alter table cos_jobs add constraint cos_jobs_kind_check check (kind in (
  'morning_brief', 'competitor_watch', 'research', 'reviews', 'google_reviews',
  'seasonal_ideas', 'find_work', 'price_check', 'buying', 'hiring', 'funding',
  'quote_from_notes', 'rebooking', 'win_back', 'invoice_chasing', 'money_summary', 'social_posts'));
