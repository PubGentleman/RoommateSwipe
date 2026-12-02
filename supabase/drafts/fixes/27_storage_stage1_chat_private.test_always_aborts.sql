-- 27_storage_stage1_chat_private.test_always_aborts.sql
-- ALWAYS-ABORTING TEST for draft 27 (storage stage 1). Runs inside ONE DO block: temporary fixtures (auth.users via the real sign-up trigger chain), applies the draft DDL(s) 27 then the 27 rollback, tests as
-- SET LOCAL ROLE anon/authenticated/service_role with simulated JWT claims, applies the ROLLBACK and re-checks, then RAISEs EXCEPTION so EVERYTHING is rolled back
-- (nothing applied, nothing persisted). Results come back in the error text ('RESULT' + one PASS/FAIL line per check). Needs drafts 16-18 applied (they are).
-- Baseline-count check plan (run AFTER, read-only): all 161 tables equal fixes/applied/step5-baseline.json (or the latest step8 snapshot), plus catalog checks listed in step9 plan.

do $outer$
declare
  ua uuid := gen_random_uuid(); ub uuid := gen_random_uuid(); uc uuid := gen_random_uuid(); ug uuid := gen_random_uuid(); us uuid := gen_random_uuid(); mid uuid; gid uuid;
  out text := '';
begin
  create or replace function pg_temp.t(label text, expected text, who uuid, role_ text, kind text, stmt text) returns text
  language plpgsql as $f$
  declare n bigint; res text; st text; msg text; tx text;
  begin
    begin
      perform set_config('request.jwt.claims', case when who is null then '' else json_build_object('sub', who, 'role', role_)::text end, true);
      execute 'set local role ' || role_;
      if kind = 'q' then execute stmt into tx; res := tx;
      else execute stmt; get diagnostics n = row_count; res := n::text; end if;
      execute 'reset role';
    exception when others then
      get stacked diagnostics st = returned_sqlstate, msg = message_text;
      execute 'reset role';
      res := 'ERR:' || st || ':' || case when msg ilike '%row-level security%' then 'rls' when msg ilike '%permission denied%' then 'perm' when msg ilike '%only for renter%' then 'renteronly' when msg ilike '%does not exist%' then 'missing' else left(msg,60) end;
    end;
    if expected = 'ERR' then
      return (case when res like 'ERR:%' then 'PASS ' else 'FAIL ' end) || label || ' -> ' || left(res,160);
    elsif expected like 'ERR:%' then
      return (case when res like 'ERR:%:' || substr(expected,5) then 'PASS ' else 'FAIL ' end) || label || ' -> ' || left(res,160) || ' (want ' || expected || ')';
    elsif expected like '~%' then
      return (case when res like substr(expected,2) then 'PASS ' else 'FAIL ' end) || label || ' -> ' || left(res,160) || ' (want like ' || substr(expected,2) || ')';
    else
      return (case when res = expected then 'PASS ' else 'FAIL ' end) || label || ' -> ' || left(res,160) || ' (want ' || expected || ')';
    end if;
  end $f$;
  insert into auth.users (id, email, raw_user_meta_data) values
    (ua,'zz27-a@example.invalid','{"full_name":"Ann Zza","first_name":"Ann","last_name":"Zza"}'),
    (ub,'zz27-b@example.invalid','{"full_name":"Bob Zzb","first_name":"Bob","last_name":"Zzb"}'),
    (uc,'zz27-c@example.invalid','{"full_name":"Cy Zzc","first_name":"Cy","last_name":"Zzc"}'),
    (ug,'zz27-g@example.invalid','{"full_name":"Gil Zzg","first_name":"Gil","last_name":"Zzg"}'),
    (us,'zz27-s@example.invalid','{"full_name":"Sue Zzs","first_name":"Sue","last_name":"Zzs"}');
  insert into public.admin_users (user_id) values (us);
  insert into public.matches (user_id_1, user_id_2) values (ua, ub) returning id into mid;
  insert into public.groups (name, created_by) values ('zz27 group', ua) returning id into gid;
  insert into public.group_members (group_id, user_id) values (gid, ua), (gid, ug);
  insert into storage.objects (bucket_id, name, owner, owner_id) values
    ('chat-attachments', ua::text || '/1-a.jpg', ua, ua::text),
    ('chat-media', 'voice-messages/' || mid::text || '/v.m4a', ua, ua::text),
    ('report-evidence', uc::text || '/e.jpg', uc, uc::text);
  out := out || pg_temp.t('B0 BASELINE: stranger can write into another user chat-attachments folder', '1', uc, 'authenticated', 'd', format($q$insert into storage.objects (bucket_id, name, owner) values ('chat-attachments', %L, auth.uid())$q$, ua::text || '/planted.jpg')) || E'\n';
  out := out || pg_temp.t('B1 BASELINE: anonymous can list chat attachments', '2', null, 'anon', 'q', $q$select count(*)::text from storage.objects where bucket_id = 'chat-attachments'$q$) || E'\n';
  out := out || pg_temp.t('B2 BASELINE: bucket is public', 'true', null, 'service_role', 'q', $q$select public::text from storage.buckets where id = 'chat-attachments'$q$) || E'\n';
  out := out || pg_temp.t('B3 BASELINE: anonymous can read report evidence', '1', null, 'anon', 'q', $q$select count(*)::text from storage.objects where bucket_id = 'report-evidence'$q$) || E'\n';
  out := out || pg_temp.t('B4 BASELINE: a stranger can read another match voice message', '1', uc, 'authenticated', 'q', $q$select count(*)::text from storage.objects where bucket_id = 'chat-media'$q$) || E'\n';

  -- ===== DDL =====

create or replace function private.chat_folder_uuid(p_name text)
returns uuid
language sql
immutable
set search_path to ''
as $function$
  select case when (storage.foldername(p_name))[1] ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
              then ((storage.foldername(p_name))[1])::uuid end;
$function$;

create or replace function private.shares_chat_with(p_other uuid)
returns boolean
language sql
stable
security definer
set search_path to ''
as $function$
  select p_other is not null and auth.uid() is not null and (
    p_other = auth.uid()
    or exists (select 1 from public.matches m
                where (m.user_id_1 = auth.uid() and m.user_id_2 = p_other)
                   or (m.user_id_2 = auth.uid() and m.user_id_1 = p_other))
    or exists (select 1 from public.group_members a join public.group_members b on b.group_id = a.group_id
                where a.user_id = auth.uid() and b.user_id = p_other)
  );
$function$;

create or replace function private.in_match_text(p_match text)
returns boolean
language sql
stable
security definer
set search_path to ''
as $function$
  select auth.uid() is not null
     and p_match ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
     and exists (select 1 from public.matches m
                  where m.id = p_match::uuid and (m.user_id_1 = auth.uid() or m.user_id_2 = auth.uid()));
$function$;
revoke all on function private.chat_folder_uuid(text), private.shares_chat_with(uuid), private.in_match_text(text) from public, anon;
grant execute on function private.chat_folder_uuid(text), private.shares_chat_with(uuid), private.in_match_text(text) to authenticated;

drop policy if exists "Authenticated users can upload chat attachments" on storage.objects;
drop policy if exists "Public read for chat attachments" on storage.objects;
create policy "chat_attachments_owner_insert" on storage.objects for insert to authenticated
  with check (bucket_id = 'chat-attachments' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "chat_attachments_chat_select" on storage.objects for select to authenticated
  using (bucket_id = 'chat-attachments' and private.shares_chat_with(private.chat_folder_uuid(name)));
update storage.buckets set public = false, file_size_limit = 10485760 where id = 'chat-attachments';

drop policy if exists "Users can upload chat media" on storage.objects;
drop policy if exists "Authenticated users can view chat media" on storage.objects;
create policy "chat_media_match_insert" on storage.objects for insert to authenticated
  with check (bucket_id = 'chat-media' and (storage.foldername(name))[1] = 'voice-messages' and private.in_match_text((storage.foldername(name))[2]));
create policy "chat_media_match_select" on storage.objects for select to authenticated
  using (bucket_id = 'chat-media' and (storage.foldername(name))[1] = 'voice-messages' and private.in_match_text((storage.foldername(name))[2]));

drop policy if exists "Admins can view report evidence" on storage.objects;
drop policy if exists "Users can upload report evidence" on storage.objects;
create policy "report_evidence_owner_insert" on storage.objects for insert to authenticated
  with check (bucket_id = 'report-evidence' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "report_evidence_staff_or_owner_select" on storage.objects for select to authenticated
  using (bucket_id = 'report-evidence' and (private.is_staff((select auth.uid())) or (storage.foldername(name))[1] = (select auth.uid())::text));

  out := out || pg_temp.t('A1 owner writes into own folder', '1', ua, 'authenticated', 'd', $q$insert into storage.objects (bucket_id, name, owner) values ('chat-attachments', auth.uid()::text || '/2-b.jpg', auth.uid())$q$) || E'\n';
  out := out || pg_temp.t('A2 owner writes a thumbnail inside own folder', '1', ua, 'authenticated', 'd', $q$insert into storage.objects (bucket_id, name, owner) values ('chat-attachments', auth.uid()::text || '/thumbnails/2-t.jpg', auth.uid())$q$) || E'\n';
  out := out || pg_temp.t('A3 stranger cannot write into another user folder', 'ERR:rls', uc, 'authenticated', 'd', format($q$insert into storage.objects (bucket_id, name, owner) values ('chat-attachments', %L || '/planted2.jpg', auth.uid())$q$, ua::text)) || E'\n';
  out := out || pg_temp.t('A4 the old thumbnails/<uid>/ layout is no longer accepted', 'ERR:rls', ua, 'authenticated', 'd', $q$insert into storage.objects (bucket_id, name, owner) values ('chat-attachments', 'thumbnails/' || auth.uid()::text || '/old.jpg', auth.uid())$q$) || E'\n';
  out := out || pg_temp.t('A5 anonymous sees no chat attachment', '0', null, 'anon', 'q', $q$select count(*)::text from storage.objects where bucket_id = 'chat-attachments'$q$) || E'\n';
  out := out || pg_temp.t('A6 stranger sees none of ua files', '0', uc, 'authenticated', 'q', $q$select count(*)::text from storage.objects where bucket_id = 'chat-attachments' and name like '%%'$q$) || E'\n';
  out := out || pg_temp.t('A7 the matched user sees ua files', 'true', ub, 'authenticated', 'q', $q$select (count(*) filter (where name like '%/1-a.jpg') = 1)::text from storage.objects where bucket_id = 'chat-attachments'$q$) || E'\n';
  out := out || pg_temp.t('A8 a group mate sees ua files', 'true', ug, 'authenticated', 'q', $q$select (count(*) filter (where name like '%/1-a.jpg') = 1)::text from storage.objects where bucket_id = 'chat-attachments'$q$) || E'\n';
  out := out || pg_temp.t('A9 the owner sees own files', 'true', ua, 'authenticated', 'q', $q$select (count(*) >= 3)::text from storage.objects where bucket_id = 'chat-attachments'$q$) || E'\n';
  out := out || pg_temp.t('A10 bucket is private with a 10 MB limit', 'false/10485760', null, 'service_role', 'q', $q$select public::text || '/' || file_size_limit::text from storage.buckets where id = 'chat-attachments'$q$) || E'\n';
  out := out || pg_temp.t('A11 match member reads the voice message', '1', ub, 'authenticated', 'q', $q$select count(*)::text from storage.objects where bucket_id = 'chat-media'$q$) || E'\n';
  out := out || pg_temp.t('A12 stranger no longer reads the voice message', '0', uc, 'authenticated', 'q', $q$select count(*)::text from storage.objects where bucket_id = 'chat-media'$q$) || E'\n';
  out := out || pg_temp.t('A13 match member uploads a voice message into the match folder', '1', ub, 'authenticated', 'd', format($q$insert into storage.objects (bucket_id, name, owner) values ('chat-media', 'voice-messages/' || %L || '/v2.m4a', auth.uid())$q$, mid::text)) || E'\n';
  out := out || pg_temp.t('A14 stranger cannot upload into that match folder', 'ERR:rls', uc, 'authenticated', 'd', format($q$insert into storage.objects (bucket_id, name, owner) values ('chat-media', 'voice-messages/' || %L || '/v3.m4a', auth.uid())$q$, mid::text)) || E'\n';
  out := out || pg_temp.t('A15 a non-uuid folder is refused cleanly (no cast error)', 'ERR:rls', ua, 'authenticated', 'd', $q$insert into storage.objects (bucket_id, name, owner) values ('chat-media', 'voice-messages/not-a-uuid/x.m4a', auth.uid())$q$) || E'\n';
  out := out || pg_temp.t('A16 a path outside voice-messages is refused', 'ERR:rls', ub, 'authenticated', 'd', format($q$insert into storage.objects (bucket_id, name, owner) values ('chat-media', 'other/' || %L || '/x.m4a', auth.uid())$q$, mid::text)) || E'\n';
  out := out || pg_temp.t('A17 anonymous no longer reads evidence', '0', null, 'anon', 'q', $q$select count(*)::text from storage.objects where bucket_id = 'report-evidence'$q$) || E'\n';
  out := out || pg_temp.t('A18 another user no longer reads evidence', '0', ub, 'authenticated', 'q', $q$select count(*)::text from storage.objects where bucket_id = 'report-evidence'$q$) || E'\n';
  out := out || pg_temp.t('A19 the uploader reads own evidence', '1', uc, 'authenticated', 'q', $q$select count(*)::text from storage.objects where bucket_id = 'report-evidence'$q$) || E'\n';
  out := out || pg_temp.t('A20 staff read evidence', '1', us, 'authenticated', 'q', $q$select count(*)::text from storage.objects where bucket_id = 'report-evidence'$q$) || E'\n';
  out := out || pg_temp.t('A21 evidence upload only into own folder (own)', '1', ub, 'authenticated', 'd', $q$insert into storage.objects (bucket_id, name, owner) values ('report-evidence', auth.uid()::text || '/e2.jpg', auth.uid())$q$) || E'\n';
  out := out || pg_temp.t('A22 evidence upload into another folder refused', 'ERR:rls', ub, 'authenticated', 'd', format($q$insert into storage.objects (bucket_id, name, owner) values ('report-evidence', %L || '/e3.jpg', auth.uid())$q$, uc::text)) || E'\n';
  out := out || pg_temp.t('A23 helpers are not callable by anonymous', 'ERR:perm', null, 'anon', 'q', $q$select private.shares_chat_with(gen_random_uuid())::text$q$) || E'\n';
  out := out || pg_temp.t('A24 listing-photos and profile-photos policies untouched', '5', null, 'service_role', 'q', $q$select count(*)::text from pg_policies where schemaname='storage' and tablename='objects' and (policyname like 'profile_photos_owner_%' or policyname = 'Anyone can read listing photos')$q$) || E'\n';
  -- ===== ROLLBACK =====
drop policy if exists "report_evidence_staff_or_owner_select" on storage.objects;
drop policy if exists "report_evidence_owner_insert" on storage.objects;
create policy "Admins can view report evidence" on storage.objects for select to public using (bucket_id = 'report-evidence');
create policy "Users can upload report evidence" on storage.objects for insert to public
  with check (bucket_id = 'report-evidence' and (storage.foldername(name))[1] = (auth.uid())::text);

drop policy if exists "chat_media_match_select" on storage.objects;
drop policy if exists "chat_media_match_insert" on storage.objects;
create policy "Authenticated users can view chat media" on storage.objects for select to public
  using (bucket_id = 'chat-media' and auth.role() = 'authenticated');
create policy "Users can upload chat media" on storage.objects for insert to public
  with check (bucket_id = 'chat-media' and auth.role() = 'authenticated');

update storage.buckets set public = true, file_size_limit = null where id = 'chat-attachments';
drop policy if exists "chat_attachments_chat_select" on storage.objects;
drop policy if exists "chat_attachments_owner_insert" on storage.objects;
create policy "Public read for chat attachments" on storage.objects for select to public using (bucket_id = 'chat-attachments');
create policy "Authenticated users can upload chat attachments" on storage.objects for insert to authenticated
  with check (bucket_id = 'chat-attachments');

drop function if exists private.in_match_text(text);
drop function if exists private.shares_chat_with(uuid);
drop function if exists private.chat_folder_uuid(text);

  out := out || pg_temp.t('R1 after rollback a stranger can write anywhere in chat-attachments again', '1', uc, 'authenticated', 'd', format($q$insert into storage.objects (bucket_id, name, owner) values ('chat-attachments', %L || '/planted3.jpg', auth.uid())$q$, ua::text)) || E'\n';
  out := out || pg_temp.t('R2 after rollback the bucket is public again', 'true', null, 'service_role', 'q', $q$select public::text from storage.buckets where id = 'chat-attachments'$q$) || E'\n';
  out := out || pg_temp.t('R3 after rollback anonymous reads evidence again', '2', null, 'anon', 'q', $q$select count(*)::text from storage.objects where bucket_id = 'report-evidence'$q$) || E'\n';
  out := out || pg_temp.t('R4 after rollback no helper functions remain', '0', null, 'service_role', 'q', $q$select count(*)::text from pg_proc where pronamespace = 'private'::regnamespace and proname in ('chat_folder_uuid','shares_chat_with','in_match_text')$q$) || E'\n';

  raise exception 'RESULT%', E'\n' || out;
end
$outer$;
