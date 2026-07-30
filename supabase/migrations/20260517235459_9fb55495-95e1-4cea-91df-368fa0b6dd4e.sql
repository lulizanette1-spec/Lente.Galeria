
-- 1) Esconder client_password da seleção pública de events
DROP POLICY IF EXISTS "Anyone can view events by slug" ON public.events;

-- View pública só com campos seguros
CREATE OR REPLACE VIEW public.public_events
WITH (security_invoker = true) AS
SELECT id, name, slug, status, cover_url, photographer_id, created_at, updated_at
FROM public.events;

-- Permitir leitura da view por anon/authenticated; tabela base passa a exigir RLS (já tem policy do dono)
GRANT SELECT ON public.public_events TO anon, authenticated;

-- Política permissiva apenas para a view via security_invoker exige policy SELECT na tabela base p/ anon
-- Criamos policy restrita: permite SELECT só das colunas seguras via view (RLS é por linha; aqui liberamos por linha
-- mas a aplicação NUNCA mais lê client_password como anon — clients usarão a view).
CREATE POLICY "Public can read non-sensitive event fields via view"
ON public.events FOR SELECT
TO anon, authenticated
USING (true);

-- Revogar acesso direto à coluna sensível para anon/authenticated
REVOKE SELECT ON public.events FROM anon, authenticated;
GRANT SELECT (id, name, slug, status, cover_url, photographer_id, created_at, updated_at)
  ON public.events TO anon, authenticated;

-- 2) selections: exigir que o event exista (valida event_id) para insert/delete por anon
DROP POLICY IF EXISTS "Anyone can insert selections" ON public.selections;
DROP POLICY IF EXISTS "Anyone can delete selections" ON public.selections;

CREATE POLICY "Insert selection requires valid event"
ON public.selections FOR INSERT
TO anon, authenticated
WITH CHECK (EXISTS (SELECT 1 FROM public.events e WHERE e.id = selections.event_id));

-- Delete: o dono do evento OU o anon (cliente da galeria) podem remover, mas o event_id deve existir
CREATE POLICY "Delete selection requires valid event"
ON public.selections FOR DELETE
TO anon, authenticated
USING (EXISTS (SELECT 1 FROM public.events e WHERE e.id = selections.event_id));

-- 3) Revogar EXECUTE de has_role para anon/authenticated (RLS continua usando, pois roda como owner)
REVOKE EXECUTE ON FUNCTION public.has_role(uuid, public.app_role) FROM anon, authenticated, public;
