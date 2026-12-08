-- 111_basic_renter_undo_3_per_day.test_always_aborts.sql
-- ALWAYS-ABORTING TEST for draft 111. BEGIN; applies draft 111; ONE DO block with @example.invalid fixtures and checks;
-- ends with RAISE EXCEPTION 'RESULT_111 ...' so everything (draft DDL included) rolls back.
BEGIN;

-- Draft 111 (Dec 7 2026, Errol 9:29 PM ET): free renter undo limit for Basic 1 -> 3 per ET day.
-- Plus stays 5, Elite stays unlimited, enforcement (enforce_free_undo_limit) stays on.
-- The limit-reached message now states the limit ("your 3 free undos" / "your 1 free undo"), read from the config.
-- Rollback: 111_basic_renter_undo_3_per_day.rollback.sql

-- 1) config: default and live value
ALTER TABLE private.renter_addon_config ALTER COLUMN basic_daily_undos SET DEFAULT 3;
UPDATE private.renter_addon_config SET basic_daily_undos = 3, updated_at = now() WHERE id;

-- 2) undo_last_swipe: same as draft 110 except the limit-reached message
CREATE OR REPLACE FUNCTION public.undo_last_swipe()
 RETURNS interest_cards
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_card public.interest_cards;
  c private.renter_addon_config%ROWTYPE;
  v_plan text; v_limit integer; v_used integer; v_day date := (now() AT TIME ZONE 'America/New_York')::date;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Please sign in.' USING errcode = '42501'; END IF;
  IF private.is_restricted(v_uid) THEN RAISE EXCEPTION 'This account is paused.' USING errcode = '42501'; END IF;

  SELECT * INTO v_card FROM public.interest_cards ic
   WHERE ic.sender_id = v_uid
   ORDER BY ic.created_at DESC NULLS LAST
   LIMIT 1
   FOR UPDATE;

  IF v_card.id IS NULL THEN RAISE EXCEPTION 'Nothing to undo.' USING errcode = 'P0002'; END IF;
  IF v_card.action = 'super_interest' THEN
    RAISE EXCEPTION 'A Super Interest cannot be undone.' USING errcode = 'P0001';
  END IF;
  IF v_card.created_at < now() - interval '30 minutes' THEN
    RAISE EXCEPTION 'You can only undo your last swipe within 30 minutes.' USING errcode = 'P0001';
  END IF;
  IF v_card.action = 'like' AND EXISTS (
       SELECT 1 FROM public.matches m
        WHERE m.status = 'matched'
          AND ((m.user_id_1 = v_uid AND m.user_id_2 = v_card.recipient_id)
            OR (m.user_id_2 = v_uid AND m.user_id_1 = v_card.recipient_id))) THEN
    RAISE EXCEPTION 'You already matched with this person, so this like cannot be undone.' USING errcode = 'P0001';
  END IF;

  SELECT * INTO c FROM private.renter_addon_config WHERE id;
  IF c.enforce_free_undo_limit AND public.current_app_role() = 'renter' THEN
    v_plan := private.super_interest_plan(v_uid);
    IF v_plan <> 'elite' AND NOT (c.pass_unlimited_undo AND EXISTS (
         SELECT 1 FROM public.renter_day_passes p WHERE p.user_id = v_uid AND p.expires_at > now())) THEN
      v_limit := CASE WHEN v_plan = 'plus' THEN c.plus_daily_undos ELSE c.basic_daily_undos END;
      INSERT INTO public.renter_undo_usage (user_id, day, count) VALUES (v_uid, v_day, 0) ON CONFLICT DO NOTHING;
      SELECT x.count INTO v_used FROM public.renter_undo_usage x WHERE x.user_id = v_uid AND x.day = v_day FOR UPDATE;
      IF v_used >= v_limit THEN
        RAISE EXCEPTION 'You have used % free % for today. A 24-Hour Pass gives unlimited undos.',
          CASE WHEN v_limit = 1 THEN 'your' ELSE 'all ' || v_limit END,
          CASE WHEN v_limit = 1 THEN 'undo' ELSE 'undos' END
          USING errcode = 'P0001';
      END IF;
      UPDATE public.renter_undo_usage x SET count = x.count + 1 WHERE x.user_id = v_uid AND x.day = v_day;
    END IF;
  END IF;

  DELETE FROM public.interest_cards WHERE id = v_card.id;
  RETURN v_card;
END $function$;

do $outer$
declare
  ua uuid := gen_random_uuid(); ub uuid := gen_random_uuid(); uc uuid := gen_random_uuid(); ud uuid := gen_random_uuid();
  ue uuid := gen_random_uuid(); up uuid := gen_random_uuid(); ux uuid := gen_random_uuid();
  out text := '';
begin
  create or replace function pg_temp.t(label text, expected text, who uuid, role_ text, stmt text) returns text
  language plpgsql as $f$
  declare res text; st text; msg text;
  begin
    begin
      perform set_config('request.jwt.claims', case when who is null then '' else json_build_object('sub', who, 'role', role_)::text end, true);
      execute 'set local role ' || role_;
      execute stmt into res;
      execute 'reset role';
      res := coalesce(res, 'NULL');
    exception when others then
      get stacked diagnostics st = returned_sqlstate, msg = message_text;
      execute 'reset role';
      res := 'ERR:' || st || ':' || left(msg, 90);
    end;
    if expected like 'ERR:%' then
      return (case when res like expected || '%' then 'PASS ' else 'FAIL ' end) || label || ' -> ' || left(res, 160) || ' (want ' || expected || ')';
    end if;
    return (case when res = expected then 'PASS ' else 'FAIL ' end) || label || ' -> ' || left(res, 160) || ' (want ' || expected || ')';
  end $f$;

  insert into auth.users (id, email, raw_user_meta_data) values
    (ua, 'zz111-a@example.invalid', '{"first_name":"Ann","last_name":"Zza","role":"renter"}'),
    (ub, 'zz111-b@example.invalid', '{"first_name":"Bob","last_name":"Zzb","role":"renter"}'),
    (uc, 'zz111-c@example.invalid', '{"first_name":"Cat","last_name":"Zzc","role":"renter"}'),
    (ud, 'zz111-d@example.invalid', '{"first_name":"Dan","last_name":"Zzd","role":"renter"}'),
    (ue, 'zz111-e@example.invalid', '{"first_name":"Eve","last_name":"Zze","role":"renter"}'),
    (up, 'zz111-p@example.invalid', '{"first_name":"Pia","last_name":"Zzp","role":"renter"}'),
    (ux, 'zz111-x@example.invalid', '{"first_name":"Eli","last_name":"Zzx","role":"renter"}');
  update public.users set role = 'renter' where id in (ua, ub, uc, ud, ue, up, ux);
  insert into public.subscriptions (user_id, plan, status) values (up, 'plus', 'active'), (ux, 'elite', 'active')
    on conflict (user_id) do update set plan = excluded.plan, status = excluded.status;
  perform set_config('request.jwt.claims', '', true);

  out := out || 'C1 config basic/plus/enforce -> ' || (select basic_daily_undos || '/' || plus_daily_undos || '/' || enforce_free_undo_limit from private.renter_addon_config where id)
    || ' (want 3/5/true)' || E'\n';
  out := out || 'C2 column default -> ' || coalesce((select regexp_replace(column_default, '[^0-9]', '', 'g') from information_schema.columns where table_schema='private' and table_name='renter_addon_config' and column_name='basic_daily_undos'), 'NULL')
    || ' (want 3)' || E'\n';
  out := out || pg_temp.t('B0 basic renter sees undo limit 3', '3', ua, 'authenticated', $q$select undo_limit::text from public.get_my_renter_addons()$q$) || E'\n';

  -- Basic: undos 1..3 allowed, 4th blocked
  insert into public.interest_cards (sender_id, recipient_id, action) values (ua, ub, 'pass');
  out := out || pg_temp.t('B1 basic undo #1', 'pass', ua, 'authenticated', $q$select (public.undo_last_swipe()).action$q$) || E'\n';
  insert into public.interest_cards (sender_id, recipient_id, action) values (ua, uc, 'pass');
  out := out || pg_temp.t('B2 basic undo #2', 'pass', ua, 'authenticated', $q$select (public.undo_last_swipe()).action$q$) || E'\n';
  insert into public.interest_cards (sender_id, recipient_id, action) values (ua, ud, 'pass');
  out := out || pg_temp.t('B3 basic undo #3', 'pass', ua, 'authenticated', $q$select (public.undo_last_swipe()).action$q$) || E'\n';
  insert into public.interest_cards (sender_id, recipient_id, action) values (ua, ue, 'pass');
  out := out || pg_temp.t('B4 basic undo #4 blocked with 3-undos message', 'ERR:P0001:You have used all 3 free undos for today. A 24-Hour Pass gives unlimited undos.', ua, 'authenticated', $q$select (public.undo_last_swipe()).action$q$) || E'\n';
  out := out || pg_temp.t('B5 usage 3/3', '3/3', ua, 'authenticated', $q$select undos_used_today || '/' || undo_limit from public.get_my_renter_addons()$q$) || E'\n';

  -- Basic with an active 24-Hour Pass: unlimited
  perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
  execute 'set local role service_role';
  perform public.grant_renter_day_pass(ua, 'day_pass_24h', 299, 'cs_test_111_pass');
  execute 'reset role';
  out := out || pg_temp.t('P1 basic + pass: undo allowed past 3', 'pass', ua, 'authenticated', $q$select (public.undo_last_swipe()).action$q$) || E'\n';
  insert into public.interest_cards (sender_id, recipient_id, action) values (ua, ub, 'pass');
  out := out || pg_temp.t('P2 and again', 'pass', ua, 'authenticated', $q$select (public.undo_last_swipe()).action$q$) || E'\n';
  update public.renter_day_passes set expires_at = now() - interval '1 minute' where user_id = ua;
  insert into public.interest_cards (sender_id, recipient_id, action) values (ua, ub, 'pass');
  out := out || pg_temp.t('P3 pass expired: 4th free undo blocked', 'ERR:P0001:You have used all 3 free undos for today.', ua, 'authenticated', $q$select (public.undo_last_swipe()).action$q$) || E'\n';

  -- Plus: 5, 6th blocked
  out := out || pg_temp.t('L0 plus renter sees undo limit 5', '5', up, 'authenticated', $q$select undo_limit::text from public.get_my_renter_addons()$q$) || E'\n';
  for i in 1..5 loop
    insert into public.interest_cards (sender_id, recipient_id, action) values (up, ub, 'pass');
    out := out || pg_temp.t('L' || i || ' plus undo #' || i, 'pass', up, 'authenticated', $q$select (public.undo_last_swipe()).action$q$) || E'\n';
  end loop;
  insert into public.interest_cards (sender_id, recipient_id, action) values (up, ub, 'pass');
  out := out || pg_temp.t('L6 plus undo #6 blocked (5/day)', 'ERR:P0001:You have used all 5 free undos for today.', up, 'authenticated', $q$select (public.undo_last_swipe()).action$q$) || E'\n';

  -- Elite: unlimited
  out := out || pg_temp.t('X0 elite sees unlimited', 'true', ux, 'authenticated', $q$select undo_unlimited::text from public.get_my_renter_addons()$q$) || E'\n';
  for i in 1..6 loop
    insert into public.interest_cards (sender_id, recipient_id, action) values (ux, ub, 'pass');
    out := out || pg_temp.t('X' || i || ' elite undo #' || i, 'pass', ux, 'authenticated', $q$select (public.undo_last_swipe()).action$q$) || E'\n';
  end loop;

  raise exception 'RESULT_111%', E'\n' || out;
end
$outer$;
