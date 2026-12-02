-- 28_storage_stage2_profile_photos_private.test_always_aborts.sql
-- ALWAYS-ABORTING TEST for draft 28 (storage stage 2). Runs inside ONE DO block: temporary fixtures (auth.users via the real sign-up trigger chain), applies the draft DDL(s) 27, 28 then the 28 rollback, tests as
-- SET LOCAL ROLE anon/authenticated/service_role with simulated JWT claims, applies the ROLLBACK and re-checks, then RAISEs EXCEPTION so EVERYTHING is rolled back
-- (nothing applied, nothing persisted). Results come back in the error text ('RESULT' + one PASS/FAIL line per check). Needs drafts 16-18 applied (they are).
-- Baseline-count check plan (run AFTER, read-only): all 161 tables equal fixes/applied/step5-baseline.json (or the latest step8 snapshot), plus catalog checks listed in step9 plan.

do $outer$
declare
  ua uuid := gen_random_uuid(); ub uuid := gen_random_uuid(); ur uuid := gen_random_uuid();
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
    (ua,'zz28-a@example.invalid','{"full_name":"Ann Zza","first_name":"Ann","last_name":"Zza"}'),
    (ub,'zz28-b@example.invalid','{"full_name":"Bob Zzb","first_name":"Bob","last_name":"Zzb"}'),
    (ur,'zz28-r@example.invalid','{"full_name":"Rae Zzr","first_name":"Rae","last_name":"Zzr"}');
  insert into storage.objects (bucket_id, name, owner, owner_id) values
    ('profile-photos', ua::text || '/a.jpg', ua, ua::text), ('profile-photos', ur::text || '/r.jpg', ur, ur::text), ('listing-photos', ua::text || '/l.jpg', ua, ua::text);
  update public.users set account_restricted = true where id = ur;
  out := out || pg_temp.t('B0 BASELINE: anonymous cannot list via the API (the open door is the public URL, bucket public=true)', '0', null, 'anon', 'q', $q$select count(*)::text from storage.objects where bucket_id = 'profile-photos'$q$) || E'\n';
  out := out || pg_temp.t('B1 BASELINE: bucket is public', 'true', null, 'service_role', 'q', $q$select public::text from storage.buckets where id = 'profile-photos'$q$) || E'\n';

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


  -- ===== DDL =====

drop policy if exists "profile_photos_signed_in_select" on storage.objects;
create policy "profile_photos_signed_in_select" on storage.objects for select to authenticated
  using (bucket_id = 'profile-photos'
         and (private.chat_folder_uuid(name) = (select auth.uid())
              or not private.is_restricted(private.chat_folder_uuid(name))));
update storage.buckets set public = false where id = 'profile-photos';

  out := out || pg_temp.t('A1 anonymous no longer sees profile photos', '0', null, 'anon', 'q', $q$select count(*)::text from storage.objects where bucket_id = 'profile-photos'$q$) || E'\n';
  out := out || pg_temp.t('A2 another signed-in user sees the normal photo but not the restricted account photo', '1', ub, 'authenticated', 'q', $q$select count(*)::text from storage.objects where bucket_id = 'profile-photos'$q$) || E'\n';
  out := out || pg_temp.t('A3 which one: the normal user photo', 'true', ub, 'authenticated', 'q', $q$select (count(*) filter (where name like '%/a.jpg') = 1)::text from storage.objects where bucket_id = 'profile-photos'$q$) || E'\n';
  out := out || pg_temp.t('A4 the restricted owner still sees own photo', 'true', ur, 'authenticated', 'q', $q$select (count(*) filter (where name like '%/r.jpg') = 1)::text from storage.objects where bucket_id = 'profile-photos'$q$) || E'\n';
  out := out || pg_temp.t('A5 owner policies intact: owner cannot write into another folder', 'ERR:rls', ub, 'authenticated', 'd', format($q$insert into storage.objects (bucket_id, name, owner) values ('profile-photos', %L || '/x.jpg', auth.uid())$q$, ua::text)) || E'\n';
  out := out || pg_temp.t('A6 owner writes into own folder', '1', ub, 'authenticated', 'd', $q$insert into storage.objects (bucket_id, name, owner) values ('profile-photos', auth.uid()::text || '/b.jpg', auth.uid())$q$) || E'\n';
  out := out || pg_temp.t('A7 bucket is private', 'false', null, 'service_role', 'q', $q$select public::text from storage.buckets where id = 'profile-photos'$q$) || E'\n';
  out := out || pg_temp.t('A8 listing photos stay public to anonymous', 'true', null, 'anon', 'q', $q$select (count(*) filter (where bucket_id = 'listing-photos') >= 1)::text from storage.objects where bucket_id = 'listing-photos'$q$) || E'\n';
  -- ===== ROLLBACK 28 =====
update storage.buckets set public = true where id = 'profile-photos';
drop policy if exists "profile_photos_signed_in_select" on storage.objects;

  out := out || pg_temp.t('R1 after rollback anonymous still cannot list via the API', '0', null, 'anon', 'q', $q$select count(*)::text from storage.objects where bucket_id = 'profile-photos'$q$) || E'\n';
  out := out || pg_temp.t('R2 after rollback the bucket is public', 'true', null, 'service_role', 'q', $q$select public::text from storage.buckets where id = 'profile-photos'$q$) || E'\n';
  out := out || pg_temp.t('R3 the extra policy is gone', '0', null, 'service_role', 'q', $q$select count(*)::text from pg_policies where schemaname='storage' and policyname = 'profile_photos_signed_in_select'$q$) || E'\n';

  raise exception 'RESULT%', E'\n' || out;
end
$outer$;
