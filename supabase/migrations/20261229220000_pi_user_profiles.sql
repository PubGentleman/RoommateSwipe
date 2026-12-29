-- Pi per-user memory profiles (backend schema, triggers, RLS, admin RPCs, retention).
-- NOT APPLIED to production until Elon migration GO.
--
-- Effective date: profiling collects events ONLY on or after pi_private.pi_profile_config.effective_date
-- (default 2027-01-13 00:00 ET / 2027-01-13T05:00:00Z, TBD and not before 2027-01-13). No backfill.
-- Two settings on public.users:
--   * pi_learning_enabled (boolean not null default true): turning off deletes profile + pending events and stops collection.
--   * pi_ai_summary_allowed (boolean default null): NULL = not asked, true = explicit Allow, false = Don't allow.
--     xAI (Grok) calls and Pi chat ingestion run ONLY when pi_ai_summary_allowed = true.

begin;

-- 1. Consent & preference columns on public.users
alter table public.users
  add column if not exists pi_learning_enabled boolean not null default true,
  add column if not exists pi_learning_disabled_at timestamptz,
  add column if not exists pi_ai_summary_allowed boolean default null,
  add column if not exists pi_ai_summary_decided_at timestamptz;

comment on column public.users.pi_learning_enabled is
  'Default-on Pi profile learning after PI_PROFILE_EFFECTIVE_DATE; turning off erases profile and pending events.';
comment on column public.users.pi_ai_summary_allowed is
  'Explicit one-time xAI/Grok summary and Pi chat learning permission: NULL=not asked, true=Allow, false=Dont allow.';

-- Keep direct authenticated writes blocked on all consent columns.
create or replace function public._guard_consent_columns()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if coalesce(current_setting('rhome.consent_rpc', true), '') = 'on' then
    return new;
  end if;
  if coalesce((select auth.role()), '') <> 'authenticated' and current_user <> 'authenticated' then
    return new; -- service_role / migrations
  end if;
  if new.terms_accepted_at is distinct from old.terms_accepted_at
     or new.terms_version is distinct from old.terms_version
     or new.pi_chat_learning_opt_in is distinct from old.pi_chat_learning_opt_in
     or new.pi_chat_learning_opt_in_at is distinct from old.pi_chat_learning_opt_in_at
     or new.pi_learning_enabled is distinct from old.pi_learning_enabled
     or new.pi_learning_disabled_at is distinct from old.pi_learning_disabled_at
     or new.pi_ai_summary_allowed is distinct from old.pi_ai_summary_allowed
     or new.pi_ai_summary_decided_at is distinct from old.pi_ai_summary_decided_at then
    raise exception 'consent fields must be updated via consent RPCs only' using errcode = '42501';
  end if;
  return new;
end;
$$;

-- 2. Private schema (never exposed to PostgREST / anon / authenticated)
create schema if not exists pi_private;
revoke all on schema pi_private from public, anon, authenticated;
grant usage on schema pi_private to service_role;

-- Effective-date configuration (single row). Nothing is collected before effective_date.
create table pi_private.pi_profile_config (
  id boolean primary key default true check (id),
  effective_date timestamptz not null default '2027-01-13T05:00:00Z'::timestamptz,
  updated_at timestamptz not null default now()
);

insert into pi_private.pi_profile_config (id, effective_date)
values (true, '2027-01-13T05:00:00Z'::timestamptz)
on conflict (id) do nothing;

-- Control state only; no housing preferences or activity content.
-- Retained after profile deletion so an in-flight worker cannot recreate deleted data.
create table pi_private.pi_profile_state (
  user_id uuid primary key references public.users(id) on delete cascade,
  generation bigint not null default 0,
  collect_after timestamptz not null default now(),
  dirty boolean not null default false,
  refresh_required boolean not null default false,
  lease_token uuid,
  lease_until timestamptz,
  last_rollup_at timestamptz,
  usage_month date,
  monthly_rollups integer not null default 0,
  change_seq bigint not null default 0,
  claimed_change_seq bigint not null default 0,
  required_seq bigint not null default 0,
  failures integer not null default 0,
  retry_after timestamptz
);

-- Canonical per-user Markdown profile (one row per user, admin-only access).
create table pi_private.pi_user_profile (
  user_id uuid primary key references pi_private.pi_profile_state(user_id) on delete cascade,
  schema_version integer not null default 1,
  version bigint not null default 1,
  summary text not null check (char_length(summary) between 1 and 700),
  data jsonb not null check (
    jsonb_typeof(data) = 'object'
    and data - array[
      'budget','areas','move_in','room','lifestyle','must_have_amenities',
      'nice_to_have_amenities','dealbreakers','matchmaker','activity'
    ] = '{}'::jsonb
  ),
  sources jsonb not null default '{}'::jsonb check (jsonb_typeof(sources) = 'object'),
  document_md text not null,
  model_used text not null,
  ai_summary_used boolean not null default false,
  input_hash text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (octet_length(document_md) + octet_length(data::text) + octet_length(sources::text) <= 65536)
);

-- Temporary event queue (14-day retention). The worker deletes processed events.
create table pi_private.pi_profile_events (
  id bigint generated always as identity primary key,
  user_id uuid not null references pi_private.pi_profile_state(user_id) on delete cascade,
  event_type text not null check (event_type in (
    'profile_changed','matchmaker_answer','listing_view','listing_save','listing_unsave',
    'like','pass','super_interest','super_message','profile_view','group_joined',
    'group_changed','group_left','search','filter','area_browse','map_browse',
    'map_place','pi_chat','saved_search'
  )),
  payload jsonb not null default '{}'::jsonb check (
    jsonb_typeof(payload) = 'object' and octet_length(payload::text) <= 2048
  ),
  dedupe_key text,
  created_at timestamptz not null default now()
);
create index pi_profile_events_user_idx on pi_private.pi_profile_events(user_id, id);
create unique index pi_profile_events_dedupe_idx on pi_private.pi_profile_events(user_id, dedupe_key)
  where dedupe_key is not null;
create index pi_profile_events_created_idx on pi_private.pi_profile_events(created_at);
create index pi_profile_state_dirty_idx on pi_private.pi_profile_state(user_id) where dirty;

-- Temporary bulk export tracking.
create table pi_private.pi_profile_exports (
  id uuid primary key default gen_random_uuid(),
  admin_id uuid not null,
  date_basis text not null check (date_basis in ('signup','last_updated')),
  from_date date not null,
  to_date date not null,
  profile_count integer not null,
  reason text not null,
  object_path text not null unique,
  status text not null default 'preparing' check (status in ('preparing','ready','invalidated')),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '5 minutes'
);

create table pi_private.pi_profile_export_members (
  export_id uuid not null references pi_private.pi_profile_exports(id) on delete cascade,
  user_id uuid not null,
  profile_version bigint not null,
  generation bigint not null,
  primary key (export_id, user_id)
);
create index pi_profile_export_members_user_idx on pi_private.pi_profile_export_members(user_id);

-- Defense-in-depth RLS on every table in pi_private. Zero client policies (no owner/host/anon access).
alter table pi_private.pi_profile_config enable row level security;
alter table pi_private.pi_profile_state enable row level security;
alter table pi_private.pi_user_profile enable row level security;
alter table pi_private.pi_profile_events enable row level security;
alter table pi_private.pi_profile_exports enable row level security;
alter table pi_private.pi_profile_export_members enable row level security;

revoke all on all tables in schema pi_private from public, anon, authenticated;
revoke all on all sequences in schema pi_private from public, anon, authenticated;
grant select, insert, update, delete on all tables in schema pi_private to service_role;
grant usage, select on all sequences in schema pi_private to service_role;

-- 3. Private helpers
create function pi_private.lock_user(p_user uuid) returns void
language sql volatile set search_path = '' as $$
  select pg_advisory_xact_lock(hashtextextended('pi_profile:' || p_user::text, 0));
$$;

create function pi_private.effective_date() returns timestamptz
language sql stable set search_path = '' as $$
  select effective_date from pi_private.pi_profile_config where id = true;
$$;

create function pi_private.is_collection_active() returns boolean
language sql stable set search_path = '' as $$
  select clock_timestamp() >= coalesce(
    (select effective_date from pi_private.pi_profile_config where id = true),
    '2027-01-13T05:00:00Z'::timestamptz
  );
$$;

create function pi_private.enabled(p_user uuid) returns boolean
language sql stable set search_path = '' as $$
  select pi_private.is_collection_active()
     and exists (
       select 1
         from public.users u
        where u.id = p_user
          and u.pi_learning_enabled is true
          and coalesce(u.is_deleted, false) = false
     );
$$;

create function pi_private.ai_summary_allowed(p_user uuid) returns boolean
language sql stable set search_path = '' as $$
  select pi_private.is_collection_active()
     and exists (
       select 1
         from public.users u
        where u.id = p_user
          and u.pi_learning_enabled is true
          and u.pi_ai_summary_allowed is true
          and coalesce(u.is_deleted, false) = false
     );
$$;

-- Called only while holding lock_user(p_user).
create function pi_private.erase(p_user uuid) returns void
language plpgsql set search_path = '' as $$
begin
  delete from pi_private.pi_user_profile where user_id = p_user;
  delete from pi_private.pi_profile_events where user_id = p_user;
  insert into pi_private.pi_profile_state(user_id, generation, collect_after)
  values (p_user, 1, clock_timestamp())
  on conflict (user_id) do update
     set generation = pi_private.pi_profile_state.generation + 1,
         collect_after = clock_timestamp(),
         dirty = false,
         refresh_required = false,
         lease_token = null,
         lease_until = null,
         last_rollup_at = null,
         failures = 0,
         retry_after = null;
end;
$$;

-- Invalidate temporary bulk export ZIPs immediately when a member profile is deleted or replaced.
create function pi_private.invalidate_exports() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update pi_private.pi_profile_exports e
     set status = 'invalidated'
   where e.status <> 'invalidated'
     and exists (
       select 1 from pi_private.pi_profile_export_members m
        where m.export_id = e.id and m.user_id = old.user_id
     );
  return old;
end;
$$;

create trigger pi_profile_invalidate_exports
after delete or update on pi_private.pi_user_profile
for each row execute function pi_private.invalidate_exports();

-- React to consent / deletion changes on public.users.
create function pi_private.on_consent_change() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if (old.pi_learning_enabled is true and new.pi_learning_enabled is not true)
     or (coalesce(old.is_deleted, false) = false and new.is_deleted is true) then
    perform pi_private.lock_user(new.id);
    perform pi_private.erase(new.id);
  elsif (old.pi_ai_summary_allowed is true and new.pi_ai_summary_allowed is not true) then
    -- User withdrew AI summary / Pi chat permission while keeping rules-based learning on:
    -- immediately delete the AI summary, purge queued pi_chat events, and force a rules-based refresh.
    perform pi_private.lock_user(new.id);
    delete from pi_private.pi_profile_events
     where user_id = new.id and event_type = 'pi_chat';
    update pi_private.pi_user_profile
       set summary = 'Housing preferences are being updated from Rhome activity.',
           document_md = '# Pi profile' || chr(10) || chr(10) || 'Housing preferences are being updated from Rhome activity.',
           model_used = 'rules-pending',
           ai_summary_used = false,
           version = version + 1,
           updated_at = now()
     where user_id = new.id and ai_summary_used is true;
    update pi_private.pi_profile_state
       set dirty = true,
           refresh_required = true,
           change_seq = change_seq + 1,
           required_seq = change_seq + 1
     where user_id = new.id
       and exists (select 1 from pi_private.pi_user_profile p where p.user_id = new.id);
  end if;
  return new;
end;
$$;

create trigger pi_profile_consent_change
after update of pi_learning_enabled, pi_ai_summary_allowed, is_deleted on public.users
for each row execute function pi_private.on_consent_change();

-- 4. User consent RPCs
create or replace function public.set_pi_learning_enabled(p_enabled boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_on boolean := coalesce(p_enabled, false);
begin
  if v_uid is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;
  perform 1 from public.users where id = v_uid for update;
  perform pi_private.lock_user(v_uid);
  perform set_config('rhome.consent_rpc', 'on', true);
  update public.users
     set pi_learning_enabled = v_on,
         pi_learning_disabled_at = case when v_on then null else now() end,
         pi_ai_summary_allowed = case when v_on then pi_ai_summary_allowed else false end,
         pi_ai_summary_decided_at = case when v_on then pi_ai_summary_decided_at else now() end,
         pi_chat_learning_opt_in = case when v_on then (coalesce(pi_ai_summary_allowed, false)) else false end,
         pi_chat_learning_opt_in_at = case when v_on and pi_ai_summary_allowed is true then coalesce(pi_chat_learning_opt_in_at, now()) else null end
   where id = v_uid;
  perform set_config('rhome.consent_rpc', 'off', true);
  if not v_on then
    perform pi_private.erase(v_uid);
    insert into public.admin_audit_log(actor_id, actor_role, action, target_type, target_id, reason, meta)
    values (v_uid, 'system', 'pi_profile.deleted', 'pi_user_profile', v_uid::text, 'User turned off Pi learning', '{}'::jsonb);
  end if;
end;
$$;

create or replace function public.set_pi_ai_summary_allowed(p_allowed boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_allow boolean;
  v_at timestamptz := now();
begin
  if v_uid is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;
  if p_allowed is null then
    raise exception 'p_allowed must be true or false' using errcode = '22023';
  end if;
  v_allow := p_allowed;
  perform 1 from public.users where id = v_uid for update;
  perform pi_private.lock_user(v_uid);
  perform set_config('rhome.consent_rpc', 'on', true);
  update public.users
     set pi_ai_summary_allowed = v_allow,
         pi_ai_summary_decided_at = v_at,
         pi_chat_learning_opt_in = (v_allow and pi_learning_enabled),
         pi_chat_learning_opt_in_at = case when v_allow and pi_learning_enabled then v_at else null end
   where id = v_uid;
  perform set_config('rhome.consent_rpc', 'off', true);
end;
$$;

-- Keep legacy set_pi_chat_learning synced with pi_ai_summary_allowed.
create or replace function public.set_pi_chat_learning(p_on boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.set_pi_ai_summary_allowed(coalesce(p_on, false));
end;
$$;

-- Backwards-compatible Terms acceptance RPC: optional 3rd param records explicit Allow / Don't allow on Consent Gate.
create or replace function public.record_terms_acceptance(
  p_version text,
  p_pi_chat_learning boolean default false,
  p_pi_ai_summary_allowed boolean default null
)
returns timestamptz
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_at timestamptz := now();
  v_ai_allowed boolean;
begin
  if v_uid is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;
  if p_version is null or length(trim(p_version)) = 0 or length(p_version) > 40 then
    raise exception 'invalid terms version' using errcode = '22023';
  end if;
  v_ai_allowed := p_pi_ai_summary_allowed;
  perform set_config('rhome.consent_rpc', 'on', true);
  update public.users
     set terms_accepted_at = v_at,
         terms_version = trim(p_version),
         pi_ai_summary_allowed = case when v_ai_allowed is not null then v_ai_allowed else pi_ai_summary_allowed end,
         pi_ai_summary_decided_at = case when v_ai_allowed is not null then v_at else pi_ai_summary_decided_at end,
         pi_chat_learning_opt_in = case when v_ai_allowed is not null then (v_ai_allowed and pi_learning_enabled) else coalesce(p_pi_chat_learning, false) end,
         pi_chat_learning_opt_in_at = case
           when v_ai_allowed is not null then (case when v_ai_allowed and pi_learning_enabled then v_at else null end)
           when coalesce(p_pi_chat_learning, false) then v_at
           else null
         end
   where id = v_uid;
  perform set_config('rhome.consent_rpc', 'off', true);
  return v_at;
end;
$$;

create or replace function public.delete_my_pi_profile()
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.set_pi_learning_enabled(false);
end;
$$;

create or replace function public.get_my_pi_profile_settings()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_row record;
  v_eff timestamptz := pi_private.effective_date();
begin
  if v_uid is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;
  select pi_learning_enabled, pi_ai_summary_allowed, pi_chat_learning_opt_in,
         pi_learning_disabled_at, pi_ai_summary_decided_at
    into v_row
    from public.users
   where id = v_uid;
  if not found then
    return jsonb_build_object(
      'pi_learning_enabled', false,
      'pi_ai_summary_allowed', null,
      'pi_chat_learning_opt_in', false,
      'effective_date', v_eff,
      'collection_active', clock_timestamp() >= v_eff
    );
  end if;
  return jsonb_build_object(
    'pi_learning_enabled', v_row.pi_learning_enabled,
    'pi_ai_summary_allowed', v_row.pi_ai_summary_allowed,
    'pi_chat_learning_opt_in', v_row.pi_chat_learning_opt_in,
    'pi_learning_disabled_at', v_row.pi_learning_disabled_at,
    'pi_ai_summary_decided_at', v_row.pi_ai_summary_decided_at,
    'effective_date', v_eff,
    'collection_active', clock_timestamp() >= v_eff
  );
end;
$$;

-- 5. Event queueing & server-side capture triggers
create function pi_private.enqueue(
  p_user uuid,
  p_type text,
  p_payload jsonb,
  p_dedupe text default null
)
returns boolean
language plpgsql
set search_path = ''
as $$
declare
  v_count integer;
  v_inserted integer;
begin
  if p_user is null then return false; end if;
  -- Cheap exit before taking a lock: before effective date, or user opted out.
  if not pi_private.enabled(p_user) then return false; end if;
  -- Hard rule: Pi chats are collected ONLY when pi_ai_summary_allowed = true.
  if p_type = 'pi_chat' and not pi_private.ai_summary_allowed(p_user) then
    return false;
  end if;

  perform pi_private.lock_user(p_user);
  if not pi_private.enabled(p_user) then return false; end if;
  if p_type = 'pi_chat' and not pi_private.ai_summary_allowed(p_user) then
    return false;
  end if;

  insert into pi_private.pi_profile_state(user_id, collect_after)
  values (p_user, pi_private.effective_date())
  on conflict (user_id) do nothing;

  select count(*) into v_count from pi_private.pi_profile_events where user_id = p_user;
  if v_count >= 500 then
    if p_type = 'profile_changed' then
      update pi_private.pi_profile_state
         set dirty = true,
             refresh_required = true,
             change_seq = change_seq + 1,
             required_seq = change_seq + 1
       where user_id = p_user;
    end if;
    return false;
  end if;

  insert into pi_private.pi_profile_events(user_id, event_type, payload, dedupe_key)
  values (p_user, p_type, coalesce(p_payload, '{}'::jsonb), p_dedupe)
  on conflict do nothing;
  get diagnostics v_inserted = row_count;

  if v_inserted > 0 then
    update pi_private.pi_profile_state
       set dirty = true,
           change_seq = change_seq + 1,
           required_seq = case
             when p_type in ('profile_changed','listing_unsave','group_left') then change_seq + 1
             else required_seq
           end,
           refresh_required = refresh_required or p_type in ('profile_changed','listing_unsave','group_left')
     where user_id = p_user;
  end if;
  return v_inserted > 0;
end;
$$;

-- Capture existing server-side activity. Never copy an entire source row.
-- Never captures before effective_date (enforced inside pi_private.enqueue).
create function pi_private.capture() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  r jsonb;
  o jsonb;
  v_user uuid;
  v_type text;
  v_payload jsonb := '{}'::jsonb;
  v_dedupe text;
  v_day text := to_char(clock_timestamp() at time zone 'UTC', 'YYYY-MM-DD');
  v_fields text[] := array[
    'budget_min','budget_max','budget_per_person_min','budget_per_person_max','budget_no_limit',
    'move_in_date','lease_duration','lease_flexible','room_type','looking_for',
    'preferred_neighborhoods','preferred_trains','desired_bedrooms','desired_bathrooms',
    'amenity_must_haves','cleanliness','noise_tolerance','sleep_schedule','pets','has_pets',
    'pet_kinds','pets_okay','smoking','guests','guest_policy','wfh','wfh_days',
    'home_during_day','work_hours','dealbreakers','pi_parsed_preferences'
  ];
  v_user_pref_fields text[] := array[
    'preferred_neighborhoods','amenity_preferences','nice_to_have_amenities'
  ];
  v_changed boolean := false;
  f text;
begin
  -- Fast path: zero work before effective_date.
  if not pi_private.is_collection_active() then
    return null;
  end if;

  r := case when tg_op = 'DELETE' then to_jsonb(old) else to_jsonb(new) end;
  o := case when tg_op = 'INSERT' then '{}'::jsonb else to_jsonb(old) end;

  begin
    case tg_table_name
      when 'profiles' then
        v_user := (r->>'user_id')::uuid;
        if tg_op = 'INSERT' then
          v_changed := true;
        else
          foreach f in array v_fields loop
            if (r->f) is distinct from (o->f) then v_changed := true; exit; end if;
          end loop;
        end if;
        if v_changed then v_type := 'profile_changed'; end if;

      when 'users' then
        v_user := (r->>'id')::uuid;
        foreach f in array v_user_pref_fields loop
          if (r->f) is distinct from (o->f) then v_changed := true; exit; end if;
        end loop;
        if v_changed then v_type := 'profile_changed'; end if;

      when 'listing_views' then
        v_user := (r->>'viewer_id')::uuid;
        v_type := 'listing_view';
        v_payload := jsonb_build_object('listing_id', r->>'listing_id');
        v_dedupe := v_type || ':' || coalesce(r->>'listing_id', '') || ':' || v_day;

      when 'saved_listings' then
        v_user := (r->>'user_id')::uuid;
        v_type := case when tg_op = 'DELETE' then 'listing_unsave' else 'listing_save' end;
        v_payload := jsonb_build_object('listing_id', r->>'listing_id');

      when 'saved_searches' then
        v_user := (r->>'user_id')::uuid;
        v_type := 'saved_search';
        v_dedupe := 'saved_search';

      when 'interest_cards' then
        v_user := (r->>'sender_id')::uuid;
        if r->>'action' in ('like','pass') then
          v_type := r->>'action';
          v_payload := jsonb_strip_nulls(jsonb_build_object(
            'listing_id', r->>'listing_id',
            'target_user_id', case when r->>'listing_id' is null then r->>'recipient_id' else null end
          ));
        end if;

      when 'super_interests' then
        v_user := (r->>'sender_id')::uuid;
        v_type := 'super_interest';
        v_payload := jsonb_build_object('target_user_id', r->>'recipient_id');

      when 'super_messages' then
        -- Metadata only. Never copy the attached free-text note or user-to-user messages.
        v_user := (r->>'sender_id')::uuid;
        v_type := 'super_message';
        v_payload := jsonb_strip_nulls(jsonb_build_object(
          'listing_id', r->>'listing_id',
          'target_user_id', r->>'recipient_user_id',
          'group_id', r->>'recipient_group_id'
        ));

      when 'profile_views' then
        v_user := (r->>'viewer_id')::uuid;
        v_type := 'profile_view';
        v_payload := jsonb_build_object('target_user_id', r->>'viewed_id');
        v_dedupe := v_type || ':' || coalesce(r->>'viewed_id', '') || ':' || v_day;

      when 'group_members' then
        v_user := (r->>'user_id')::uuid;
        if tg_op = 'INSERT' then v_type := 'group_joined';
        elsif tg_op = 'DELETE' then v_type := 'group_left';
        elsif (r->>'status') is distinct from (o->>'status') then v_type := 'group_changed';
        end if;
        v_payload := jsonb_build_object('group_id', r->>'group_id');
    end case;

    if v_type is not null then
      perform pi_private.enqueue(v_user, v_type, v_payload, v_dedupe);
    end if;
  exception when others then
    -- Learning must never break saving, swiping, or joining a group.
    raise warning 'pi profile capture skipped: %', sqlstate;
  end;
  return null;
end;
$$;

create trigger pi_capture_profiles after insert or update on public.profiles
for each row execute function pi_private.capture();
create trigger pi_capture_users_prefs after update of preferred_neighborhoods, amenity_preferences, nice_to_have_amenities on public.users
for each row execute function pi_private.capture();
create trigger pi_capture_listing_views after insert or update on public.listing_views
for each row execute function pi_private.capture();
create trigger pi_capture_saved_listings after insert or delete on public.saved_listings
for each row execute function pi_private.capture();
create trigger pi_capture_saved_searches after insert or update or delete on public.saved_searches
for each row execute function pi_private.capture();
create trigger pi_capture_interest_cards after insert on public.interest_cards
for each row execute function pi_private.capture();
create trigger pi_capture_super_interests after insert on public.super_interests
for each row execute function pi_private.capture();
create trigger pi_capture_super_messages after insert on public.super_messages
for each row execute function pi_private.capture();
create trigger pi_capture_profile_views after insert on public.profile_views
for each row execute function pi_private.capture();
create trigger pi_capture_group_members after insert or update or delete on public.group_members
for each row execute function pi_private.capture();

-- 6. Service-only pipeline RPCs
create function public.pi_profile_enqueue(p_user uuid, p_events jsonb) returns integer
language plpgsql security invoker set search_path = '' as $$
declare
  e jsonb;
  n integer := 0;
begin
  if not pi_private.is_collection_active() then
    return 0;
  end if;
  if jsonb_typeof(p_events) <> 'array' or jsonb_array_length(p_events) > 20 then
    raise exception 'invalid event batch';
  end if;
  for e in select value from jsonb_array_elements(p_events) loop
    if coalesce(e->>'type', '') not in (
      'search','filter','area_browse','map_browse','map_place','pi_chat','matchmaker_answer'
    ) then
      raise exception 'invalid event type';
    end if;
    if pi_private.enqueue(p_user, e->>'type', coalesce(e->'payload', '{}'::jsonb), left(e->>'dedupe_key', 160)) then
      n := n + 1;
    end if;
  end loop;
  return n;
end;
$$;

-- Claims one due user. Leases expire after 5 minutes.
create function public.pi_profile_claim() returns jsonb
language plpgsql security invoker set search_path = '' as $$
declare
  s pi_private.pi_profile_state;
  v_user uuid;
  v_token uuid;
  v_month date := date_trunc('month', now() at time zone 'America/New_York')::date;
  v_events jsonb;
  v_profile jsonb;
  v_count integer;
  v_ai_allowed boolean;
begin
  if not pi_private.is_collection_active() then
    return null;
  end if;

  for v_user in
    select st.user_id
      from pi_private.pi_profile_state st
     where st.dirty
       and (st.lease_until is null or st.lease_until < now())
       and (st.retry_after is null or st.retry_after <= now())
       and (st.last_rollup_at is null or st.last_rollup_at <= now() - interval '23 hours')
       and (st.usage_month is distinct from v_month or st.monthly_rollups < 12)
       and pi_private.enabled(st.user_id)
     order by st.last_rollup_at nulls first, st.user_id
  loop
    if not pg_try_advisory_xact_lock(hashtextextended('pi_profile:' || v_user::text, 0)) then
      continue;
    end if;
    select * into s from pi_private.pi_profile_state where user_id = v_user;
    if not s.dirty
       or (s.lease_until is not null and s.lease_until >= now())
       or not pi_private.enabled(v_user) then
      continue;
    end if;

    select count(*) into v_count from pi_private.pi_profile_events where user_id = v_user;
    if not (
      s.refresh_required
      or not exists (select 1 from pi_private.pi_user_profile p where p.user_id = v_user)
      or v_count >= 20
      or s.last_rollup_at is null
      or s.last_rollup_at <= now() - interval '7 days'
    ) then
      continue;
    end if;

    v_ai_allowed := pi_private.ai_summary_allowed(v_user);
    v_token := gen_random_uuid();
    update pi_private.pi_profile_state
       set lease_token = v_token,
           lease_until = now() + interval '5 minutes',
           claimed_change_seq = change_seq
     where user_id = v_user;

    select coalesce(
             jsonb_agg(
               jsonb_build_object(
                 'id', e.id, 'type', e.event_type, 'payload', e.payload, 'created_at', e.created_at
               ) order by e.id
             ),
             '[]'::jsonb
           )
      into v_events
      from (
        select *
          from pi_private.pi_profile_events
         where user_id = v_user
           and (v_ai_allowed or event_type <> 'pi_chat')
         order by id
         limit 500
      ) e;

    select to_jsonb(p) into v_profile from pi_private.pi_user_profile p where p.user_id = v_user;
    return jsonb_build_object(
      'user_id', v_user,
      'generation', s.generation,
      'lease_token', v_token,
      'ai_summary_allowed', v_ai_allowed,
      'collect_after', s.collect_after,
      'events', v_events,
      'profile', v_profile
    );
  end loop;
  return null;
end;
$$;

-- Atomic commit. Opt-out or deletion invalidates generation and lease.
create function public.pi_profile_commit(
  p_user uuid,
  p_generation bigint,
  p_lease uuid,
  p_event_ids bigint[],
  p_summary text,
  p_data jsonb,
  p_sources jsonb,
  p_document_md text,
  p_model text,
  p_input_hash text,
  p_used_llm boolean
) returns boolean
language plpgsql security invoker set search_path = '' as $$
declare
  s pi_private.pi_profile_state;
  v_month date := date_trunc('month', now() at time zone 'America/New_York')::date;
  v_remaining boolean;
begin
  perform pi_private.lock_user(p_user);
  select * into s from pi_private.pi_profile_state where user_id = p_user;
  if not found
     or s.generation <> p_generation
     or s.lease_token is distinct from p_lease
     or s.lease_until < now()
     or not pi_private.enabled(p_user) then
    return false;
  end if;

  -- Defense in depth: never commit an LLM summary for a user who has not explicitly allowed it.
  if p_used_llm is true and not pi_private.ai_summary_allowed(p_user) then
    raise exception 'ai summary not allowed for user' using errcode = '42501';
  end if;

  if p_document_md is not null then
    if position('# Pi profile' || chr(10) || chr(10) || p_summary in p_document_md) <> 1 then
      raise exception 'summary must appear at the top of the document';
    end if;
    insert into pi_private.pi_user_profile(
      user_id, summary, data, sources, document_md, model_used, ai_summary_used, input_hash
    )
    values (
      p_user, p_summary, p_data, p_sources, p_document_md, p_model, coalesce(p_used_llm, false), p_input_hash
    )
    on conflict (user_id) do update set
      version = pi_user_profile.version + 1,
      summary = excluded.summary,
      data = excluded.data,
      sources = excluded.sources,
      document_md = excluded.document_md,
      model_used = excluded.model_used,
      ai_summary_used = excluded.ai_summary_used,
      input_hash = excluded.input_hash,
      updated_at = now();
  elsif s.refresh_required then
    raise exception 'a required refresh must write a regenerated document';
  end if;

  delete from pi_private.pi_profile_events
   where user_id = p_user and id = any(coalesce(p_event_ids, '{}'::bigint[]));

  select exists (select 1 from pi_private.pi_profile_events where user_id = p_user)
         or s.change_seq > s.claimed_change_seq
    into v_remaining;

  update pi_private.pi_profile_state
     set dirty = v_remaining,
         refresh_required = (s.required_seq > s.claimed_change_seq),
         lease_token = null,
         lease_until = null,
         last_rollup_at = now(),
         failures = 0,
         retry_after = null,
         usage_month = v_month,
         monthly_rollups = case when s.usage_month is distinct from v_month then 0 else s.monthly_rollups end
                           + case when p_used_llm then 1 else 0 end
   where user_id = p_user;
  return true;
end;
$$;

create function public.pi_profile_fail(p_user uuid, p_lease uuid) returns void
language plpgsql security invoker set search_path = '' as $$
begin
  perform pi_private.lock_user(p_user);
  update pi_private.pi_profile_state
     set failures = failures + 1,
         retry_after = now() + least(interval '7 days', interval '12 hours' * power(2, least(failures, 4))),
         lease_token = null,
         lease_until = null
   where user_id = p_user and lease_token = p_lease;
end;
$$;

-- Shared reader for Pi. Service-role only; calling Edge Function supplies its authenticated user id.
create function public.pi_profile_read(p_user uuid) returns jsonb
language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object(
           'summary', p.summary,
           'data', p.data,
           'version', p.version,
           'ai_summary_used', p.ai_summary_used
         )
    from pi_private.pi_user_profile p
    join pi_private.pi_profile_state s on s.user_id = p.user_id
   where p.user_id = p_user
     and pi_private.enabled(p_user)
     and not s.refresh_required;
$$;

-- Retention housekeeping: pending events 14 days, inactive profiles 180 days.
create function public.pi_profile_purge() returns jsonb
language plpgsql security invoker set search_path = '' as $$
declare
  v_user uuid;
  v_events_deleted integer := 0;
  v_profiles_deleted integer := 0;
  v_exports_deleted integer := 0;
  v_audit_deleted integer := 0;
begin
  delete from pi_private.pi_profile_events where created_at < now() - interval '14 days';
  get diagnostics v_events_deleted = row_count;

  for v_user in
    select p.user_id
      from pi_private.pi_user_profile p
      join public.users u on u.id = p.user_id
     where p.updated_at < now() - interval '180 days'
        or u.pi_learning_enabled is not true
        or coalesce(u.is_deleted, false) is true
  loop
    perform pi_private.lock_user(v_user);
    if exists (
      select 1
        from pi_private.pi_user_profile p
        join public.users u on u.id = p.user_id
       where p.user_id = v_user
         and (
           p.updated_at < now() - interval '180 days'
           or u.pi_learning_enabled is not true
           or coalesce(u.is_deleted, false) is true
         )
    ) then
      perform pi_private.erase(v_user);
      v_profiles_deleted := v_profiles_deleted + 1;
    end if;
  end loop;

  -- Admin download copies: export records are removed once expired (ZIP objects are removed by
  -- pi-profile-rollup via pi_profile_exports_to_clean; ZIPs expire 5 minutes after creation, well within 30 days).
  -- Rows are kept (so the rollup can still find and delete the ZIP object) until the 30-day ceiling.
  delete from pi_private.pi_profile_exports where created_at < now() - interval '30 days';
  get diagnostics v_exports_deleted = row_count;

  -- Audit rows for Pi profile access: delete after 3 years.
  perform set_config('pi_private.audit_retention', 'on', true);
  delete from public.admin_audit_log
   where action like 'pi\_profile.%'
     and created_at < now() - interval '3 years';
  get diagnostics v_audit_deleted = row_count;
  perform set_config('pi_private.audit_retention', 'off', true);

  return jsonb_build_object(
    'events_deleted', v_events_deleted,
    'profiles_deleted', v_profiles_deleted,
    'exports_deleted', v_exports_deleted,
    'audit_deleted', v_audit_deleted
  );
end;
$$;

create function public.pi_profile_exports_to_clean() returns setof pi_private.pi_profile_exports
language sql stable security invoker set search_path = '' as $$
  select *
    from pi_private.pi_profile_exports
   where status = 'invalidated' or expires_at <= now()
   order by created_at
   limit 100;
$$;

-- 7. Admin-only RPCs (super_admin + mandatory MFA aal2; every view/download audited with reason)
-- Legal (Dec 29, 2026): admin Pi profile access requires MFA. Unlike require_admin_role (which only
-- demands aal2 when the admin has a verified factor), Pi admin access ALWAYS requires aal2.
create function public._require_pi_admin_aal2() returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if coalesce((select auth.jwt()) ->> 'aal', '') <> 'aal2' then
    raise exception 'mfa_required' using errcode = '42501';
  end if;
end;
$$;
revoke all on function public._require_pi_admin_aal2() from public, anon, authenticated;

create function public.pi_admin_list_profiles(
  p_query text default null,
  p_limit integer default 25,
  p_offset integer default 0,
  p_reason text default null
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_role text;
  v_result jsonb;
  v_q text := nullif(lower(btrim(coalesce(p_query, ''))), '');
  v_reason text := nullif(btrim(coalesce(p_reason, '')), '');
begin
  v_role := public.require_admin_role(array['super_admin'], false);
  perform public._require_pi_admin_aal2();
  with eligible as (
    select u.id,
           u.full_name,
           u.email,
           u.created_at as signed_up_at,
           u.pi_learning_enabled,
           u.pi_ai_summary_allowed,
           s.refresh_required,
           p.updated_at,
           p.version,
           p.ai_summary_used,
           case when s.refresh_required then null else p.summary end as summary
      from public.users u
      join pi_private.pi_profile_state s on s.user_id = u.id
      join pi_private.pi_user_profile p on p.user_id = u.id
     where u.pi_learning_enabled is true
       and coalesce(u.is_deleted, false) = false
       and (
         v_q is null
         or u.id::text = v_q
         or position(v_q in lower(coalesce(u.full_name, '') || ' ' || coalesce(u.email, ''))) > 0
       )
  ), page as (
    select * from eligible
     order by updated_at desc nulls last, id
     limit least(greatest(coalesce(p_limit, 25), 1), 50)
     offset greatest(coalesce(p_offset, 0), 0)
  )
  select jsonb_build_object(
    'total', (select count(*) from eligible),
    'rows', coalesce((select jsonb_agg(to_jsonb(page) order by page.updated_at desc nulls last, page.id) from page), '[]'::jsonb),
    'user_ids', coalesce((select jsonb_agg(page.id) from page), '[]'::jsonb)
  ) into v_result;

  insert into public.admin_audit_log(actor_id, actor_role, action, target_type, reason, meta)
  values (
    (select auth.uid()),
    v_role,
    'pi_profile.list',
    'pi_user_profile',
    coalesce(v_reason, 'admin list pi profiles'),
    jsonb_build_object('user_ids', v_result->'user_ids', 'count', jsonb_array_length(v_result->'rows'))
  );
  return v_result - 'user_ids';
end;
$$;

create function public.pi_admin_view_profile(p_target uuid, p_reason text default 'Admin viewed Pi profile') returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_role text;
  v_result jsonb;
begin
  v_role := public.require_admin_role(array['super_admin'], false);
  perform public._require_pi_admin_aal2();
  if p_reason is null or char_length(btrim(p_reason)) not between 5 and 500 then
    raise exception 'reason required (5-500 chars)';
  end if;

  perform pi_private.lock_user(p_target);
  select jsonb_build_object(
    'user_id', p.user_id,
    'full_name', u.full_name,
    'email', u.email,
    'signed_up_at', u.created_at,
    'pi_learning_enabled', u.pi_learning_enabled,
    'pi_ai_summary_allowed', u.pi_ai_summary_allowed,
    'summary', p.summary,
    'data', p.data,
    'sources', p.sources,
    'document_md', p.document_md,
    'version', p.version,
    'updated_at', p.updated_at,
    'model_used', p.model_used,
    'ai_summary_used', p.ai_summary_used
  ) into v_result
    from pi_private.pi_user_profile p
    join public.users u on u.id = p.user_id
    join pi_private.pi_profile_state s on s.user_id = p.user_id
   where p.user_id = p_target
     and u.pi_learning_enabled is true
     and coalesce(u.is_deleted, false) = false
     and not s.refresh_required;

  if v_result is null then
    raise exception 'profile unavailable' using errcode = 'P0002';
  end if;

  insert into public.admin_audit_log(actor_id, actor_role, action, target_type, target_id, reason, meta)
  values (
    (select auth.uid()),
    v_role,
    'pi_profile.view',
    'pi_user_profile',
    p_target::text,
    btrim(p_reason),
    jsonb_build_object('version', v_result->'version')
  );
  return v_result;
end;
$$;

create function public.pi_admin_download_profile(p_target uuid, p_format text, p_reason text)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_role text;
  p pi_private.pi_user_profile;
begin
  v_role := public.require_admin_role(array['super_admin'], true);
  perform public._require_pi_admin_aal2();
  if p_format is null or p_format not in ('markdown','json','pdf') then
    raise exception 'invalid format';
  end if;
  if p_reason is null or char_length(btrim(p_reason)) not between 10 and 500 then
    raise exception 'reason required (10-500 chars)';
  end if;

  perform pi_private.lock_user(p_target);
  select pp.* into p
    from pi_private.pi_user_profile pp
    join public.users u on u.id = pp.user_id
    join pi_private.pi_profile_state s on s.user_id = pp.user_id
   where pp.user_id = p_target
     and u.pi_learning_enabled is true
     and coalesce(u.is_deleted, false) = false
     and not s.refresh_required;
  if not found then
    raise exception 'profile unavailable' using errcode = 'P0002';
  end if;

  insert into public.admin_audit_log(actor_id, actor_role, action, target_type, target_id, reason, meta)
  values (
    (select auth.uid()),
    v_role,
    'pi_profile.download',
    'pi_user_profile',
    p_target::text,
    btrim(p_reason),
    jsonb_build_object('format', p_format, 'version', p.version)
  );

  return jsonb_build_object(
    'document_md', p.document_md,
    'summary', p.summary,
    'data', p.data,
    'sources', p.sources,
    'version', p.version,
    'updated_at', p.updated_at,
    'ai_summary_used', p.ai_summary_used
  );
end;
$$;

create function public.pi_admin_prepare_bulk_export(
  p_from date,
  p_to date,
  p_basis text default 'signup',
  p_reason text default null
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_role text;
  v_id uuid := gen_random_uuid();
  v_start timestamptz;
  v_end timestamptz;
  v_rows jsonb;
  v_count integer;
  v_path text;
begin
  v_role := public.require_admin_role(array['super_admin'], true);
  perform public._require_pi_admin_aal2();
  if p_from is null or p_to is null or p_from > p_to then
    raise exception 'invalid date range';
  end if;
  if p_basis is null or p_basis not in ('signup','last_updated') then
    raise exception 'invalid date basis';
  end if;
  if p_reason is null or char_length(btrim(p_reason)) not between 10 and 500 then
    raise exception 'reason required (10-500 chars)';
  end if;
  if exists (
    select 1 from pi_private.pi_profile_exports
     where admin_id = (select auth.uid()) and status = 'preparing' and expires_at > now()
  ) then
    raise exception 'an export is already being prepared';
  end if;

  v_start := p_from::timestamp at time zone 'America/New_York';
  v_end := (p_to + 1)::timestamp at time zone 'America/New_York';

  select coalesce(jsonb_agg(to_jsonb(x) order by x.user_id), '[]'::jsonb)
    into v_rows
    from (
      select p.user_id,
             u.full_name,
             u.email,
             u.created_at as signed_up_at,
             p.updated_at,
             p.summary,
             p.document_md,
             p.version as profile_version,
             p.ai_summary_used,
             s.generation
        from pi_private.pi_user_profile p
        join public.users u on u.id = p.user_id
        join pi_private.pi_profile_state s on s.user_id = p.user_id
       where u.pi_learning_enabled is true
         and coalesce(u.is_deleted, false) = false
         and not s.refresh_required
         and (case when p_basis = 'signup' then u.created_at else p.updated_at end) >= v_start
         and (case when p_basis = 'signup' then u.created_at else p.updated_at end) < v_end
       order by p.user_id
       limit 1001
    ) x;

  v_count := jsonb_array_length(v_rows);
  if v_count > 1000 or octet_length(v_rows::text) > 20971520 then
    raise exception 'export too large; choose a smaller date range';
  end if;
  if v_count = 0 then
    return jsonb_build_object('count', 0);
  end if;

  perform pi_private.lock_user((r->>'user_id')::uuid)
    from jsonb_array_elements(v_rows) r
   order by r->>'user_id';

  if exists (
    select 1
      from jsonb_array_elements(v_rows) r
      left join pi_private.pi_user_profile p on p.user_id = (r->>'user_id')::uuid
      left join public.users u on u.id = (r->>'user_id')::uuid
      left join pi_private.pi_profile_state s on s.user_id = (r->>'user_id')::uuid
     where p.user_id is null
        or u.pi_learning_enabled is not true
        or coalesce(u.is_deleted, false) is true
        or s.refresh_required
        or p.version is distinct from (r->>'profile_version')::bigint
        or s.generation is distinct from (r->>'generation')::bigint
  ) then
    raise exception 'profiles changed; retry export';
  end if;

  v_path := v_id::text || '/pi-profiles.zip';
  insert into pi_private.pi_profile_exports(
    id, admin_id, date_basis, from_date, to_date, profile_count, object_path, reason
  )
  values (v_id, (select auth.uid()), p_basis, p_from, p_to, v_count, v_path, btrim(p_reason));

  insert into pi_private.pi_profile_export_members(export_id, user_id, profile_version, generation)
  select v_id, (r->>'user_id')::uuid, (r->>'profile_version')::bigint, (r->>'generation')::bigint
    from jsonb_array_elements(v_rows) r;

  return jsonb_build_object('id', v_id, 'count', v_count, 'object_path', v_path, 'rows', v_rows);
end;
$$;

create function public.pi_admin_finalize_bulk_export(p_export uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_role text;
  e pi_private.pi_profile_exports;
begin
  v_role := public.require_admin_role(array['super_admin'], true);
  perform public._require_pi_admin_aal2();
  perform pi_private.lock_user(m.user_id)
    from pi_private.pi_profile_export_members m
   where m.export_id = p_export
   order by m.user_id;

  select * into e from pi_private.pi_profile_exports where id = p_export for update;
  if not found or e.admin_id <> (select auth.uid()) or e.status <> 'preparing' or e.expires_at <= now() then
    raise exception 'export unavailable';
  end if;

  if exists (
    select 1
      from pi_private.pi_profile_export_members m
      left join pi_private.pi_user_profile p on p.user_id = m.user_id
      left join public.users u on u.id = m.user_id
      left join pi_private.pi_profile_state s on s.user_id = m.user_id
     where m.export_id = p_export
       and (
         p.user_id is null
         or u.pi_learning_enabled is not true
         or coalesce(u.is_deleted, false) is true
         or s.refresh_required
         or p.version is distinct from m.profile_version
         or s.generation is distinct from m.generation
       )
  ) then
    raise exception 'profiles changed; retry export';
  end if;

  insert into public.admin_audit_log(actor_id, actor_role, action, target_type, target_id, reason, meta)
  values (
    (select auth.uid()),
    v_role,
    'pi_profile.bulk_export',
    'pi_profile_export',
    e.id::text,
    e.reason,
    jsonb_build_object(
      'from', e.from_date,
      'to', e.to_date,
      'basis', e.date_basis,
      'timezone', 'America/New_York',
      'count', e.profile_count
    )
  );
  update pi_private.pi_profile_exports set status = 'ready' where id = e.id;
  return jsonb_build_object('object_path', e.object_path, 'count', e.profile_count);
end;
$$;

-- 8. Function grants (least privilege)
revoke all on all functions in schema pi_private from public, anon, authenticated;
grant execute on all functions in schema pi_private to service_role;

revoke all on function public.set_pi_learning_enabled(boolean) from public, anon, authenticated;
revoke all on function public.set_pi_ai_summary_allowed(boolean) from public, anon, authenticated;
revoke all on function public.set_pi_chat_learning(boolean) from public, anon, authenticated;
revoke all on function public.record_terms_acceptance(text, boolean, boolean) from public, anon, authenticated;
revoke all on function public.delete_my_pi_profile() from public, anon, authenticated;
revoke all on function public.get_my_pi_profile_settings() from public, anon, authenticated;

grant execute on function public.set_pi_learning_enabled(boolean) to authenticated;
grant execute on function public.set_pi_ai_summary_allowed(boolean) to authenticated;
grant execute on function public.set_pi_chat_learning(boolean) to authenticated;
grant execute on function public.record_terms_acceptance(text, boolean, boolean) to authenticated;
grant execute on function public.delete_my_pi_profile() to authenticated;
grant execute on function public.get_my_pi_profile_settings() to authenticated;

revoke all on function public.pi_admin_list_profiles(text, integer, integer, text) from public, anon, authenticated;
revoke all on function public.pi_admin_view_profile(uuid, text) from public, anon, authenticated;
revoke all on function public.pi_admin_download_profile(uuid, text, text) from public, anon, authenticated;
revoke all on function public.pi_admin_prepare_bulk_export(date, date, text, text) from public, anon, authenticated;
revoke all on function public.pi_admin_finalize_bulk_export(uuid) from public, anon, authenticated;

grant execute on function public.pi_admin_list_profiles(text, integer, integer, text) to authenticated;
grant execute on function public.pi_admin_view_profile(uuid, text) to authenticated;
grant execute on function public.pi_admin_download_profile(uuid, text, text) to authenticated;
grant execute on function public.pi_admin_prepare_bulk_export(date, date, text, text) to authenticated;
grant execute on function public.pi_admin_finalize_bulk_export(uuid) to authenticated;

revoke all on function public.pi_profile_enqueue(uuid, jsonb) from public, anon, authenticated;
revoke all on function public.pi_profile_claim() from public, anon, authenticated;
revoke all on function public.pi_profile_commit(uuid, bigint, uuid, bigint[], text, jsonb, jsonb, text, text, text, boolean) from public, anon, authenticated;
revoke all on function public.pi_profile_fail(uuid, uuid) from public, anon, authenticated;
revoke all on function public.pi_profile_read(uuid) from public, anon, authenticated;
revoke all on function public.pi_profile_purge() from public, anon, authenticated;
revoke all on function public.pi_profile_exports_to_clean() from public, anon, authenticated;

grant execute on function public.pi_profile_enqueue(uuid, jsonb) to service_role;
grant execute on function public.pi_profile_claim() to service_role;
grant execute on function public.pi_profile_commit(uuid, bigint, uuid, bigint[], text, jsonb, jsonb, text, text, text, boolean) to service_role;
grant execute on function public.pi_profile_fail(uuid, uuid) to service_role;
grant execute on function public.pi_profile_read(uuid) to service_role;
grant execute on function public.pi_profile_purge() to service_role;
grant execute on function public.pi_profile_exports_to_clean() to service_role;

-- 9. Private Storage bucket for temporary bulk export ZIPs (only when Supabase storage schema exists)
do $$
begin
  if exists (
    select 1 from information_schema.tables
     where table_schema = 'storage' and table_name = 'buckets'
  ) then
    insert into storage.buckets(id, name, public, file_size_limit, allowed_mime_types)
    values ('pi-profile-exports', 'pi-profile-exports', false, 26214400, array['application/zip'])
    on conflict (id) do nothing;

    if not exists (
      select 1 from pg_policies
       where schemaname = 'storage' and tablename = 'objects'
         and policyname = 'pi_profile_exports_no_client_access'
    ) then
      create policy pi_profile_exports_no_client_access on storage.objects
      as restrictive for all to anon, authenticated
      using (bucket_id <> 'pi-profile-exports')
      with check (bucket_id <> 'pi-profile-exports');
    end if;
  end if;
end $$;


-- Audit retention (Legal): Pi profile audit rows are kept 3 years, then deleted by the daily retention job.
-- The append-only guard stays in force for every other delete/update/truncate.
create or replace function public._admin_audit_immutable() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'DELETE'
     and coalesce(current_setting('pi_private.audit_retention', true), '') = 'on'
     and old.action like 'pi\_profile.%'
     and old.created_at < now() - interval '3 years' then
    return old;
  end if;
  raise exception 'admin_audit_log is append-only' using errcode = '42501';
end $$;

-- 10. Retention & nightly rollup pg_cron jobs (uses already-enabled pg_cron & pg_net; never installs new extensions)
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    begin perform cron.unschedule('pi-profile-purge-daily'); exception when others then null; end;
    perform cron.schedule(
      'pi-profile-purge-daily',
      '30 7 * * *',
      'select public.pi_profile_purge();'
    );

    if exists (select 1 from pg_extension where extname = 'pg_net') then
      begin perform cron.unschedule('pi-profile-rollup-nightly-est'); exception when others then null; end;
      begin perform cron.unschedule('pi-profile-rollup-nightly-edt'); exception when others then null; end;

      -- 07:00 UTC = 02:00 EST; 06:00 UTC = 02:00 EDT. Worker verifies America/New_York hour = 2.
      perform cron.schedule(
        'pi-profile-rollup-nightly-est',
        '0 7 * * *',
        $cron$
        select net.http_post(
          url := current_setting('app.settings.supabase_url', true) || '/functions/v1/pi-profile-rollup',
          headers := jsonb_build_object(
            'Content-Type', 'application/json',
            'Authorization', 'Bearer ' || current_setting('app.settings.service_role_key', true)
          ),
          body := '{"scheduled":true}'::jsonb,
          timeout_milliseconds := 55000
        );
        $cron$
      );
      perform cron.schedule(
        'pi-profile-rollup-nightly-edt',
        '0 6 * * *',
        $cron$
        select net.http_post(
          url := current_setting('app.settings.supabase_url', true) || '/functions/v1/pi-profile-rollup',
          headers := jsonb_build_object(
            'Content-Type', 'application/json',
            'Authorization', 'Bearer ' || current_setting('app.settings.service_role_key', true)
          ),
          body := '{"scheduled":true}'::jsonb,
          timeout_milliseconds := 55000
        );
        $cron$
      );
    end if;
  end if;
end $$;


-- 11. Pi profile copy/correction privacy requests wired into existing support_tickets + data_export_requests (45-day SLA)
do $$
declare
  v_cat_con text;
  v_src_con text;
begin
  if exists (
    select 1 from information_schema.tables
     where table_schema = 'public' and table_name = 'support_tickets'
  ) then
    -- Extend category CHECK to include 'privacy'
    select c.conname into v_cat_con
      from pg_constraint c
      join pg_class t on t.oid = c.conrelid
      join pg_namespace n on n.oid = t.relnamespace
     where n.nspname = 'public' and t.relname = 'support_tickets'
       and c.contype = 'c'
       and pg_get_constraintdef(c.oid) like '%category%'
     limit 1;
    if v_cat_con is not null then
      execute format('alter table public.support_tickets drop constraint %I', v_cat_con);
    end if;
    alter table public.support_tickets
      add constraint support_tickets_category_check
      check (category in ('bug', 'account', 'safety', 'billing', 'general', 'privacy'));

    -- Extend source CHECK to include 'privacy_request'
    select c.conname into v_src_con
      from pg_constraint c
      join pg_class t on t.oid = c.conrelid
      join pg_namespace n on n.oid = t.relnamespace
     where n.nspname = 'public' and t.relname = 'support_tickets'
       and c.contype = 'c'
       and pg_get_constraintdef(c.oid) like '%source%'
     limit 1;
    if v_src_con is not null then
      execute format('alter table public.support_tickets drop constraint %I', v_src_con);
    end if;
    alter table public.support_tickets
      add constraint support_tickets_source_check
      check (source in ('in_app_chat', 'contact_form', 'privacy_request'));

    alter table public.support_tickets
      add column if not exists related_export_request_id uuid,
      add column if not exists sla_due_at timestamptz;

    create index if not exists idx_support_tickets_privacy_due
      on public.support_tickets (sla_due_at asc)
      where category = 'privacy' and status <> 'resolved';
  end if;
end $$;

create or replace function public.submit_pi_privacy_request(
  p_request_type text,
  p_details text default null,
  p_related_export_id uuid default null
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_user record;
  v_ticket_id uuid;
  v_ticket_num bigint;
  v_due timestamptz := now() + interval '45 days';
  v_subject text;
  v_details text := nullif(btrim(coalesce(p_details, '')), '');
begin
  if v_uid is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;
  if p_request_type is null or p_request_type not in ('copy', 'correction') then
    raise exception 'invalid request type (must be copy or correction)' using errcode = '22023';
  end if;
  if v_details is not null and char_length(v_details) > 2000 then
    raise exception 'details too long (max 2000 chars)' using errcode = '22023';
  end if;

  select full_name, email into v_user from public.users where id = v_uid;
  v_subject := case
    when p_request_type = 'copy' then 'Pi profile copy request'
    else 'Pi profile correction request'
  end;

  insert into public.support_tickets (
    source, source_id, user_id, category, priority, status,
    subject, contact_email, contact_name,
    related_export_request_id, sla_due_at
  )
  values (
    'privacy_request', gen_random_uuid(), v_uid, 'privacy', 'normal', 'open',
    v_subject, v_user.email, v_user.full_name,
    p_related_export_id, v_due
  )
  returning id, ticket_number into v_ticket_id, v_ticket_num;

  if v_details is not null then
    insert into public.support_ticket_notes (ticket_id, author_id, body)
    values (v_ticket_id, v_uid, '[User request: ' || p_request_type || '] ' || left(v_details, 1900));
  end if;

  return jsonb_build_object(
    'ticket_id', v_ticket_id,
    'ticket_number', v_ticket_num,
    'request_type', p_request_type,
    'sla_due_at', v_due
  );
end;
$$;

create or replace function public.pi_admin_create_privacy_ticket(
  p_user_id uuid,
  p_contact_email text,
  p_request_type text,
  p_details text,
  p_related_export_id uuid default null
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_role text;
  v_ticket_id uuid;
  v_ticket_num bigint;
  v_due timestamptz := now() + interval '45 days';
  v_subject text;
  v_email text := nullif(btrim(coalesce(p_contact_email, '')), '');
  v_name text;
begin
  v_role := public.require_admin_role(array['super_admin', 'support'], false);
  perform public._require_pi_admin_aal2();
  if p_request_type is null or p_request_type not in ('copy', 'correction') then
    raise exception 'invalid request type' using errcode = '22023';
  end if;
  if p_user_id is null and v_email is null then
    raise exception 'user_id or contact_email required' using errcode = '22023';
  end if;
  if p_user_id is not null then
    select full_name, coalesce(v_email, email) into v_name, v_email from public.users where id = p_user_id;
  end if;
  v_subject := case
    when p_request_type = 'copy' then 'Pi profile copy request (email)'
    else 'Pi profile correction request (email)'
  end;

  insert into public.support_tickets (
    source, source_id, user_id, category, priority, status,
    subject, contact_email, contact_name,
    related_export_request_id, sla_due_at
  )
  values (
    'privacy_request', gen_random_uuid(), p_user_id, 'privacy', 'normal', 'open',
    v_subject, v_email, v_name,
    p_related_export_id, v_due
  )
  returning id, ticket_number into v_ticket_id, v_ticket_num;

  if nullif(btrim(coalesce(p_details, '')), '') is not null then
    insert into public.support_ticket_notes (ticket_id, author_id, body)
    values (v_ticket_id, (select auth.uid()), left(btrim(p_details), 2000));
  end if;

  insert into public.admin_audit_log(actor_id, actor_role, action, target_type, target_id, reason, meta)
  values (
    (select auth.uid()), v_role, 'pi_profile.privacy_ticket_created', 'support_tickets', v_ticket_id::text,
    'Staff logged hello@rhomeapp.io ' || p_request_type || ' request',
    jsonb_build_object('user_id', p_user_id, 'request_type', p_request_type, 'sla_due_at', v_due)
  );

  return jsonb_build_object('ticket_id', v_ticket_id, 'ticket_number', v_ticket_num, 'sla_due_at', v_due);
end;
$$;

create or replace function public.pi_admin_list_privacy_requests(
  p_status text default 'open',
  p_limit integer default 25,
  p_offset integer default 0
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_role text;
  v_result jsonb;
begin
  v_role := public.require_admin_role(array['super_admin'], false);
  perform public._require_pi_admin_aal2();
  with rows_all as (
    select t.id as ticket_id,
           t.ticket_number,
           t.source,
           t.user_id,
           coalesce(u.full_name, t.contact_name) as full_name,
           coalesce(u.email, t.contact_email) as email,
           t.status,
           t.priority,
           t.subject,
           t.related_export_request_id,
           t.created_at,
           t.resolved_at,
           coalesce(t.sla_due_at, t.created_at + interval '45 days') as sla_due_at,
           floor(extract(epoch from (coalesce(t.sla_due_at, t.created_at + interval '45 days') - now())) / 86400.0)::integer as days_remaining,
           case
             when t.status = 'resolved' then 'resolved'
             when coalesce(t.sla_due_at, t.created_at + interval '45 days') < now() then 'overdue'
             when coalesce(t.sla_due_at, t.created_at + interval '45 days') <= now() + interval '7 days' then 'due_soon'
             else 'on_track'
           end as sla_status,
           (p.user_id is not null) as has_pi_profile,
           p.version as profile_version,
           p.updated_at as profile_updated_at
      from public.support_tickets t
      left join public.users u on u.id = t.user_id
      left join pi_private.pi_user_profile p on p.user_id = t.user_id
     where t.category = 'privacy'
       and (p_status is null or p_status = 'all' or t.status = p_status)
  ), page as (
    select * from rows_all
     order by
       case when status = 'resolved' then 1 else 0 end asc,
       sla_due_at asc,
       created_at asc
     limit least(greatest(coalesce(p_limit, 25), 1), 50)
     offset greatest(coalesce(p_offset, 0), 0)
  )
  select jsonb_build_object(
    'total', (select count(*) from rows_all),
    'overdue_count', (select count(*) from rows_all where sla_status = 'overdue'),
    'due_soon_count', (select count(*) from rows_all where sla_status = 'due_soon'),
    'rows', coalesce((select jsonb_agg(to_jsonb(page)) from page), '[]'::jsonb)
  ) into v_result;

  return v_result;
end;
$$;

create or replace function public.pi_admin_fulfill_privacy_request(
  p_ticket_id uuid,
  p_reason text,
  p_resolution_note text default null
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_role text;
  v_t record;
begin
  v_role := public.require_admin_role(array['super_admin'], true);
  perform public._require_pi_admin_aal2();
  if p_reason is null or char_length(btrim(p_reason)) not between 10 and 500 then
    raise exception 'reason required (10-500 chars)';
  end if;

  select * into v_t from public.support_tickets where id = p_ticket_id and category = 'privacy' for update;
  if not found then
    raise exception 'privacy request ticket not found' using errcode = 'P0002';
  end if;

  update public.support_tickets
     set status = 'resolved',
         resolved_at = now(),
         updated_at = now()
   where id = p_ticket_id;

  if nullif(btrim(coalesce(p_resolution_note, '')), '') is not null then
    insert into public.support_ticket_notes (ticket_id, author_id, body)
    values (p_ticket_id, (select auth.uid()), left(btrim(p_resolution_note), 2000));
  end if;

  insert into public.admin_audit_log(actor_id, actor_role, action, target_type, target_id, reason, meta)
  values (
    (select auth.uid()), v_role, 'pi_profile.privacy_request_fulfilled', 'support_tickets', p_ticket_id::text,
    btrim(p_reason),
    jsonb_build_object('user_id', v_t.user_id, 'ticket_number', v_t.ticket_number, 'related_export_request_id', v_t.related_export_request_id)
  );

  return jsonb_build_object('ticket_id', p_ticket_id, 'status', 'resolved', 'resolved_at', now());
end;
$$;

revoke all on function public.submit_pi_privacy_request(text, text, uuid) from public, anon, authenticated;
revoke all on function public.pi_admin_create_privacy_ticket(uuid, text, text, text, uuid) from public, anon, authenticated;
revoke all on function public.pi_admin_list_privacy_requests(text, integer, integer) from public, anon, authenticated;
revoke all on function public.pi_admin_fulfill_privacy_request(uuid, text, text) from public, anon, authenticated;

grant execute on function public.submit_pi_privacy_request(text, text, uuid) to authenticated;
grant execute on function public.pi_admin_create_privacy_ticket(uuid, text, text, text, uuid) to authenticated;
grant execute on function public.pi_admin_list_privacy_requests(text, integer, integer) to authenticated;
grant execute on function public.pi_admin_fulfill_privacy_request(uuid, text, text) to authenticated;


create or replace function public.pi_admin_list_audit_log(
  p_query text default null,
  p_action text default 'all',
  p_from date default null,
  p_to date default null,
  p_limit integer default 25,
  p_offset integer default 0
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_role text;
  v_q text := nullif(lower(btrim(coalesce(p_query, ''))), '');
  v_result jsonb;
begin
  v_role := public.require_admin_role(array['super_admin'], false);
  perform public._require_pi_admin_aal2();
  with rows_all as (
    select l.id,
           l.created_at,
           l.actor_id,
           case when l.actor_role = 'system' then 'System' else coalesce(au.full_name, au.email, l.actor_id::text) end as actor_label,
           l.actor_role,
           l.action,
           l.target_type,
           l.target_id,
           coalesce(tu.full_name, tu.email, l.target_id) as target_label,
           l.reason,
           l.meta
      from public.admin_audit_log l
      left join public.users au on au.id = l.actor_id
      left join public.users tu on l.target_id ~* '^[0-9a-f-]{36}$' and tu.id = l.target_id::uuid
     where l.action like 'pi_profile.%'
       and (
         p_action is null or p_action = 'all'
         or (p_action = 'viewed' and l.action in ('pi_profile.view', 'pi_profile.list'))
         or (p_action = 'downloaded' and l.action = 'pi_profile.download')
         or (p_action = 'exported' and l.action = 'pi_profile.bulk_export')
         or (p_action = 'deleted' and l.action = 'pi_profile.deleted')
       )
       and (p_from is null or l.created_at >= (p_from::timestamp at time zone 'America/New_York'))
       and (p_to is null or l.created_at < ((p_to + 1)::timestamp at time zone 'America/New_York'))
       and (
         v_q is null
         or position(v_q in lower(coalesce(au.full_name,'') || ' ' || coalesce(au.email,'') || ' ' || coalesce(tu.full_name,'') || ' ' || coalesce(tu.email,'') || ' ' || coalesce(l.reason,''))) > 0
       )
  ), page as (
    select * from rows_all
     order by created_at desc, id desc
     limit least(greatest(coalesce(p_limit, 25), 1), 50)
     offset greatest(coalesce(p_offset, 0), 0)
  )
  select jsonb_build_object(
    'total', (select count(*) from rows_all),
    'rows', coalesce((select jsonb_agg(to_jsonb(page)) from page), '[]'::jsonb)
  ) into v_result;
  return v_result;
end;
$$;

revoke all on function public.pi_admin_list_audit_log(text, text, date, date, integer, integer) from public, anon, authenticated;
grant execute on function public.pi_admin_list_audit_log(text, text, date, date, integer, integer) to authenticated;

commit;
