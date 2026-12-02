-- Payments fix (Dec 1 2026 night): the server-side purchase check (create-checkout-session /
-- create-subscription) needs to record that a host confirmed "I own or manage this property myself;
-- I am not acting as a licensed agent". The column was only in the unapplied 20261130000650 file.
-- Server-written only (service_role, after the owner ticks the box at checkout); clients get no
-- column privileges on it. Stripe customer ids already live on public.subscriptions.stripe_customer_id,
-- which is not client-readable (see 20261202040000), so no other column is needed.
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS owner_attested_at timestamptz;
REVOKE ALL (owner_attested_at) ON public.users FROM anon, authenticated;
