# Supabase migrations — read before touching production

**Do NOT run `supabase db push`, `supabase migration repair`, or `supabase db reset` against production (`lnjupgvvsbdooomvdjho`).**
**Do NOT edit `supabase_migrations.schema_migrations` in production.**

The repo's migration files and production's migration history do not line up one-to-one.
Production `supabase_migrations.schema_migrations` (172 rows, history starts 2026-12-01) is the
source of truth for what ran. Many changes that are live in production were applied directly
(via the management API / SQL editor) and are recorded under different version numbers, or not
recorded at all. A `db push` would try to replay repo files that are already live, including
legacy files, retired features, and a purge script that must never run.

Audit date: Dec 25, 2026 (CTO-117 read-only audit, updated by CTO-120 repo cleanup).

## What is in this folder

| Location | Meaning |
|---|---|
| `supabase/migrations/*.sql` (top level) | Migrations from Dec 1, 2026 onward. Most are recorded in production history under the same version. Some are recorded under a different version, and some are live but unrecorded (see below). |
| `supabase/migrations/rollbacks/` | Rollback scripts. Never applied automatically. |
| `supabase/migrations/archive/legacy-baseline/` | Numbered `001`–`128` files (including `020`) plus early `20261130*` files. Applied before migration history began, or later superseded. Kept for reference only. **Never replay.** |
| `supabase/migrations/archive/retired-do-not-reapply/` | `017_agent_matchmaker`, `073_agent_placement_feedback`, `20261130000600_plan_catalog`. Their tables no longer exist because the features were retired or replaced. **Never re-apply.** |
| `supabase/migrations/archive/do-not-run/` | `20261130000900_purge_cultural_openness.sql.DO_NOT_RUN`. Intentionally never run; needs Errol's explicit approval, and its target column no longer exists. |
| `supabase/drafts/` | Draft SQL. Several drafts were later applied to production (see below). |

The Supabase CLI only reads `*.sql` files directly inside `supabase/migrations/`, so files in
`archive/` and `rollbacks/` are not picked up as migrations. That is a safety net, not permission
to run `db push`.

## Production baseline (172 recorded migrations)

- First recorded: `20261201134312 what_i_do`. Last recorded: `20261224203725 cleanup_1224f_user_ai_memory_rls`.
- 147 recorded migrations have no repo file with the same version. Their SQL is preserved in
  `supabase_migrations.schema_migrations.statements`. 59 of them are identical to files under
  `supabase/drafts/`; 16 are identical to repo files under a different version.

### Top-level repo files recorded under a different version
- `20261130000970_what_i_do` → DB `20261201134312`
- `20261201210000_users_soft_delete` → DB `20261202010048`
- `20261201213000_matches_listing_id` → DB `20261202010439`
- `20261201220000_contact_messages_beta_waitlist` → DB `20261202010605`
- `20261201230000_groups_beta_core` → DB `20261202011220`
- `20261201231000_groups_beta_followups` → DB `20261202011241`
- `20261201232000_group_invite_code_get_respects_disable` → DB `20261202011628`
- `20261202000000_create_listing_inquiry_group` → DB `20261202013623`
- `20261202000100_groups_source_group_id` → DB `20261202013712`
- `20261202020100_fix_set_my_host_setup_license_status` → DB `20261202014619`
- `20261202020200_signup_role_whitelist_matches_check` → DB `20261202014643`
- `20261202030000_admin_users_audit` → DB `20261202020108`
- `20261202030100_admin_rpcs` → DB `20261202020111`
- `20261202040000_lock_subscriptions_client_writes` → DB `20261202023845`
- `20261202050000_payments_owner_attestation` → DB `20261202025137`
- `20261202060000_affiliate_hold_no_license_limits` → DB `20261202050336`
- `20261130000300_listing_fair_housing_gate` → DB `20261202201931 step14_61_listing_fair_housing_gate`
- `20261202020000_lock_trust_billing_columns` → DB `20261202014500`

### Live in production but NOT recorded in schema_migrations
Verified by checking the objects and function bodies in production on Dec 25, 2026:
- `20261224220000_admin_phase1_tickets_controls_listings.sql`
- `20261224230000_tighten_report_evidence_storage_rls.sql`
- `20261225010000_super_interest_monthly_allowance.sql` (was named `..._NOT_APPLIED.sql`)
- `20261225110000_accept_agent_offers_default_false.sql` (was named `..._NOT_APPLIED.sql`; `users.accept_agent_offers` default is `false`)
- `20261225140000_admin_phase2_products_ticket_email_legacy_rls.sql` (`admin_product_configs` and `admin_list_product_configs` exist)

Recording these in `schema_migrations` would be a production history write and needs separate approval.

### Drafts that are live in production (renamed to `*_APPLIED_IN_PROD.sql`)
- `drafts/191_host_roommate_profile_APPLIED_IN_PROD.sql` = DB `20261215071339 draft191_host_roommate_profile` (identical)
- `drafts/192_livein_host_matching_APPLIED_IN_PROD.sql` = DB `20261215071344 draft192_livein_host_matching` (identical)
- `drafts/193_matching_gaps_APPLIED_IN_PROD.sql` = DB `20261215071349 draft193_matching_gaps` (identical)
- `drafts/194_group_joiners_APPLIED_IN_PROD.sql` = DB `20261215071354 draft194_group_joiners` (identical)
- `drafts/195_rooms_for_rent_APPLIED_IN_PROD.sql` = DB `20261215071359 draft195_rooms_for_rent` (identical)
- `drafts/gender-1224/196_gender_optin_nonbinary_APPLIED_IN_PROD.sql` (function bodies match live)
- `drafts/state-terms-1225/197_user_state_terms_acceptances_APPLIED_IN_PROD.sql` (live; its `enforce_state_listing_terms` was later replaced by 198)
- `drafts/state-terms-1225/198_enforce_state_terms_admin_rbac_APPLIED_IN_PROD.sql` (live body matches)
- `drafts/pass14-polish-1225/199_get_public_feature_flags_APPLIED_IN_PROD.sql` (live body matches)

Still not applied: `drafts/190_rooms_for_rent_PROPOSED_NOT_APPLIED.sql` (`listings.room_pricing_mode` does not exist; superseded by draft 195).

## Rules for new database changes
1. Get explicit approval before any production schema change.
2. Apply approved SQL deliberately (management API / SQL editor), then verify the objects.
3. Add the matching file to `supabase/migrations/` with an accurate name. Do not put `NOT_APPLIED` in the name of something that is live.
4. Never "fix" history with `db push` or `migration repair` on production. Test any history reconciliation on a local copy first.
