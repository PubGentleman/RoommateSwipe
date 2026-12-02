-- Rollback for 52_roommate_gender_filter_rpc.sql (DRAFT): drops the RPC and its helper functions. No tables or data are touched.
-- If the app build that calls the RPC is live and draft 37 is applied, opted-in decks become empty after this rollback (the app fails closed). Roll back draft 37 or the app first.
drop function if exists public.filter_roommate_candidates(uuid[], uuid, text);
drop function if exists private.roommate_pair_gender_ok(boolean, text, text, boolean, text, text);
drop function if exists private.gender_pref_allows(text, text, text);
drop function if exists private.norm_gender_pref(text);
drop function if exists private.norm_self_gender(text);
