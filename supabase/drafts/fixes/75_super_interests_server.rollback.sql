-- Rollback for draft 75. Drops the Super Interest server functions and tables (paid balances are lost: review first).
BEGIN;
DROP FUNCTION IF EXISTS public.add_super_interest_credits(uuid, text, integer, integer, text);
DROP FUNCTION IF EXISTS public.get_my_super_interest_balance();
DROP FUNCTION IF EXISTS public.send_super_interest(uuid);
DROP FUNCTION IF EXISTS private.super_interest_month_start(timestamptz);
DROP FUNCTION IF EXISTS private.super_interest_week_start(timestamptz);
DROP FUNCTION IF EXISTS private.super_interest_plan(uuid);
DROP TABLE IF EXISTS public.super_interest_purchases;
DROP TABLE IF EXISTS public.super_interest_balances;
COMMIT;
