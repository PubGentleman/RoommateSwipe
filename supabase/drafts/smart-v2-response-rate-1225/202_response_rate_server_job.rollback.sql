-- 202_response_rate_server_job.rollback.sql  (DRAFT rollback for 202_response_rate_server_job.sql)
-- Undoes the server job: unschedules the cron job, drops the function, drops the latency columns,
-- restores DEFAULT 100 on users.response_rate and puts NULL rates back to 100 (the pre-202 state,
-- where every row was 100).

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    if exists (select 1 from cron.job where jobname = 'compute-user-response-rates') then
      perform cron.unschedule('compute-user-response-rates');
    end if;
  end if;
end $$;

drop function if exists public.compute_user_response_rates(integer);

alter table public.users drop column if exists response_rate_updated_at;
alter table public.users drop column if exists median_response_time_minutes;
alter table public.users drop column if exists avg_response_time_minutes;

alter table public.users alter column response_rate set default 100;
update public.users set response_rate = 100 where response_rate is null;

comment on column public.users.response_rate is null;
