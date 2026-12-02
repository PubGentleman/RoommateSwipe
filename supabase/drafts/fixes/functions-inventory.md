# Edge Function inventory and drift report (read-only, 2026-12-02)

Source of truth for this list: Supabase `list_edge_functions` (65 deployed). Source code of deployed functions could NOT be read for
calculate-match-scores (the connector says "deployment is missing metadata. Redeploying the function fixes this"), so a line-by-line
diff of deployed vs repo is not possible from here. To get one Errol (or anyone logged in to the Supabase CLI) runs
`supabase functions download calculate-match-scores explain-match --project-ref lnjupgvvsbdooomvdjho` and diffs it with the repo.

## Deployed vs repo for the match-score functions
- Deployed copies of calculate-match-scores, explain-match, pi-rerank-deck, pi-match-insight, pi-parse-preferences are all version 18, last deployed 2026-04-07.
- The repo versions were rewritten on 2026-11-30 (commit 1d997836 "Overlay build edits: smart matching, ... Legal R1-R12 ..."):
  calculate-match-scores -269/+28 lines, explain-match -197/+61, pi-rerank-deck +36/-22, and 17 new files under `_shared/matching/` (2,254 lines)
  that do not exist in the April deployment. The deployed April functions therefore do NOT contain the opt-in/Legal-R1..R12 matching rules.
- Recommendation: the repo is the intended source (it carries the Legal changes). Deploy the repo versions of those 5 functions together
  with `_shared/` after approval. No sync draft is needed because the repo already is the draft. Smoke test after deploy: open the deck, check scores render.

## Pi model name
- `claude-sonnet-4-5` was RETIRED on the Claude API on 2026-11-30 (404 for every request). Still hard-coded in the DEPLOYED April copies of
  pi-rerank-deck, pi-host-matchmaker, pi-auto-assemble, agent-pair-group. company-pair-group used `claude-sonnet-4-5-20250514`, which was never a valid id.
- Repo fix (commit "Fix 05"): all model ids now come from `_shared/models.ts`: `AI_SONNET_MODEL` (legacy alias `PI_SONNET_MODEL`), default `claude-sonnet-5-5`;
  `AI_HAIKU_MODEL`, default `claude-haiku-4-5-20251001` (Active, but its tentative retirement date is "not sooner than 2026-10-15", so plan the move to `claude-haiku-5-5`).
  Quick workaround without any deploy is impossible because the deployed copies hard-code the name, so these functions must be redeployed:
  pi-rerank-deck, pi-host-matchmaker, pi-auto-assemble, agent-pair-group, company-pair-group (Sonnet) and ai-assistant, ai-match-assistant, ai-ask-about-profile,
  ai-neighborhood-info, neighborhood-chat, match-chat, explain-match, generate-daily-question, pi-parse-preferences, pi-match-insight, analyze-chat-intent (Haiku, only changes if you set the secret).
- UNVERIFIED: that Sonnet 5.5 accepts every request parameter these functions send. Test needed: call pi-rerank-deck once after deploy and confirm a 200.

## The 11 deployed functions with no source in the repo
| function | version / date | what we know | recommendation |
|---|---|---|---|
| verify-selfie | 18 / 2026-04-07 | Always-true selfie match (security finding). Replacement drafted in `functions/verify-selfie` (returns 410, writes nothing). | Deploy the draft. |
| charge-placement-fee | 19 / 2026-12-01 | Redeployed 12-01 by the payments work; Stripe path. | Download the source with the Supabase CLI and commit it. Keep. |
| initiate-background-check | 19 / 2026-12-01 | Redeployed 12-01; background-check provider path. | Same: recover source, commit. Keep unless background checks are shelved. |
| payments-selftest-tmp | 4 / 2026-12-01 | "tmp" test endpoint for payments. | Delete after payments QA signs off (needs Errol's OK; I did not delete). |
| clever-service | 18 / 2026-03-26 | Auto-generated dashboard name, no repo code. | Download, read, then delete if unused. |
| quick-responder | 18 / 2026-03-26 | Same (dashboard-generated name). | Same. |
| rapid-endpoint | 18 / 2026-03-26 | Same. | Same. |
| smart-action | 18 / 2026-03-26 | Same. | Same. |
| smart-endpoint | 18 / 2026-03-25 | Same. | Same. |
| smart-responder | 18 / 2026-03-31 | Same. | Same. |
| super-service | 18 / 2026-03-25 | Same. | Same. |
Because all the generic-named ones have verify_jwt=true and nothing in the repo calls them, they are most likely scratch functions from the dashboard editor.
Check the Supabase function logs for invocations in the last 30 days before deleting; I did not delete or change any.

## Repo functions that are NOT deployed (13)
admin-license-review, create-topup-checkout, notify-new-matches, plaid-webhook, retry-affiliate-payout-emails, reverify-licenses,
send-affiliate-payout-receipt, send-affiliate-payout-summary, send-affiliate-payout-void-notice, send-affiliate-yearly-summary,
send-app-download-link, submit-contact-inquiry, topup-webhook, verify-license.
Notes: contact-submit, beta-waitlist-join, delete-account, request-data-export etc. were deployed 12-01 under different names than the repo's submit-contact-inquiry;
topup-* and create-topup-checkout belong to the held pricing work.

## Other deploy-state facts worth knowing
- send-push-notification is deployed with verify_jwt=true. Keep that (see the function header).
- create-checkout-session, revenuecat-webhook, stripe-webhook have verify_jwt=false (correct for webhooks; create-checkout-session should be re-checked).
- create-billing-portal-session deployed v9 from 2026-04-19 is the broken one; the repo draft replaces it.
