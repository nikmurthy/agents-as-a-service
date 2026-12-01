-- Sign-ups now go through the platform's own server (POST /waitlist), like everything else, instead of Supabase's
-- web API. So Supabase's public key goes back to being able to do nothing at all, on any table.
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    revoke insert (email, utm_source, utm_medium, utm_campaign) on waitlist from anon;
  end if;
end $$;
drop policy if exists waitlist_join on waitlist;
