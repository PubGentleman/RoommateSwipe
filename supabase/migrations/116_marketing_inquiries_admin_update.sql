-- Migration 116: allow admins to triage marketing contact inquiries
-- Adds admin notes column and an UPDATE policy so admins can change status
-- and leave internal notes from the in-app admin screen.

ALTER TABLE public.marketing_contact_inquiries
  ADD COLUMN IF NOT EXISTS admin_notes text;

DROP POLICY IF EXISTS "marketing_contact_inquiries admin update" ON public.marketing_contact_inquiries;
CREATE POLICY "marketing_contact_inquiries admin update"
  ON public.marketing_contact_inquiries
  FOR UPDATE
  TO authenticated
  USING (EXISTS (
    SELECT 1 FROM public.users u
    WHERE u.id = auth.uid() AND u.role = 'admin'
  ))
  WITH CHECK (EXISTS (
    SELECT 1 FROM public.users u
    WHERE u.id = auth.uid() AND u.role = 'admin'
  ));
