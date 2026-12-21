-- Lets the team clear "a message couldn't be read" alerts once they've looked at them. The failed runs are kept.
alter table runs add column if not exists dismissed_at timestamptz;
