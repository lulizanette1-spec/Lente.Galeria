
-- Tornar bucket photos privado
UPDATE storage.buckets SET public = false WHERE id = 'photos';

-- Política: dono do evento pode ler/gerenciar seus próprios arquivos no bucket photos
DROP POLICY IF EXISTS "Photographers read own photos files" ON storage.objects;
CREATE POLICY "Photographers read own photos files"
ON storage.objects FOR SELECT
TO authenticated
USING (bucket_id = 'photos' AND auth.uid()::text = (storage.foldername(name))[1]);

DROP POLICY IF EXISTS "Photographers write own photos files" ON storage.objects;
CREATE POLICY "Photographers write own photos files"
ON storage.objects FOR INSERT
TO authenticated
WITH CHECK (bucket_id = 'photos' AND auth.uid()::text = (storage.foldername(name))[1]);

DROP POLICY IF EXISTS "Photographers update own photos files" ON storage.objects;
CREATE POLICY "Photographers update own photos files"
ON storage.objects FOR UPDATE
TO authenticated
USING (bucket_id = 'photos' AND auth.uid()::text = (storage.foldername(name))[1]);

DROP POLICY IF EXISTS "Photographers delete own photos files" ON storage.objects;
CREATE POLICY "Photographers delete own photos files"
ON storage.objects FOR DELETE
TO authenticated
USING (bucket_id = 'photos' AND auth.uid()::text = (storage.foldername(name))[1]);

-- Remover policies SELECT restritas no bucket público de logos (falsa sensação de segurança)
DO $$
DECLARE r record;
BEGIN
  FOR r IN
    SELECT policyname FROM pg_policies
    WHERE schemaname='storage' AND tablename='objects'
      AND policyname ILIKE '%logo%'
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON storage.objects', r.policyname);
  END LOOP;
END $$;
