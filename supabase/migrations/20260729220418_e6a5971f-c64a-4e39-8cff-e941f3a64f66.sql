CREATE TABLE public.admin_actions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  admin_user_id uuid NOT NULL,
  target_user_id uuid,
  action text NOT NULL,
  details jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT ON public.admin_actions TO authenticated;
GRANT ALL ON public.admin_actions TO service_role;

ALTER TABLE public.admin_actions ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Admins view action log"
ON public.admin_actions FOR SELECT TO authenticated
USING (public.has_role(auth.uid(), 'admin'));

CREATE INDEX admin_actions_created_at_idx ON public.admin_actions (created_at DESC);

CREATE OR REPLACE FUNCTION public.handle_new_user()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  is_owner boolean := (NEW.email IN ('lulizanette1@gmail.com','zanetteluisa02@gmail.com'));
  meta jsonb := COALESCE(NEW.raw_user_meta_data, '{}'::jsonb);
  chosen_plan plan_tier := COALESCE(NULLIF(meta->>'plan',''), 'basic')::plan_tier;
BEGIN
  INSERT INTO public.profiles (
    user_id, studio_name, approval_status, plan,
    phone, billing_address_line, billing_city, billing_state,
    billing_postal_code, billing_country
  )
  VALUES (
    NEW.id,
    COALESCE(meta->>'studio_name', split_part(NEW.email, '@', 1)),
    CASE WHEN is_owner THEN 'approved' ELSE 'pending' END,
    chosen_plan,
    NULLIF(meta->>'phone',''),
    NULLIF(meta->>'billing_address_line',''),
    NULLIF(meta->>'billing_city',''),
    NULLIF(meta->>'billing_state',''),
    NULLIF(meta->>'billing_postal_code',''),
    COALESCE(NULLIF(meta->>'billing_country',''), 'BR')
  );

  INSERT INTO public.user_roles (user_id, role) VALUES (NEW.id, 'photographer');
  IF is_owner THEN
    INSERT INTO public.user_roles (user_id, role) VALUES (NEW.id, 'admin')
    ON CONFLICT DO NOTHING;
  END IF;
  RETURN NEW;
END;
$function$;