# apple-revoke-token (draft, Dec 14 2026, Wave 1)

Status: **NOT DEPLOYED. No secrets set.** Drafted only.

Why: App Store guideline 5.1.1(v). Apps with Sign in with Apple and account deletion must revoke Apple tokens on delete.

Before shipping (needs Errol):
1. Errol creates a "Sign in with Apple" key in the Apple Developer portal and enters APPLE_TEAM_ID, APPLE_SIWA_KEY_ID,
   APPLE_SIWA_KEY_P8, APPLE_CLIENT_ID as Supabase function secrets himself.
2. Deploy with approval: supabase functions deploy apple-revoke-token.
3. App change (not made yet, ships with a build): on Delete account for users with an Apple identity, call
   AppleAuthentication.signInAsync() to get a fresh authorizationCode, invoke apple-revoke-token with it, then call
   delete-account. If the function answers 503 not_configured, continue with delete-account (no regression).
4. Check: delete a TestFlight account signed in with Apple, then confirm Rhome no longer appears under
   Settings > Apple ID > Sign in with Apple.
