-- Companion to restrict_pii_columns_users_profiles: users.free_message_unlock_* are private columns, so the
-- client can no longer run `UPDATE users ... WHERE free_message_unlock_used = false`. Same atomic
-- compare-and-set, server side, only ever touching auth.uid()'s own row.
-- Rollback: drop function if exists public.claim_free_message_unlock(text);
create or replace function public.claim_free_message_unlock(p_conversation_id text)
returns boolean
language plpgsql security definer set search_path = ''
as $$
declare n integer;
begin
  if (select auth.uid()) is null or p_conversation_id is null then return false; end if;
  update public.users
     set free_message_unlock_used = true,
         free_message_unlock_conversation_id = p_conversation_id,
         free_message_unlock_used_at = now()
   where id = (select auth.uid())
     and coalesce(free_message_unlock_used, false) = false;
  get diagnostics n = row_count;
  return n > 0;
end;
$$;
revoke all on function public.claim_free_message_unlock(text) from public, anon;
grant execute on function public.claim_free_message_unlock(text) to authenticated;
