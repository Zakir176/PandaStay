-- ==============================================================================
-- PandaStays Pricing Tiers Alignment — Migration
-- Widens public.landlords.subscription_plan CHECK constraint to support the
-- official 4-tier ZMW pricing model (bronze, silver, gold, platinum) alongside
-- pilot_free (First Month Free) and legacy plan identifiers.
-- Safe to run repeatedly on live databases.
-- ==============================================================================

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
      'pilot_free',
      'bronze',
      'silver',
      'gold',
      'platinum',
      'starter',
      'growth',
      'enterprise'
    )
  );
