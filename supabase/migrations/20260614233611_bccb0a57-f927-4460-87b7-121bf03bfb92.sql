
-- Transfer admin role to zanetteluisa02@gmail.com only
DELETE FROM public.user_roles WHERE role = 'admin';

INSERT INTO public.user_roles (user_id, role)
SELECT id, 'admin'::app_role FROM auth.users WHERE email = 'zanetteluisa02@gmail.com'
ON CONFLICT DO NOTHING;

-- Ensure admin profile is approved
UPDATE public.profiles SET approval_status = 'approved'
WHERE user_id IN (SELECT id FROM auth.users WHERE email = 'zanetteluisa02@gmail.com');

-- Update signup trigger so the owner email is zanetteluisa02@gmail.com
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  is_owner boolean := (NEW.email = 'zanetteluisa02@gmail.com');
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
