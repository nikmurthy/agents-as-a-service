-- More jobs for "Your team": research jobs for each helper, office jobs, customer messages and money.
alter table cos_jobs drop constraint if exists cos_jobs_kind_check;
alter table cos_jobs add constraint cos_jobs_kind_check check (kind in (
  'morning_brief', 'competitor_watch', 'research', 'reviews',
  'seasonal_ideas', 'find_work', 'price_check', 'buying', 'hiring', 'funding',
  'quote_from_notes', 'rebooking', 'win_back', 'invoice_chasing', 'money_summary', 'social_posts'));
alter table cos_jobs drop constraint if exists cos_jobs_schedule_check;
alter table cos_jobs add constraint cos_jobs_schedule_check check (schedule in ('daily', 'weekly', 'monthly', 'once'));
