-- ==============================================================================
-- PandaStays Monthly Billing Engine — Migration
-- Adds:
--   1. public.rent_charges (one active monthly charge per tenancy per month)
--   2. Explicit RLS & least-privilege column grants (no client DELETE)
--   3. public.rent_charge_balances (security_invoker FIFO allocation view)
--   4. public.tenancy_billing_summary (security_invoker per-tenancy rollup view)
--   5. public.generate_monthly_rent_charges() (idempotent monthly charge generator)
-- ==============================================================================

-- 1. Rent Charges Table
CREATE TABLE IF NOT EXISTS public.rent_charges (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    tenancy_id UUID NOT NULL REFERENCES public.tenancies(id) ON DELETE CASCADE,
    billing_month DATE NOT NULL CHECK (billing_month = date_trunc('month', billing_month)::date),
    due_date DATE NOT NULL,
    amount_due NUMERIC(12, 2) NOT NULL CHECK (amount_due > 0),
    description TEXT NOT NULL DEFAULT 'Monthly Rent',
    voided_at TIMESTAMP WITH TIME ZONE,
    void_reason TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW() NOT NULL
);

-- Prevent duplicate active (non-voided) charges for the same tenancy + month
CREATE UNIQUE INDEX IF NOT EXISTS idx_rent_charges_active_tenancy_month
  ON public.rent_charges (tenancy_id, billing_month)
  WHERE voided_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_rent_charges_tenancy_due
  ON public.rent_charges (tenancy_id, due_date, billing_month);

-- 2. Row-Level Security & Explicit Grants
ALTER TABLE public.rent_charges ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "rent_charges_landlord_all" ON public.rent_charges;
CREATE POLICY "rent_charges_landlord_all" ON public.rent_charges FOR ALL
  USING (EXISTS (
    SELECT 1
    FROM public.tenancies tc
    JOIN public.bed_spaces b ON b.id = tc.bed_space_id
    JOIN public.rooms r ON r.id = b.room_id
    JOIN public.properties p ON p.id = r.property_id
    WHERE tc.id = rent_charges.tenancy_id
      AND p.landlord_id = auth.uid()
  ))
  WITH CHECK (EXISTS (
    SELECT 1
    FROM public.tenancies tc
    JOIN public.bed_spaces b ON b.id = tc.bed_space_id
    JOIN public.rooms r ON r.id = b.room_id
    JOIN public.properties p ON p.id = r.property_id
    WHERE tc.id = rent_charges.tenancy_id
      AND p.landlord_id = auth.uid()
  ));

DROP POLICY IF EXISTS "rent_charges_tenant_select_own" ON public.rent_charges;
CREATE POLICY "rent_charges_tenant_select_own" ON public.rent_charges FOR SELECT
  USING (EXISTS (
    SELECT 1
    FROM public.tenancies tc
    JOIN public.tenants te ON te.id = tc.tenant_id
    WHERE tc.id = rent_charges.tenancy_id
      AND te.auth_user_id = auth.uid()
  ));

REVOKE ALL ON public.rent_charges FROM anon, authenticated;
GRANT SELECT, INSERT ON public.rent_charges TO authenticated;
GRANT UPDATE (amount_due, due_date, description, voided_at, void_reason) ON public.rent_charges TO authenticated;

-- 3. FIFO Allocation View (only status = 'success' payments credit rent charges)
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
    a.created_at
FROM allocated a;

GRANT SELECT ON public.rent_charge_balances TO authenticated;

-- 4. Per-Tenancy Billing Rollup View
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

-- 5. Idempotent Monthly Charge Generator RPC (SECURITY INVOKER — scoped by caller RLS)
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
    SELECT
        tc.id,
        v_month_start,
        v_due_date,
        tc.rent_amount,
        'Monthly Rent — ' || to_char(v_month_start, 'FMMonth YYYY')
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
            AND existing.voided_at IS NULL
      );

    GET DIAGNOSTICS v_inserted = ROW_COUNT;
    RETURN v_inserted;
END;
$$ LANGUAGE plpgsql SECURITY INVOKER SET search_path = public;

GRANT EXECUTE ON FUNCTION public.generate_monthly_rent_charges(DATE, INT) TO authenticated;
