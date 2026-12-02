-- 06b: one match row per pair of users, in either order.
-- matches already has UNIQUE (user_id_1, user_id_2) (ordered), so (A,B) and (B,A) could both exist.
-- Safe only while no pair is duplicated (matches had 0 rows when applied).
create unique index if not exists matches_pair_unique_idx
  on public.matches (least(user_id_1, user_id_2), greatest(user_id_1, user_id_2));
