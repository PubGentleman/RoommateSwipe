-- Rollback for CTO-247 invite opt-outs.
-- Warning: dropping public.invite_optouts deletes recorded opt-outs. Export them first if this was ever live.
begin;
drop function if exists public.is_invite_opted_out(text);
drop function if exists public.invite_optout(text);
drop table if exists private.invite_optout_throttle;
drop table if exists public.invite_optouts;
commit;
