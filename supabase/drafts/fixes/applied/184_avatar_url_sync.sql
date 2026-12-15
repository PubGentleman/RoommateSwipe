-- Draft 184 (Dec 14 2026, NOT applied). Keep users.avatar_url in sync with profiles.photos[1].
-- 1) Backfill: set users.avatar_url from profiles.photos[1] ONLY where avatar_url is null and photos[1] is an http(s) URL.
--    Live read-only count on Dec 14 2026: 26 rows (1 host = CTO test host f123d9d9, 25 renters).
--    Every touched id is recorded in private.avatar_backfill_184 so the rollback can undo exactly those rows.
-- 2) Trigger: when a profile's first photo changes to an http(s) URL, copy it to users.avatar_url.
--    Covers every client path (web/phone, host/renter onboarding, edit profile) even on older app builds.
-- Not touched: 115 accounts whose avatar_url is a phone-local file:// path (unrecoverable; the app now treats those as no photo).
begin;

create table if not exists private.avatar_backfill_184 (
  user_id uuid primary key,
  old_avatar_url text,
  new_avatar_url text not null,
  at timestamptz not null default now()
);
revoke all on private.avatar_backfill_184 from public, anon, authenticated;

with c as (
  select u.id, p.photos[1] as photo
    from public.users u join public.profiles p on p.user_id = u.id
   where u.avatar_url is null and p.photos[1] ~* '^https?://'
), rec as (
  insert into private.avatar_backfill_184 (user_id, old_avatar_url, new_avatar_url)
  select id, null, photo from c
  on conflict (user_id) do nothing
  returning user_id, new_avatar_url
)
update public.users u set avatar_url = rec.new_avatar_url
  from rec where u.id = rec.user_id and u.avatar_url is null;

create or replace function private.trg_sync_avatar_from_photos() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.photos is not null and new.photos[1] ~* '^https?://'
     and (tg_op = 'INSERT' or old.photos is null or old.photos[1] is distinct from new.photos[1]) then
    update public.users set avatar_url = new.photos[1]
     where id = new.user_id and avatar_url is distinct from new.photos[1];
  end if;
  return null;
exception when others then
  return null; -- never block a profile save
end $$;
revoke all on function private.trg_sync_avatar_from_photos() from public, anon, authenticated;

drop trigger if exists sync_avatar_from_photos on public.profiles;
create trigger sync_avatar_from_photos after insert or update of photos on public.profiles
  for each row execute function private.trg_sync_avatar_from_photos();

select count(*) as backfilled from private.avatar_backfill_184;
commit;
