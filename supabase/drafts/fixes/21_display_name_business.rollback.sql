-- Rollback for 21_display_name_business.sql: restore the draft-16 trigger function and trigger, drop the overload, recompute company hosts the old way.
create or replace function public.users_sync_display_name()
returns trigger
language plpgsql
security definer
set search_path to ''
as $function$
begin
  new.display_name := public.compute_display_name(new.first_name, new.last_name, new.full_name);
  return new;
end;
$function$;

drop trigger if exists users_sync_display_name on public.users;
create trigger users_sync_display_name
  before insert or update of first_name, last_name, full_name on public.users
  for each row execute function public.users_sync_display_name();

update public.users
   set display_name = public.compute_display_name(first_name, last_name, full_name)
 where host_type = 'company'
   and display_name is distinct from public.compute_display_name(first_name, last_name, full_name);

drop function if exists public.compute_display_name(text, text, text, text, text);
