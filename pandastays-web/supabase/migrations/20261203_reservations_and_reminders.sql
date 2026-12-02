-- ==============================================================================
-- PandaStays Persistent Reservations & Reminder Logging — Migration
-- Adds:
--   1. Reservation metadata columns on public.bed_spaces (replaces localStorage)
--   2. reminder_log_landlord_insert policy so landlords can persist WhatsApp reminders
-- ==============================================================================

-- 1. Persistent Bed-Space Reservation Columns
ALTER TABLE public.bed_spaces
  ADD COLUMN IF NOT EXISTS reserved_by_name VARCHAR(255),
  ADD COLUMN IF NOT EXISTS reserved_by_phone VARCHAR(50),
  ADD COLUMN IF NOT EXISTS reservation_notes TEXT,
  ADD COLUMN IF NOT EXISTS reserved_at TIMESTAMP WITH TIME ZONE,
  ADD COLUMN IF NOT EXISTS reserved_until DATE;

-- 2. Allow landlords to log WhatsApp / SMS reminders for tenancies in their properties
DROP POLICY IF EXISTS "reminder_log_landlord_insert" ON public.reminder_log;
CREATE POLICY "reminder_log_landlord_insert" ON public.reminder_log FOR INSERT
  WITH CHECK (EXISTS (
    SELECT 1
    FROM public.tenancies tc
    JOIN public.bed_spaces b ON b.id = tc.bed_space_id
    JOIN public.rooms r ON r.id = b.room_id
    JOIN public.properties p ON p.id = r.property_id
    WHERE tc.id = reminder_log.tenancy_id
      AND p.landlord_id = auth.uid()
  ));

GRANT INSERT ON public.reminder_log TO authenticated;
