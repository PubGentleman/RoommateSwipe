# Paid renter plans (Plus $14.99 / Elite $29.99), branch renter-plans-1214

Status: built locally and **switched OFF**. Nothing has been deployed, applied, pushed or created in Apple, RevenueCat or Stripe.

## The rule (Errol, Dec 14 2026, 11:21 PM and 11:31 PM ET)
- **Free for every renter**, whether they want a whole apartment or roommates: browsing all apartments, "I'm Interested" on any listing (entire, room or shared room), host inquiry chats and listing groups, and every other renter-to-host contact. The existing anti-spam daily limits still apply. **Renter-to-host contact is never gated.** Free renters see a blurred Roommates deck that leads to the paywall.
- **Plus, $14.99 a month:** 50 roommate swipes a day; unlimited matches and roommate 1:1 chats, including sharing a phone number or email; create or join 1 active roommate group, with group chat; Pi AI matching and chat, 25 requests a day, with match highlights; basic filters (budget, move-in date, neighborhood).
- **Elite, $29.99 a month:** unlimited swipes plus undo on the last swipe; See who liked you; unlimited groups; Pi with full insights and the compatibility breakdown, 200 requests a day; priority placement in the deck; 1 free profile boost a month; advanced filters (verified only, lifestyle, pets, schedule); read receipts.
- Hosts, agents, companies and staff (`admin_users`) are not affected.

## The master switch
| Layer | Name | Default | Effect |
|---|---|---|---|
| Server (the real switch) | `public.app_config` row `renter_paywall_enabled` | `false` | DB triggers and Edge Functions enforce only when true |
| Client mirror | `EXPO_PUBLIC_RENTER_PAYWALL_ENABLED=true` | unset (OFF) | Shows locks and paywalls. It also needs the server to report enabled through `my_renter_access()` |

OFF on either side means today's app. Entitlement is the real `subscriptions` row: plan `plus` or `elite` with status `active` or `trialing` (or `cancelling` until `current_period_end`). `BETA_MODE` (`constants/betaConfig.ts`) still makes the old helpers treat everyone as Elite, but the paywall never reads it. Leaving BETA_MODE on does not unlock paid features when the switch is ON.

## Files
- `01_renter_paywall_DRAFT.sql`: switch row (OFF), helpers, 9 `renter_paywall_guard` triggers, and `public.my_renter_access()`
- `01_renter_paywall_DRAFT.rollback.sql`: removes all of it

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
4. Webhook: already points at the `revenuecat-webhook` Edge Function with `REVENUECAT_WEBHOOK_SECRET`. Confirm it is enabled for production and sandbox. The handler already maps entitlements `plus` and `elite` to `subscriptions.plan`.

### 3. Stripe (web only)
1. Create the product "Rhome Plus" with a recurring monthly USD 14.99 price, and "Rhome Elite" with a recurring monthly USD 29.99 price.
2. Optional: set Supabase Edge secrets `STRIPE_PRICE_RENTER_PLUS_MONTHLY` and `STRIPE_PRICE_RENTER_ELITE_MONTHLY` to those price ids. Without them, checkout builds the same price inline from `pricing.ts`.
3. Customer portal: allow cancelling (at period end) and switching between the two prices.
4. Webhook: the existing endpoint needs `customer.subscription.created/updated/deleted`. Renter checkouts carry `metadata.plan_type = 'renter'`. That is the only way the webhook accepts plan plus or elite.

## Switch-on: preview first, then production
**Preview / staging**
1. Do the dashboard setup above, using sandbox / test mode first.
2. Apply `01_renter_paywall_DRAFT.sql` with the switch still `false`. It changes nothing while off.
3. Deploy the changed Edge Functions: `create-checkout-session`, `pi-rerank-deck`, `pi-match-insight`, `pi-parse-preferences`, `ai-match-assistant`, `ai-assistant`, `explain-match`, `ai-ask-about-profile`, `generate-group-suggestions`, `pi-auto-assemble`, `stripe-webhook`. They share `_shared/billing.ts`, `pricing.ts`, `renterPaywall.ts`, `renterPaywallServer.ts` and `stripeEvents.ts`. They behave as today while the row is false.
4. Build a preview (web preview and EAS preview channel, batched into **one** build) with `EXPO_PUBLIC_RENTER_PAYWALL_ENABLED=true`.
5. Turn it on for the test: `update public.app_config set value = true, updated_at = now() where key = 'renter_paywall_enabled';`
   This is global. Run it during a quiet window, or keep it on only for the length of the test.
6. Test with a free renter, a sandbox Plus buyer and a sandbox Elite buyer: blurred deck, 402 from Pi, swipe 51 refused for Plus, second group refused for Plus, I'm Interested and host chat still free, Restore Purchases, Manage/cancel, Stripe test checkout on web.
7. Turn it off again: `update public.app_config set value = false where key = 'renter_paywall_enabled';`

**Production**
1. Ship the app with `EXPO_PUBLIC_RENTER_PAYWALL_ENABLED=true`, with the IAP products approved alongside the version. The client stays inert until step 2.
2. Set `renter_paywall_enabled = true`.
3. Instant off at any time: set it back to `false`. Full removal: run the rollback file.

## Not built yet (gated or advertised but needs new work)
Pets and schedule roommate filters, priority placement in the deck, the monthly free boost for Elite, the swipe counter UI, server enforcement of See who liked you / undo / read receipts (client-side today), and read receipts on web chat. Either build these or trim the Elite card before switching on.

## Local check (scratch Postgres 17, stub tables, never the live DB)
`local-check/stubs.sql` holds minimal tables. `local-check/scenarios.sql` covers these cases: OFF means everything is allowed; ON blocks a free renter's roommate like, roommate chat, roommate group join, group message, Pi-group join request and group creation; ON keeps free a listing "I'm Interested", likes and chats with hosts, a listing chat, joining an inquiry group, messaging an inquiry group, system messages and agent-group join requests; Plus gets a 2nd group refused and the 51st swipe refused; Elite (cancelling, still in period) gets 60 swipes and 2 groups; hosts and staff are exempt. The rollback leaves 0 triggers. All passed on Dec 14 2026.
