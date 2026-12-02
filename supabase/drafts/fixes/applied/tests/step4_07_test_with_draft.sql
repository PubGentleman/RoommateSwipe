
do $outer$
declare
  r text; x text;
  uid uuid;
  bd_u17 text := ((current_date - interval '17 years')::date)::text;
  bd_18_today text := ((current_date - interval '18 years')::date)::text;
  bd_18_tomorrow text := ((current_date - interval '18 years' + interval '1 day')::date)::text;
  bd_18_yesterday text := ((current_date - interval '18 years' - interval '1 day')::date)::text;
  n_au int; n_u int; n_p int; n_s int; n_q0 int; n_q1 int;
  blocked text;
begin
  select count(*) into n_au from auth.users; select count(*) into n_u from public.users;
  select count(*) into n_p from public.profiles; select count(*) into n_s from public.subscriptions;
  select count(*) into n_q0 from net.http_request_queue;
  create temp table res(line text);
  create function pg_temp.rec(lbl text, want text, got text) returns void language plpgsql as $f$
  begin insert into res values (case when got like want then 'PASS ' else 'FAIL ' end || lbl || ' -> ' || got || ' (want ' || want || ')'); end $f$;
  -- sign-up as the given role; returns OK or ERR:sqlstate:msg
  create function pg_temp.su(p_id uuid, p_email text, p_meta jsonb, p_role text) returns text language plpgsql as $f$
  begin
    execute format('set local role %I', p_role);
    begin
      insert into auth.users (id, email, raw_user_meta_data) values (p_id, p_email, p_meta);
    exception when others then
      reset role; return 'ERR:' || sqlstate || ':' || left(sqlerrm, 70);
    end;
    reset role; return 'OK';
  end $f$;

  insert into res select 'info exec handle_auth_user_created: anon=' || has_function_privilege('anon','public.handle_auth_user_created()','EXECUTE')
     || ' authenticated=' || has_function_privilege('authenticated','public.handle_auth_user_created()','EXECUTE')
     || ' auth_admin=' || has_function_privilege('supabase_auth_admin','public.handle_auth_user_created()','EXECUTE')
     || ' service_role=' || has_function_privilege('service_role','public.handle_auth_user_created()','EXECUTE');
  insert into res select 'info exec handle_new_user: authenticated=' || has_function_privilege('authenticated','public.handle_new_user()','EXECUTE') || ' auth_admin=' || has_function_privilege('supabase_auth_admin','public.handle_new_user()','EXECUTE');
  insert into res select 'info auth_admin insert on public.users=' || has_table_privilege('supabase_auth_admin','public.users','INSERT') || ' (trigger runs as definer postgres)';

  -- 07_signup_name_birthday.sql  (DRAFT - not applied)
-- Feature: web sign-up now collects full name + date of birth (18+). Without this the values are only stored in auth metadata.
-- Changes handle_auth_user_created() (the AFTER INSERT trigger on auth.users):
--   * copies first_name / last_name / birthday into public.users when present in the sign-up metadata
--   * if a birthday is given and is under 18 -> raises, so the sign-up fails (server-side backstop for the form check)
--   * if NO birthday is given (Google/Apple sign-in, older app builds) -> behaves exactly like before
-- Everything else in the function is unchanged (same columns, same defaults, SECURITY DEFINER, search_path '').
-- Additive/idempotent: CREATE OR REPLACE. Rollback restores the previous body.
-- Risk: LOW-MEDIUM. This function runs on every sign-up; a bug here blocks sign-ups. Test with a throwaway email right after applying.

create or replace function public.handle_auth_user_created()
returns trigger
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_birthday date;
  v_first text;
  v_last text;
begin
  -- optional metadata from the web sign-up form; bad values are ignored (never block sign-up on a typo in optional data)
  begin
    v_birthday := nullif(new.raw_user_meta_data->>'birthday', '')::date;
  exception when others then
    v_birthday := null;
  end;
  if v_birthday is not null and v_birthday > (current_date - interval '18 years')::date then
    raise exception 'You must be at least 18 years old to create an account' using errcode = 'P0001';
  end if;
  v_first := nullif(left(trim(coalesce(new.raw_user_meta_data->>'first_name', '')), 80), '');
  v_last  := nullif(left(trim(coalesce(new.raw_user_meta_data->>'last_name', '')), 80), '');

  insert into public.users (id, email, full_name, first_name, last_name, birthday, role, onboarding_step, city, state, neighborhood)
  values (
    new.id,
    new.email,
    coalesce(new.raw_user_meta_data->>'full_name', ''),
    v_first,
    v_last,
    v_birthday,
    case when new.raw_user_meta_data->>'role' in ('renter', 'host')
         then new.raw_user_meta_data->>'role' else 'renter' end,
    'profile',
    coalesce(new.raw_user_meta_data->>'city', 'New York'),
    coalesce(new.raw_user_meta_data->>'state', 'NY'),
    coalesce(new.raw_user_meta_data->>'neighborhood', 'Williamsburg')
  );
  return new;
end;
$function$;


  -- S1 plain sign-up as postgres, no metadata (older app builds / Google / Apple)
  uid := gen_random_uuid();
  perform pg_temp.rec('S1a signup without metadata as postgres (auth admin cannot be impersonated here; trigger-function EXECUTE is not checked at fire time)', 'OK', pg_temp.su(uid, 'zz-s1@example.invalid', '{}'::jsonb, 'postgres'));
  perform pg_temp.rec('S1b users row defaults unchanged', 'renter|profile|New York|NY|Williamsburg|<null>|<null>|<null>', (select concat_ws('|', role, onboarding_step, city, state, neighborhood, coalesce(first_name,'<null>'), coalesce(last_name,'<null>'), coalesce(birthday::text,'<null>')) from public.users where id=uid));
  perform pg_temp.rec('S1c subscription + usage_tracking created by handle_new_user', '1|1', (select (select count(*) from public.subscriptions where user_id=uid)::text || '|' || (select count(*) from public.usage_tracking where user_id=uid)::text));
  perform pg_temp.rec('S1d referral code generated', 'RHOME-%', (select referral_code from public.users where id=uid));

  -- S2 full web sign-up metadata, as postgres
  uid := gen_random_uuid();
  perform pg_temp.rec('S2a signup with name+birthday+role host', 'OK', pg_temp.su(uid, 'zz-s2@example.invalid', jsonb_build_object('full_name','Ada Lovelace','first_name','  Ada ','last_name','Lovelace','birthday','1990-05-17','role','host','city','Brooklyn'), 'postgres'));
  perform pg_temp.rec('S2b first/last/birthday saved (trimmed)', 'Ada|Lovelace|1990-05-17|host|Brooklyn|Ada Lovelace', (select concat_ws('|', first_name, last_name, birthday::text, role, city, full_name) from public.users where id=uid));
  perform pg_temp.rec('S2c slug generated from full_name', 'ada-lovelace%', (select profile_slug from public.users where id=uid));

  -- S3 age boundary
  uid := gen_random_uuid();
  perform pg_temp.rec('S3a under 18 (17y) rejected', 'ERR:P0001:%at least 18%', pg_temp.su(uid, 'zz-s3a@example.invalid', jsonb_build_object('birthday', bd_u17), 'postgres'));
  perform pg_temp.rec('S3b rejected sign-up leaves no users/auth row', '0|0', (select (select count(*) from auth.users where id=uid)::text||'|'||(select count(*) from public.users where id=uid)::text));
  uid := gen_random_uuid();
  perform pg_temp.rec('S3c turns 18 tomorrow rejected', 'ERR:P0001:%', pg_temp.su(uid, 'zz-s3c@example.invalid', jsonb_build_object('birthday', bd_18_tomorrow), 'postgres'));
  uid := gen_random_uuid();
  perform pg_temp.rec('S3d turned 18 today allowed', 'OK', pg_temp.su(uid, 'zz-s3d@example.invalid', jsonb_build_object('birthday', bd_18_today), 'postgres'));
  uid := gen_random_uuid();
  perform pg_temp.rec('S3e 18 yesterday allowed', 'OK', pg_temp.su(uid, 'zz-s3e@example.invalid', jsonb_build_object('birthday', bd_18_yesterday), 'postgres'));

  -- S4 bad / empty optional data must not block sign-up
  uid := gen_random_uuid();
  x := pg_temp.su(uid, 'zz-s4a@example.invalid', '{"birthday":"not a date","first_name":"Zed"}'::jsonb, 'postgres');
  perform pg_temp.rec('S4a garbage birthday ignored, sign-up OK', 'OK|<null>', x || '|' || (select coalesce(birthday::text,'<null>') from public.users where id=uid));
  uid := gen_random_uuid();
  x := pg_temp.su(uid, 'zz-s4b@example.invalid', '{"birthday":"","first_name":"   ","last_name":""}'::jsonb, 'postgres');
  perform pg_temp.rec('S4b empty birthday / blank names -> null', 'OK|<null>|<null>', x || '|' || (select coalesce(first_name,'<null>') from public.users where id=uid) || '|' || (select coalesce(last_name,'<null>') from public.users where id=uid));
  uid := gen_random_uuid();
  x := pg_temp.su(uid, 'zz-s4c@example.invalid', jsonb_build_object('first_name', repeat('x',200)), 'postgres');
  perform pg_temp.rec('S4c 200-char first name truncated to 80', 'OK|80', x || '|' || (select length(first_name)::text from public.users where id=uid));
  uid := gen_random_uuid();
  x := pg_temp.su(uid, 'zz-s4d@example.invalid', '{"role":"admin"}'::jsonb, 'postgres');
  perform pg_temp.rec('S4d invalid role falls back to renter', 'OK|renter', x || '|' || (select role from public.users where id=uid));
  uid := gen_random_uuid();
  x := pg_temp.su(uid, 'zz-s4e@example.invalid', '{"full_name":"Gina Test","avatar_url":"https://x.invalid/a.png","email_verified":true,"iss":"https://accounts.google.com","provider_id":"123"}'::jsonb, 'postgres');
  perform pg_temp.rec('S4e Google-like metadata (no birthday) OK', 'OK|Gina Test', x || '|' || (select full_name from public.users where id=uid));
  uid := gen_random_uuid();
  perform pg_temp.rec('S4f same sign-up as role postgres (service/admin API path) OK', 'OK', pg_temp.su(uid, 'zz-s4f@example.invalid', '{"birthday":"1985-01-01"}'::jsonb, 'postgres'));

  -- S5 the other BEFORE trigger on auth.users still enforces business e-mail rule
  select domain into blocked from public.blocked_email_domains limit 1;
  if blocked is not null then
    uid := gen_random_uuid();
    perform pg_temp.rec('S5 agent with blocked free-mail domain still rejected', 'ERR:%business email%', pg_temp.su(uid, 'zz-s5@' || blocked, '{"role":"host","host_type":"agent"}'::jsonb, 'postgres'));
  end if;

  -- S6 clients cannot call or reach the function directly
  perform pg_temp.rec('S6 authenticated has no EXECUTE on handle_auth_user_created (unchanged by CREATE OR REPLACE)', 'false', has_function_privilege('authenticated','public.handle_auth_user_created()','EXECUTE')::text);
  perform pg_temp.rec('S6b anon has no EXECUTE', 'false', has_function_privilege('anon','public.handle_auth_user_created()','EXECUTE')::text);
  perform pg_temp.rec('S6c search_path still pinned to empty', '%search_path=""%', (select array_to_string(proconfig,',') from pg_proc where proname='handle_auth_user_created'));

  select count(*) into n_q1 from net.http_request_queue;
  perform pg_temp.rec('N1 no pg_net request queued', n_q0::text, n_q1::text);

  select string_agg(line, E'\n') into r from res;
  raise exception 'RESULT%', E'\n' || r;
end
$outer$;
