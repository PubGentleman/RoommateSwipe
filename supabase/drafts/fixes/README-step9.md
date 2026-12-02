# Step 9 index (Dec 2 2026, ET): last-name privacy, photos stage 1/2, SignUp fix
Main document: `plan-step9-last-names-and-photos.md`. Drafts 19 and 20 and README.md were not touched (CTO-27 is applying them).
Drafts 21 to 28 (draft, `.rollback.sql`, `.test_always_aborts.sql` each): 21 display_name_business, 22 slugs_and_host_names, 23 admin_user_names_rpc, 24 revoke_last_name_full_name_C (DO NOT APPLY), 25 member_name_columns, 26 min_app_version, 27 storage_stage1_chat_private, 28 storage_stage2_profile_photos_private.
Earlier docs: `plan-last-name-privacy.md` (superseded by the step 9 plan where they differ), `options-public-photo-buckets.md`, `19-20-baseline-check-plan.md`.
Count evidence: `applied/step9-after-21-28-tests-all-counts.json` (161 of 161 equal to `applied/step8-final-all-counts.json`).
Code: branch `role-separation-privacy` in /workspace/roommateswipe-privacy.
