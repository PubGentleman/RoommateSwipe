-- Cleanup 1224d: let a service-role Instagram connect keep instagram_verified = true.
-- Root cause: this BEFORE UPDATE trigger reset instagram_verified to false on ANY instagram_handle change,
-- including the service-role write from instagram-oauth ({ instagram_handle, instagram_verified: true, instagram_connected_at }).
-- Fix: when the request's JWT role is service_role (auth.role(), same convention as enforce_birthday_rules /
-- lock_restricted_flag) AND the new handle is not null AND the statement sets instagram_verified = true,
-- keep instagram_verified = true. Every other handle change (authenticated/anon clients, SQL editor,
-- clearing the handle to null, service-role writes that do not set verified true) still resets it to false.
-- instagram_connected_at is not touched by this trigger. SECURITY DEFINER, search_path, owner, ACL and the trigger are unchanged.
create or replace function public.reset_instagram_verified_on_handle_change()
returns trigger
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $function$
begin
  if new.instagram_handle is distinct from old.instagram_handle then
    if coalesce(auth.role(), '') = 'service_role'
       and new.instagram_handle is not null
       and new.instagram_verified is true then
      return new;  -- trusted server-side Instagram OAuth connect / reconnect
    end if;
    new.instagram_verified := false;
  end if;
  return new;
end;
$function$;
