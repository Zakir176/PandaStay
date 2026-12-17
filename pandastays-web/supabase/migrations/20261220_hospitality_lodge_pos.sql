-- ==============================================================================
-- PandaStays — Executive Suite: Hospitality / Lodge POS Migration (Idempotent)
-- ==============================================================================
-- Adds 3rd property mode ('hospitality') for Lodges, Guest Houses & Serviced
-- Apartments on top of 20261212_production_baseline.sql without modifying any
-- Basic Suite ('boarding_house' | 'residential') tables or data.
--
-- Sections:
--   SECTION 1 — Extend public.properties & public.rooms for Hospitality
--   SECTION 2 — Create public.property_staff (Anti-Leakage Receptionist Auth)
--   SECTION 3 — Create public.stays (Nightly Bookings, Walk-ins & Overlap Guard)
--   SECTION 4 — Extend public.payments (Unified Tenancy/Stay Ledger + recorded_by)
--   SECTION 5 — Auth Staff-Linking Trigger & RPC (link_staff_profile)
--   SECTION 6 — Cycle-Free RLS Policies & Least-Privilege Grants
-- ==============================================================================

-- ==============================================================================
-- SECTION 1: Extend public.properties & public.rooms for Hospitality
-- ==============================================================================

-- 1.1 Widen public.properties.property_type CHECK constraint to include 'hospitality'
DO $$
DECLARE
  con RECORD;
BEGIN
  FOR con IN
    SELECT c.conname
    FROM pg_constraint c
    JOIN pg_class t ON t.oid = c.conrelid
    JOIN pg_namespace n ON n.oid = t.relnamespace
    WHERE n.nspname = 'public'
      AND t.relname = 'properties'
      AND c.contype = 'c'
      AND pg_get_constraintdef(c.oid) ILIKE '%property_type%'
  LOOP
    EXECUTE format('ALTER TABLE public.properties DROP CONSTRAINT IF EXISTS %I', con.conname);
  END LOOP;
END $$;

ALTER TABLE public.properties
  ADD CONSTRAINT properties_property_type_check
  CHECK (property_type IN ('boarding_house', 'residential', 'hospitality'));

-- 1.2 Extend public.rooms with hospitality-optional columns
ALTER TABLE public.rooms
  ADD COLUMN IF NOT EXISTS room_category VARCHAR(50) NOT NULL DEFAULT 'Standard',
  ADD COLUMN IF NOT EXISTS nightly_rate NUMERIC(12, 2) NOT NULL DEFAULT 0.00
    CHECK (nightly_rate >= 0),
  ADD COLUMN IF NOT EXISTS housekeeping_status VARCHAR(24) NOT NULL DEFAULT 'clean'
    CHECK (housekeeping_status IN ('clean', 'occupied', 'dirty', 'maintenance'));

CREATE INDEX IF NOT EXISTS idx_rooms_housekeeping
  ON public.rooms (property_id, housekeeping_status);

-- ==============================================================================
-- SECTION 2: public.property_staff (Anti-Leakage Receptionist / Manager Auth)
-- ==============================================================================

CREATE TABLE IF NOT EXISTS public.property_staff (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    property_id UUID NOT NULL REFERENCES public.properties(id) ON DELETE CASCADE,
    landlord_id UUID NOT NULL REFERENCES public.landlords(id) ON DELETE CASCADE,
    auth_user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
    name VARCHAR(255) NOT NULL,
    email VARCHAR(255) NOT NULL,
    phone VARCHAR(50),
    role VARCHAR(24) NOT NULL DEFAULT 'receptionist'
      CHECK (role IN ('receptionist', 'manager')),
    status VARCHAR(24) NOT NULL DEFAULT 'active'
      CHECK (status IN ('active', 'suspended')),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW() NOT NULL,
    CONSTRAINT unique_staff_email_per_property UNIQUE (property_id, email)
);

CREATE INDEX IF NOT EXISTS idx_property_staff_auth_user ON public.property_staff (auth_user_id);
CREATE INDEX IF NOT EXISTS idx_property_staff_property ON public.property_staff (property_id);
CREATE INDEX IF NOT EXISTS idx_property_staff_email_lower ON public.property_staff (LOWER(email));

-- ==============================================================================
-- SECTION 3: public.stays (Nightly Bookings, Walk-in Check-ins & Overlap Guard)
-- ==============================================================================

CREATE TABLE IF NOT EXISTS public.stays (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    property_id UUID NOT NULL REFERENCES public.properties(id) ON DELETE CASCADE,
    room_id UUID NOT NULL REFERENCES public.rooms(id) ON DELETE RESTRICT,
    guest_name VARCHAR(255) NOT NULL,
    guest_phone VARCHAR(50),
    guest_id_number VARCHAR(100),
    check_in_date DATE NOT NULL,
    check_out_date DATE NOT NULL CHECK (check_out_date > check_in_date),
    nights INT NOT NULL CHECK (nights >= 1),
    nightly_rate NUMERIC(12, 2) NOT NULL DEFAULT 0.00 CHECK (nightly_rate >= 0),
    total_amount NUMERIC(12, 2) NOT NULL DEFAULT 0.00 CHECK (total_amount >= 0),
    source VARCHAR(24) NOT NULL DEFAULT 'walk_in'
      CHECK (source IN ('walk_in', 'phone', 'online')),
    status VARCHAR(24) NOT NULL DEFAULT 'checked_in'
      CHECK (status IN ('reserved', 'checked_in', 'checked_out', 'cancelled', 'no_show')),
    checked_in_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
    checked_out_at TIMESTAMP WITH TIME ZONE,
    notes TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW() NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_stays_property_dates
  ON public.stays (property_id, check_in_date, check_out_date);
CREATE INDEX IF NOT EXISTS idx_stays_room_status
  ON public.stays (room_id, status);
CREATE INDEX IF NOT EXISTS idx_stays_checked_in_by
  ON public.stays (checked_in_by);

-- 3.1 Overlap-Prevention Trigger:
-- Prevents double-booking the same room for any active ('reserved' | 'checked_in') stay.
-- Back-to-back stays (existing.check_out_date = NEW.check_in_date) are cleanly ALLOWED.
CREATE OR REPLACE FUNCTION public.prevent_stay_date_overlap()
RETURNS TRIGGER AS $$
BEGIN
  IF NEW.status IN ('reserved', 'checked_in') THEN
    IF EXISTS (
      SELECT 1
      FROM public.stays existing
      WHERE existing.room_id = NEW.room_id
        AND existing.status IN ('reserved', 'checked_in')
        AND existing.id <> COALESCE(NEW.id, '00000000-0000-0000-0000-000000000000'::uuid)
        AND NEW.check_in_date < existing.check_out_date
        AND NEW.check_out_date > existing.check_in_date
    ) THEN
      RAISE EXCEPTION 'Room is already reserved or occupied for overlapping dates (% to %)',
        NEW.check_in_date, NEW.check_out_date
        USING ERRCODE = '23P01';
    END IF;
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

DROP TRIGGER IF EXISTS trg_stays_prevent_overlap ON public.stays;
CREATE TRIGGER trg_stays_prevent_overlap
  BEFORE INSERT OR UPDATE OF room_id, check_in_date, check_out_date, status ON public.stays
  FOR EACH ROW EXECUTE FUNCTION public.prevent_stay_date_overlap();

-- 3.2 Anti-Leakage Guard Trigger:
-- Non-owner staff cannot reduce total_amount/nightly_rate or cancel stays once recorded.
CREATE OR REPLACE FUNCTION public.enforce_stay_anti_leakage()
RETURNS TRIGGER AS $$
DECLARE
  v_is_owner BOOLEAN;
BEGIN
  -- Allow server-side service_role and SQL migrations (auth.uid() IS NULL)
  IF auth.uid() IS NULL OR current_setting('request.jwt.claim.role', true) = 'service_role' THEN
    RETURN NEW;
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM public.properties p
    WHERE p.id = OLD.property_id AND p.landlord_id = auth.uid()
  ) INTO v_is_owner;

  IF NOT v_is_owner THEN
    IF NEW.total_amount < OLD.total_amount OR NEW.nightly_rate < OLD.nightly_rate THEN
      RAISE EXCEPTION 'Only the property owner may discount or reduce stay totals'
        USING ERRCODE = '42501';
    END IF;
    IF NEW.status IN ('cancelled', 'no_show') AND OLD.status <> NEW.status THEN
      RAISE EXCEPTION 'Only the property owner may cancel a stay'
        USING ERRCODE = '42501';
    END IF;
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

DROP TRIGGER IF EXISTS trg_stays_anti_leakage ON public.stays;
CREATE TRIGGER trg_stays_anti_leakage
  BEFORE UPDATE ON public.stays
  FOR EACH ROW EXECUTE FUNCTION public.enforce_stay_anti_leakage();

-- ==============================================================================
-- SECTION 4: Extend public.payments (Unified Residential Tenancy + Lodge Stay)
-- ==============================================================================

ALTER TABLE public.payments
  ALTER COLUMN tenancy_id DROP NOT NULL;

ALTER TABLE public.payments
  ADD COLUMN IF NOT EXISTS stay_id UUID REFERENCES public.stays(id) ON DELETE CASCADE,
  ADD COLUMN IF NOT EXISTS recorded_by UUID REFERENCES auth.users(id) ON DELETE SET NULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'payments_tenancy_or_stay_xor_check'
      AND conrelid = 'public.payments'::regclass
  ) THEN
    ALTER TABLE public.payments
      ADD CONSTRAINT payments_tenancy_or_stay_xor_check
      CHECK (((tenancy_id IS NOT NULL)::int + (stay_id IS NOT NULL)::int) = 1);
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_payments_stay_id ON public.payments (stay_id);
CREATE INDEX IF NOT EXISTS idx_payments_recorded_by ON public.payments (recorded_by);

-- ==============================================================================
-- SECTION 5: Auth Staff-Linking Trigger, RPC & Safe Landlord Signup Guard
-- ==============================================================================

-- 5.1 Prevent handle_new_landlord() from turning invited property_staff into landlords
CREATE OR REPLACE FUNCTION public.handle_new_landlord()
RETURNS TRIGGER AS $$
DECLARE
  v_ref_code TEXT;
BEGIN
  IF COALESCE(NEW.raw_user_meta_data->>'role', 'landlord') = 'landlord'
     AND NOT EXISTS (
       SELECT 1 FROM public.property_staff ps
       WHERE LOWER(ps.email) = LOWER(NEW.email)
     ) THEN
    v_ref_code := NULLIF(
      UPPER(REGEXP_REPLACE(COALESCE(NEW.raw_user_meta_data->>'referral_code', ''), '[^A-Za-z0-9_-]', '', 'g')),
      ''
    );

    INSERT INTO public.landlords (id, name, email, phone, referred_by_code)
    VALUES (
      NEW.id,
      COALESCE(NULLIF(TRIM(NEW.raw_user_meta_data->>'name'), ''), split_part(NEW.email, '@', 1)),
      NEW.email,
      COALESCE(TRIM(NEW.raw_user_meta_data->>'phone'), ''),
      LEFT(v_ref_code, 24)
    )
    ON CONFLICT (id) DO UPDATE SET
      name = EXCLUDED.name,
      email = EXCLUDED.email,
      phone = CASE WHEN EXCLUDED.phone <> '' THEN EXCLUDED.phone ELSE public.landlords.phone END,
      referred_by_code = COALESCE(public.landlords.referred_by_code, EXCLUDED.referred_by_code);
  END IF;
  RETURN NEW;
EXCEPTION
  WHEN unique_violation THEN
    RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

-- 5.2 Auto-link unlinked property_staff rows when an invited staff member confirms email
CREATE OR REPLACE FUNCTION public.link_staff_on_confirm()
RETURNS TRIGGER AS $$
BEGIN
  IF NEW.email_confirmed_at IS NOT NULL
     AND (TG_OP = 'INSERT' OR OLD.email_confirmed_at IS NULL) THEN
    UPDATE public.property_staff
    SET auth_user_id = NEW.id
    WHERE LOWER(email) = LOWER(NEW.email)
      AND auth_user_id IS NULL;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

DROP TRIGGER IF EXISTS on_auth_user_staff_confirmed ON auth.users;
CREATE TRIGGER on_auth_user_staff_confirmed
  AFTER INSERT OR UPDATE OF email_confirmed_at ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.link_staff_on_confirm();

-- 5.3 RPC: Authenticated staff member claims unlinked rows matching their verified JWT email
CREATE OR REPLACE FUNCTION public.link_staff_profile()
RETURNS void AS $$
BEGIN
  IF auth.uid() IS NOT NULL AND auth.jwt()->>'email' IS NOT NULL THEN
    UPDATE public.property_staff
    SET auth_user_id = auth.uid()
    WHERE LOWER(email) = LOWER(auth.jwt()->>'email')
      AND auth_user_id IS NULL;
  END IF;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

REVOKE ALL ON FUNCTION public.link_staff_profile() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.link_staff_profile() TO authenticated;

-- ==============================================================================
-- SECTION 6: Cycle-Free RLS Policies & Least-Privilege Grants
-- ==============================================================================

ALTER TABLE public.property_staff ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.stays ENABLE ROW LEVEL SECURITY;

-- Cycle-free SECURITY DEFINER lookup helpers for staff & stays
CREATE OR REPLACE FUNCTION public.my_staff_property_ids()
RETURNS SETOF UUID AS $$
  SELECT ps.property_id
  FROM public.property_staff ps
  JOIN public.landlords l ON l.id = ps.landlord_id
  WHERE ps.auth_user_id = auth.uid()
    AND ps.status = 'active'
    AND l.account_status NOT IN ('on_hold', 'suspended');
$$ LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public;

CREATE OR REPLACE FUNCTION public.my_landlord_stay_ids()
RETURNS SETOF UUID AS $$
  SELECT s.id
  FROM public.stays s
  JOIN public.properties p ON p.id = s.property_id
  WHERE p.landlord_id = auth.uid();
$$ LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public;

CREATE OR REPLACE FUNCTION public.my_staff_stay_ids()
RETURNS SETOF UUID AS $$
  SELECT s.id
  FROM public.stays s
  WHERE s.property_id IN (SELECT public.my_staff_property_ids());
$$ LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public;

REVOKE ALL ON FUNCTION public.my_staff_property_ids() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.my_landlord_stay_ids() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.my_staff_stay_ids() FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.my_staff_property_ids() TO authenticated;
GRANT EXECUTE ON FUNCTION public.my_landlord_stay_ids() TO authenticated;
GRANT EXECUTE ON FUNCTION public.my_staff_stay_ids() TO authenticated;

-- Drop hospitality policies safely before re-creating (idempotent)
DROP POLICY IF EXISTS "property_staff_landlord_all" ON public.property_staff;
DROP POLICY IF EXISTS "property_staff_select_own" ON public.property_staff;
DROP POLICY IF EXISTS "properties_staff_select" ON public.properties;
DROP POLICY IF EXISTS "rooms_staff_select" ON public.rooms;
DROP POLICY IF EXISTS "stays_landlord_all" ON public.stays;
DROP POLICY IF EXISTS "stays_staff_select" ON public.stays;
DROP POLICY IF EXISTS "stays_staff_insert" ON public.stays;
DROP POLICY IF EXISTS "stays_staff_update_checkout" ON public.stays;
DROP POLICY IF EXISTS "payments_landlord_select" ON public.payments;
DROP POLICY IF EXISTS "payments_staff_select" ON public.payments;
DROP POLICY IF EXISTS "reports_staff_select" ON public.reports;
DROP POLICY IF EXISTS "reports_staff_insert" ON public.reports;

-- property_staff: only owning landlord can manage; staff can read own row
CREATE POLICY "property_staff_landlord_all" ON public.property_staff
  FOR ALL TO authenticated
  USING (landlord_id = auth.uid() AND property_id IN (SELECT public.my_landlord_property_ids()))
  WITH CHECK (landlord_id = auth.uid() AND property_id IN (SELECT public.my_landlord_property_ids()));

CREATE POLICY "property_staff_select_own" ON public.property_staff
  FOR SELECT TO authenticated
  USING (auth_user_id = auth.uid());

-- properties & rooms: active staff can read assigned property and rooms
CREATE POLICY "properties_staff_select" ON public.properties
  FOR SELECT TO authenticated
  USING (id IN (SELECT public.my_staff_property_ids()));

CREATE POLICY "rooms_staff_select" ON public.rooms
  FOR SELECT TO authenticated
  USING (property_id IN (SELECT public.my_staff_property_ids()));

-- stays: owning landlord has full control; staff can SELECT, INSERT, and UPDATE check-out only (NO DELETE)
CREATE POLICY "stays_landlord_all" ON public.stays
  FOR ALL TO authenticated
  USING (property_id IN (SELECT public.my_landlord_property_ids()))
  WITH CHECK (property_id IN (SELECT public.my_landlord_property_ids()));

CREATE POLICY "stays_staff_select" ON public.stays
  FOR SELECT TO authenticated
  USING (property_id IN (SELECT public.my_staff_property_ids()));

CREATE POLICY "stays_staff_insert" ON public.stays
  FOR INSERT TO authenticated
  WITH CHECK (property_id IN (SELECT public.my_staff_property_ids()));

CREATE POLICY "stays_staff_update_checkout" ON public.stays
  FOR UPDATE TO authenticated
  USING (property_id IN (SELECT public.my_staff_property_ids()) AND status IN ('reserved', 'checked_in'))
  WITH CHECK (property_id IN (SELECT public.my_staff_property_ids()) AND status IN ('checked_in', 'checked_out'));

-- payments: extend landlord SELECT to include lodge stays; allow active staff SELECT on assigned property stays
-- Zero direct client INSERT/UPDATE/DELETE on payments (server service_role only)
CREATE POLICY "payments_landlord_select" ON public.payments
  FOR SELECT TO authenticated
  USING (
    tenancy_id IN (SELECT public.my_landlord_tenancy_ids())
    OR stay_id IN (SELECT public.my_landlord_stay_ids())
  );

CREATE POLICY "payments_staff_select" ON public.payments
  FOR SELECT TO authenticated
  USING (stay_id IN (SELECT public.my_staff_stay_ids()));

-- reports: active staff can read and log maintenance issues for their assigned property
CREATE POLICY "reports_staff_select" ON public.reports
  FOR SELECT TO authenticated
  USING (property_id IN (SELECT public.my_staff_property_ids()));

CREATE POLICY "reports_staff_insert" ON public.reports
  FOR INSERT TO authenticated
  WITH CHECK (property_id IN (SELECT public.my_staff_property_ids()));

-- Least-privilege table grants
REVOKE ALL ON public.property_staff, public.stays FROM anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.property_staff TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.stays TO authenticated;
REVOKE INSERT, UPDATE, DELETE ON public.payments FROM anon, authenticated;
GRANT SELECT ON public.payments TO authenticated;
