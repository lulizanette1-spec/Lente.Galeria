-- Plan enum
DO $$ BEGIN
  CREATE TYPE public.plan_tier AS ENUM ('basic', 'plus');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS plan public.plan_tier NOT NULL DEFAULT 'basic';

ALTER TABLE public.photos
  ADD COLUMN IF NOT EXISTS size_bytes BIGINT NOT NULL DEFAULT 0;

CREATE INDEX IF NOT EXISTS idx_photos_event_size ON public.photos(event_id, size_bytes);