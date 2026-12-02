-- ==============================================================================
-- PandaStays Superadmin Command Center & Landlord Subscriptions — Migration
-- Adds:
--   1. public.platform_admins (verified founder/superadmin registry, zero client writes)
--   2. Landlord account_status, hold_reason, held_at, subscription_plan,
--      monthly_subscription_fee, subscription_paid_until on public.landlords
--   3. public.landlord_subscription_payments (platform SaaS revenue ledger)
--   4. public.admin_audit_log (immutable superadmin action audit trail)
-- ==============================================================================

-- 1. Platform Admins Table (Role source of truth for Superadmin — never user_metadata)
CREATE TABLE IF NOT EXISTS public.platform_admins (
    user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
    email VARCHAR(255) UNIQUE NOT NULL,
    name VARCHAR(255) NOT NULL DEFAULT 'Platform Admin',
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW() NOT NULL
);

ALTER TABLE public.platform_admins ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "platform_admins_select_own" ON public.platform_admins;
CREATE POLICY "platform_admins_select_own" ON public.platform_admins FOR SELECT
  USING (user_id = auth.uid() OR LOWER(email) = LOWER(COALESCE(auth.jwt()->>'email', '')));

-- Zero client mutations: superadmins are promoted strictly via SQL / service_role
REVOKE ALL ON public.platform_admins FROM anon, authenticated;
GRANT SELECT ON public.platform_admins TO authenticated;

-- 2. Landlord Account Hold & Subscription Columns
ALTER TABLE public.landlords
  ADD COLUMN IF NOT EXISTS account_status VARCHAR(30) NOT NULL DEFAULT 'active'
    CHECK (account_status IN ('active', 'on_hold', 'suspended', 'pending_approval')),
  ADD COLUMN IF NOT EXISTS hold_reason TEXT,
  ADD COLUMN IF NOT EXISTS held_at TIMESTAMP WITH TIME ZONE,
  ADD COLUMN IF NOT EXISTS subscription_plan VARCHAR(50) NOT NULL DEFAULT 'pilot_free'
    CHECK (subscription_plan IN ('pilot_free', 'starter', 'growth', 'enterprise')),
  ADD COLUMN IF NOT EXISTS monthly_subscription_fee NUMERIC(12, 2) NOT NULL DEFAULT 0.00
    CHECK (monthly_subscription_fee >= 0),
  ADD COLUMN IF NOT EXISTS subscription_paid_until DATE;

CREATE INDEX IF NOT EXISTS idx_landlords_account_status ON public.landlords(account_status);
CREATE INDEX IF NOT EXISTS idx_landlords_subscription_plan ON public.landlords(subscription_plan);

-- Reinforce least-privilege column grants so landlords can never self-unlock or alter subscription/subaccount fields
REVOKE UPDATE ON public.landlords FROM anon, authenticated;
GRANT UPDATE (name, phone, whatsapp_reminder_days_before) ON public.landlords TO authenticated;

-- 3. Landlord Subscription Payments Ledger (Founder SaaS Income)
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

CREATE INDEX IF NOT EXISTS idx_landlord_sub_payments_landlord_id ON public.landlord_subscription_payments(landlord_id);
CREATE INDEX IF NOT EXISTS idx_landlord_sub_payments_billing_month ON public.landlord_subscription_payments(billing_month);
CREATE INDEX IF NOT EXISTS idx_landlord_sub_payments_status ON public.landlord_subscription_payments(status);

ALTER TABLE public.landlord_subscription_payments ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "landlord_sub_payments_select_own" ON public.landlord_subscription_payments;
CREATE POLICY "landlord_sub_payments_select_own" ON public.landlord_subscription_payments FOR SELECT
  USING (landlord_id = auth.uid());

-- Only service_role (Superadmin backend API) can insert/update subscription payments
REVOKE ALL ON public.landlord_subscription_payments FROM anon, authenticated;
GRANT SELECT ON public.landlord_subscription_payments TO authenticated;

-- 4. Immutable Admin Audit Log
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

CREATE INDEX IF NOT EXISTS idx_admin_audit_log_created_at ON public.admin_audit_log(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_admin_audit_log_target ON public.admin_audit_log(target_landlord_id);

ALTER TABLE public.admin_audit_log ENABLE ROW LEVEL SECURITY;

-- Strict backend-only table: zero direct anon/authenticated access
REVOKE ALL ON public.admin_audit_log FROM anon, authenticated;
