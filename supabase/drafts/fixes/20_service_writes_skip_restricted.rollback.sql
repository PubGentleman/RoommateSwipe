-- 20_service_writes_skip_restricted.rollback.sql: removes the 4 triggers and the function. No data or policy touched.
drop trigger if exists restricted_service_guard on public.notifications;
drop trigger if exists restricted_service_guard on public.pi_auto_group_members;
drop trigger if exists restricted_service_guard on public.match_scores;
drop trigger if exists restricted_service_guard on public.ai_group_suggestions;
drop function if exists public.restricted_service_write_guard();
