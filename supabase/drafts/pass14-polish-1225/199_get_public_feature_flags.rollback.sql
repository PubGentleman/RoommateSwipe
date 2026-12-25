-- Rollback for draft 199: removes the public read-only flags RPC.
-- The client hook treats a missing RPC (404) as OFF, so removing it is safe (fail-closed).
drop function if exists public.get_public_feature_flags();
