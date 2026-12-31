-- Rollback CTO-244 increment_host_review_helpful: restores the exact live definition and drops the votes table.
CREATE OR REPLACE FUNCTION public.increment_host_review_helpful(review_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
AS $function$
BEGIN UPDATE public.host_reviews SET helpful_count = helpful_count + 1 WHERE id = review_id; END; $function$;

DROP TABLE IF EXISTS public.host_review_helpful_votes;
