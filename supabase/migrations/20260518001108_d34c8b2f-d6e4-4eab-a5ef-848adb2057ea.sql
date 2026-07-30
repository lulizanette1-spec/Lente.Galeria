
DROP POLICY IF EXISTS "Anyone can view selections" ON public.selections;
REVOKE SELECT ON public.selections FROM anon;
-- authenticated continua lendo via policy "Photographer manage own event selections" (ALL)
