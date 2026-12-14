-- Draft 132 (Dec 7 2026, fix-everything item 6): retire the free-text profiles.commute_address.
-- Found live: the column exists only on public.profiles; 0 rows hold a non-blank value; SELECT/INSERT/UPDATE on the column
-- were already revoked from anon/authenticated (only postgres/service_role); get_my_profile() (owner-only) returns it to the owner.
-- The old phone build (questionnaire) puts commute_address in its profile save; without a column grant that whole save failed
-- with 42501. Now: the column accepts writes again but a BEFORE trigger always stores NULL, so old builds save their profile and
-- the address is dropped on the way in. Nobody but service_role can read the column. The column is NOT dropped.
-- Backup: private.commute_address_backup_1207 (private schema, no grants to anon/authenticated -> service-role/postgres only).
-- Move to renter_commute_prefs (draft 130): that table only takes a geocoded point or a station plus a client-built station
-- area and a neutral label (never the typed address), which SQL cannot derive from free text. With 0 rows there is nothing to
-- move; if rows ever appear in the backup the owner re-enters the place in the new private "Where do you work or study?" field.
BEGIN;

CREATE TABLE IF NOT EXISTS private.commute_address_backup_1207 (
  user_id uuid PRIMARY KEY,
  commute_address text NOT NULL,
  profile_updated_at timestamptz,
  backed_up_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE private.commute_address_backup_1207 ENABLE ROW LEVEL SECURITY;
ALTER TABLE private.commute_address_backup_1207 FORCE ROW LEVEL SECURITY;
REVOKE ALL ON private.commute_address_backup_1207 FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, DELETE ON private.commute_address_backup_1207 TO service_role;
COMMENT ON TABLE private.commute_address_backup_1207 IS 'Draft 132 snapshot of profiles.commute_address before it was cleared (service role only). Delete after the retention window.';

INSERT INTO private.commute_address_backup_1207 (user_id, commute_address, profile_updated_at)
SELECT p.user_id, p.commute_address, p.updated_at
  FROM public.profiles p
 WHERE nullif(btrim(p.commute_address), '') IS NOT NULL AND p.user_id IS NOT NULL
ON CONFLICT (user_id) DO NOTHING;

UPDATE public.profiles SET commute_address = NULL WHERE commute_address IS NOT NULL;

CREATE OR REPLACE FUNCTION private.profiles_drop_commute_address()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
begin
  -- Free-text commute addresses are no longer stored (draft 132). The private renter_commute_prefs table replaces it.
  new.commute_address := null;
  return new;
end $function$;
REVOKE ALL ON FUNCTION private.profiles_drop_commute_address() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS profiles_drop_commute_address ON public.profiles;
CREATE TRIGGER profiles_drop_commute_address
  BEFORE INSERT OR UPDATE OF commute_address ON public.profiles
  FOR EACH ROW WHEN (new.commute_address IS NOT NULL)
  EXECUTE FUNCTION private.profiles_drop_commute_address();

-- Old builds can include the field in a save again (stored as NULL by the trigger). Reading stays revoked.
REVOKE SELECT (commute_address) ON public.profiles FROM PUBLIC, anon, authenticated;
GRANT INSERT (commute_address), UPDATE (commute_address) ON public.profiles TO authenticated;

COMMIT;
