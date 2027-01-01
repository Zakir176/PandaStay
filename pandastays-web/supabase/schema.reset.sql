-- !!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!
-- !!  DESTRUCTIVE — LOCAL / THROWAWAY DATABASES ONLY. NEVER RUN ON LIVE.     !!
-- !!  This file DROPs every table and enum type with CASCADE, deleting ALL    !!
-- !!  data. The live database only ever receives files from migrations/,      !!
-- !!  applied in filename order. See supabase/README.md.                      !!
-- !!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!
-- ==============================================================================
-- PandaStays Database Schema — Clean Slate Rebuild (Hardened RLS)
-- Spec: Docs/pandastays-full-rebuild-brief.md & RLS Security Fix Brief
-- Architecture: Multi-Landlord SaaS for Zambian Student Boarding Houses
-- Core Unit: Bed-Space (Fundamental Rentable Unit)
-- ==============================================================================

-- Enable UUID extension
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- ------------------------------------------------------------------------------
-- CLEAN SLATE RESET (Drops legacy & existing tables/types cleanly)
-- ------------------------------------------------------------------------------
DROP TABLE IF EXISTS sales_agent_payouts CASCADE;
DROP TABLE IF EXISTS sales_agents CASCADE;
DROP TABLE IF EXISTS property_staff CASCADE;
DROP TABLE IF EXISTS stays CASCADE;
DROP TABLE IF EXISTS admin_audit_log CASCADE;
DROP TABLE IF EXISTS landlord_subscription_payments CASCADE;
DROP TABLE IF EXISTS platform_admins CASCADE;
DROP VIEW IF EXISTS tenancy_billing_summary CASCADE;
DROP VIEW IF EXISTS rent_charge_balances CASCADE;
DROP TABLE IF EXISTS rent_charges CASCADE;
DROP TABLE IF EXISTS reminder_log CASCADE;
DROP TABLE IF EXISTS reports CASCADE;
DROP TABLE IF EXISTS payments CASCADE;
DROP TABLE IF EXISTS tenancies CASCADE;
DROP TABLE IF EXISTS bed_spaces CASCADE;
DROP TABLE IF EXISTS tenants CASCADE;
DROP TABLE IF EXISTS rooms CASCADE;
DROP TABLE IF EXISTS properties CASCADE;
DROP TABLE IF EXISTS landlords CASCADE;

-- Legacy tables cleanup
DROP TABLE IF EXISTS maintenance_tickets CASCADE;
DROP TABLE IF EXISTS security_deposits CASCADE;
DROP TABLE IF EXISTS beds CASCADE;

-- Drop Enum types cleanly
DROP TYPE IF EXISTS bed_status CASCADE;
DROP TYPE IF EXISTS tenancy_status CASCADE;
DROP TYPE IF EXISTS payment_method_type CASCADE;
DROP TYPE IF EXISTS payment_status CASCADE;
DROP TYPE IF EXISTS report_status CASCADE;
DROP TYPE IF EXISTS reminder_channel CASCADE;
DROP TYPE IF EXISTS reminder_type CASCADE;
DROP TYPE IF EXISTS reminder_delivery_status CASCADE;

-- ------------------------------------------------------------------------------
-- ENUM TYPES
-- ------------------------------------------------------------------------------
CREATE TYPE bed_status AS ENUM ('vacant', 'occupied', 'reserved');
CREATE TYPE tenancy_status AS ENUM ('active', 'ended');
CREATE TYPE payment_method_type AS ENUM ('momo_mtn', 'momo_airtel', 'momo_zamtel', 'card', 'bank_transfer', 'cash');
CREATE TYPE payment_status AS ENUM ('pending', 'success', 'failed', 'reversed', 'needs_review');
CREATE TYPE report_status AS ENUM ('open', 'in_progress', 'resolved');
CREATE TYPE reminder_channel AS ENUM ('whatsapp', 'sms');
CREATE TYPE reminder_type AS ENUM ('upcoming', 'overdue');
CREATE TYPE reminder_delivery_status AS ENUM ('queued', 'sent', 'delivered', 'failed');

-- ------------------------------------------------------------------------------
-- 1. Landlords Table (Profile data keyed directly to auth.users.id)
-- ------------------------------------------------------------------------------
CREATE TABLE landlords (
    id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
    name VARCHAR(255) NOT NULL,
    email VARCHAR(255) UNIQUE NOT NULL,
    phone VARCHAR(50),
    lenco_subaccount_id VARCHAR(100),
    whatsapp_reminder_days_before INT NOT NULL DEFAULT 3,
    account_status VARCHAR(30) NOT NULL DEFAULT 'active' CHECK (account_status IN ('active', 'on_hold', 'suspended', 'pending_approval')),
    hold_reason TEXT,
    held_at TIMESTAMP WITH TIME ZONE,
    subscription_plan VARCHAR(50) NOT NULL DEFAULT 'pilot_free' CHECK (subscription_plan IN ('pilot_free', 'bronze', 'silver', 'gold', 'platinum', 'starter', 'growth', 'enterprise')),
    monthly_subscription_fee NUMERIC(12, 2) NOT NULL DEFAULT 0.00 CHECK (monthly_subscription_fee >= 0),
    subscription_paid_until DATE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW() NOT NULL
);

-- Trigger to automatically create landlord profile upon auth signup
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
    RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_landlord();

-- Confirmation-gated trigger: only links tenant profile if email is confirmed
CREATE OR REPLACE FUNCTION public.link_tenant_on_confirm()
RETURNS TRIGGER AS $$
BEGIN
  IF NEW.email_confirmed_at IS NOT NULL
     AND (TG_OP = 'INSERT' OR OLD.email_confirmed_at IS NULL)
     AND (NEW.raw_user_meta_data->>'role') = 'tenant' THEN
    UPDATE public.tenants SET auth_user_id = NEW.id
    WHERE LOWER(email) = LOWER(NEW.email) AND auth_user_id IS NULL;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

DROP TRIGGER IF EXISTS on_auth_user_confirmed ON auth.users;
CREATE TRIGGER on_auth_user_confirmed
  AFTER INSERT OR UPDATE OF email_confirmed_at ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.link_tenant_on_confirm();

-- ------------------------------------------------------------------------------
-- 2. Properties Table
-- ------------------------------------------------------------------------------
CREATE TABLE properties (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    landlord_id UUID NOT NULL REFERENCES landlords(id) ON DELETE CASCADE,
    name VARCHAR(255) NOT NULL,
    address TEXT NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW() NOT NULL
);

-- ------------------------------------------------------------------------------
-- 3. Rooms Table
-- ------------------------------------------------------------------------------
CREATE TABLE rooms (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    property_id UUID NOT NULL REFERENCES properties(id) ON DELETE CASCADE,
    room_number VARCHAR(50) NOT NULL,
    capacity INT NOT NULL DEFAULT 2,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW() NOT NULL,
    CONSTRAINT unique_room_per_property UNIQUE (property_id, room_number)
);

-- ------------------------------------------------------------------------------
-- 4. Bed Spaces Table (The Fundamental Rentable Unit)
-- ------------------------------------------------------------------------------
CREATE TABLE bed_spaces (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    room_id UUID NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
    label VARCHAR(50) NOT NULL, -- e.g. "Bed 101-A (Window)", "Bed 101-B"
    rent_amount NUMERIC(12, 2) NOT NULL DEFAULT 2500.00,
    status bed_status NOT NULL DEFAULT 'vacant',
    reserved_by_name VARCHAR(255),
    reserved_by_phone VARCHAR(50),
    reservation_notes TEXT,
    reserved_at TIMESTAMP WITH TIME ZONE,
    reserved_until DATE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW() NOT NULL,
    CONSTRAINT unique_bed_per_room UNIQUE (room_id, label)
);

-- ------------------------------------------------------------------------------
-- 5. Tenants Table (Auth profile data or invited tenants)
-- ------------------------------------------------------------------------------
CREATE TABLE tenants (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    auth_user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
    name VARCHAR(255) NOT NULL,
    email VARCHAR(255),
    phone VARCHAR(50) NOT NULL,
    id_number VARCHAR(100), -- NRC or Student ID
    date_of_birth DATE,
    emergency_contact_name VARCHAR(255),
    emergency_contact_phone VARCHAR(50),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW() NOT NULL
);

-- ------------------------------------------------------------------------------
-- 6. Tenancies Table (Links a Tenant to a specific Bed-Space)
-- ------------------------------------------------------------------------------
CREATE TABLE tenancies (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    bed_space_id UUID NOT NULL REFERENCES bed_spaces(id) ON DELETE RESTRICT,
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    start_date DATE NOT NULL DEFAULT CURRENT_DATE,
    end_date DATE,
    rent_amount NUMERIC(12, 2) NOT NULL,
    billing_cycle VARCHAR(50) NOT NULL DEFAULT 'monthly', -- 'monthly' or 'semester'
    status tenancy_status NOT NULL DEFAULT 'active',
    deposit_amount NUMERIC(12, 2) NOT NULL DEFAULT 0.00 CHECK (deposit_amount >= 0),
    deposit_status VARCHAR(24) NOT NULL DEFAULT 'none' CHECK (deposit_status IN ('none', 'held', 'partially_refunded', 'refunded')),
    deposit_deduction NUMERIC(12, 2) NOT NULL DEFAULT 0.00 CHECK (deposit_deduction >= 0),
    deposit_deduction_notes TEXT,
    deposit_refunded_at TIMESTAMP WITH TIME ZONE,
    deposit_refund_method VARCHAR(50),
    deposit_refund_reference VARCHAR(120),
    renewed_at TIMESTAMP WITH TIME ZONE,
    ended_at TIMESTAMP WITH TIME ZONE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW() NOT NULL
);

-- ------------------------------------------------------------------------------
-- 7. Payments Table (Recorded against Tenancy with automatic receipt number)
-- ------------------------------------------------------------------------------
CREATE SEQUENCE IF NOT EXISTS receipt_seq;

CREATE TABLE payments (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    tenancy_id UUID NOT NULL REFERENCES tenancies(id) ON DELETE CASCADE,
    amount NUMERIC(12, 2) NOT NULL,
    paid_at TIMESTAMP WITH TIME ZONE DEFAULT NOW() NOT NULL,
    method payment_method_type NOT NULL DEFAULT 'momo_mtn',
    gateway_reference VARCHAR(255) UNIQUE,
    status payment_status NOT NULL DEFAULT 'success',
    receipt_number VARCHAR(100) UNIQUE NOT NULL DEFAULT ('REC-' || to_char(now(), 'YYYY') || '-' || lpad(nextval('receipt_seq')::text, 6, '0')),
    verification_token UUID NOT NULL DEFAULT gen_random_uuid() UNIQUE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW() NOT NULL
);

-- ------------------------------------------------------------------------------
-- 8. Reports Table (Maintenance issues with manual priority rank)
-- ------------------------------------------------------------------------------
CREATE TABLE reports (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    property_id UUID NOT NULL REFERENCES properties(id) ON DELETE CASCADE,
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    description TEXT NOT NULL,
    category VARCHAR(100) NOT NULL DEFAULT 'General',
    photo_url TEXT,
    status report_status NOT NULL DEFAULT 'open',
    priority_rank INT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW() NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW() NOT NULL
);

-- ------------------------------------------------------------------------------
-- 9. Reminder Log Table (Rules-based WhatsApp/SMS rent notifications)
-- ------------------------------------------------------------------------------
CREATE TABLE reminder_log (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    tenancy_id UUID NOT NULL REFERENCES tenancies(id) ON DELETE CASCADE,
    sent_at TIMESTAMP WITH TIME ZONE DEFAULT NOW() NOT NULL,
    channel reminder_channel NOT NULL DEFAULT 'whatsapp',
    reminder_type reminder_type NOT NULL DEFAULT 'upcoming',
    delivery_status reminder_delivery_status NOT NULL DEFAULT 'delivered'
);

-- ------------------------------------------------------------------------------
-- INDEXES
-- ------------------------------------------------------------------------------
CREATE INDEX idx_properties_landlord_id ON properties(landlord_id);
CREATE INDEX idx_rooms_property_id ON rooms(property_id);
CREATE INDEX idx_bed_spaces_room_id ON bed_spaces(room_id);
CREATE INDEX idx_bed_spaces_status ON bed_spaces(status);
CREATE INDEX idx_tenants_auth_user_id ON tenants(auth_user_id);
CREATE INDEX idx_tenants_email ON tenants(email);
CREATE INDEX idx_tenancies_bed_space_id ON tenancies(bed_space_id);
CREATE INDEX idx_tenancies_tenant_id ON tenancies(tenant_id);
CREATE INDEX idx_tenancies_status ON tenancies(status);
CREATE INDEX idx_payments_tenancy_id ON payments(tenancy_id);
CREATE INDEX idx_payments_status ON payments(status);
CREATE INDEX idx_reports_property_id ON reports(property_id);
CREATE INDEX idx_reports_status ON reports(status);
CREATE INDEX idx_reports_priority_rank ON reports(priority_rank);
CREATE INDEX idx_reminder_log_tenancy_id ON reminder_log(tenancy_id);

-- ------------------------------------------------------------------------------
-- ROW LEVEL SECURITY (RLS) POLICIES
-- ------------------------------------------------------------------------------
ALTER TABLE landlords ENABLE ROW LEVEL SECURITY;
ALTER TABLE properties ENABLE ROW LEVEL SECURITY;
ALTER TABLE rooms ENABLE ROW LEVEL SECURITY;
ALTER TABLE bed_spaces ENABLE ROW LEVEL SECURITY;
ALTER TABLE tenants ENABLE ROW LEVEL SECURITY;
ALTER TABLE tenancies ENABLE ROW LEVEL SECURITY;
ALTER TABLE payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE reminder_log ENABLE ROW LEVEL SECURITY;

-- 1. Clear out any legacy or permissive no-op policies
DROP POLICY IF EXISTS "Allow public read landlords" ON landlords;
DROP POLICY IF EXISTS "Allow public read properties" ON properties;
DROP POLICY IF EXISTS "Allow public read rooms" ON rooms;
DROP POLICY IF EXISTS "Allow public read bed_spaces" ON bed_spaces;
DROP POLICY IF EXISTS "Allow public read tenants" ON tenants;
DROP POLICY IF EXISTS "Allow public read tenancies" ON tenancies;
DROP POLICY IF EXISTS "Allow public read payments" ON payments;
DROP POLICY IF EXISTS "Allow public read reports" ON reports;
DROP POLICY IF EXISTS "Allow public read reminder_log" ON reminder_log;

DROP POLICY IF EXISTS "landlords_select_own" ON landlords;
DROP POLICY IF EXISTS "landlords_update_own" ON landlords;
DROP POLICY IF EXISTS "landlords_insert_own" ON landlords;
DROP POLICY IF EXISTS "properties_all_own" ON properties;
DROP POLICY IF EXISTS "rooms_all_own" ON rooms;
DROP POLICY IF EXISTS "bed_spaces_landlord_all" ON bed_spaces;
DROP POLICY IF EXISTS "bed_spaces_tenant_select_own" ON bed_spaces;
DROP POLICY IF EXISTS "tenants_select_own" ON tenants;
DROP POLICY IF EXISTS "tenants_update_own" ON tenants;
DROP POLICY IF EXISTS "tenants_landlord_select" ON tenants;
DROP POLICY IF EXISTS "tenants_landlord_insert" ON tenants;
DROP POLICY IF EXISTS "tenancies_landlord_all" ON tenancies;
DROP POLICY IF EXISTS "tenancies_tenant_select_own" ON tenancies;
DROP POLICY IF EXISTS "payments_landlord_select" ON payments;
DROP POLICY IF EXISTS "payments_tenant_select_own" ON payments;
DROP POLICY IF EXISTS "reports_landlord_all" ON reports;
DROP POLICY IF EXISTS "reports_tenant_select_own" ON reports;
DROP POLICY IF EXISTS "reports_tenant_insert_own" ON reports;
DROP POLICY IF EXISTS "reminder_log_landlord_select" ON reminder_log;

-- 2. Landlords: Each landlord sees/edits only their own profile
CREATE POLICY "landlords_select_own" ON landlords FOR SELECT
  USING (id = auth.uid());

CREATE POLICY "landlords_update_own" ON landlords FOR UPDATE
  USING (id = auth.uid());

CREATE POLICY "landlords_insert_own" ON landlords FOR INSERT
  WITH CHECK (id = auth.uid());

-- 3. Properties: Scoped directly by landlord_id
CREATE POLICY "properties_all_own" ON properties FOR ALL
  USING (landlord_id = auth.uid())
  WITH CHECK (landlord_id = auth.uid());

-- 4. Rooms: Scoped through properties
CREATE POLICY "rooms_all_own" ON rooms FOR ALL
  USING (EXISTS (SELECT 1 FROM properties p WHERE p.id = rooms.property_id AND p.landlord_id = auth.uid()))
  WITH CHECK (EXISTS (SELECT 1 FROM properties p WHERE p.id = rooms.property_id AND p.landlord_id = auth.uid()));

-- 5. Bed Spaces: Landlord full access via property chain; tenant read-only for their own bed-space
CREATE POLICY "bed_spaces_landlord_all" ON bed_spaces FOR ALL
  USING (EXISTS (
    SELECT 1 FROM rooms r JOIN properties p ON p.id = r.property_id
    WHERE r.id = bed_spaces.room_id AND p.landlord_id = auth.uid()
  ))
  WITH CHECK (EXISTS (
    SELECT 1 FROM rooms r JOIN properties p ON p.id = r.property_id
    WHERE r.id = bed_spaces.room_id AND p.landlord_id = auth.uid()
  ));

CREATE POLICY "bed_spaces_tenant_select_own" ON bed_spaces FOR SELECT
  USING (EXISTS (
    SELECT 1 FROM tenancies t JOIN tenants te ON te.id = t.tenant_id
    WHERE t.bed_space_id = bed_spaces.id AND te.auth_user_id = auth.uid()
  ));

-- 6. Tenants: Landlord sees/manages tenants in their properties; tenant sees/edits only themself
CREATE POLICY "tenants_select_own" ON tenants FOR SELECT
  USING (auth_user_id = auth.uid());

CREATE POLICY "tenants_update_own" ON tenants FOR UPDATE
  USING (auth_user_id = auth.uid());

CREATE POLICY "tenants_landlord_select" ON tenants FOR SELECT
  USING (EXISTS (
    SELECT 1 FROM tenancies t
    JOIN bed_spaces bs ON bs.id = t.bed_space_id
    JOIN rooms r ON r.id = bs.room_id
    JOIN properties p ON p.id = r.property_id
    WHERE t.tenant_id = tenants.id AND p.landlord_id = auth.uid()
  ));

CREATE POLICY "tenants_landlord_insert" ON tenants FOR INSERT
  WITH CHECK (EXISTS (SELECT 1 FROM landlords WHERE id = auth.uid()));

CREATE POLICY "tenants_landlord_update" ON tenants FOR UPDATE
  USING (EXISTS (
    SELECT 1 FROM tenancies t
    JOIN bed_spaces bs ON bs.id = t.bed_space_id
    JOIN rooms r ON r.id = bs.room_id
    JOIN properties p ON p.id = r.property_id
    WHERE t.tenant_id = tenants.id AND p.landlord_id = auth.uid()
  ));

CREATE POLICY "tenants_landlord_delete" ON tenants FOR DELETE
  USING (
    EXISTS (
      SELECT 1 FROM tenancies t
      JOIN bed_spaces bs ON bs.id = t.bed_space_id
      JOIN rooms r ON r.id = bs.room_id
      JOIN properties p ON p.id = r.property_id
      WHERE t.tenant_id = tenants.id AND p.landlord_id = auth.uid()
    )
    AND NOT EXISTS (
      SELECT 1 FROM tenancies t WHERE t.tenant_id = tenants.id AND t.status = 'active'
    )
  );

-- 7. Tenancies: Landlord full access via property chain; tenant read-only for their own
CREATE POLICY "tenancies_landlord_all" ON tenancies FOR ALL
  USING (EXISTS (
    SELECT 1 FROM bed_spaces bs JOIN rooms r ON r.id = bs.room_id JOIN properties p ON p.id = r.property_id
    WHERE bs.id = tenancies.bed_space_id AND p.landlord_id = auth.uid()
  ))
  WITH CHECK (EXISTS (
    SELECT 1 FROM bed_spaces bs JOIN rooms r ON r.id = bs.room_id JOIN properties p ON p.id = r.property_id
    WHERE bs.id = tenancies.bed_space_id AND p.landlord_id = auth.uid()
  ));

CREATE POLICY "tenancies_tenant_select_own" ON tenancies FOR SELECT
  USING (EXISTS (SELECT 1 FROM tenants te WHERE te.id = tenancies.tenant_id AND te.auth_user_id = auth.uid()));

-- 8. Payments: Read-only for both roles via client; all writes go through server using service role
CREATE POLICY "payments_landlord_select" ON payments FOR SELECT
  USING (EXISTS (
    SELECT 1 FROM tenancies t
    JOIN bed_spaces bs ON bs.id = t.bed_space_id
    JOIN rooms r ON r.id = bs.room_id
    JOIN properties p ON p.id = r.property_id
    WHERE t.id = payments.tenancy_id AND p.landlord_id = auth.uid()
  ));

CREATE POLICY "payments_tenant_select_own" ON payments FOR SELECT
  USING (EXISTS (
    SELECT 1 FROM tenancies t JOIN tenants te ON te.id = t.tenant_id
    WHERE t.id = payments.tenancy_id AND te.auth_user_id = auth.uid()
  ));

-- 9. Reports: Landlord full access via property; tenant can read/create their own
CREATE POLICY "reports_landlord_all" ON reports FOR ALL
  USING (EXISTS (SELECT 1 FROM properties p WHERE p.id = reports.property_id AND p.landlord_id = auth.uid()))
  WITH CHECK (EXISTS (SELECT 1 FROM properties p WHERE p.id = reports.property_id AND p.landlord_id = auth.uid()));

CREATE POLICY "reports_tenant_select_own" ON reports FOR SELECT
  USING (EXISTS (SELECT 1 FROM tenants te WHERE te.id = reports.tenant_id AND te.auth_user_id = auth.uid()));

CREATE POLICY "reports_tenant_insert_own" ON reports FOR INSERT
  WITH CHECK (EXISTS (SELECT 1 FROM tenants te WHERE te.id = reports.tenant_id AND te.auth_user_id = auth.uid()));

-- 10. Reminder Log: Landlord read & insert visibility via tenancy chain
CREATE POLICY "reminder_log_landlord_select" ON reminder_log FOR SELECT
  USING (EXISTS (
    SELECT 1 FROM tenancies t
    JOIN bed_spaces bs ON bs.id = t.bed_space_id
    JOIN rooms r ON r.id = bs.room_id
    JOIN properties p ON p.id = r.property_id
    WHERE t.id = reminder_log.tenancy_id AND p.landlord_id = auth.uid()
  ));

CREATE POLICY "reminder_log_landlord_insert" ON reminder_log FOR INSERT
  WITH CHECK (EXISTS (
    SELECT 1 FROM tenancies t
    JOIN bed_spaces bs ON bs.id = t.bed_space_id
    JOIN rooms r ON r.id = bs.room_id
    JOIN properties p ON p.id = r.property_id
    WHERE t.id = reminder_log.tenancy_id AND p.landlord_id = auth.uid()
  ));

GRANT INSERT ON reminder_log TO authenticated;

-- 10b. Monthly Rent Charges & FIFO Allocation Views
CREATE TABLE rent_charges (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    tenancy_id UUID NOT NULL REFERENCES tenancies(id) ON DELETE CASCADE,
    billing_month DATE NOT NULL CHECK (billing_month = date_trunc('month', billing_month)::date),
    due_date DATE NOT NULL,
    amount_due NUMERIC(12, 2) NOT NULL CHECK (amount_due > 0),
    description TEXT NOT NULL DEFAULT 'Monthly Rent',
    voided_at TIMESTAMP WITH TIME ZONE,
    void_reason TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW() NOT NULL
);

CREATE UNIQUE INDEX idx_rent_charges_active_tenancy_month
  ON rent_charges (tenancy_id, billing_month)
  WHERE voided_at IS NULL;

CREATE INDEX idx_rent_charges_tenancy_due
  ON rent_charges (tenancy_id, due_date, billing_month);

ALTER TABLE rent_charges ENABLE ROW LEVEL SECURITY;

CREATE POLICY "rent_charges_landlord_all" ON rent_charges FOR ALL
  USING (EXISTS (
    SELECT 1 FROM tenancies tc
    JOIN bed_spaces b ON b.id = tc.bed_space_id
    JOIN rooms r ON r.id = b.room_id
    JOIN properties p ON p.id = r.property_id
    WHERE tc.id = rent_charges.tenancy_id AND p.landlord_id = auth.uid()
  ))
  WITH CHECK (EXISTS (
    SELECT 1 FROM tenancies tc
    JOIN bed_spaces b ON b.id = tc.bed_space_id
    JOIN rooms r ON r.id = b.room_id
    JOIN properties p ON p.id = r.property_id
    WHERE tc.id = rent_charges.tenancy_id AND p.landlord_id = auth.uid()
  ));

CREATE POLICY "rent_charges_tenant_select_own" ON rent_charges FOR SELECT
  USING (EXISTS (
    SELECT 1 FROM tenancies tc
    JOIN tenants te ON te.id = tc.tenant_id
    WHERE tc.id = rent_charges.tenancy_id AND te.auth_user_id = auth.uid()
  ));

REVOKE ALL ON rent_charges FROM anon, authenticated;
GRANT SELECT, INSERT ON rent_charges TO authenticated;
GRANT UPDATE (amount_due, due_date, description, voided_at, void_reason) ON rent_charges TO authenticated;

CREATE OR REPLACE VIEW public.rent_charge_balances
WITH (security_invoker = true) AS
WITH verified_payments AS (
    SELECT tenancy_id, COALESCE(SUM(amount), 0)::NUMERIC(12, 2) AS total_verified_paid
    FROM public.payments WHERE status = 'success' GROUP BY tenancy_id
),
ordered_charges AS (
    SELECT
        rc.id, rc.tenancy_id, rc.billing_month, rc.due_date, rc.amount_due,
        rc.description, rc.voided_at, rc.void_reason, rc.created_at,
        COALESCE(vp.total_verified_paid, 0)::NUMERIC(12, 2) AS tenancy_verified_paid,
        CASE
            WHEN rc.voided_at IS NOT NULL THEN 0::NUMERIC(12, 2)
            ELSE COALESCE(
                SUM(CASE WHEN rc.voided_at IS NULL THEN rc.amount_due ELSE 0 END) OVER (
                    PARTITION BY rc.tenancy_id
                    ORDER BY rc.due_date ASC, rc.billing_month ASC, rc.created_at ASC, rc.id ASC
                    ROWS BETWEEN UNBOUNDED PRECEDING AND 1 PRECEDING
                ), 0
            )::NUMERIC(12, 2)
        END AS prior_due
    FROM public.rent_charges rc
    LEFT JOIN verified_payments vp ON vp.tenancy_id = rc.tenancy_id
),
allocated AS (
    SELECT
        oc.*,
        CASE
            WHEN oc.voided_at IS NOT NULL THEN 0::NUMERIC(12, 2)
            ELSE GREATEST(0::NUMERIC(12, 2), LEAST(oc.amount_due, oc.tenancy_verified_paid - oc.prior_due))::NUMERIC(12, 2)
        END AS amount_paid
    FROM ordered_charges oc
)
SELECT
    a.id, a.tenancy_id, a.billing_month, a.due_date, a.amount_due, a.amount_paid,
    CASE WHEN a.voided_at IS NOT NULL THEN 0::NUMERIC(12, 2) ELSE GREATEST(0::NUMERIC(12, 2), a.amount_due - a.amount_paid)::NUMERIC(12, 2) END AS balance_due,
    CASE
        WHEN a.voided_at IS NOT NULL THEN 'voided'
        WHEN GREATEST(0::NUMERIC(12, 2), a.amount_due - a.amount_paid) <= 0 THEN 'paid'
        WHEN CURRENT_DATE > a.due_date THEN 'overdue'
        WHEN a.amount_paid > 0 THEN 'partial'
        ELSE 'unpaid'
    END AS charge_status,
    CASE
        WHEN a.voided_at IS NULL AND GREATEST(0::NUMERIC(12, 2), a.amount_due - a.amount_paid) > 0 AND CURRENT_DATE > a.due_date
        THEN (CURRENT_DATE - a.due_date)
        ELSE 0
    END AS days_overdue,
    a.description, a.voided_at, a.void_reason, a.created_at
FROM allocated a;

GRANT SELECT ON public.rent_charge_balances TO authenticated;

CREATE OR REPLACE VIEW public.tenancy_billing_summary
WITH (security_invoker = true) AS
WITH active_charges AS (
    SELECT
        tenancy_id,
        COALESCE(SUM(amount_due), 0)::NUMERIC(12, 2) AS total_charged,
        COALESCE(SUM(balance_due), 0)::NUMERIC(12, 2) AS total_balance_due,
        COALESCE(SUM(CASE WHEN charge_status = 'overdue' THEN balance_due ELSE 0 END), 0)::NUMERIC(12, 2) AS overdue_amount,
        COUNT(*) FILTER (WHERE charge_status = 'overdue')::INT AS overdue_charges_count,
        COALESCE(MAX(days_overdue), 0)::INT AS max_days_overdue,
        MIN(due_date) FILTER (WHERE balance_due > 0) AS next_due_date
    FROM public.rent_charge_balances
    WHERE voided_at IS NULL
    GROUP BY tenancy_id
),
payment_totals AS (
    SELECT
        tenancy_id,
        COALESCE(SUM(amount) FILTER (WHERE status = 'success'), 0)::NUMERIC(12, 2) AS total_verified_paid,
        BOOL_OR(status = 'needs_review') AS has_needs_review
    FROM public.payments
    GROUP BY tenancy_id
)
SELECT
    tc.id AS tenancy_id, tc.bed_space_id, tc.tenant_id, tc.rent_amount AS monthly_rent,
    COALESCE(ac.total_charged, 0)::NUMERIC(12, 2) AS total_charged,
    COALESCE(pt.total_verified_paid, 0)::NUMERIC(12, 2) AS total_verified_paid,
    COALESCE(ac.total_balance_due, 0)::NUMERIC(12, 2) AS total_balance_due,
    GREATEST(0::NUMERIC(12, 2), COALESCE(pt.total_verified_paid, 0) - COALESCE(ac.total_charged, 0))::NUMERIC(12, 2) AS credit_balance,
    COALESCE(ac.overdue_amount, 0)::NUMERIC(12, 2) AS overdue_amount,
    COALESCE(ac.overdue_charges_count, 0) AS overdue_charges_count,
    COALESCE(ac.max_days_overdue, 0) AS max_days_overdue,
    ac.next_due_date,
    COALESCE(pt.has_needs_review, false) AS has_needs_review,
    CASE
        WHEN COALESCE(pt.has_needs_review, false) THEN 'under_review'
        WHEN COALESCE(ac.overdue_charges_count, 0) > 0 THEN 'overdue'
        WHEN COALESCE(ac.total_balance_due, 0) > 0 AND COALESCE(pt.total_verified_paid, 0) > 0 THEN 'partial'
        WHEN COALESCE(ac.total_balance_due, 0) > 0 THEN 'unpaid'
        ELSE 'paid'
    END AS billing_status
FROM public.tenancies tc
LEFT JOIN active_charges ac ON ac.tenancy_id = tc.id
LEFT JOIN payment_totals pt ON pt.tenancy_id = tc.id;

GRANT SELECT ON public.tenancy_billing_summary TO authenticated;

CREATE OR REPLACE FUNCTION public.generate_monthly_rent_charges(
    p_billing_month DATE DEFAULT date_trunc('month', CURRENT_DATE)::date,
    p_due_day INT DEFAULT 5
)
RETURNS INT AS $$
DECLARE
    v_month_start DATE := date_trunc('month', p_billing_month)::date;
    v_month_end DATE := (date_trunc('month', p_billing_month) + INTERVAL '1 month - 1 day')::date;
    v_clamped_day INT := GREATEST(1, LEAST(28, COALESCE(p_due_day, 5)));
    v_due_date DATE := v_month_start + (v_clamped_day - 1);
    v_inserted INT := 0;
BEGIN
    INSERT INTO public.rent_charges (tenancy_id, billing_month, due_date, amount_due, description)
    SELECT tc.id, v_month_start, v_due_date, tc.rent_amount,
           'Monthly Rent — ' || to_char(v_month_start, 'FMMonth YYYY')
    FROM public.tenancies tc
    WHERE tc.status = 'active'
      AND tc.rent_amount > 0
      AND tc.start_date <= v_month_end
      AND (tc.end_date IS NULL OR tc.end_date >= v_month_start)
      AND NOT EXISTS (
          SELECT 1 FROM public.rent_charges existing
          WHERE existing.tenancy_id = tc.id AND existing.billing_month = v_month_start AND existing.voided_at IS NULL
      );
    GET DIAGNOSTICS v_inserted = ROW_COUNT;
    RETURN v_inserted;
END;
$$ LANGUAGE plpgsql SECURITY INVOKER SET search_path = public;

GRANT EXECUTE ON FUNCTION public.generate_monthly_rent_charges(DATE, INT) TO authenticated;

-- 10c. Superadmin Registry, Landlord Subscription Ledger & Audit Log
CREATE TABLE platform_admins (
    user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
    email VARCHAR(255) UNIQUE NOT NULL,
    name VARCHAR(255) NOT NULL DEFAULT 'Platform Admin',
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW() NOT NULL
);
ALTER TABLE platform_admins ENABLE ROW LEVEL SECURITY;
CREATE POLICY "platform_admins_select_own" ON platform_admins FOR SELECT
  USING (user_id = auth.uid() OR LOWER(email) = LOWER(COALESCE(auth.jwt()->>'email', '')));
REVOKE ALL ON platform_admins FROM anon, authenticated;
GRANT SELECT ON platform_admins TO authenticated;

CREATE TABLE landlord_subscription_payments (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    landlord_id UUID NOT NULL REFERENCES landlords(id) ON DELETE CASCADE,
    billing_month DATE NOT NULL CHECK (billing_month = date_trunc('month', billing_month)::date),
    amount NUMERIC(12, 2) NOT NULL CHECK (amount > 0),
    method VARCHAR(50) NOT NULL DEFAULT 'momo_mtn' CHECK (method IN ('momo_mtn', 'momo_airtel', 'momo_zamtel', 'bank_transfer', 'cash', 'card')),
    reference VARCHAR(255) UNIQUE NOT NULL,
    status VARCHAR(30) NOT NULL DEFAULT 'paid' CHECK (status IN ('paid', 'pending', 'voided')),
    notes TEXT,
    recorded_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
    paid_at TIMESTAMP WITH TIME ZONE DEFAULT NOW() NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW() NOT NULL
);
ALTER TABLE landlord_subscription_payments ENABLE ROW LEVEL SECURITY;
CREATE POLICY "landlord_sub_payments_select_own" ON landlord_subscription_payments FOR SELECT
  USING (landlord_id = auth.uid());
REVOKE ALL ON landlord_subscription_payments FROM anon, authenticated;
GRANT SELECT ON landlord_subscription_payments TO authenticated;

CREATE TABLE admin_audit_log (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    admin_user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
    admin_email VARCHAR(255),
    action VARCHAR(80) NOT NULL,
    target_landlord_id UUID REFERENCES landlords(id) ON DELETE SET NULL,
    reason TEXT,
    metadata JSONB DEFAULT '{}'::jsonb NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW() NOT NULL
);
ALTER TABLE admin_audit_log ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON admin_audit_log FROM anon, authenticated;

-- 11. Security Hardening: Table-level revokes and column-level update grants
REVOKE UPDATE ON landlords FROM anon, authenticated;
GRANT UPDATE (name, phone, whatsapp_reminder_days_before) ON landlords TO authenticated;

REVOKE UPDATE ON tenants FROM anon, authenticated;
REVOKE DELETE ON tenants FROM anon, authenticated;
GRANT SELECT, INSERT, DELETE ON tenants TO authenticated;
GRANT UPDATE (name, phone, id_number, date_of_birth, emergency_contact_name, emergency_contact_phone) ON tenants TO authenticated;
GRANT UPDATE (email) ON tenants TO authenticated;

-- Helper callable by authenticated tenant on login to link any newly added tenant records
CREATE OR REPLACE FUNCTION public.link_tenant_profile()
RETURNS void AS $$
BEGIN
  IF auth.uid() IS NOT NULL AND auth.jwt()->>'email' IS NOT NULL THEN
    UPDATE public.tenants
    SET auth_user_id = auth.uid()
    WHERE LOWER(email) = LOWER(auth.jwt()->>'email')
      AND auth_user_id IS NULL;
  END IF;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

GRANT EXECUTE ON FUNCTION public.link_tenant_profile() TO authenticated;

-- Universal Property Mode, Custom Branding, Sales Agent Referrals & Utility Charge Categories
ALTER TABLE public.properties
  ADD COLUMN IF NOT EXISTS property_type TEXT NOT NULL DEFAULT 'boarding_house'
    CHECK (property_type IN ('boarding_house', 'residential', 'hospitality')),
  ADD COLUMN IF NOT EXISTS logo_url TEXT,
  ADD COLUMN IF NOT EXISTS use_custom_receipt_logo BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS business_card_config JSONB NOT NULL DEFAULT '{}'::jsonb;

ALTER TABLE public.landlords
  ADD COLUMN IF NOT EXISTS referred_by_code TEXT;

CREATE TABLE IF NOT EXISTS public.sales_agents (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  name TEXT NOT NULL,
  code TEXT NOT NULL UNIQUE,
  phone TEXT,
  email TEXT,
  commission_rate NUMERIC(5, 4) NOT NULL DEFAULT 0.1500 CHECK (commission_rate > 0 AND commission_rate <= 0.5000),
  max_months INT NOT NULL DEFAULT 3 CHECK (max_months >= 1 AND max_months <= 12),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'paused')),
  notes TEXT,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW() NOT NULL
);

ALTER TABLE public.sales_agents ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.sales_agents FROM anon, authenticated;
GRANT ALL ON TABLE public.sales_agents TO service_role;

CREATE TABLE IF NOT EXISTS public.sales_agent_payouts (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  agent_code TEXT NOT NULL,
  agent_id UUID REFERENCES public.sales_agents(id) ON DELETE SET NULL,
  amount NUMERIC(12, 2) NOT NULL CHECK (amount > 0),
  method VARCHAR(50) NOT NULL DEFAULT 'momo_mtn'
    CHECK (method IN ('momo_mtn', 'momo_airtel', 'momo_zamtel', 'bank_transfer', 'cash')),
  reference VARCHAR(120),
  notes TEXT,
  paid_at TIMESTAMP WITH TIME ZONE DEFAULT NOW() NOT NULL,
  recorded_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW() NOT NULL
);

ALTER TABLE public.sales_agent_payouts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.sales_agent_payouts FROM anon, authenticated;
GRANT ALL ON TABLE public.sales_agent_payouts TO service_role;

ALTER TABLE public.rent_charges
  ADD COLUMN IF NOT EXISTS charge_type TEXT NOT NULL DEFAULT 'rent'
  CHECK (charge_type IN ('rent', 'water', 'electricity', 'garbage', 'security', 'maintenance', 'other'));

DROP INDEX IF EXISTS public.idx_rent_charges_active_tenancy_month;
CREATE UNIQUE INDEX IF NOT EXISTS idx_rent_charges_active_rent_month
  ON public.rent_charges (tenancy_id, billing_month)
  WHERE voided_at IS NULL AND charge_type = 'rent';

-- Executive Suite (Hospitality / Lodge POS): rooms extensions, property_staff, stays, unified payments
ALTER TABLE public.rooms
  ADD COLUMN IF NOT EXISTS room_category VARCHAR(50) NOT NULL DEFAULT 'Standard',
  ADD COLUMN IF NOT EXISTS nightly_rate NUMERIC(12, 2) NOT NULL DEFAULT 0.00 CHECK (nightly_rate >= 0),
  ADD COLUMN IF NOT EXISTS housekeeping_status VARCHAR(24) NOT NULL DEFAULT 'clean'
    CHECK (housekeeping_status IN ('clean', 'occupied', 'dirty', 'maintenance'));

CREATE TABLE IF NOT EXISTS public.property_staff (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  property_id UUID NOT NULL REFERENCES public.properties(id) ON DELETE CASCADE,
  landlord_id UUID NOT NULL REFERENCES public.landlords(id) ON DELETE CASCADE,
  auth_user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  name VARCHAR(255) NOT NULL,
  email VARCHAR(255) NOT NULL,
  phone VARCHAR(50),
  role VARCHAR(24) NOT NULL DEFAULT 'receptionist' CHECK (role IN ('receptionist', 'manager', 'housekeeping')),
  status VARCHAR(24) NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'suspended')),
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW() NOT NULL,
  CONSTRAINT unique_staff_email_per_property UNIQUE (property_id, email)
);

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
  source VARCHAR(24) NOT NULL DEFAULT 'walk_in' CHECK (source IN ('walk_in', 'phone', 'online')),
  status VARCHAR(24) NOT NULL DEFAULT 'checked_in' CHECK (status IN ('reserved', 'checked_in', 'checked_out', 'cancelled', 'no_show')),
  checked_in_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  checked_out_at TIMESTAMP WITH TIME ZONE,
  notes TEXT,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW() NOT NULL
);

ALTER TABLE public.payments ALTER COLUMN tenancy_id DROP NOT NULL;
ALTER TABLE public.payments
  ADD COLUMN IF NOT EXISTS stay_id UUID REFERENCES public.stays(id) ON DELETE CASCADE,
  ADD COLUMN IF NOT EXISTS recorded_by UUID REFERENCES auth.users(id) ON DELETE SET NULL;
ALTER TABLE public.payments
  ADD CONSTRAINT payments_tenancy_or_stay_xor_check
  CHECK (((tenancy_id IS NOT NULL)::int + (stay_id IS NOT NULL)::int) = 1);

ALTER TABLE public.property_staff ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.stays ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.property_staff, public.stays FROM anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.property_staff, public.stays TO authenticated;
REVOKE INSERT, UPDATE, DELETE ON public.payments FROM anon, authenticated;
GRANT SELECT ON public.payments TO authenticated;
