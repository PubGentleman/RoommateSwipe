# Paid renter plans (Plus $14.99 / Elite $29.99), branches renter-plans-1214 then renter-plans-1215 (Elite features)

Status: built locally and **switched OFF**. Nothing has been deployed, applied, pushed or created in Apple, RevenueCat or Stripe.

## The rule (Errol, Dec 14 2026, 11:21 PM and 11:31 PM ET)
- **Free for every renter**, whether they want a whole apartment or roommates: browsing all apartments, "I'm Interested" on any listing (entire, room or shared room), host inquiry chats and listing groups, and every other renter-to-host contact. The existing anti-spam daily limits still apply. **Renter-to-host contact is never gated.** Free renters see a blurred Roommates deck that leads to the paywall.
- **Plus, $14.99 a month:** 50 roommate swipes a day; unlimited matches and roommate 1:1 chats, including sharing a phone number or email; create or join 1 active roommate group, with group chat; Pi AI matching and chat, 25 requests a day, with match highlights; basic filters (budget, move-in date, neighborhood).
- **Elite, $29.99 a month:** unlimited swipes plus undo on the last swipe; See who liked you; unlimited groups; Pi with full insights and the compatibility breakdown, 200 requests a day; priority placement in the deck; 1 free profile boost a month; advanced filters (verified only, lifestyle, pets, schedule); read receipts.
- Hosts, agents, companies and staff (`admin_users`) are not affected, **except a host who turned on a roommate profile** (below).

## Hosts with a roommate profile (INTEGRATION POINT with branch host-roommate-profile-1214, not merged)
Every roommate gate treats a user as a renter when `role = 'renter'` OR (`role = 'host'` AND `users.roommate_profile_visible = true`). The column comes from draft 191 on that branch and is **not applied yet**; until it exists every host stays exempt.
- SQL: `private.is_renter(uid)` in 01 reads the column through `to_jsonb(u) ->> 'roommate_profile_visible'`, so the draft runs with or without it. `renter_tier()` returns `exempt` for any non-renter.
- Edge functions: `countsAsRenterForRoommateGates()` in `_shared/renterPaywall.ts` (same name and rule as `_shared/hostRoommate.ts` on that branch; when both land, keep one and re-export it). `readRoleRow()` in `renterPaywallServer.ts` retries with `role` only when the column is missing.
- App: `fetchRoleRows()` in `services/renterPaywallService.ts` does the same fallback.
- Chats: a cold (host inquiry) thread with a host stays free; a mutual / super-interest (roommate) thread with an opted-in host is a roommate chat.
- Paid hosts can hold Plus/Elite (03): renter plans live in their own table `renter_plan_subscriptions`, so a host on a Starter/Pro/Business plan can buy Plus or Elite on web (Stripe) or in the app (RevenueCat) without the old 409, and their host plan, `users.host_plan` and host-plan gating are untouched.
- Monthly Elite boost for opted-in hosts (03): `apply_paid_profile_boost` also accepts `role = 'host'` with `roommate_profile_visible = true`, read through the same `to_jsonb` check, so it is refused for hosts until draft 191's column exists and the host opts in.

## The master switch
| Layer | Name | Default | Effect |
|---|---|---|---|
| Server (the real switch) | `public.app_config` row `renter_paywall_enabled` | `false` | DB triggers and Edge Functions enforce only when true |
| Client mirror | `EXPO_PUBLIC_RENTER_PAYWALL_ENABLED=true` | unset (OFF) | Shows locks and paywalls. It also needs the server to report enabled through `my_renter_access()` |

OFF on either side means today's app. Entitlement is the real `subscriptions` row: plan `plus` or `elite` with status `active` or `trialing` (or `cancelling` until `current_period_end`). `BETA_MODE` (`constants/betaConfig.ts`) still makes the old helpers treat everyone as Elite, but the paywall never reads it. Leaving BETA_MODE on does not unlock paid features when the switch is ON.

## Files
- `01_renter_paywall_DRAFT.sql`: switch row (OFF), helpers, 9 `renter_paywall_guard` triggers, and `public.my_renter_access()`
- `01_renter_paywall_DRAFT.rollback.sql`: removes all of it
- `02_elite_features_DRAFT.sql` (run after 01): server side of the Elite extras, all inert while the switch is OFF:
  - priority placement: `public.roommate_priority_ids(uuid[])` (Elite candidates among the ids; empty when OFF). The app deck, the web Best Match sort and `pi-rerank-deck` move those people up at most 3 places (`promotePriority`, `pricing.ts priorityLift`); nobody new is added and boosted people stay first.
  - monthly free boost: table `renter_elite_boost_grants`, `private.grant_elite_monthly_boosts()` (pg_cron `grant-elite-monthly-boosts` at 05:10 UTC on the 1st), `get_my_elite_boost()`, `claim_my_elite_boost()` (reuses `apply_paid_profile_boost`, 24h, price 0, key `elite_monthly:<user>:<YYYY-MM>`; one per New York month, second claim refused)
  - See who liked you: RESTRICTIVE policy `renter_paywall_hide_likes` on `interest_cards` (non-Elite renters cannot read who liked them unless it is a Super Interest or already a match) and `my_hidden_like_count()` for the "3 people liked you" line
  - Undo: `public.undo_last_swipe()` becomes an Elite-checking wrapper around the original body (moved to `private.undo_last_swipe_base`)
  - Read receipts: when the sender is not Elite, a reader's read is stored in `direct_chat_reads` instead of on the message (trigger `renter_paywall_receipts`), and `my_direct_unread_counts(uuid[])` gives correct unread counts (the app falls back to the old `read = false` count before 02 is applied)
  - `my_renter_access()` (01) now also returns `swipes_today` / `swipe_limit` for the Plus counter
- `02_elite_features_DRAFT.rollback.sql`: removes 02 and restores the original undo (run before 01's rollback)
- `03_renter_plan_subscriptions_DRAFT.sql` (run after 02): renter plans tracked separately from host plans:
  - table `public.renter_plan_subscriptions` (one row per user: plan plus/elite, status, provider stripe/revenuecat, period end, Stripe ids, store product id). Users can read their own row only; only the service role writes, through `public.apply_renter_plan_subscription(...)` (per-user lock; returns `stripe_managed` when an App Store event arrives while a Stripe renter plan is live, `other_subscription_active` for a stale Stripe subscription, else `applied`)
  - `private.renter_tier()` and `private.grant_elite_monthly_boosts()` read that table plus any legacy plus/elite row on `subscriptions` (there are none today; all 399 rows are basic). `public.subscriptions`, `apply_provider_subscription`, `users.host_plan` / `premium_until` are not touched
  - `apply_paid_profile_boost` redefined from the live body with one change: opted-in hosts are allowed (tolerant column check)
  - Edge side: `stripeEvents.ts` sends `plan_type = 'renter'` subscriptions to the new RPC (never to `apply_provider_subscription`); `revenuecatEvents.ts` sends `plus`/`elite` entitlements and the `rhome_plus_monthly` / `rhome_elite_monthly` products to it and host entitlements to the old path (both when both are present); `billing.ts resolveRenterPurchase` refuses only a second live renter plan; `renterPaywallServer.ts` reads both sources. If 03 is not applied yet, the code falls back to the old single-row rule (the table-missing error is detected)
- `03_renter_plan_subscriptions_DRAFT.rollback.sql`: restores 01's tier, 02's grant job and the live boost function, then drops the RPC and the table. **Export `renter_plan_subscriptions` first if anyone has bought**: the rows are lost and those buyers would read as free. Run before 02's rollback.

## Elite / Plus pieces in the app (all hidden while the client switch is OFF)
- Swipe counter pill (`RenterSwipeCounter`): Plus "37 of 50 swipes left today" (link to Elite at 0), Elite "Unlimited swipes"; phone Roommates and web Roommates
- Pets and schedule filters (`utils/advancedRoommateFilters.ts`): phone filter sheet and web "More Filters"; Elite-locked for Plus; blank profile answers are kept
- Free monthly boost card (`EliteBoostCard`) on Boost your profile (web and app)
- "N people liked you" line above the blurred Who liked you page
- Web chat "Sent / Read" under your own 1:1 messages for Elite (live via a realtime UPDATE subscription)
- Undo refused by the server opens the Elite paywall

## External setup (Errol, in the dashboards; the IDs match the code)
### 1. App Store Connect
1. My Apps → Rhome → Subscriptions. Create a subscription group, for example "Rhome Renter Plans". Plus and Elite go in the **same group** so people can upgrade and downgrade.
2. Add the auto-renewable subscription **`rhome_plus_monthly`**: 1 month, US $14.99, display name "Rhome Plus".
3. Add **`rhome_elite_monthly`**: 1 month, US $29.99, display name "Rhome Elite". Rank it above Plus in the group.
4. For each one, add localization, a review screenshot (the paywall) and review notes. Then attach both to the next app version you submit.
5. Make sure the app's description or metadata has links to the Terms of Use (EULA) and the Privacy Policy (guideline 3.1.2).

### 2. RevenueCat (project already used by `lib/revenueCat.ts`)
1. Products: import `rhome_plus_monthly` and `rhome_elite_monthly` from App Store Connect.
2. Entitlements: **`plus`** gets `rhome_plus_monthly`. **`elite`** gets `rhome_elite_monthly`. Don't attach Plus to the elite entitlement.
3. Offering: **`renter_plans`**, with packages Monthly Plus (`rhome_plus_monthly`) and Monthly Elite (`rhome_elite_monthly`). The code finds packages by product id.
4. Webhook: already points at the `revenuecat-webhook` Edge Function with `REVENUECAT_WEBHOOK_SECRET`. Confirm it is enabled for production and sandbox. After 03 the handler writes entitlements `plus` and `elite` (and the renter products) to `renter_plan_subscriptions`, separate from host plans on `subscriptions`.

### 3. Stripe (web only)
1. Create the product "Rhome Plus" with a recurring monthly USD 14.99 price, and "Rhome Elite" with a recurring monthly USD 29.99 price.
2. Optional: set Supabase Edge secrets `STRIPE_PRICE_RENTER_PLUS_MONTHLY` and `STRIPE_PRICE_RENTER_ELITE_MONTHLY` to those price ids. Without them, checkout builds the same price inline from `pricing.ts`.
3. Customer portal: allow cancelling (at period end) and switching between the two prices.
4. Webhook: the existing endpoint needs `customer.subscription.created/updated/deleted`. Renter checkouts carry `metadata.plan_type = 'renter'`. That is the only way the webhook accepts plan plus or elite.

## Switch-on: preview first, then production
**Preview / staging**
1. Do the dashboard setup above, using sandbox / test mode first.
2. Apply `01_renter_paywall_DRAFT.sql`, then `02_elite_features_DRAFT.sql`, then `03_renter_plan_subscriptions_DRAFT.sql`, with the switch still `false`. They change nothing while off (the unread RPC returns the same counts as today). Check the cron job exists: `select jobname, schedule from cron.job where jobname = 'grant-elite-monthly-boosts';`
3. Deploy the changed Edge Functions: `create-checkout-session`, `pi-rerank-deck`, `pi-match-insight`, `pi-parse-preferences`, `ai-match-assistant`, `ai-assistant`, `explain-match`, `ai-ask-about-profile`, `generate-group-suggestions`, `pi-auto-assemble`, `stripe-webhook`, `revenuecat-webhook`. They share `_shared/billing.ts`, `pricing.ts`, `renterPaywall.ts`, `renterPaywallServer.ts`, `stripeEvents.ts` and `revenuecatEvents.ts`. Apply 03 **before** deploying the webhooks (the code falls back if it is missing, but renter purchases are then refused for paid hosts and renter webhook events fail until the RPC exists). They behave as today while the row is false.
4. Build a preview (web preview and EAS preview channel, batched into **one** build, only with Errol's ok) with `EXPO_PUBLIC_RENTER_PAYWALL_ENABLED=true`.
5. Turn it on for the test: `update public.app_config set value = true, updated_at = now() where key = 'renter_paywall_enabled';`
   This is global. Run it during a quiet window, or keep it on only for the length of the test.
6. Test with a free renter, a sandbox Plus buyer and a sandbox Elite buyer: blurred deck, 402 from Pi, swipe 51 refused for Plus, second group refused for Plus, I'm Interested and host chat still free, Restore Purchases, Manage/cancel, Stripe test checkout on web. Elite extras: the Plus counter goes down with each swipe; Elite shows Unlimited; pets/schedule filters locked for Plus and working for Elite; Elite claims the free boost once (second tap says "already used"); `select private.grant_elite_monthly_boosts();` returns 0 when run twice; Plus sees only the "N people liked you" line; undo refused for Plus; a Plus sender never sees Read, an Elite sender does (web and app); unread badges clear for the reader either way; Elite people appear a little earlier in a test deck. Separate plans: a test host on a paid host plan who opted into a roommate profile buys Plus on web (Stripe test), and another buys Elite in the app (sandbox); afterwards `select plan, status from subscriptions where user_id = ...` still shows the host plan, `users.host_plan` is unchanged, host listing limits still apply, `renter_plan_subscriptions` has the renter row, and `my_renter_access()` says plus/elite; the opted-in host claims the Elite boost once; cancelling the renter plan leaves the host plan alone (and the reverse).
7. Turn it off again: `update public.app_config set value = false where key = 'renter_paywall_enabled';`

**Production**
1. Ship the app with `EXPO_PUBLIC_RENTER_PAYWALL_ENABLED=true`, with the IAP products approved alongside the version. The client stays inert until step 2.
   **Before step 2, require that version (min app version / force update).** Older builds count unread messages with `read = false`; once receipts are held back, messages from non-Elite senders would stay "unread" on those old builds forever.
2. Set `renter_paywall_enabled = true`.
3. Instant off at any time: set it back to `false`. Full removal: run the rollback files in order 03, 02, 01 (export `renter_plan_subscriptions` first).

## Still open (known gaps)
- Group chats: `group_messages.read_by` still shows who read a group message to everyone; receipts are gated in 1:1 chats only.
- Push / email notifications are unchanged. No like notification in this repo names the sender, but notification copy was not reviewed for the paywall.
- Plan copy: upgrade prompts, plan cards, paywall sheet, plan selection, purchase config and the who-liked screens now follow the final split (See who liked you, undo, unlimited swipes, advanced filters, full breakdown and the boost are Elite). Not changed, needs a decision: Super Interest copy "Plus gets 5 free each month, Elite unlimited" (RoommatesScreen, WebProfileBoostScreen, `PLAN_LIMITS.superInterestsPerMonth`) and AuthContext's "upgrade to Plus" for Super Interests; `boostUtils` Plus 12h boost logic; Terms of Service "Unlimited rewinds" (Legal skipped); 3-month / annual renter prices on PlanSelectionScreen (hidden while `RENTER_PAID_PLANS_ENABLED` is false).
- Old client code that reads `user.subscription.plan` (the `subscriptions` row) will not see a renter plan bought after 03. Today BETA_MODE hides this, and the paywall uses `my_renter_access()` and the server, but drop BETA_MODE only after moving those reads to the renter access hook.
- `request-data-export` does not include `renter_plan_subscriptions` yet.
- Free boost purchase rows are written with price 0 under key `elite_monthly:...` (exclude them from revenue reports).

## Local check (scratch Postgres 17, stub tables, never the live DB)
Run: `PGUSER=postgres PGHOST=<socket dir> PGPORT=<port> local-check/run.sh` (creates and drops database `rp_check`; applies stubs, 01, 02, 03, the three scenario files, then the rollbacks 03, 02, 01 and counts what is left).
`local-check/scenarios-03.sql` covers (a host on a Pro host plan plus a renter): without the column the host is exempt and the boost is refused; after opting in the host is free; a Stripe Elite purchase is applied and the host reads elite while the `subscriptions` row stays pro/active; an App Store event over a live Stripe plan returns `stripe_managed`; a stale Stripe sub returns `other_subscription_active`; the monthly grant gives the host 1 and the host claim gives 1 live boost; after opting out the boost is refused; a renter's App Store Plus then cancel reads free; an authenticated user sees only their row and cannot insert or call the RPC; a Stripe cancel reads free while the host plan stays pro. Rollback restores the live boost function. All passed on Dec 15 2026.
`local-check/scenarios-02.sql` covers: OFF = no priority and undo works; ON: priority returns only Elite; monthly grant inserts 1 then 0; claim applies a 24h price-0 keyed boost, a second claim and a Plus claim are refused; under RLS a Plus renter sees a Super Interest but not a plain like (count 1 via the teaser RPC) while Elite sees it; undo refused for Plus, works for Elite, the base function is not callable by users; a Plus sender's message stays unread-looking while the reader's unread count drops to 0, Elite and host senders get Read; `my_renter_access` reports Plus 3 of 50 and Elite unlimited; host rule: exempt without the column, counted after opting in (likes gated both ways, cold thread free, mutual thread gated), exempt again after opting out. Rollback: 0 triggers, 0 policies, 0 tables, undo restored and executable. All passed on Dec 15 2026.

`local-check/stubs.sql` holds minimal tables. `local-check/scenarios.sql` covers these cases: OFF means everything is allowed; ON blocks a free renter's roommate like, roommate chat, roommate group join, group message, Pi-group join request and group creation; ON keeps free a listing "I'm Interested", likes and chats with hosts, a listing chat, joining an inquiry group, messaging an inquiry group, system messages and agent-group join requests; Plus gets a 2nd group refused and the 51st swipe refused; Elite (cancelling, still in period) gets 60 swipes and 2 groups; hosts and staff are exempt. The rollback leaves 0 triggers. All passed on Dec 14 2026.
