
-- 1) State CSRF p/ Drive OAuth
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS drive_pending_state text,
  ADD COLUMN IF NOT EXISTS drive_state_expires_at timestamptz;

-- 2) Restringir UPDATE em profiles: usuário não pode mexer em approval_status/plan
DROP POLICY IF EXISTS "Users update own profile" ON public.profiles;
DROP POLICY IF EXISTS "Admins update any profile" ON public.profiles;

-- Admin pode tudo
CREATE POLICY "Admins update any profile"
ON public.profiles FOR UPDATE TO authenticated
USING (public.has_role(auth.uid(), 'admin'))
WITH CHECK (public.has_role(auth.uid(), 'admin'));

-- Usuário comum: política permite UPDATE da própria linha; grants de coluna
-- garantem que apenas as colunas seguras possam ser alteradas.
CREATE POLICY "Users update own profile (safe columns)"
ON public.profiles FOR UPDATE TO authenticated
USING (auth.uid() = user_id)
WITH CHECK (auth.uid() = user_id);

REVOKE UPDATE ON public.profiles FROM authenticated, anon;
GRANT SELECT ON public.profiles TO authenticated;
GRANT INSERT ON public.profiles TO authenticated;
GRANT UPDATE (studio_name, logo_url, drive_pending_state, drive_state_expires_at, updated_at)
  ON public.profiles TO authenticated;
-- Admin precisa atualizar approval_status e plan via supabaseAdmin (service role bypassa grants),
-- então não precisamos liberar essas colunas para 'authenticated'.
