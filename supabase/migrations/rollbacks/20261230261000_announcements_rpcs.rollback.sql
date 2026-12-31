-- Rollback for 20261230261000_announcements_rpcs.sql
BEGIN;
DROP FUNCTION IF EXISTS public.admin_create_announcement(text,text,text,text[]);
DROP FUNCTION IF EXISTS public.admin_update_announcement(uuid,text,text,text,text[]);
DROP FUNCTION IF EXISTS public.admin_list_announcements(integer,integer);
DROP FUNCTION IF EXISTS public.admin_preview_audience_count(text,text[],uuid);
DROP FUNCTION IF EXISTS public.admin_send_announcement(uuid);
DROP FUNCTION IF EXISTS public.admin_cancel_announcement(uuid);
DROP FUNCTION IF EXISTS public.get_my_marketing_preferences();
DROP FUNCTION IF EXISTS public.set_my_marketing_preferences(boolean,boolean,text,text);
DROP FUNCTION IF EXISTS public.unsubscribe_by_token(text);
DROP FUNCTION IF EXISTS private.announcement_json(public.announcements);
DROP FUNCTION IF EXISTS private.announcement_refresh_counts(uuid);
DROP FUNCTION IF EXISTS private.announcement_channel_eligible(uuid,text,text);
DROP FUNCTION IF EXISTS private.announcement_base_audience(text,uuid,boolean);
DROP FUNCTION IF EXISTS private.announcement_is_test_email(text);
DROP FUNCTION IF EXISTS private.marketing_prefs_ensure(uuid);
DROP FUNCTION IF EXISTS private.announcement_channels_ok(text[]);
COMMIT;
