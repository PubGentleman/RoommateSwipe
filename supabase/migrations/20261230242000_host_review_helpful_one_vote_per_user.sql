-- CTO-244: increment_host_review_helpful counts one helpful vote per signed-in user and ignores a vote on your own review.
-- The function is recreated from the live production definition (pg_get_functiondef, Dec 30, 2026); signature and void return are unchanged.
-- New table public.host_review_helpful_votes records who voted. RLS is enabled with no policies and client grants are revoked, so clients cannot read or write it directly;
-- only this SECURITY DEFINER function writes it. No function grants are changed. Review only; not applied.
CREATE TABLE IF NOT EXISTS public.host_review_helpful_votes (
  review_id uuid NOT NULL REFERENCES public.host_reviews(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (review_id, user_id)
);
ALTER TABLE public.host_review_helpful_votes ENABLE ROW LEVEL SECURITY;
-- Default privileges grant new public tables to anon and authenticated; remove all client access.
REVOKE ALL ON public.host_review_helpful_votes FROM anon, authenticated, PUBLIC;

CREATE OR REPLACE FUNCTION public.increment_host_review_helpful(review_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
AS $function$
DECLARE
  v_user_id uuid := auth.uid();
BEGIN
  IF v_user_id IS NULL THEN
    RETURN;
  END IF;
  -- Unknown review: no-op, as before. Own review (written by the caller): not counted.
  IF NOT EXISTS (SELECT 1 FROM public.host_reviews hr WHERE hr.id = increment_host_review_helpful.review_id AND hr.reviewer_id <> v_user_id) THEN
    RETURN;
  END IF;
  INSERT INTO public.host_review_helpful_votes (review_id, user_id)
  VALUES (increment_host_review_helpful.review_id, v_user_id)
  ON CONFLICT ON CONSTRAINT host_review_helpful_votes_pkey DO NOTHING;
  IF FOUND THEN
    UPDATE public.host_reviews SET helpful_count = helpful_count + 1 WHERE id = increment_host_review_helpful.review_id;
  END IF;
END; $function$
