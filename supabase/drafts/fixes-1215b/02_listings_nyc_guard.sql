-- fixes-1215b 02: NYC-only listing addresses (server side) + published_at on publish.
-- Additive only: two new functions + two new BEFORE triggers on public.listings. No data is changed.
-- * The NYC check runs on INSERT and on UPDATE only when city/state/zip_code actually change, so existing rows
--   (even a non-NYC one) can still be edited, paused or unpublished without touching the address.
-- * A draft with no location yet (blank zip, state blank or 'TBD', city blank or 'TBD') is allowed.
-- * published_at is stamped the first time a listing goes live (is_active false/new -> true) and is never overwritten.

create or replace function public.is_nyc_zip(p_zip text)
returns boolean
language sql
immutable
set search_path to ''
as $$
  select case
    when coalesce(btrim(p_zip), '') ~ '^[0-9]{5}(-[0-9]{4})?$' then (
      with z as (select substr(btrim(p_zip), 1, 5)::int as z)
      select (z between 10001 and 10299)      -- Manhattan
          or (z between 10301 and 10314)      -- Staten Island
          or (z between 10451 and 10475)      -- Bronx
          or z in (11004, 11005)              -- Queens (Glen Oaks / Floral Park, NYC side)
          or (z between 11101 and 11120)      -- Queens (Long Island City)
          or (z between 11201 and 11256)      -- Brooklyn
          or (z between 11351 and 11499)      -- Queens
          or (z between 11690 and 11697)      -- Queens (Rockaways)
      from z)
    else false
  end
$$;

grant execute on function public.is_nyc_zip(text) to anon, authenticated;

create or replace function private.listings_nyc_guard()
returns trigger
language plpgsql
set search_path to ''
as $$
declare
  v_zip text := btrim(coalesce(new.zip_code, ''));
  v_state text := upper(btrim(coalesce(new.state, '')));
  v_city text := lower(btrim(coalesce(new.city, '')));
  v_msg constant text := 'Rhome is NYC-only for now. Use an address in Manhattan, Brooklyn, Queens, the Bronx or Staten Island.';
begin
  if v_state = 'TBD' then v_state := ''; end if;   -- the web wizard saves 'TBD' for a draft with no state yet
  if tg_op = 'UPDATE'
     and new.city is not distinct from old.city
     and new.state is not distinct from old.state
     and new.zip_code is not distinct from old.zip_code then
    return new;
  end if;
  -- Draft with no location yet.
  if v_zip = '' and v_state = '' and v_city in ('', 'tbd') then
    return new;
  end if;
  if v_state <> '' and v_state not in ('NY', 'NEW YORK') then
    raise exception '%', v_msg using errcode = '23514';
  end if;
  if v_zip <> '' then
    if not public.is_nyc_zip(v_zip) then
      raise exception '%', v_msg using errcode = '23514';
    end if;
    return new;
  end if;
  -- No ZIP: the city must be NYC or one of its boroughs.
  if v_city not in ('', 'tbd', 'new york', 'new york city', 'nyc', 'manhattan', 'brooklyn', 'queens', 'bronx', 'the bronx', 'staten island') then
    raise exception '%', v_msg using errcode = '23514';
  end if;
  return new;
end $$;

drop trigger if exists listings_nyc_guard on public.listings;
create trigger listings_nyc_guard
  before insert or update of city, state, zip_code on public.listings
  for each row execute function private.listings_nyc_guard();

create or replace function private.listings_set_published_at()
returns trigger
language plpgsql
set search_path to ''
as $$
begin
  if new.is_active is true and new.published_at is null
     and (tg_op = 'INSERT' or old.is_active is distinct from true) then
    new.published_at := now();
  end if;
  return new;
end $$;

drop trigger if exists listings_set_published_at on public.listings;
create trigger listings_set_published_at
  before insert or update of is_active on public.listings
  for each row execute function private.listings_set_published_at();
