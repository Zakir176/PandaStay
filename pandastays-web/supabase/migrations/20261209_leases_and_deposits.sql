-- ==============================================================================
-- PandaStays Real Lease Lifecycle & Security Deposit Escrow — Migration
-- Adds persistent deposit escrow & lease lifecycle columns on public.tenancies.
-- Inherits existing tenancies_landlord_all & tenancies_tenant_select_own RLS.
-- Safe and idempotent to apply on live databases.
-- ==============================================================================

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

CREATE INDEX IF NOT EXISTS idx_tenancies_deposit_status ON public.tenancies(deposit_status);
