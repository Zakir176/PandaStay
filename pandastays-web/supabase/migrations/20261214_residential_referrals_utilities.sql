-- ==============================================================================
-- PANDASTAYS ADDITIVE MIGRATION (2026-12-14)
-- Universal Property Mode + Sales Agent Referrals (15% x 3 Mos) + Utility Charges
-- Safe to run repeatedly (idempotent) on live Supabase after 20261212 baseline.
-- ==============================================================================

-- ------------------------------------------------------------------------------
-- 1. UNIVERSAL PROPERTY MODE (Boarding House vs Residential / Whole Units)
-- ------------------------------------------------------------------------------
ALTER TABLE public.properties
  ADD COLUMN IF NOT EXISTS property_type TEXT NOT NULL DEFAULT 'boarding_house';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'properties_property_type_check'
  ) THEN
    ALTER TABLE public.properties
      ADD CONSTRAINT properties_property_type_check
      CHECK (property_type IN ('boarding_house', 'residential'));
  END IF;
END $$;

-- ------------------------------------------------------------------------------
-- 2. SALES AGENT REFERRAL TRACKING (15% Commission x First 3 Paid Months)
-- ------------------------------------------------------------------------------
ALTER TABLE public.landlords
  ADD COLUMN IF NOT EXISTS referred_by_code TEXT;

CREATE INDEX IF NOT EXISTS idx_landlords_referred_by_code
  ON public.landlords (referred_by_code)
  WHERE referred_by_code IS NOT NULL;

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

-- Update landlord signup trigger so referral_code from auth metadata is stored on public.landlords
CREATE OR REPLACE FUNCTION public.handle_new_landlord()
RETURNS TRIGGER AS $$
DECLARE
  v_ref_code TEXT;
BEGIN
  IF COALESCE(NEW.raw_user_meta_data->>'role', 'landlord') = 'landlord' THEN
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

-- ------------------------------------------------------------------------------
-- 3. UTILITY & EXTRA CHARGES ON FIFO MONTHLY BILLING (Water, ZESCO, Garbage...)
-- ------------------------------------------------------------------------------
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

-- Scope monthly uniqueness strictly to base rent so multiple utility bills can share a month
DROP INDEX IF EXISTS public.idx_rent_charges_active_tenancy_month;
CREATE UNIQUE INDEX IF NOT EXISTS idx_rent_charges_active_rent_month
  ON public.rent_charges (tenancy_id, billing_month)
  WHERE voided_at IS NULL AND charge_type = 'rent';

-- Expose charge_type at the end of rent_charge_balances (preserving security_invoker = true)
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
