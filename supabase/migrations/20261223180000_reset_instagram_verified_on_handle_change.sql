-- Reset profiles.instagram_verified to false whenever instagram_handle changes or is cleared.
-- Clients only have UPDATE (instagram_handle), never UPDATE (instagram_verified), so this
-- keeps verification badges tamper-proof while allowing users to edit or clear their handle.
CREATE OR REPLACE FUNCTION public.reset_instagram_verified_on_handle_change()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF NEW.instagram_handle IS DISTINCT FROM OLD.instagram_handle THEN
    NEW.instagram_verified := false;
  END IF;
  RETURN NEW;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.reset_instagram_verified_on_handle_change() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS reset_instagram_verified_on_handle_change ON public.profiles;

CREATE TRIGGER reset_instagram_verified_on_handle_change
  BEFORE UPDATE OF instagram_handle ON public.profiles
  FOR EACH ROW
  WHEN (OLD.instagram_handle IS DISTINCT FROM NEW.instagram_handle)
  EXECUTE FUNCTION public.reset_instagram_verified_on_handle_change();
