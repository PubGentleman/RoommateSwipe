-- Rollback for draft 87: restores the Dec 7 2026 policies.
BEGIN;
DROP TRIGGER IF EXISTS group_members_not_deleted ON public.group_members;
DROP FUNCTION IF EXISTS private.group_members_not_deleted();
DROP TRIGGER IF EXISTS group_invites_app_write_guard ON public.group_invites;
DROP FUNCTION IF EXISTS private.group_invites_app_write_guard();
DROP TRIGGER IF EXISTS groups_app_write_guard ON public.groups;
DROP FUNCTION IF EXISTS private.groups_app_write_guard();
DROP POLICY IF EXISTS groups_update_admin ON public.groups;
DROP POLICY IF EXISTS groups_delete_admin ON public.groups;
CREATE POLICY "Group creators can update" ON public.groups FOR UPDATE TO public USING (auth.uid() = created_by);
CREATE POLICY "Group creators can delete" ON public.groups FOR DELETE TO public USING (auth.uid() = created_by);
DROP FUNCTION IF EXISTS private.is_app_caller();
DROP FUNCTION IF EXISTS private.group_active_members(uuid), private.group_is_open(uuid), private.group_has_room(uuid),
  private.is_active_group_member(uuid, uuid), private.user_can_be_invited(uuid), private.active_groups_created(uuid);
ALTER TABLE public.groups DROP CONSTRAINT IF EXISTS groups_name_len, DROP CONSTRAINT IF EXISTS groups_description_len;
COMMIT;
