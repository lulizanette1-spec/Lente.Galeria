
-- Revogar EXECUTE público nas funções SECURITY DEFINER/helpers
REVOKE EXECUTE ON FUNCTION public.handle_new_user() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.update_updated_at_column() FROM PUBLIC, anon, authenticated;

-- Restringir listagem dos buckets: leitura individual continua funcionando por URL pública,
-- mas o cliente não consegue listar o conteúdo do bucket inteiro.
DROP POLICY IF EXISTS "Logo public read" ON storage.objects;
DROP POLICY IF EXISTS "Photos public read" ON storage.objects;

CREATE POLICY "Logo read by owner"
  ON storage.objects FOR SELECT
  USING (bucket_id = 'logos' AND auth.uid()::text = (storage.foldername(name))[1]);

CREATE POLICY "Photos read by owner"
  ON storage.objects FOR SELECT
  USING (bucket_id = 'photos' AND auth.uid()::text = (storage.foldername(name))[1]);
