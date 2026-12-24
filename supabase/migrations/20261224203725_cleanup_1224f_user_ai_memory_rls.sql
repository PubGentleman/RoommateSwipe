-- Cleanup 1224f: let signed-in users save their own AI memory.
-- public.user_ai_memory had RLS enabled with only a SELECT-own policy, so every client write
-- (RhomeAISheet, onboarding screens, discoverService refinement answers) was refused by RLS.
-- Add own-row INSERT and UPDATE policies for authenticated. No DELETE policy: rows are removed by the
-- auth.users ON DELETE CASCADE. anon has no caller for this table, so its privileges are revoked.
-- authenticated keeps only SELECT, INSERT, UPDATE. service_role and postgres grants are unchanged.
drop policy if exists "Users insert own memory" on public.user_ai_memory;
create policy "Users insert own memory"
  on public.user_ai_memory for insert
  to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "Users update own memory" on public.user_ai_memory;
create policy "Users update own memory"
  on public.user_ai_memory for update
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

revoke all on public.user_ai_memory from anon;
revoke delete, truncate, trigger, references on public.user_ai_memory from authenticated;
