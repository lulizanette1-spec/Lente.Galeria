
DROP POLICY IF EXISTS "logos public read" ON storage.objects;
DROP POLICY IF EXISTS "logos owner insert" ON storage.objects;
DROP POLICY IF EXISTS "logos owner update" ON storage.objects;
DROP POLICY IF EXISTS "logos owner delete" ON storage.objects;

CREATE POLICY "logos public read"
ON storage.objects FOR SELECT
USING (bucket_id = 'logos');

CREATE POLICY "logos owner insert"
ON storage.objects FOR INSERT TO authenticated
WITH CHECK (
  bucket_id = 'logos'
  AND auth.uid()::text = (storage.foldername(name))[1]
);

CREATE POLICY "logos owner update"
ON storage.objects FOR UPDATE TO authenticated
USING (
  bucket_id = 'logos'
  AND auth.uid()::text = (storage.foldername(name))[1]
)
WITH CHECK (
  bucket_id = 'logos'
  AND auth.uid()::text = (storage.foldername(name))[1]
);

CREATE POLICY "logos owner delete"
ON storage.objects FOR DELETE TO authenticated
USING (
  bucket_id = 'logos'
  AND auth.uid()::text = (storage.foldername(name))[1]
);
