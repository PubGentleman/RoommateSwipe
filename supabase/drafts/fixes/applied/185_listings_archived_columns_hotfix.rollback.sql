alter table public.listings drop column if exists archived_at, drop column if exists is_archived;
notify pgrst, 'reload schema';
