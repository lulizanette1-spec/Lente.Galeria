
-- =========================
-- PROFILES
-- =========================
CREATE TABLE public.profiles (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id UUID NOT NULL UNIQUE REFERENCES auth.users(id) ON DELETE CASCADE,
  studio_name TEXT,
  logo_url TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Profiles are viewable by everyone"
  ON public.profiles FOR SELECT USING (true);
CREATE POLICY "Users insert own profile"
  ON public.profiles FOR INSERT WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Users update own profile"
  ON public.profiles FOR UPDATE USING (auth.uid() = user_id);

-- Timestamp helper
CREATE OR REPLACE FUNCTION public.update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SET search_path = public;

CREATE TRIGGER update_profiles_updated_at
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- Auto-create profile on signup
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER SET search_path = public
AS $$
BEGIN
  INSERT INTO public.profiles (user_id, studio_name)
  VALUES (NEW.id, COALESCE(NEW.raw_user_meta_data->>'studio_name', split_part(NEW.email, '@', 1)));
  RETURN NEW;
END;
$$;

CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- =========================
-- EVENTS
-- =========================
CREATE TABLE public.events (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  photographer_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  slug TEXT NOT NULL UNIQUE,
  client_password TEXT,
  cover_url TEXT,
  status TEXT NOT NULL DEFAULT 'previews', -- 'previews' | 'selected' | 'delivered'
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.events ENABLE ROW LEVEL SECURITY;

-- Photographer manages own events
CREATE POLICY "Photographers view own events"
  ON public.events FOR SELECT USING (auth.uid() = photographer_id);
CREATE POLICY "Photographers create own events"
  ON public.events FOR INSERT WITH CHECK (auth.uid() = photographer_id);
CREATE POLICY "Photographers update own events"
  ON public.events FOR UPDATE USING (auth.uid() = photographer_id);
CREATE POLICY "Photographers delete own events"
  ON public.events FOR DELETE USING (auth.uid() = photographer_id);

-- Public: anyone with the slug can read the event (link privado por obscuridade do slug)
CREATE POLICY "Anyone can view events by slug"
  ON public.events FOR SELECT TO anon, authenticated USING (true);

CREATE TRIGGER update_events_updated_at
  BEFORE UPDATE ON public.events
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

CREATE INDEX idx_events_photographer ON public.events(photographer_id);
CREATE INDEX idx_events_slug ON public.events(slug);

-- =========================
-- PHOTOS
-- =========================
CREATE TABLE public.photos (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  event_id UUID NOT NULL REFERENCES public.events(id) ON DELETE CASCADE,
  storage_path TEXT NOT NULL,
  type TEXT NOT NULL DEFAULT 'preview', -- 'preview' | 'final'
  original_name TEXT,
  position INT NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.photos ENABLE ROW LEVEL SECURITY;

-- Photographer manages own photos
CREATE POLICY "Photographers manage own photos"
  ON public.photos FOR ALL
  USING (EXISTS (SELECT 1 FROM public.events e WHERE e.id = photos.event_id AND e.photographer_id = auth.uid()))
  WITH CHECK (EXISTS (SELECT 1 FROM public.events e WHERE e.id = photos.event_id AND e.photographer_id = auth.uid()));

-- Public read (cliente via link)
CREATE POLICY "Anyone can view photos"
  ON public.photos FOR SELECT TO anon, authenticated USING (true);

CREATE INDEX idx_photos_event ON public.photos(event_id);

-- =========================
-- SELECTIONS (favoritas do cliente)
-- =========================
CREATE TABLE public.selections (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  event_id UUID NOT NULL REFERENCES public.events(id) ON DELETE CASCADE,
  photo_id UUID NOT NULL REFERENCES public.photos(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(event_id, photo_id)
);

ALTER TABLE public.selections ENABLE ROW LEVEL SECURITY;

-- Public: cliente pode marcar/desmarcar via link (sem auth)
CREATE POLICY "Anyone can view selections"
  ON public.selections FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY "Anyone can insert selections"
  ON public.selections FOR INSERT TO anon, authenticated WITH CHECK (true);
CREATE POLICY "Anyone can delete selections"
  ON public.selections FOR DELETE TO anon, authenticated USING (true);

CREATE INDEX idx_selections_event ON public.selections(event_id);

-- =========================
-- STORAGE BUCKETS
-- =========================
INSERT INTO storage.buckets (id, name, public) VALUES ('logos', 'logos', true);
INSERT INTO storage.buckets (id, name, public) VALUES ('photos', 'photos', true);

-- Logos: público leitura; só o dono escreve (pasta = user_id)
CREATE POLICY "Logo public read"
  ON storage.objects FOR SELECT USING (bucket_id = 'logos');
CREATE POLICY "Users upload own logo"
  ON storage.objects FOR INSERT
  WITH CHECK (bucket_id = 'logos' AND auth.uid()::text = (storage.foldername(name))[1]);
CREATE POLICY "Users update own logo"
  ON storage.objects FOR UPDATE
  USING (bucket_id = 'logos' AND auth.uid()::text = (storage.foldername(name))[1]);
CREATE POLICY "Users delete own logo"
  ON storage.objects FOR DELETE
  USING (bucket_id = 'logos' AND auth.uid()::text = (storage.foldername(name))[1]);

-- Photos: público leitura (cliente via link); só o dono escreve (pasta = user_id)
CREATE POLICY "Photos public read"
  ON storage.objects FOR SELECT USING (bucket_id = 'photos');
CREATE POLICY "Users upload own photos"
  ON storage.objects FOR INSERT
  WITH CHECK (bucket_id = 'photos' AND auth.uid()::text = (storage.foldername(name))[1]);
CREATE POLICY "Users update own photos"
  ON storage.objects FOR UPDATE
  USING (bucket_id = 'photos' AND auth.uid()::text = (storage.foldername(name))[1]);
CREATE POLICY "Users delete own photos"
  ON storage.objects FOR DELETE
  USING (bucket_id = 'photos' AND auth.uid()::text = (storage.foldername(name))[1]);
