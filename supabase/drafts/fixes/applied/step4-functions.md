# Step 4c: Edge Function work, Wed Dec 2, 2026 ET (Errol "Yes", 10:14 AM ET)

## 1. verify-selfie: DEPLOYED (v18 -> v19)
- Deployed the local `fixes/functions/verify-selfie/index.ts` (1498 bytes) with verify_jwt = true, sha256 of bundle `9dc62f4a...`. Nothing else deployed with it (no `_shared` imports).
- Diff against deployed: NOT possible. `get_edge_function` answers "deployment is missing metadata" for the deployed v18 (same as the inventory), so its source cannot be read through the connector. Behaviour recorded before the deploy instead: POST `{}` with the public anon key as Bearer -> HTTP 200 `{"match":true,"confidence":0.95}` (always-true selfie check, accessible to anyone); no Authorization header -> 401 from the gateway.
- After: no Authorization -> 401 (gateway); anon key as Bearer -> 401 `{"error":"Unauthorized"}`; malformed token -> 401 Invalid JWT. A real signed-in user gets 410 "Selfie verification is not available. Use ID verification instead." (not exercised with a real user JWT; code path is the same getUser check). Nothing in the app calls it; it never returns match:true and never writes.
- Rollback note: the previous v18 source is not recoverable from the connector (and was the insecure always-true version). To "roll back" redeploy a different version of `verify-selfie` from the Supabase dashboard (Edge Functions -> verify-selfie -> Deployments), but there is no reason to: the only caller was none. If selfie verification is later built for real, replace the function body.

## 2. send-push-notification: NOT DEPLOYED (stopped by the secret rule)
- Required secret name: `PUSH_WEBHOOK_SECRET`. This connector has no tool to list function secrets, and the box has no Supabase CLI or management token, so I could not confirm that the secret is set. By your rule (deploy nothing if not set), nothing was deployed. Deployed version stays v18 (verify_jwt true); unauthenticated call still 401 at the gateway.
- Code facts, so you can decide: the new code treats the secret as "webhook branch off" when it is empty (`!!secret && ...`), so deploying without it would not open a hole, but the DB-webhook / match-push path (draft 11) would not work, and I was told not to deploy in that case.
- To proceed: Errol sets `PUSH_WEBHOOK_SECRET` as a Supabase Edge Function secret through a secure form (Dashboard -> Edge Functions -> Secrets, or `supabase secrets set`); I never see or invent the value. Then deploy `functions/send-push-notification` + `_shared/pushNotifications.ts` (its import) with verify_jwt = true.
- Rollback note for when it is deployed: deployed v18 source is unreadable via the connector (missing metadata), so keep the dashboard "previous deployment" as the rollback.

## 3. payments-selftest-tmp: NOT DELETED (no tool for it)
- The Supabase connector has deploy / get / list but no delete for Edge Functions, and there is no Supabase CLI / access token on the box. Deleting needs the dashboard (Edge Functions -> payments-selftest-tmp -> Delete) or `supabase functions delete payments-selftest-tmp --project-ref lnjupgvvsbdooomvdjho`.
- Source recorded before anything (v4, updated 2026-12-01, verify_jwt true), in full:
```ts
// Retired test harness (payments fix, Dec 1 2026). Intentionally does nothing.
Deno.serve(() => new Response(JSON.stringify({ error: 'gone' }), { status: 410, headers: { 'Content-Type': 'application/json' } }));
```
- It is already a harmless stub: POST with the anon key returns 410 `{"error":"gone"}`. Still deployed, so "verify it is gone" is NOT satisfied.
