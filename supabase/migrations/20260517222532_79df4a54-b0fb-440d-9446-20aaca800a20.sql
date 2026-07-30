
-- Roles
CREATE TYPE public.app_role AS ENUM ('admin', 'photographer');

CREATE TABLE public.user_roles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  role public.app_role NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, role)
);
ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.has_role(_user_id uuid, _role public.app_role)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
  SELECT EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = _user_id AND role = _role)
$$;

CREATE POLICY "users see own roles" ON public.user_roles
  FOR SELECT USING (auth.uid() = user_id OR public.has_role(auth.uid(), 'admin'));
CREATE POLICY "admins manage roles" ON public.user_roles
  FOR ALL USING (public.has_role(auth.uid(), 'admin'))
  WITH CHECK (public.has_role(auth.uid(), 'admin'));

-- Approval on profiles
ALTER TABLE public.profiles ADD COLUMN approval_status text NOT NULL DEFAULT 'pending'
  CHECK (approval_status IN ('pending','approved','blocked'));

-- Replace overly-permissive profiles SELECT policy: admins see all, users see own
DROP POLICY IF EXISTS "Profiles are viewable by everyone" ON public.profiles;
CREATE POLICY "Users view own profile" ON public.profiles
  FOR SELECT USING (auth.uid() = user_id OR public.has_role(auth.uid(), 'admin'));
CREATE POLICY "Admins update any profile" ON public.profiles
  FOR UPDATE USING (public.has_role(auth.uid(), 'admin'));

-- Update handle_new_user trigger to also create default role
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
BEGIN
  INSERT INTO public.profiles (user_id, studio_name, approval_status)
  VALUES (NEW.id, COALESCE(NEW.raw_user_meta_data->>'studio_name', split_part(NEW.email, '@', 1)), 'pending');
  INSERT INTO public.user_roles (user_id, role) VALUES (NEW.id, 'photographer');
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
AFTER INSERT ON auth.users
FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- Drive tokens
CREATE TABLE public.drive_tokens (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  refresh_token text NOT NULL,
  access_token text,
  expires_at timestamptz,
  drive_email text,
  root_folder_id text,
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.drive_tokens ENABLE ROW LEVEL SECURITY;
CREATE POLICY "owner reads own drive token" ON public.drive_tokens
  FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY "owner writes own drive token" ON public.drive_tokens
  FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

ALTER TABLE public.photos ADD COLUMN drive_file_id text;
