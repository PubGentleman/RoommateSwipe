-- CTO-247: public opt-out from Rhome marketing email. Stores only keyed HMAC-SHA-256 of the normalized email.
-- Not applied to production by this change.
begin;

create schema if not exists private;

create schema if not exists extensions;
create extension if not exists pgcrypto with schema extensions;

create table private.marketing_email_optout_key (
  id boolean primary key default true check (id),
  secret bytea not null check (octet_length(secret) = 32)
);
alter table private.marketing_email_optout_key enable row level security;
revoke all on table private.marketing_email_optout_key from public, anon, authenticated, service_role;
insert into private.marketing_email_optout_key (id, secret)
values (true, extensions.gen_random_bytes(32));

create table public.marketing_email_optouts (
  email_hmac text primary key check (email_hmac ~ '^[0-9a-f]{64}$'),
  created_at timestamptz not null default now()
);
alter table public.marketing_email_optouts enable row level security;
revoke all on table public.marketing_email_optouts from public, anon, authenticated;
grant select, insert, update, delete on table public.marketing_email_optouts to service_role;

-- Shared normalization and keyed hashing. Not callable through the API.
create function private.marketing_email_normalize(p_email text) returns text
language sql immutable set search_path = '' as $$
  select lower(regexp_replace(coalesce(p_email, ''), '^[[:space:]\u0085\u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\ufeff]+|[[:space:]\u0085\u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\ufeff]+$', '', 'g'))
$$;

create function private.marketing_email_hmac(p_value text) returns text
language plpgsql stable security definer set search_path = '' as $$
declare v_secret bytea;
begin
  select k.secret into v_secret from private.marketing_email_optout_key k where k.id;
  if v_secret is null then
    raise exception 'Marketing email opt-out key is missing';
  end if;
  return encode(extensions.hmac(pg_catalog.convert_to(p_value, 'UTF8'), v_secret, 'sha256'), 'hex');
end $$;
revoke all on function private.marketing_email_normalize(text) from public, anon, authenticated, service_role;
revoke all on function private.marketing_email_hmac(text) from public, anon, authenticated, service_role;

create table private.marketing_email_optout_throttle (
  caller_key text primary key,
  window_start timestamptz not null default now(),
  hits integer not null default 0
);
create index marketing_email_optout_throttle_window_idx on private.marketing_email_optout_throttle (window_start);
alter table private.marketing_email_optout_throttle enable row level security;
revoke all on table private.marketing_email_optout_throttle from public, anon, authenticated, service_role;

create function public.invite_optout(email text) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_email text;
  v_hash text;
  v_headers json;
  v_ip text;
  v_key text;
  v_hits integer;
  v_global integer;
  v_now timestamptz := now();
begin
  begin
    v_headers := nullif(current_setting('request.headers', true), '')::json;
  exception when others then
    v_headers := null;
  end;
  v_ip := coalesce(
    nullif(btrim(v_headers->>'cf-connecting-ip'), ''),
    nullif(btrim(split_part(coalesce(v_headers->>'x-forwarded-for', ''), ',', 1)), ''),
    'unknown'
  );
  v_key := private.marketing_email_hmac('ip:' || v_ip);

  delete from private.marketing_email_optout_throttle t where t.window_start < v_now - interval '1 hour';

  insert into private.marketing_email_optout_throttle as t (caller_key, window_start, hits)
  values (v_key, v_now, 1)
  on conflict (caller_key) do update
    set hits = case when t.window_start <= v_now - interval '10 minutes' then 1 else least(t.hits, 1000000) + 1 end,
        window_start = case when t.window_start <= v_now - interval '10 minutes' then v_now else t.window_start end
  returning t.hits into v_hits;

  if v_hits > 10 then
    return jsonb_build_object('ok', false, 'status', 'rate_limited');
  end if;

  v_email := private.marketing_email_normalize($1);
  if length(v_email) > 254 or v_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' then
    return jsonb_build_object('ok', false, 'status', 'invalid_email');
  end if;

  -- Global ceiling limits storage abuse from many addresses.
  insert into private.marketing_email_optout_throttle as t (caller_key, window_start, hits)
  values ('global', v_now, 1)
  on conflict (caller_key) do update
    set hits = case when t.window_start <= v_now - interval '10 minutes' then 1 else least(t.hits, 1000000) + 1 end,
        window_start = case when t.window_start <= v_now - interval '10 minutes' then v_now else t.window_start end
  returning t.hits into v_global;

  if v_global > 1000 then
    return jsonb_build_object('ok', false, 'status', 'rate_limited');
  end if;

  v_hash := private.marketing_email_hmac('email:' || v_email);
  insert into public.marketing_email_optouts (email_hmac) values (v_hash)
  on conflict (email_hmac) do nothing;

  -- Never checks accounts: existing and unknown emails receive the same response.
  return jsonb_build_object('ok', true, 'status', 'received');
end $$;

create function public.is_marketing_email_opted_out(email text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.marketing_email_optouts o
    where o.email_hmac = private.marketing_email_hmac('email:' || private.marketing_email_normalize($1))
  );
$$;

alter function public.invite_optout(text) owner to postgres;
alter function public.is_marketing_email_opted_out(text) owner to postgres;

revoke all on function public.invite_optout(text) from public, anon, authenticated;
revoke all on function public.is_marketing_email_opted_out(text) from public, anon, authenticated;
grant execute on function public.invite_optout(text) to anon, authenticated, service_role;
grant execute on function public.is_marketing_email_opted_out(text) to service_role;

commit;
