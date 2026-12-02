-- Rollback for 22_slugs_and_host_names.sql.
grant insert (profile_slug), update (profile_slug) on public.users to authenticated;
drop trigger if exists listings_set_host_name on public.listings;
drop function if exists public.listings_set_host_name();

-- old slugs back (only rows whose old slug is not taken by someone else now)
update public.users u
   set profile_slug = b.old_slug
  from private.profile_slug_backup b
 where u.id = b.user_id and b.old_slug is not null
   and not exists (select 1 from public.users x where x.profile_slug = b.old_slug and x.id <> u.id);

-- old trigger function (full_name based, with counter)
create or replace function public.generate_profile_slug()
returns trigger
language plpgsql
as $function$
DECLARE base_slug TEXT; final_slug TEXT; counter INTEGER := 0;
BEGIN
  IF NEW.profile_slug IS NULL AND NEW.full_name IS NOT NULL THEN
    base_slug := lower(regexp_replace(NEW.full_name, '[^a-zA-Z0-9]', '-', 'g'));
    base_slug := regexp_replace(base_slug, '-+', '-', 'g');
    base_slug := trim(both '-' from base_slug);
    final_slug := base_slug;
    WHILE EXISTS (SELECT 1 FROM public.users WHERE profile_slug = final_slug AND id != NEW.id) LOOP
      counter := counter + 1; final_slug := base_slug || '-' || counter;
    END LOOP;
    NEW.profile_slug := final_slug;
  END IF;
  RETURN NEW;
END;
$function$;

drop function if exists public.make_profile_slug(text, uuid);
-- private.profile_slug_backup is kept on purpose (drop it by hand after you are sure): drop table private.profile_slug_backup;
