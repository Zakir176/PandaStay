-- ==============================================================================
-- PandaStays Landlord Signup Trigger & Backfill — Migration
-- Ensures every new landlord created via Supabase Auth (web UI signup)
-- automatically receives a public.landlords profile row, and backfills any
-- existing auth.users landlord accounts that signed up before the trigger
-- was attached on auth.users.
-- Safe to run repeatedly on live databases.
-- ==============================================================================

-- 1. Trigger function: auto-provision public.landlords row on landlord signup
CREATE OR REPLACE FUNCTION public.handle_new_landlord()
RETURNS TRIGGER AS $$
BEGIN
  IF COALESCE(NEW.raw_user_meta_data->>'role', 'landlord') = 'landlord' THEN
    INSERT INTO public.landlords (id, name, email, phone)
    VALUES (
      NEW.id,
      COALESCE(NULLIF(TRIM(NEW.raw_user_meta_data->>'name'), ''), split_part(NEW.email, '@', 1)),
      NEW.email,
      COALESCE(TRIM(NEW.raw_user_meta_data->>'phone'), '')
    )
    ON CONFLICT (id) DO UPDATE SET
      name = EXCLUDED.name,
      email = EXCLUDED.email,
      phone = CASE WHEN EXCLUDED.phone <> '' THEN EXCLUDED.phone ELSE public.landlords.phone END;
  END IF;
  RETURN NEW;
EXCEPTION
  WHEN unique_violation THEN
    -- Never abort auth.users signup if an older landlord row already holds the email
    RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

-- 2. Attach trigger to auth.users
DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_landlord();

-- 3. Ensure landlords can always read their own profile row
ALTER TABLE public.landlords ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "landlords_select_own" ON public.landlords;
CREATE POLICY "landlords_select_own" ON public.landlords FOR SELECT
  USING (id = auth.uid());

-- 4. Backfill any existing landlord auth.users missing a public.landlords row
INSERT INTO public.landlords (id, name, email, phone)
SELECT
  u.id,
  COALESCE(NULLIF(TRIM(u.raw_user_meta_data->>'name'), ''), split_part(u.email, '@', 1)),
  u.email,
  COALESCE(TRIM(u.raw_user_meta_data->>'phone'), '')
FROM auth.users u
WHERE u.email IS NOT NULL
  AND COALESCE(u.raw_user_meta_data->>'role', 'landlord') = 'landlord'
  AND NOT EXISTS (SELECT 1 FROM public.landlords l WHERE l.id = u.id OR LOWER(l.email) = LOWER(u.email))
  AND NOT EXISTS (SELECT 1 FROM public.platform_admins pa WHERE pa.user_id = u.id OR LOWER(pa.email) = LOWER(u.email))
  AND NOT EXISTS (SELECT 1 FROM public.tenants t WHERE t.auth_user_id = u.id OR LOWER(t.email) = LOWER(u.email))
ON CONFLICT DO NOTHING;
