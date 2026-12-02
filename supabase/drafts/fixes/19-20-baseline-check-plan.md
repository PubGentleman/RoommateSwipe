# Baseline-count check plan for drafts 19 and 20 (Dec 2 2026, ET)

Neither draft is applied. Both ship with `.sql` (draft), `.rollback.sql` and `.test_always_aborts.sql`.

## What already ran (read-only / always-aborting only, no persistent write)
| Draft | Test | Result | Fixtures |
|---|---|---|---|
| 19 groups address visibility | `19_groups_address_visibility.test_always_aborts.sql` | 15 of 15 PASS (baseline hole reproduced, then closed) | 6 temporary auth users, 4 groups, 2 members, 1 invite; all rolled back by the final RAISE |
| 20 service writes skip restricted | `20_service_writes_skip_restricted.test_always_aborts.sql` | 18 of 18 PASS (3 baseline holes reproduced, then closed) | 4 temporary auth users, 1 pi_auto_group, notifications, scores, suggestions; all rolled back |

The first run of each found one bug in the test or draft, fixed before the clean run: draft 20 referenced `new.type` on tables that have no `type` column (now reads `to_jsonb(new) ->> 'type'`); draft 19 test expected staff to see non-discoverable groups they are not in (they do not, that is existing behavior, test corrected).

## Baseline check after the tests (done, read-only)
- 161 of 161 table row counts (public, auth, storage) equal `applied/step5-baseline.json`: no differences. Saved as `applied/step6-after-19-20-tests.json`.
- Catalog: 0 policies named `groups_address_visibility`, 0 triggers `restricted_service_guard`, 0 functions `restricted_service_write_guard`, 0 leftover `zz19-%` / `zz20-%` users.

## Plan for the REAL apply (needs Elon's approval; not done)
Before: (1) take `select count(*)` of the same 161 tables, save as `applied/step8-before-all-counts.json`; (2) save `pg_policies` for `groups` and `pg_trigger` for the 4 tables; (3) confirm drafts 17 and 18 are still applied (`private.is_staff`, `private.is_restricted` exist).
Apply: draft 19, then re-run the 161-table count (expect NO change: the draft has no data change), then draft 20, then count again (expect NO change). The only tolerated drift is real sign-ups (users, profiles, auth.users, notifications) that arrived meanwhile; any other table that moves is a stop.
After each: run the matching `.test_always_aborts.sql` again (now the baseline B-lines are expected to FAIL on the "hole" because the fix is live: that proves it is active; A-lines must all PASS).
Rollback order: 20 then 19 (independent, either order is safe). Rollbacks are one `drop policy` / `drop trigger` + `drop function` each, no data touched.
Smoke after apply (renter test account): browse open groups (list_open_groups still works), open own group, accept an invite, receive a normal notification; with a paused test account confirm no notification row appears when a function targets it.
