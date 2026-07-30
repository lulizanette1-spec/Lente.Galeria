-- A checagem de limite de armazenamento por plano existia apenas no
-- frontend (src/routes/app.$slug.tsx). Como as policies de storage.objects
-- e da tabela public.photos só validam propriedade (auth.uid()), qualquer
-- usuário autenticado podia inserir fotos além do limite do seu plano
-- chamando a API do Supabase diretamente, sem passar pela UI.
--
-- Este trigger aplica o limite no banco, que é a única camada que o
-- cliente não controla. Os valores em bytes devem ficar em sincronia com
-- PLAN_LIMITS em src/lib/plans.ts.

CREATE OR REPLACE FUNCTION public.enforce_photo_plan_quota()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_photographer_id UUID;
  v_plan public.plan_tier;
  v_limit_bytes BIGINT;
  v_used_bytes BIGINT;
BEGIN
  SELECT e.photographer_id INTO v_photographer_id
  FROM public.events e
  WHERE e.id = NEW.event_id;

  SELECT p.plan INTO v_plan
  FROM public.profiles p
  WHERE p.user_id = v_photographer_id;

  v_limit_bytes := CASE COALESCE(v_plan, 'basic')
    WHEN 'plus' THEN 2::bigint * 1024 * 1024 * 1024 * 1024   -- 2 TB
    ELSE 20::bigint * 1024 * 1024 * 1024                     -- 20 GB
  END;

  SELECT COALESCE(SUM(size_bytes), 0) INTO v_used_bytes
  FROM public.photos
  WHERE event_id = NEW.event_id
    AND id <> COALESCE(NEW.id, '00000000-0000-0000-0000-000000000000'::uuid);

  IF v_used_bytes + COALESCE(NEW.size_bytes, 0) > v_limit_bytes THEN
    RAISE EXCEPTION 'Limite de armazenamento do plano atingido para este evento'
      USING ERRCODE = 'check_violation';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_enforce_photo_plan_quota ON public.photos;
CREATE TRIGGER trg_enforce_photo_plan_quota
  BEFORE INSERT OR UPDATE OF size_bytes ON public.photos
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_photo_plan_quota();
