
-- 1) Remover client_password (não é mais usado; o gate é o link)
ALTER TABLE public.events DROP COLUMN IF EXISTS client_password;

-- Limpar policies/grants e view antigos sobre events
DROP VIEW IF EXISTS public.public_events;
DROP POLICY IF EXISTS "Public can read non-sensitive event fields via view" ON public.events;
GRANT SELECT ON public.events TO anon, authenticated;

CREATE POLICY "Anyone can view events"
ON public.events FOR SELECT
TO anon, authenticated
USING (true);

-- 2) Função has_approved_profile
CREATE OR REPLACE FUNCTION public.has_approved_profile(_user_id uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE user_id = _user_id AND approval_status = 'approved'
  )
$$;
REVOKE EXECUTE ON FUNCTION public.has_approved_profile(uuid) FROM anon, authenticated, public;

-- Reaplicar policies de events exigindo aprovação no INSERT/UPDATE/DELETE
DROP POLICY IF EXISTS "Photographers create own events" ON public.events;
DROP POLICY IF EXISTS "Photographers update own events" ON public.events;
DROP POLICY IF EXISTS "Photographers delete own events" ON public.events;

CREATE POLICY "Approved photographers create own events"
ON public.events FOR INSERT TO authenticated
WITH CHECK (auth.uid() = photographer_id AND public.has_approved_profile(auth.uid()));

CREATE POLICY "Approved photographers update own events"
ON public.events FOR UPDATE TO authenticated
USING (auth.uid() = photographer_id AND public.has_approved_profile(auth.uid()));

CREATE POLICY "Approved photographers delete own events"
ON public.events FOR DELETE TO authenticated
USING (auth.uid() = photographer_id AND public.has_approved_profile(auth.uid()));

-- Reaplicar policy de photos exigindo aprovação
DROP POLICY IF EXISTS "Photographers manage own photos" ON public.photos;
CREATE POLICY "Approved photographers manage own photos"
ON public.photos FOR ALL TO authenticated
USING (EXISTS (SELECT 1 FROM public.events e WHERE e.id = photos.event_id
        AND e.photographer_id = auth.uid() AND public.has_approved_profile(auth.uid())))
WITH CHECK (EXISTS (SELECT 1 FROM public.events e WHERE e.id = photos.event_id
        AND e.photographer_id = auth.uid() AND public.has_approved_profile(auth.uid())));

-- 3) Selections: bloquear escrita direta por anon, adicionar session_token
ALTER TABLE public.selections ADD COLUMN IF NOT EXISTS session_token text;

DROP POLICY IF EXISTS "Insert selection requires valid event" ON public.selections;
DROP POLICY IF EXISTS "Delete selection requires valid event" ON public.selections;

-- SELECT continua público (cliente e fotógrafo precisam ver favoritas)
-- INSERT/DELETE só para o fotógrafo dono do evento (cliente vai pela server function com admin)
CREATE POLICY "Photographer manage own event selections"
ON public.selections FOR ALL TO authenticated
USING (EXISTS (SELECT 1 FROM public.events e
        WHERE e.id = selections.event_id AND e.photographer_id = auth.uid()))
WITH CHECK (EXISTS (SELECT 1 FROM public.events e
        WHERE e.id = selections.event_id AND e.photographer_id = auth.uid()));
