-- ==============================================================================
-- PandaStays Live Database Multi-Tenant RLS Lockdown — Migration
-- Removes ALL legacy permissive ("Allow public read ...") policies on every
-- operational table and enforces strict, cycle-free row-level isolation for
-- Landlords and Student Tenants. Unauthenticated (anon) gets zero table access.
-- Safe to run repeatedly on live databases.
-- ==============================================================================

-- 1. Enable RLS on all operational tables
ALTER TABLE public.landlords ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.properties ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.rooms ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bed_spaces ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tenants ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tenancies ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.reminder_log ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF to_regclass('public.rent_charges') IS NOT NULL THEN
    EXECUTE 'ALTER TABLE public.rent_charges ENABLE ROW LEVEL SECURITY';
  END IF;
END $$;

-- 2. Drop EVERY existing policy on operational tables so no legacy public-read policy survives
DO $$
DECLARE
  pol RECORD;
BEGIN
  FOR pol IN
    SELECT schemaname, tablename, policyname
    FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename IN (
        'landlords', 'properties', 'rooms', 'bed_spaces',
        'tenants', 'tenancies', 'payments', 'reports',
        'reminder_log', 'rent_charges'
      )
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON %I.%I', pol.policyname, pol.schemaname, pol.tablename);
  END LOOP;
END $$;

-- 3. Cycle-free SECURITY DEFINER scope helpers (strictly keyed to auth.uid())
CREATE OR REPLACE FUNCTION public.my_landlord_property_ids()
RETURNS SETOF UUID AS $$
  SELECT id FROM public.properties WHERE landlord_id = auth.uid();
$$ LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public;

CREATE OR REPLACE FUNCTION public.my_landlord_room_ids()
RETURNS SETOF UUID AS $$
  SELECT r.id
  FROM public.rooms r
  JOIN public.properties p ON p.id = r.property_id
  WHERE p.landlord_id = auth.uid();
$$ LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public;

CREATE OR REPLACE FUNCTION public.my_landlord_bed_ids()
RETURNS SETOF UUID AS $$
  SELECT bs.id
  FROM public.bed_spaces bs
  JOIN public.rooms r ON r.id = bs.room_id
  JOIN public.properties p ON p.id = r.property_id
  WHERE p.landlord_id = auth.uid();
$$ LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public;

CREATE OR REPLACE FUNCTION public.my_landlord_tenancy_ids()
RETURNS SETOF UUID AS $$
  SELECT tc.id
  FROM public.tenancies tc
  JOIN public.bed_spaces bs ON bs.id = tc.bed_space_id
  JOIN public.rooms r ON r.id = bs.room_id
  JOIN public.properties p ON p.id = r.property_id
  WHERE p.landlord_id = auth.uid();
$$ LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public;

CREATE OR REPLACE FUNCTION public.my_landlord_tenant_ids()
RETURNS SETOF UUID AS $$
  SELECT DISTINCT tc.tenant_id
  FROM public.tenancies tc
  JOIN public.bed_spaces bs ON bs.id = tc.bed_space_id
  JOIN public.rooms r ON r.id = bs.room_id
  JOIN public.properties p ON p.id = r.property_id
  WHERE p.landlord_id = auth.uid();
$$ LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public;

CREATE OR REPLACE FUNCTION public.my_tenant_ids()
RETURNS SETOF UUID AS $$
  SELECT id FROM public.tenants WHERE auth_user_id = auth.uid();
$$ LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public;

CREATE OR REPLACE FUNCTION public.my_tenant_tenancy_ids()
RETURNS SETOF UUID AS $$
  SELECT tc.id
  FROM public.tenancies tc
  JOIN public.tenants te ON te.id = tc.tenant_id
  WHERE te.auth_user_id = auth.uid();
$$ LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public;

CREATE OR REPLACE FUNCTION public.my_tenant_bed_ids()
RETURNS SETOF UUID AS $$
  SELECT DISTINCT tc.bed_space_id
  FROM public.tenancies tc
  JOIN public.tenants te ON te.id = tc.tenant_id
  WHERE te.auth_user_id = auth.uid();
$$ LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public;

CREATE OR REPLACE FUNCTION public.my_tenant_room_ids()
RETURNS SETOF UUID AS $$
  SELECT DISTINCT bs.room_id
  FROM public.tenancies tc
  JOIN public.tenants te ON te.id = tc.tenant_id
  JOIN public.bed_spaces bs ON bs.id = tc.bed_space_id
  WHERE te.auth_user_id = auth.uid();
$$ LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public;

CREATE OR REPLACE FUNCTION public.my_tenant_property_ids()
RETURNS SETOF UUID AS $$
  SELECT DISTINCT r.property_id
  FROM public.tenancies tc
  JOIN public.tenants te ON te.id = tc.tenant_id
  JOIN public.bed_spaces bs ON bs.id = tc.bed_space_id
  JOIN public.rooms r ON r.id = bs.room_id
  WHERE te.auth_user_id = auth.uid();
$$ LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public;

-- Lock helper execution strictly to authenticated users
REVOKE ALL ON FUNCTION public.my_landlord_property_ids() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.my_landlord_room_ids() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.my_landlord_bed_ids() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.my_landlord_tenancy_ids() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.my_landlord_tenant_ids() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.my_tenant_ids() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.my_tenant_tenancy_ids() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.my_tenant_bed_ids() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.my_tenant_room_ids() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.my_tenant_property_ids() FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.my_landlord_property_ids() TO authenticated;
GRANT EXECUTE ON FUNCTION public.my_landlord_room_ids() TO authenticated;
GRANT EXECUTE ON FUNCTION public.my_landlord_bed_ids() TO authenticated;
GRANT EXECUTE ON FUNCTION public.my_landlord_tenancy_ids() TO authenticated;
GRANT EXECUTE ON FUNCTION public.my_landlord_tenant_ids() TO authenticated;
GRANT EXECUTE ON FUNCTION public.my_tenant_ids() TO authenticated;
GRANT EXECUTE ON FUNCTION public.my_tenant_tenancy_ids() TO authenticated;
GRANT EXECUTE ON FUNCTION public.my_tenant_bed_ids() TO authenticated;
GRANT EXECUTE ON FUNCTION public.my_tenant_room_ids() TO authenticated;
GRANT EXECUTE ON FUNCTION public.my_tenant_property_ids() TO authenticated;

-- 4. Strict Multi-Tenant Policies (authenticated only — anon has zero access)

-- Landlords
CREATE POLICY "landlords_select_own" ON public.landlords FOR SELECT TO authenticated
  USING (id = auth.uid());

CREATE POLICY "landlords_update_own" ON public.landlords FOR UPDATE TO authenticated
  USING (id = auth.uid());

CREATE POLICY "landlords_insert_own" ON public.landlords FOR INSERT TO authenticated
  WITH CHECK (id = auth.uid());

-- Properties
CREATE POLICY "properties_landlord_all" ON public.properties FOR ALL TO authenticated
  USING (landlord_id = auth.uid())
  WITH CHECK (landlord_id = auth.uid());

CREATE POLICY "properties_tenant_select_own" ON public.properties FOR SELECT TO authenticated
  USING (id IN (SELECT public.my_tenant_property_ids()));

-- Rooms
CREATE POLICY "rooms_landlord_all" ON public.rooms FOR ALL TO authenticated
  USING (property_id IN (SELECT public.my_landlord_property_ids()))
  WITH CHECK (property_id IN (SELECT public.my_landlord_property_ids()));

CREATE POLICY "rooms_tenant_select_own" ON public.rooms FOR SELECT TO authenticated
  USING (id IN (SELECT public.my_tenant_room_ids()));

-- Bed Spaces
CREATE POLICY "bed_spaces_landlord_all" ON public.bed_spaces FOR ALL TO authenticated
  USING (room_id IN (SELECT public.my_landlord_room_ids()))
  WITH CHECK (room_id IN (SELECT public.my_landlord_room_ids()));

CREATE POLICY "bed_spaces_tenant_select_own" ON public.bed_spaces FOR SELECT TO authenticated
  USING (id IN (SELECT public.my_tenant_bed_ids()));

-- Tenants
CREATE POLICY "tenants_select_own" ON public.tenants FOR SELECT TO authenticated
  USING (auth_user_id = auth.uid());

CREATE POLICY "tenants_update_own" ON public.tenants FOR UPDATE TO authenticated
  USING (auth_user_id = auth.uid());

CREATE POLICY "tenants_landlord_select" ON public.tenants FOR SELECT TO authenticated
  USING (id IN (SELECT public.my_landlord_tenant_ids()));

CREATE POLICY "tenants_landlord_insert" ON public.tenants FOR INSERT TO authenticated
  WITH CHECK (EXISTS (SELECT 1 FROM public.landlords WHERE id = auth.uid()));

-- Tenancies
CREATE POLICY "tenancies_landlord_all" ON public.tenancies FOR ALL TO authenticated
  USING (bed_space_id IN (SELECT public.my_landlord_bed_ids()))
  WITH CHECK (bed_space_id IN (SELECT public.my_landlord_bed_ids()));

CREATE POLICY "tenancies_tenant_select_own" ON public.tenancies FOR SELECT TO authenticated
  USING (tenant_id IN (SELECT public.my_tenant_ids()));

-- Payments (read-only on client; all writes go through backend service_role)
CREATE POLICY "payments_landlord_select" ON public.payments FOR SELECT TO authenticated
  USING (tenancy_id IN (SELECT public.my_landlord_tenancy_ids()));

CREATE POLICY "payments_tenant_select_own" ON public.payments FOR SELECT TO authenticated
  USING (tenancy_id IN (SELECT public.my_tenant_tenancy_ids()));

-- Reports
CREATE POLICY "reports_landlord_all" ON public.reports FOR ALL TO authenticated
  USING (property_id IN (SELECT public.my_landlord_property_ids()))
  WITH CHECK (property_id IN (SELECT public.my_landlord_property_ids()));

CREATE POLICY "reports_tenant_select_own" ON public.reports FOR SELECT TO authenticated
  USING (tenant_id IN (SELECT public.my_tenant_ids()));

CREATE POLICY "reports_tenant_insert_own" ON public.reports FOR INSERT TO authenticated
  WITH CHECK (tenant_id IN (SELECT public.my_tenant_ids()));

-- Reminder Log
CREATE POLICY "reminder_log_landlord_select" ON public.reminder_log FOR SELECT TO authenticated
  USING (tenancy_id IN (SELECT public.my_landlord_tenancy_ids()));

CREATE POLICY "reminder_log_landlord_insert" ON public.reminder_log FOR INSERT TO authenticated
  WITH CHECK (tenancy_id IN (SELECT public.my_landlord_tenancy_ids()));

-- Rent Charges (if table exists)
DO $$
BEGIN
  IF to_regclass('public.rent_charges') IS NOT NULL THEN
    EXECUTE '
      CREATE POLICY "rent_charges_landlord_all" ON public.rent_charges FOR ALL TO authenticated
        USING (tenancy_id IN (SELECT public.my_landlord_tenancy_ids()))
        WITH CHECK (tenancy_id IN (SELECT public.my_landlord_tenancy_ids()))
    ';
    EXECUTE '
      CREATE POLICY "rent_charges_tenant_select_own" ON public.rent_charges FOR SELECT TO authenticated
        USING (tenancy_id IN (SELECT public.my_tenant_tenancy_ids()))
    ';
    EXECUTE 'REVOKE ALL ON public.rent_charges FROM anon, authenticated';
    EXECUTE 'GRANT SELECT, INSERT ON public.rent_charges TO authenticated';
    EXECUTE 'GRANT UPDATE (amount_due, due_date, description, voided_at, void_reason) ON public.rent_charges TO authenticated';
  END IF;
END $$;

-- 5. Strip all anon privileges & enforce least-privilege authenticated grants
REVOKE ALL ON public.landlords, public.properties, public.rooms, public.bed_spaces,
  public.tenants, public.tenancies, public.payments, public.reports, public.reminder_log
  FROM anon;

REVOKE INSERT, UPDATE, DELETE ON public.payments FROM authenticated;
GRANT SELECT ON public.payments TO authenticated;

REVOKE UPDATE ON public.landlords FROM authenticated;
GRANT SELECT, INSERT ON public.landlords TO authenticated;
GRANT UPDATE (name, phone, whatsapp_reminder_days_before) ON public.landlords TO authenticated;

REVOKE UPDATE ON public.tenants FROM authenticated;
GRANT SELECT, INSERT ON public.tenants TO authenticated;
GRANT UPDATE (name, phone, id_number, date_of_birth, emergency_contact_name, emergency_contact_phone) ON public.tenants TO authenticated;

GRANT SELECT, INSERT ON public.reminder_log TO authenticated;
