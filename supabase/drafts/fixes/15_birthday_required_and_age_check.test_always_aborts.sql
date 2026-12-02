-- Always-aborting test for draft 15: runs the draft function bodies (text-substituted) on TEMP tables only, then RAISE EXCEPTION so nothing persists.
-- Ran 2026-12-02 on the live project through the Supabase connector: 19 of 19 checks ok; afterwards 0 functions, 0 triggers, users=393, flagged=0 (nothing left behind).
-- It does NOT test the real public.users trigger/grants (draft not applied); a real sign-in test is still needed after apply.

do $outer$
declare
  res text := '';
  uid_a uuid := gen_random_uuid(); uid_b uuid := gen_random_uuid(); uid_c uuid := gen_random_uuid();
  r text; b date; flagged boolean;
  adult date := (current_date - interval '30 years')::date;
  other date := (current_date - interval '31 years')::date;
  minor date := (current_date - interval '17 years')::date;
  procedure_dummy int;
begin
  create temp table t_users(id uuid primary key, birthday date, account_restricted boolean default false, restricted_reason text);
  execute $d1$create or replace function pg_temp.enforce_birthday_rules()
returns trigger
language plpgsql
security definer
set search_path to ''
as $f1$
begin
  -- Only signed-in/anonymous API clients are restricted. service_role, the SQL editor and the auth sign-up trigger have no such JWT role.
  if coalesce(auth.role(), '') not in ('authenticated', 'anon') then
    return new;
  end if;

  if tg_op = 'UPDATE' then
    if new.birthday is not distinct from old.birthday then
      return new;                                   -- same value re-sent by a profile save: fine
    end if;
    if old.birthday is not null then
      raise exception 'Your date of birth cannot be changed. Contact support if it is wrong.' using errcode = 'P0001';
    end if;
  end if;

  if new.birthday is not null
     and (new.birthday > (current_date - interval '18 years')::date or new.birthday < date '1900-01-01') then
    raise exception 'You must be at least 18 years old to use Rhome.' using errcode = 'P0001';
  end if;
  return new;
end;
$f1$;$d1$;
  execute $d2$create or replace function pg_temp.submit_my_birthday(p_birthday date)
returns text
language plpgsql
security definer
set search_path to ''
as $f2$
declare
  v_uid uuid := auth.uid();
  v_birthday date;
  v_restricted boolean;
  v_reason text;
begin
  if v_uid is null then
    raise exception 'Not signed in' using errcode = '28000';
  end if;

  select birthday, coalesce(account_restricted, false), restricted_reason
    into v_birthday, v_restricted, v_reason
    from pg_temp.t_users where id = v_uid for update;
  if not found then
    return 'invalid';
  end if;

  if v_restricted and v_reason = 'under_18' then
    return 'under_18';                              -- already flagged: no second try with another date
  end if;
  if v_birthday is not null then
    return 'already_set';
  end if;
  if p_birthday is null or p_birthday > current_date or p_birthday < date '1900-01-01' then
    return 'invalid';
  end if;

  if p_birthday > (current_date - interval '18 years')::date then
    -- Do not store the date. Flag the account (locked columns: only this function and staff can write them).
    update pg_temp.t_users set account_restricted = true, restricted_reason = 'under_18' where id = v_uid;
    return 'under_18';
  end if;

  update pg_temp.t_users set birthday = p_birthday where id = v_uid;
  return 'ok';
end;
$f2$;$d2$;
  create trigger users_enforce_birthday before insert or update of birthday on pg_temp.t_users
    for each row execute function pg_temp.enforce_birthday_rules();

  -- act as a signed-in client
  perform set_config('request.jwt.claims', json_build_object('role','authenticated','sub',uid_a)::text, true);
  perform set_config('request.jwt.claim.role','authenticated', true);
  perform set_config('request.jwt.claim.sub', uid_a::text, true);

  begin insert into t_users(id,birthday) values (gen_random_uuid(), minor); res := res || E'\n' || 'FAIL client insert minor allowed'; exception when others then res := res || E'\n' || ('ok  client insert minor blocked: '||sqlerrm); end;
  begin insert into t_users(id,birthday) values (uid_a, adult); res := res || E'\n' || 'ok  client insert adult allowed'; exception when others then res := res || E'\n' || ('FAIL client insert adult: '||sqlerrm); end;
  insert into t_users(id) values (uid_b);     -- null birthday user (social sign-up)
  begin update t_users set birthday = other where id = uid_a; res := res || E'\n' || 'FAIL client changed existing birthday'; exception when others then res := res || E'\n' || ('ok  change existing blocked: '||sqlerrm); end;
  begin update t_users set birthday = adult where id = uid_a; res := res || E'\n' || 'ok  same value re-sent allowed'; exception when others then res := res || E'\n' || ('FAIL same value: '||sqlerrm); end;
  begin update t_users set birthday = minor where id = uid_b; res := res || E'\n' || 'FAIL client set minor birthday'; exception when others then res := res || E'\n' || ('ok  null->minor blocked: '||sqlerrm); end;
  begin update t_users set birthday = date '1800-01-01' where id = uid_b; res := res || E'\n' || 'FAIL client set 1800'; exception when others then res := res || E'\n' || 'ok  null->1800 blocked'; end;
  begin update t_users set birthday = adult where id = uid_b; res := res || E'\n' || 'ok  null->adult allowed'; exception when others then res := res || E'\n' || ('FAIL null->adult: '||sqlerrm); end;
  select birthday into b from t_users where id = uid_b; res := res || E'\n' || (case when b = adult then 'ok  stored adult' else 'FAIL stored value' end);

  -- service role and no-JWT (sign-up trigger / SQL editor) are not restricted
  perform set_config('request.jwt.claims', json_build_object('role','service_role')::text, true);
  perform set_config('request.jwt.claim.role','service_role', true);
  begin update t_users set birthday = other where id = uid_a; res := res || E'\n' || 'ok  service_role may change'; exception when others then res := res || E'\n' || ('FAIL service_role: '||sqlerrm); end;
  perform set_config('request.jwt.claims', '', true);
  perform set_config('request.jwt.claim.role','', true);
  begin update t_users set birthday = adult where id = uid_a; res := res || E'\n' || 'ok  no-JWT may change'; exception when others then res := res || E'\n' || ('FAIL no-JWT: '||sqlerrm); end;

  -- RPC
  insert into t_users(id) values (uid_c);
  perform set_config('request.jwt.claims', json_build_object('role','authenticated','sub',uid_c)::text, true);
  perform set_config('request.jwt.claim.role','authenticated', true);
  perform set_config('request.jwt.claim.sub', uid_c::text, true);
  r := pg_temp.submit_my_birthday(minor);  res := res || E'\n' || (case when r='under_18' then 'ok  rpc minor -> under_18' else 'FAIL rpc minor: '||coalesce(r,'null') end);
  select birthday, account_restricted into b, flagged from t_users where id = uid_c;
  res := res || E'\n' || (case when b is null and flagged then 'ok  minor not stored, flagged' else 'FAIL minor state' end);
  r := pg_temp.submit_my_birthday(adult);  res := res || E'\n' || (case when r='under_18' then 'ok  retry with adult date still under_18' else 'FAIL retry: '||coalesce(r,'null') end);
  update t_users set birthday = null, account_restricted = false, restricted_reason = null where id = uid_c;   -- reset (no JWT restriction? still client) 
  r := pg_temp.submit_my_birthday(current_date + 5); res := res || E'\n' || (case when r='invalid' then 'ok  future date invalid' else 'FAIL future: '||coalesce(r,'null') end);
  r := pg_temp.submit_my_birthday(null); res := res || E'\n' || (case when r='invalid' then 'ok  null invalid' else 'FAIL null: '||coalesce(r,'null') end);
  r := pg_temp.submit_my_birthday(adult);  res := res || E'\n' || (case when r='ok' then 'ok  rpc adult -> ok' else 'FAIL rpc adult: '||coalesce(r,'null') end);
  r := pg_temp.submit_my_birthday(other);  res := res || E'\n' || (case when r='already_set' then 'ok  second call already_set' else 'FAIL second: '||coalesce(r,'null') end);
  select birthday into b from t_users where id = uid_c; res := res || E'\n' || (case when b = adult then 'ok  rpc stored adult' else 'FAIL rpc stored' end);
  perform set_config('request.jwt.claims', '', true); perform set_config('request.jwt.claim.sub','', true);
  begin r := pg_temp.submit_my_birthday(adult); res := res || E'\n' || 'FAIL rpc without sign-in'; exception when others then res := res || E'\n' || 'ok  rpc without sign-in raises'; end;

  raise exception E'ALWAYS-ABORTS TEST RESULTS:\n%', res;
end
$outer$;
