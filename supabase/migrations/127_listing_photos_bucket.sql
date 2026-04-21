INSERT INTO storage.buckets (id, name, public, file_size_limit)
VALUES ('listing-photos', 'listing-photos', true, 15728640)
ON CONFLICT (id) DO UPDATE
  SET public = EXCLUDED.public,
      file_size_limit = EXCLUDED.file_size_limit;

DROP POLICY IF EXISTS "Hosts can upload their own listing photos" ON storage.objects;
CREATE POLICY "Hosts can upload their own listing photos"
ON storage.objects FOR INSERT
TO authenticated
WITH CHECK (
  bucket_id = 'listing-photos'
  AND (storage.foldername(name))[1] = auth.uid()::text
);

DROP POLICY IF EXISTS "Anyone can read listing photos" ON storage.objects;
CREATE POLICY "Anyone can read listing photos"
ON storage.objects FOR SELECT
TO public
USING (bucket_id = 'listing-photos');

DROP POLICY IF EXISTS "Hosts can update their own listing photos" ON storage.objects;
CREATE POLICY "Hosts can update their own listing photos"
ON storage.objects FOR UPDATE
TO authenticated
USING (
  bucket_id = 'listing-photos'
  AND (storage.foldername(name))[1] = auth.uid()::text
);

DROP POLICY IF EXISTS "Hosts can delete their own listing photos" ON storage.objects;
CREATE POLICY "Hosts can delete their own listing photos"
ON storage.objects FOR DELETE
TO authenticated
USING (
  bucket_id = 'listing-photos'
  AND (storage.foldername(name))[1] = auth.uid()::text
);
