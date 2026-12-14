-- Rollback for draft 161. Drops the inquiry table and its functions/trigger. Chat messages already posted stay in Messages.
BEGIN;
DROP TRIGGER IF EXISTS apartment_inquiry_host_replied ON public.messages;
DROP FUNCTION IF EXISTS private.apartment_inquiry_host_replied();
DROP FUNCTION IF EXISTS public.send_apartment_inquiry(uuid, text, timestamptz[], text, jsonb);
DROP FUNCTION IF EXISTS public.list_my_apartment_inquiries();
DROP FUNCTION IF EXISTS public.list_host_apartment_inquiries();
DROP FUNCTION IF EXISTS public.mark_apartment_inquiries_viewed(uuid[]);
DROP FUNCTION IF EXISTS public.host_respond_apartment_inquiry(uuid, text, timestamptz, text);
DROP FUNCTION IF EXISTS public.renter_update_apartment_inquiry(uuid, text);
DROP FUNCTION IF EXISTS private.apt_row_json(public.apartment_inquiries, boolean);
DROP FUNCTION IF EXISTS private.apt_is_whole(public.listings);
DROP FUNCTION IF EXISTS private.apt_notify(uuid, text, text, text, uuid, uuid, uuid);
DROP FUNCTION IF EXISTS private.apt_post(uuid, uuid, text, uuid, text);
DROP FUNCTION IF EXISTS private.apt_fmt_time(timestamptz);
DROP TABLE IF EXISTS public.apartment_inquiries;
COMMIT;
