-- 20261130000960_rename_placement_leftovers.sql  (FILE ONLY — not run against hosted Supabase)
--
-- Legal review (legal-fees-and-claims-review.md §1.1 #6, Nov 30 2026 ~6:59 PM ET): remove leftover
-- "placement" names (the `placed` status, `agent_placements`, `placement_fee_cents`).
-- Follows 0950 (outcome fees removed; Errol's decision 6:54 PM ET: flat subscription + top-ups).
-- Position to be reviewed by Legal/counsel. Run only after Errol approves a backup, and only after any
-- legacy platform_access_fee / placement charges in Stripe are reconciled (the audit copy below keeps them).
-- The app code in this build already uses the NEW names, so deploy this migration together with the app.

BEGIN;

-- 1. Keep an audit copy of any row that ever carried a fee or a Stripe payment, then drop the fee columns.
CREATE TABLE IF NOT EXISTS public.legacy_outcome_fee_audit AS
  SELECT id, agent_id, group_id, listing_id, placement_fee_cents AS fee_cents, billing_status,
         stripe_payment_intent_id, placed_at AS completed_at, now() AS archived_at
  FROM public.agent_placements
  WHERE coalesce(placement_fee_cents, 0) <> 0 OR stripe_payment_intent_id IS NOT NULL;
ALTER TABLE public.legacy_outcome_fee_audit ENABLE ROW LEVEL SECURITY; -- no policies: service role only

ALTER TABLE public.agent_placements DROP CONSTRAINT IF EXISTS agent_placements_no_outcome_fee;
ALTER TABLE public.agent_placements DROP COLUMN IF EXISTS placement_fee_cents;
ALTER TABLE public.agent_placements DROP COLUMN IF EXISTS billing_status;
ALTER TABLE public.agent_placements DROP COLUMN IF EXISTS stripe_payment_intent_id;
ALTER TABLE public.agent_placements DROP COLUMN IF EXISTS payment_status;
ALTER TABLE public.agent_placements DROP COLUMN IF EXISTS paid_at;

-- 2. Rename the table and its timestamp.
ALTER TABLE public.agent_placements RENAME COLUMN placed_at TO completed_at;
ALTER TABLE public.agent_placements RENAME TO agent_group_completions;

-- 3. Feedback table.
ALTER TABLE IF EXISTS public.agent_placement_feedback RENAME COLUMN placement_id TO completion_id;
ALTER TABLE IF EXISTS public.agent_placement_feedback RENAME TO agent_group_completion_feedback;

-- 4. Agent group status 'placed' → 'complete' (groups.group_status). Works whether it is an enum or text.
DO $$
DECLARE t regtype;
BEGIN
  SELECT a.atttypid::regtype INTO t FROM pg_attribute a
   WHERE a.attrelid = 'public.groups'::regclass AND a.attname = 'group_status' AND NOT a.attisdropped;
  IF t IS NOT NULL AND EXISTS (SELECT 1 FROM pg_enum e WHERE e.enumtypid = t::oid AND e.enumlabel = 'placed') THEN
    EXECUTE format('ALTER TYPE %s RENAME VALUE %L TO %L', t, 'placed', 'complete');
  ELSE
    UPDATE public.groups SET group_status = 'complete' WHERE group_status = 'placed';
    -- If a CHECK constraint lists 'placed', replace it to allow 'complete' instead (name unknown from our copy).
  END IF;
END $$;

COMMIT;

-- Not covered (schema not in our copies): PiAutoMatchStatus 'placed' and PreformedGroup.status 'placed'
-- in types/models.ts (renter-side Pi groups). Rename once the owning tables are known.
