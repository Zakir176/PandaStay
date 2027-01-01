-- ==============================================================================
-- PandaStays — Unified Production Database Baseline (Self-Contained & Idempotent)
-- ==============================================================================
-- Works seamlessly on BOTH:
--   • A brand-new empty Supabase project (creates every extension, enum,
--     sequence, table, index, view, RPC, trigger, RLS policy, and grant)
--   • An existing live Supabase database (safe IF NOT EXISTS & column/constraint
--     upgrade guards — preserves 100% of existing data with zero drops)
--
-- Structure:
--   SECTION 1 — Extensions, Enum Types & Sequences
--   SECTION 2 — Unified Core Tables (All 16 Tables: Basic + Executive Suite)
--   SECTION 3 — Idempotent Live-Upgrade Column, Constraint & Index Guards
--   SECTION 4 — FIFO Monthly Billing Views & Rent Charge Generator RPC
--   SECTION 5 — Auth Signup, Referral, Staff & Tenant-Linking Triggers / RPCs
--   SECTION 6 — Cycle-Free Multi-Tenant RLS Lockdown & Least-Privilege Grants
--   SECTION 7 — Executive Suite (Hospitality / Lodge POS) Triggers & Staff RLS
-- ==============================================================================

-- ==============================================================================
-- SECTION 1: Extensions, Enum Types & Sequences
-- ==============================================================================

CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

DO $$ BEGIN CREATE TYPE bed_status AS ENUM ('vacant', 'occupied', 'reserved'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE tenancy_status AS ENUM ('active', 'ended'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE payment_method_type AS ENUM ('momo_mtn', 'momo_airtel', 'momo_zamtel', 'card', 'bank_transfer', 'cash'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE payment_status AS ENUM ('pending', 'success', 'failed', 'reversed', 'needs_review'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE report_status AS ENUM ('open', 'in_progress', 'resolved'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE reminder_channel AS ENUM ('whatsapp', 'sms'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE reminder_type AS ENUM ('upcoming', 'overdue'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE reminder_delivery_status AS ENUM ('queued', 'sent', 'delivered', 'failed'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- Ensure 'needs_review' exists on older databases created before R4
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_type t
    JOIN pg_enum e ON t.oid = e.enumtypid
    WHERE t.typname = 'payment_status' AND e.enumlabel = 'needs_review'
  ) THEN
    ALTER TYPE payment_status ADD VALUE 'needs_review';
  END IF;
END $$;

CREATE SEQUENCE IF NOT EXISTS public.receipt_seq;

-- ==============================================================================
-- SECTION 2: Unified Core Tables (14 Tables)
-- ==============================================================================

-- 2.1 Landlords (Profile & subscription metadata keyed to auth.users.id)
CREATE TABLE IF NOT EXISTS public.landlords (
    id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
    name VARCHAR(255) NOT NULL,
    email VARCHAR(255) UNIQUE NOT NULL,
    phone VARCHAR(50),
    lenco_subaccount_id VARCHAR(100),
    whatsapp_reminder_days_before INT NOT NULL DEFAULT 3,
    account_status VARCHAR(30) NOT NULL DEFAULT 'active'
      CHECK (account_status IN ('active', 'on_hold', 'suspended', 'pending_approval')),
    hold_reason TEXT,
    held_at TIMESTAMP WITH TIME ZONE,
    subscription_plan VARCHAR(50) NOT NULL DEFAULT 'pilot_free'
      CHECK (subscription_plan IN ('pilot_free', 'bronze', 'silver', 'gold', 'platinum', 'starter', 'growth', 'enterprise')),
    monthly_subscription_fee NUMERIC(12, 2) NOT NULL DEFAULT 0.00
      CHECK (monthly_subscription_fee >= 0),
    subscription_paid_until DATE,
    referred_by_code TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW() NOT NULL
);

-- 2.2 Properties (Universal + Executive Mode: 'boarding_house', 'residential', 'hospitality' + Custom Branding)
CREATE TABLE IF NOT EXISTS public.properties (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    landlord_id UUID NOT NULL REFERENCES public.landlords(id) ON DELETE CASCADE,
    name VARCHAR(255) NOT NULL,
    address TEXT NOT NULL,
    property_type TEXT NOT NULL DEFAULT 'boarding_house'
      CHECK (property_type IN ('boarding_house', 'residential', 'hospitality')),
    logo_url TEXT,
    use_custom_receipt_logo BOOLEAN NOT NULL DEFAULT true,
    business_card_config JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW() NOT NULL
);

-- 2.3 Rooms / Residential Unit Containers / Lodge Rooms
CREATE TABLE IF NOT EXISTS public.rooms (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    property_id UUID NOT NULL REFERENCES public.properties(id) ON DELETE CASCADE,
    room_number VARCHAR(50) NOT NULL,
    capacity INT NOT NULL DEFAULT 2,
    room_category VARCHAR(50) NOT NULL DEFAULT 'Standard',
    nightly_rate NUMERIC(12, 2) NOT NULL DEFAULT 0.00 CHECK (nightly_rate >= 0),
    housekeeping_status VARCHAR(24) NOT NULL DEFAULT 'clean'
      CHECK (housekeeping_status IN ('clean', 'occupied', 'dirty', 'maintenance')),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW() NOT NULL,
    CONSTRAINT unique_room_per_property UNIQUE (property_id, room_number)
);

-- 2.4 Bed Spaces / Rentable Units (Fundamental Rentable Unit + Reservations)
CREATE TABLE IF NOT EXISTS public.bed_spaces (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    room_id UUID NOT NULL REFERENCES public.rooms(id) ON DELETE CASCADE,
    label VARCHAR(50) NOT NULL,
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

-- 2.5 Tenants (Residents & Student Profiles — supports multiple properties per auth user)
CREATE TABLE IF NOT EXISTS public.tenants (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    auth_user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
    name VARCHAR(255) NOT NULL,
    email VARCHAR(255),
    phone VARCHAR(50) NOT NULL,
    id_number VARCHAR(100),
    date_of_birth DATE,
    emergency_contact_name VARCHAR(255),
    emergency_contact_phone VARCHAR(50),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW() NOT NULL
);

-- 2.6 Tenancies (Leases + Security Deposit Escrow)
CREATE TABLE IF NOT EXISTS public.tenancies (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    bed_space_id UUID NOT NULL REFERENCES public.bed_spaces(id) ON DELETE RESTRICT,
    tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
    start_date DATE NOT NULL DEFAULT CURRENT_DATE,
    end_date DATE,
    rent_amount NUMERIC(12, 2) NOT NULL,
    billing_cycle VARCHAR(50) NOT NULL DEFAULT 'monthly',
    status tenancy_status NOT NULL DEFAULT 'active',
    deposit_amount NUMERIC(12, 2) NOT NULL DEFAULT 0.00 CHECK (deposit_amount >= 0),
    deposit_status VARCHAR(24) NOT NULL DEFAULT 'none'
      CHECK (deposit_status IN ('none', 'held', 'partially_refunded', 'refunded')),
    deposit_deduction NUMERIC(12, 2) NOT NULL DEFAULT 0.00 CHECK (deposit_deduction >= 0),
    deposit_deduction_notes TEXT,
    deposit_refunded_at TIMESTAMP WITH TIME ZONE,
    deposit_refund_method VARCHAR(50),
    deposit_refund_reference VARCHAR(120),
    renewed_at TIMESTAMP WITH TIME ZONE,
    ended_at TIMESTAMP WITH TIME ZONE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW() NOT NULL
);

-- 2.7 Payments (Server-written audited rent ledger with QR verification tokens)
CREATE TABLE IF NOT EXISTS public.payments (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    tenancy_id UUID NOT NULL REFERENCES public.tenancies(id) ON DELETE CASCADE,
    amount NUMERIC(12, 2) NOT NULL,
    paid_at TIMESTAMP WITH TIME ZONE DEFAULT NOW() NOT NULL,
    method payment_method_type NOT NULL DEFAULT 'momo_mtn',
    gateway_reference VARCHAR(255) UNIQUE,
    status payment_status NOT NULL DEFAULT 'success',
    receipt_number VARCHAR(100) UNIQUE NOT NULL DEFAULT (
      'REC-' || to_char(now(), 'YYYY') || '-' || lpad(nextval('public.receipt_seq')::text, 6, '0')
    ),
    verification_token UUID NOT NULL DEFAULT gen_random_uuid() UNIQUE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW() NOT NULL
);

-- 2.8 Rent & Utility Charges (Monthly FIFO Billing Engine)
CREATE TABLE IF NOT EXISTS public.rent_charges (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    tenancy_id UUID NOT NULL REFERENCES public.tenancies(id) ON DELETE CASCADE,
    billing_month DATE NOT NULL CHECK (billing_month = date_trunc('month', billing_month)::date),
    due_date DATE NOT NULL,
    amount_due NUMERIC(12, 2) NOT NULL CHECK (amount_due > 0),
    description TEXT NOT NULL DEFAULT 'Monthly Rent',
    charge_type TEXT NOT NULL DEFAULT 'rent'
      CHECK (charge_type IN ('rent', 'water', 'electricity', 'garbage', 'security', 'maintenance', 'other')),
    voided_at TIMESTAMP WITH TIME ZONE,
    void_reason TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW() NOT NULL
);

-- 2.9 Maintenance Reports
CREATE TABLE IF NOT EXISTS public.reports (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    property_id UUID NOT NULL REFERENCES public.properties(id) ON DELETE CASCADE,
    tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
    description TEXT NOT NULL,
    category VARCHAR(100) NOT NULL DEFAULT 'General',
    photo_url TEXT,
    status report_status NOT NULL DEFAULT 'open',
    priority_rank INT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW() NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW() NOT NULL
);

-- 2.10 WhatsApp / SMS Reminder Audit Log
CREATE TABLE IF NOT EXISTS public.reminder_log (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    tenancy_id UUID NOT NULL REFERENCES public.tenancies(id) ON DELETE CASCADE,
    sent_at TIMESTAMP WITH TIME ZONE DEFAULT NOW() NOT NULL,
    channel reminder_channel NOT NULL DEFAULT 'whatsapp',
    reminder_type reminder_type NOT NULL DEFAULT 'upcoming',
    delivery_status reminder_delivery_status NOT NULL DEFAULT 'delivered'
);

-- 2.11 Superadmin Registry
CREATE TABLE IF NOT EXISTS public.platform_admins (
    user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
    email VARCHAR(255) UNIQUE NOT NULL,
    name VARCHAR(255) NOT NULL DEFAULT 'Platform Admin',
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW() NOT NULL
);

-- 2.12 Landlord SaaS Subscription Payment Ledger
CREATE TABLE IF NOT EXISTS public.landlord_subscription_payments (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    landlord_id UUID NOT NULL REFERENCES public.landlords(id) ON DELETE CASCADE,
    billing_month DATE NOT NULL CHECK (billing_month = date_trunc('month', billing_month)::date),
    amount NUMERIC(12, 2) NOT NULL CHECK (amount > 0),
    method VARCHAR(50) NOT NULL DEFAULT 'momo_mtn'
      CHECK (method IN ('momo_mtn', 'momo_airtel', 'momo_zamtel', 'bank_transfer', 'cash', 'card')),
    reference VARCHAR(255) UNIQUE NOT NULL,
    status VARCHAR(30) NOT NULL DEFAULT 'paid'
      CHECK (status IN ('paid', 'pending', 'voided')),
    notes TEXT,
    recorded_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
    paid_at TIMESTAMP WITH TIME ZONE DEFAULT NOW() NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW() NOT NULL
);

-- 2.13 Superadmin Audit Log
CREATE TABLE IF NOT EXISTS public.admin_audit_log (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    admin_user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
    admin_email VARCHAR(255),
    action VARCHAR(80) NOT NULL,
    target_landlord_id UUID REFERENCES public.landlords(id) ON DELETE SET NULL,
    reason TEXT,
    metadata JSONB DEFAULT '{}'::jsonb NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW() NOT NULL
);

-- 2.14 Sales Agent Referral Registry (15% x 3 Paid Months Cap — service_role only)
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

-- 2.14b Sales Agent Commission Payouts (Superadmin MoMo/Bank Payout Audit Ledger)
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

-- 2.15 Property Staff (Executive Suite Anti-Leakage Receptionist & Manager Auth)
CREATE TABLE IF NOT EXISTS public.property_staff (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    property_id UUID NOT NULL REFERENCES public.properties(id) ON DELETE CASCADE,
    landlord_id UUID NOT NULL REFERENCES public.landlords(id) ON DELETE CASCADE,
    auth_user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
    name VARCHAR(255) NOT NULL,
    email VARCHAR(255) NOT NULL,
    phone VARCHAR(50),
    role VARCHAR(24) NOT NULL DEFAULT 'receptionist'
      CHECK (role IN ('receptionist', 'manager', 'housekeeping')),
    status VARCHAR(24) NOT NULL DEFAULT 'active'
      CHECK (status IN ('active', 'suspended')),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW() NOT NULL,
    CONSTRAINT unique_staff_email_per_property UNIQUE (property_id, email)
);

-- 2.16 Lodge Stays (Executive Suite Nightly Bookings & Walk-In Check-Ins)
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

-- ==============================================================================
-- SECTION 3: Idempotent Live-Upgrade Column, Constraint & Index Guards
-- ==============================================================================

-- 3.1 Landlords live-upgrade guards
ALTER TABLE public.landlords
  ADD COLUMN IF NOT EXISTS account_status VARCHAR(30) NOT NULL DEFAULT 'active'
    CHECK (account_status IN ('active', 'on_hold', 'suspended', 'pending_approval')),
  ADD COLUMN IF NOT EXISTS hold_reason TEXT,
  ADD COLUMN IF NOT EXISTS held_at TIMESTAMP WITH TIME ZONE,
  ADD COLUMN IF NOT EXISTS subscription_plan VARCHAR(50) NOT NULL DEFAULT 'pilot_free',
  ADD COLUMN IF NOT EXISTS monthly_subscription_fee NUMERIC(12, 2) NOT NULL DEFAULT 0.00
    CHECK (monthly_subscription_fee >= 0),
  ADD COLUMN IF NOT EXISTS subscription_paid_until DATE,
  ADD COLUMN IF NOT EXISTS referred_by_code TEXT;

DO $$
DECLARE
  constraint_rec RECORD;
BEGIN
  FOR constraint_rec IN
    SELECT con.conname
    FROM pg_constraint con
    JOIN pg_class rel ON rel.oid = con.conrelid
    JOIN pg_namespace nsp ON nsp.oid = rel.relnamespace
    WHERE nsp.nspname = 'public'
      AND rel.relname = 'landlords'
      AND con.contype = 'c'
      AND pg_get_constraintdef(con.oid) ILIKE '%subscription_plan%'
  LOOP
    EXECUTE format('ALTER TABLE public.landlords DROP CONSTRAINT IF EXISTS %I', constraint_rec.conname);
  END LOOP;
END $$;

ALTER TABLE public.landlords
  ADD CONSTRAINT landlords_subscription_plan_check
  CHECK (
    subscription_plan IN (
      'pilot_free', 'bronze', 'silver', 'gold', 'platinum',
      'starter', 'growth', 'enterprise'
    )
  );

-- 3.2 Properties Universal + Executive Mode & Custom Branding guard
ALTER TABLE public.properties
  ADD COLUMN IF NOT EXISTS property_type TEXT NOT NULL DEFAULT 'boarding_house',
  ADD COLUMN IF NOT EXISTS logo_url TEXT,
  ADD COLUMN IF NOT EXISTS use_custom_receipt_logo BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS business_card_config JSONB NOT NULL DEFAULT '{}'::jsonb;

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

-- 3.2b Rooms Hospitality live-upgrade guards
ALTER TABLE public.rooms
  ADD COLUMN IF NOT EXISTS room_category VARCHAR(50) NOT NULL DEFAULT 'Standard',
  ADD COLUMN IF NOT EXISTS nightly_rate NUMERIC(12, 2) NOT NULL DEFAULT 0.00
    CHECK (nightly_rate >= 0),
  ADD COLUMN IF NOT EXISTS housekeeping_status VARCHAR(24) NOT NULL DEFAULT 'clean'
    CHECK (housekeeping_status IN ('clean', 'occupied', 'dirty', 'maintenance'));

CREATE INDEX IF NOT EXISTS idx_rooms_housekeeping
  ON public.rooms (property_id, housekeeping_status);

-- 3.3 Bed-spaces reservation guards
ALTER TABLE public.bed_spaces
  ADD COLUMN IF NOT EXISTS reserved_by_name VARCHAR(255),
  ADD COLUMN IF NOT EXISTS reserved_by_phone VARCHAR(50),
  ADD COLUMN IF NOT EXISTS reservation_notes TEXT,
  ADD COLUMN IF NOT EXISTS reserved_at TIMESTAMP WITH TIME ZONE,
  ADD COLUMN IF NOT EXISTS reserved_until DATE;

-- 3.4 Tenants multi-property guard
ALTER TABLE public.tenants
  DROP CONSTRAINT IF EXISTS tenants_auth_user_id_key;

-- 3.5 Tenancies lease lifecycle & deposit escrow guards
ALTER TABLE public.tenancies
  ADD COLUMN IF NOT EXISTS deposit_amount NUMERIC(12, 2) NOT NULL DEFAULT 0.00 CHECK (deposit_amount >= 0),
  ADD COLUMN IF NOT EXISTS deposit_status VARCHAR(24) NOT NULL DEFAULT 'none'
    CHECK (deposit_status IN ('none', 'held', 'partially_refunded', 'refunded')),
  ADD COLUMN IF NOT EXISTS deposit_deduction NUMERIC(12, 2) NOT NULL DEFAULT 0.00 CHECK (deposit_deduction >= 0),
  ADD COLUMN IF NOT EXISTS deposit_deduction_notes TEXT,
  ADD COLUMN IF NOT EXISTS deposit_refunded_at TIMESTAMP WITH TIME ZONE,
  ADD COLUMN IF NOT EXISTS deposit_refund_method VARCHAR(50),
  ADD COLUMN IF NOT EXISTS deposit_refund_reference VARCHAR(120),
  ADD COLUMN IF NOT EXISTS renewed_at TIMESTAMP WITH TIME ZONE,
  ADD COLUMN IF NOT EXISTS ended_at TIMESTAMP WITH TIME ZONE;

-- 3.6 Payments verification token, receipt default & deduplicated gateway_reference
ALTER TABLE public.payments
  ADD COLUMN IF NOT EXISTS verification_token UUID NOT NULL DEFAULT gen_random_uuid();

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.payments'::regclass
      AND contype = 'u'
      AND pg_get_constraintdef(oid) ILIKE '%verification_token%'
  ) THEN
    ALTER TABLE public.payments ADD CONSTRAINT payments_verification_token_key UNIQUE (verification_token);
  END IF;
END $$;

WITH duplicates AS (
  SELECT id, gateway_reference,
         ROW_NUMBER() OVER (PARTITION BY gateway_reference ORDER BY paid_at DESC, created_at DESC) AS rn
  FROM public.payments
  WHERE gateway_reference IS NOT NULL
)
UPDATE public.payments p
SET gateway_reference = p.gateway_reference || '-DUP-' || substring(p.id::text FROM 1 FOR 8)
FROM duplicates d
WHERE p.id = d.id AND d.rn > 1;

ALTER TABLE public.payments
  DROP CONSTRAINT IF EXISTS payments_gateway_reference_key;
ALTER TABLE public.payments
  ADD CONSTRAINT payments_gateway_reference_key UNIQUE (gateway_reference);

ALTER TABLE public.payments
  ALTER COLUMN receipt_number SET DEFAULT
    'REC-' || to_char(now(), 'YYYY') || '-' || lpad(nextval('public.receipt_seq')::text, 6, '0');

-- 3.6b Payments Unified Tenancy/Stay ledger + recorded_by staff audit trail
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
CREATE INDEX IF NOT EXISTS idx_property_staff_auth_user ON public.property_staff (auth_user_id);
CREATE INDEX IF NOT EXISTS idx_property_staff_property ON public.property_staff (property_id);
CREATE INDEX IF NOT EXISTS idx_property_staff_email_lower ON public.property_staff (LOWER(email));

-- Idempotently widen property_staff_role_check to include locked-down 'housekeeping' role on existing DBs
DO $$
BEGIN
  ALTER TABLE public.property_staff DROP CONSTRAINT IF EXISTS property_staff_role_check;
  ALTER TABLE public.property_staff
    ADD CONSTRAINT property_staff_role_check
    CHECK (role IN ('receptionist', 'manager', 'housekeeping'));
END $$;
CREATE INDEX IF NOT EXISTS idx_stays_property_dates ON public.stays (property_id, check_in_date, check_out_date);
CREATE INDEX IF NOT EXISTS idx_stays_room_status ON public.stays (room_id, status);
CREATE INDEX IF NOT EXISTS idx_stays_checked_in_by ON public.stays (checked_in_by);

-- 3.7 Rent charges utility charge_type guard & partial unique index
ALTER TABLE public.rent_charges
  ADD COLUMN IF NOT EXISTS charge_type TEXT NOT NULL DEFAULT 'rent';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'rent_charges_charge_type_check'
  ) THEN
    ALTER TABLE public.rent_charges
      ADD CONSTRAINT rent_charges_charge_type_check
      CHECK (charge_type IN ('rent', 'water', 'electricity', 'garbage', 'security', 'maintenance', 'other'));
  END IF;
END $$;

DROP INDEX IF EXISTS public.idx_rent_charges_active_tenancy_month;
CREATE UNIQUE INDEX IF NOT EXISTS idx_rent_charges_active_rent_month
  ON public.rent_charges (tenancy_id, billing_month)
  WHERE voided_at IS NULL AND charge_type = 'rent';

-- 3.8 Performance Indexes
CREATE INDEX IF NOT EXISTS idx_landlords_account_status ON public.landlords(account_status);
CREATE INDEX IF NOT EXISTS idx_landlords_subscription_plan ON public.landlords(subscription_plan);
CREATE INDEX IF NOT EXISTS idx_landlords_referred_by_code ON public.landlords(referred_by_code) WHERE referred_by_code IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_properties_landlord_id ON public.properties(landlord_id);
CREATE INDEX IF NOT EXISTS idx_rooms_property_id ON public.rooms(property_id);
CREATE INDEX IF NOT EXISTS idx_bed_spaces_room_id ON public.bed_spaces(room_id);
CREATE INDEX IF NOT EXISTS idx_bed_spaces_status ON public.bed_spaces(status);
CREATE INDEX IF NOT EXISTS idx_tenants_auth_user_id ON public.tenants(auth_user_id);
CREATE INDEX IF NOT EXISTS idx_tenants_email ON public.tenants(email);
CREATE INDEX IF NOT EXISTS idx_tenancies_bed_space_id ON public.tenancies(bed_space_id);
CREATE INDEX IF NOT EXISTS idx_tenancies_tenant_id ON public.tenancies(tenant_id);
CREATE INDEX IF NOT EXISTS idx_tenancies_status ON public.tenancies(status);
CREATE INDEX IF NOT EXISTS idx_tenancies_deposit_status ON public.tenancies(deposit_status);
CREATE INDEX IF NOT EXISTS idx_payments_tenancy_id ON public.payments(tenancy_id);
CREATE INDEX IF NOT EXISTS idx_payments_status ON public.payments(status);
CREATE INDEX IF NOT EXISTS idx_rent_charges_tenancy_due ON public.rent_charges(tenancy_id, due_date, billing_month);
CREATE INDEX IF NOT EXISTS idx_reports_property_id ON public.reports(property_id);
CREATE INDEX IF NOT EXISTS idx_reports_status ON public.reports(status);
CREATE INDEX IF NOT EXISTS idx_reports_priority_rank ON public.reports(priority_rank);
CREATE INDEX IF NOT EXISTS idx_reminder_log_tenancy_id ON public.reminder_log(tenancy_id);
CREATE INDEX IF NOT EXISTS idx_landlord_sub_payments_landlord_id ON public.landlord_subscription_payments(landlord_id);
CREATE INDEX IF NOT EXISTS idx_landlord_sub_payments_billing_month ON public.landlord_subscription_payments(billing_month);
CREATE INDEX IF NOT EXISTS idx_landlord_sub_payments_status ON public.landlord_subscription_payments(status);
CREATE INDEX IF NOT EXISTS idx_admin_audit_log_created_at ON public.admin_audit_log(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_admin_audit_log_target ON public.admin_audit_log(target_landlord_id);

-- ==============================================================================
-- SECTION 4: FIFO Monthly Billing Views & Rent Charge Generator RPC
-- ==============================================================================

CREATE OR REPLACE VIEW public.rent_charge_balances
WITH (security_invoker = true) AS
WITH verified_payments AS (
    SELECT
        tenancy_id,
        COALESCE(SUM(amount), 0)::NUMERIC(12, 2) AS total_verified_paid
    FROM public.payments
    WHERE status = 'success'
    GROUP BY tenancy_id
),
ordered_charges AS (
    SELECT
        rc.id,
        rc.tenancy_id,
        rc.billing_month,
        rc.due_date,
        rc.amount_due,
        rc.description,
        rc.voided_at,
        rc.void_reason,
        rc.created_at,
        rc.charge_type,
        COALESCE(vp.total_verified_paid, 0)::NUMERIC(12, 2) AS tenancy_verified_paid,
        CASE
            WHEN rc.voided_at IS NOT NULL THEN 0::NUMERIC(12, 2)
            ELSE COALESCE(
                SUM(CASE WHEN rc.voided_at IS NULL THEN rc.amount_due ELSE 0 END) OVER (
                    PARTITION BY rc.tenancy_id
                    ORDER BY rc.due_date ASC, rc.billing_month ASC, rc.created_at ASC, rc.id ASC
                    ROWS BETWEEN UNBOUNDED PRECEDING AND 1 PRECEDING
                ),
                0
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
            ELSE GREATEST(
                0::NUMERIC(12, 2),
                LEAST(oc.amount_due, oc.tenancy_verified_paid - oc.prior_due)
            )::NUMERIC(12, 2)
        END AS amount_paid
    FROM ordered_charges oc
)
SELECT
    a.id,
    a.tenancy_id,
    a.billing_month,
    a.due_date,
    a.amount_due,
    a.amount_paid,
    CASE
        WHEN a.voided_at IS NOT NULL THEN 0::NUMERIC(12, 2)
        ELSE GREATEST(0::NUMERIC(12, 2), a.amount_due - a.amount_paid)::NUMERIC(12, 2)
    END AS balance_due,
    CASE
        WHEN a.voided_at IS NOT NULL THEN 'voided'
        WHEN GREATEST(0::NUMERIC(12, 2), a.amount_due - a.amount_paid) <= 0 THEN 'paid'
        WHEN CURRENT_DATE > a.due_date THEN 'overdue'
        WHEN a.amount_paid > 0 THEN 'partial'
        ELSE 'unpaid'
    END AS charge_status,
    CASE
        WHEN a.voided_at IS NULL
             AND GREATEST(0::NUMERIC(12, 2), a.amount_due - a.amount_paid) > 0
             AND CURRENT_DATE > a.due_date
        THEN (CURRENT_DATE - a.due_date)
        ELSE 0
    END AS days_overdue,
    a.description,
    a.voided_at,
    a.void_reason,
    a.created_at,
    a.charge_type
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
    tc.id AS tenancy_id,
    tc.bed_space_id,
    tc.tenant_id,
    tc.rent_amount AS monthly_rent,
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
    INSERT INTO public.rent_charges (tenancy_id, billing_month, due_date, amount_due, description, charge_type)
    SELECT
        tc.id,
        v_month_start,
        v_due_date,
        tc.rent_amount,
        'Monthly Rent — ' || to_char(v_month_start, 'FMMonth YYYY'),
        'rent'
    FROM public.tenancies tc
    WHERE tc.status = 'active'
      AND tc.rent_amount > 0
      AND tc.start_date <= v_month_end
      AND (tc.end_date IS NULL OR tc.end_date >= v_month_start)
      AND NOT EXISTS (
          SELECT 1
          FROM public.rent_charges existing
          WHERE existing.tenancy_id = tc.id
            AND existing.billing_month = v_month_start
            AND existing.charge_type = 'rent'
            AND existing.voided_at IS NULL
      );

    GET DIAGNOSTICS v_inserted = ROW_COUNT;
    RETURN v_inserted;
END;
$$ LANGUAGE plpgsql SECURITY INVOKER SET search_path = public;

GRANT EXECUTE ON FUNCTION public.generate_monthly_rent_charges(DATE, INT) TO authenticated;

-- ==============================================================================
-- SECTION 5: Auth Signup, Referral & Tenant-Linking Triggers / RPCs
-- ==============================================================================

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

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_landlord();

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

-- Only claims unlinked tenant rows matching the verified JWT email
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

-- Backfill any existing landlord auth.users missing a public.landlords row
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

-- ==============================================================================
-- SECTION 6: Cycle-Free Multi-Tenant RLS Lockdown & Least-Privilege Grants
-- ==============================================================================

ALTER TABLE public.landlords ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.properties ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.rooms ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bed_spaces ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tenants ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tenancies ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.rent_charges ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.reminder_log ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.platform_admins ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.landlord_subscription_payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admin_audit_log ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sales_agents ENABLE ROW LEVEL SECURITY;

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
        'tenants', 'tenancies', 'payments', 'rent_charges',
        'reports', 'reminder_log', 'platform_admins',
        'landlord_subscription_payments', 'admin_audit_log', 'sales_agents'
      )
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON %I.%I', pol.policyname, pol.schemaname, pol.tablename);
  END LOOP;
END $$;

-- Cycle-free SECURITY DEFINER lookup helpers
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
CREATE POLICY "tenants_landlord_update" ON public.tenants FOR UPDATE TO authenticated
  USING (id IN (SELECT public.my_landlord_tenant_ids()))
  WITH CHECK (id IN (SELECT public.my_landlord_tenant_ids()));
CREATE POLICY "tenants_landlord_delete" ON public.tenants FOR DELETE TO authenticated
  USING (
    id IN (SELECT public.my_landlord_tenant_ids())
    AND NOT EXISTS (
      SELECT 1 FROM public.tenancies tc
      WHERE tc.tenant_id = public.tenants.id
        AND tc.status = 'active'
    )
  );

-- Tenancies
CREATE POLICY "tenancies_landlord_all" ON public.tenancies FOR ALL TO authenticated
  USING (bed_space_id IN (SELECT public.my_landlord_bed_ids()))
  WITH CHECK (bed_space_id IN (SELECT public.my_landlord_bed_ids()));
CREATE POLICY "tenancies_tenant_select_own" ON public.tenancies FOR SELECT TO authenticated
  USING (tenant_id IN (SELECT public.my_tenant_ids()));

-- Payments (client read-only; all writes go through backend service_role)
CREATE POLICY "payments_landlord_select" ON public.payments FOR SELECT TO authenticated
  USING (tenancy_id IN (SELECT public.my_landlord_tenancy_ids()));
CREATE POLICY "payments_tenant_select_own" ON public.payments FOR SELECT TO authenticated
  USING (tenancy_id IN (SELECT public.my_tenant_tenancy_ids()));

-- Rent Charges
CREATE POLICY "rent_charges_landlord_all" ON public.rent_charges FOR ALL TO authenticated
  USING (tenancy_id IN (SELECT public.my_landlord_tenancy_ids()))
  WITH CHECK (tenancy_id IN (SELECT public.my_landlord_tenancy_ids()));
CREATE POLICY "rent_charges_tenant_select_own" ON public.rent_charges FOR SELECT TO authenticated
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

-- Platform Admins & Subscription Ledger
CREATE POLICY "platform_admins_select_own" ON public.platform_admins FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR LOWER(email) = LOWER(COALESCE(auth.jwt()->>'email', '')));
CREATE POLICY "landlord_sub_payments_select_own" ON public.landlord_subscription_payments FOR SELECT TO authenticated
  USING (landlord_id = auth.uid());

-- Strip all anon privileges & enforce least-privilege authenticated grants
REVOKE ALL ON public.landlords, public.properties, public.rooms, public.bed_spaces,
  public.tenants, public.tenancies, public.payments, public.reports, public.reminder_log
  FROM anon;

REVOKE ALL ON public.rent_charges FROM anon, authenticated;
GRANT SELECT, INSERT ON public.rent_charges TO authenticated;
GRANT UPDATE (amount_due, due_date, description, voided_at, void_reason) ON public.rent_charges TO authenticated;

REVOKE INSERT, UPDATE, DELETE ON public.payments FROM authenticated;
GRANT SELECT ON public.payments TO authenticated;

REVOKE UPDATE ON public.landlords FROM anon, authenticated;
GRANT SELECT, INSERT ON public.landlords TO authenticated;
GRANT UPDATE (name, phone, whatsapp_reminder_days_before) ON public.landlords TO authenticated;

REVOKE UPDATE ON public.tenants FROM anon, authenticated;
REVOKE DELETE ON public.tenants FROM anon, authenticated;
GRANT SELECT, INSERT, DELETE ON public.tenants TO authenticated;
GRANT UPDATE (name, phone, id_number, date_of_birth, emergency_contact_name, emergency_contact_phone) ON public.tenants TO authenticated;
GRANT UPDATE (email) ON public.tenants TO authenticated;

GRANT SELECT, INSERT ON public.reminder_log TO authenticated;

REVOKE ALL ON public.platform_admins FROM anon, authenticated;
GRANT SELECT ON public.platform_admins TO authenticated;

REVOKE ALL ON public.landlord_subscription_payments FROM anon, authenticated;
GRANT SELECT ON public.landlord_subscription_payments TO authenticated;

REVOKE ALL ON public.admin_audit_log FROM anon, authenticated;

REVOKE ALL ON TABLE public.sales_agents FROM anon, authenticated;
GRANT ALL ON TABLE public.sales_agents TO service_role;

ALTER TABLE public.sales_agent_payouts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.sales_agent_payouts FROM anon, authenticated;
GRANT ALL ON TABLE public.sales_agent_payouts TO service_role;

-- ==============================================================================
-- SECTION 7: Executive Suite (Hospitality / Lodge POS) Triggers, Staff Linking & RLS
-- ==============================================================================

-- 7.1 Overlap-Prevention Trigger (back-to-back check-out/check-in cleanly allowed)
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

-- 7.2 Anti-Leakage Guard Trigger (non-owner staff cannot discount totals or cancel stays)
CREATE OR REPLACE FUNCTION public.enforce_stay_anti_leakage()
RETURNS TRIGGER AS $$
DECLARE
  v_is_owner BOOLEAN;
BEGIN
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

-- 7.3 Staff email-confirm linking trigger & RPC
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

-- 7.4 Cycle-free Staff & Stay RLS Helpers, Policies & Least-Privilege Grants
ALTER TABLE public.property_staff ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.stays ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.my_staff_property_ids()
RETURNS SETOF UUID AS $$
  SELECT ps.property_id
  FROM public.property_staff ps
  JOIN public.landlords l ON l.id = ps.landlord_id
  WHERE ps.auth_user_id = auth.uid()
    AND ps.status = 'active'
    AND l.account_status NOT IN ('on_hold', 'suspended');
$$ LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public;

CREATE OR REPLACE FUNCTION public.my_frontdesk_staff_property_ids()
RETURNS SETOF UUID AS $$
  SELECT ps.property_id
  FROM public.property_staff ps
  JOIN public.landlords l ON l.id = ps.landlord_id
  WHERE ps.auth_user_id = auth.uid()
    AND ps.status = 'active'
    AND ps.role IN ('receptionist', 'manager')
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
  WHERE s.property_id IN (SELECT public.my_frontdesk_staff_property_ids());
$$ LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public;

REVOKE ALL ON FUNCTION public.my_staff_property_ids() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.my_frontdesk_staff_property_ids() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.my_landlord_stay_ids() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.my_staff_stay_ids() FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.my_staff_property_ids() TO authenticated;
GRANT EXECUTE ON FUNCTION public.my_frontdesk_staff_property_ids() TO authenticated;
GRANT EXECUTE ON FUNCTION public.my_landlord_stay_ids() TO authenticated;
GRANT EXECUTE ON FUNCTION public.my_staff_stay_ids() TO authenticated;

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

CREATE POLICY "property_staff_landlord_all" ON public.property_staff
  FOR ALL TO authenticated
  USING (landlord_id = auth.uid() AND property_id IN (SELECT public.my_landlord_property_ids()))
  WITH CHECK (landlord_id = auth.uid() AND property_id IN (SELECT public.my_landlord_property_ids()));

CREATE POLICY "property_staff_select_own" ON public.property_staff
  FOR SELECT TO authenticated
  USING (auth_user_id = auth.uid());

CREATE POLICY "properties_staff_select" ON public.properties
  FOR SELECT TO authenticated
  USING (id IN (SELECT public.my_staff_property_ids()));

CREATE POLICY "rooms_staff_select" ON public.rooms
  FOR SELECT TO authenticated
  USING (property_id IN (SELECT public.my_staff_property_ids()));

CREATE POLICY "stays_landlord_all" ON public.stays
  FOR ALL TO authenticated
  USING (property_id IN (SELECT public.my_landlord_property_ids()))
  WITH CHECK (property_id IN (SELECT public.my_landlord_property_ids()));

-- Housekeeping staff cannot read guest PII on stays or financial ledger rows; only receptionist & manager can
CREATE POLICY "stays_staff_select" ON public.stays
  FOR SELECT TO authenticated
  USING (property_id IN (SELECT public.my_frontdesk_staff_property_ids()));

CREATE POLICY "stays_staff_insert" ON public.stays
  FOR INSERT TO authenticated
  WITH CHECK (property_id IN (SELECT public.my_frontdesk_staff_property_ids()));

CREATE POLICY "stays_staff_update_checkout" ON public.stays
  FOR UPDATE TO authenticated
  USING (property_id IN (SELECT public.my_frontdesk_staff_property_ids()) AND status IN ('reserved', 'checked_in'))
  WITH CHECK (property_id IN (SELECT public.my_frontdesk_staff_property_ids()) AND status IN ('checked_in', 'checked_out'));

CREATE POLICY "payments_landlord_select" ON public.payments
  FOR SELECT TO authenticated
  USING (
    tenancy_id IN (SELECT public.my_landlord_tenancy_ids())
    OR stay_id IN (SELECT public.my_landlord_stay_ids())
  );

CREATE POLICY "payments_staff_select" ON public.payments
  FOR SELECT TO authenticated
  USING (stay_id IN (SELECT public.my_staff_stay_ids()));

CREATE POLICY "reports_staff_select" ON public.reports
  FOR SELECT TO authenticated
  USING (property_id IN (SELECT public.my_staff_property_ids()));

CREATE POLICY "reports_staff_insert" ON public.reports
  FOR INSERT TO authenticated
  WITH CHECK (property_id IN (SELECT public.my_staff_property_ids()));

REVOKE ALL ON public.property_staff, public.stays FROM anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.property_staff TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.stays TO authenticated;
REVOKE INSERT, UPDATE, DELETE ON public.payments FROM anon, authenticated;
GRANT SELECT ON public.payments TO authenticated;
