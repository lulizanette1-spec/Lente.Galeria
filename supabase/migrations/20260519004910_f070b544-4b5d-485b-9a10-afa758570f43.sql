
-- Remove permissive public read policies. Public gallery access is now done
-- exclusively via server function (supabaseAdmin scoped by slug).
DROP POLICY IF EXISTS "Anyone can view events" ON public.events;
DROP POLICY IF EXISTS "Anyone can view photos" ON public.photos;
