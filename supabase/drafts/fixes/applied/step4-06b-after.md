# Step 4 / draft 06b AFTER, Wed Dec 2, 2026 ET. Migration `step4_06b_match_pair_unique` applied. Result: APPLIED, no rollback.
- Live index: `CREATE UNIQUE INDEX matches_pair_unique_idx ON public.matches USING btree (LEAST(user_id_1, user_id_2), GREATEST(user_id_1, user_id_2))`.
- Live 33-check match suite (aborting transaction): 33/33 PASS, including M11 reverse-order duplicate now rejected (23505), the cold -> mutual upgrade without duplicate, forged mutual denied, notifications, guard.
- Counts: auth.users 395, users 393, profiles 241, subscriptions 393, usage_tracking 393, listings 1; matches 0, notifications 108.
- Advisors: security identical; performance identical (see W.12).
