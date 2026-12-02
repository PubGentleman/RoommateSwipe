# Step 2 / draft 04 AFTER: APPLIED as migration `step2_04_missing_rpcs_votes_daily_actions`
- Functions created (all SECURITY DEFINER, search_path=public): consume_daily_action(text), increment_vote_count(uuid,int), record_listing_view(uuid,uuid): anon EXECUTE = false, authenticated = true; sync_shortlist_vote_count(): nobody can execute (trigger only).
- Trigger trg_sync_shortlist_vote_count enabled on group_shortlist_votes.
- group_shortlist_votes now has only the 4 member-scoped policies (4 permissive duplicates dropped; 0 vote rows existed).
- profiles.commute_address (text) added; anon and authenticated have NO column SELECT on it; other profile columns unchanged.
- Counts 395/393/241/393 unchanged; vote / counter / listing_view rows 0/0/0 (no data written).
- Unverified: calling the RPCs as a real signed-in user (they write rows, so I did not exercise them); that get_my_profile() returns the new column (the app reads it via that RPC; if it does not, the questionnaire value saves but is not read back until get_my_profile is updated).
