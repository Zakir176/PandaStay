import { supabase } from '../lib/supabaseClient'
import { toIsoDate } from '../lib/billingEngine'

/**
 * Monthly Billing Data Service
 * Interfaces with public.rent_charges, public.rent_charge_balances, and generate_monthly_rent_charges RPC.
 * Fails gracefully if the remote DB has not yet had 20261202_billing_monthly.sql applied.
 */
export const billingService = {
  /**
   * Fetch evaluated monthly rent charge balances (FIFO allocated by DB view).
   * Returns { charges, supported } so callers know whether the DB table/view is available.
   */
  async getRentChargeBalances() {
    const { data, error } = await supabase
      .from('rent_charge_balances')
      .select('*')
      .order('due_date', { ascending: false })

    if (error) {
      // 42P01 / PGRST205 = relation not yet migrated; 42501 = unauthenticated/revoked
      if (
        error.code === '42P01' ||
        error.code === 'PGRST205' ||
        error.code === '42501' ||
        /rent_charge_balances/i.test(error.message || '')
      ) {
        return { charges: [], supported: false }
      }
      throw error
    }
    return { charges: data || [], supported: true }
  },

  /**
   * Generate monthly rent charges for all active tenancies in the landlord's properties (idempotent).
   */
  async generateMonthlyCharges({ billingMonth = new Date(), dueDay = 5 } = {}) {
    const iso = toIsoDate(billingMonth).slice(0, 7) + '-01'
    const { data, error } = await supabase.rpc('generate_monthly_rent_charges', {
      p_billing_month: iso,
      p_due_day: dueDay
    })
    if (error) throw error
    return Number(data || 0)
  },

  /**
   * Create a single custom rent, utility, or extra charge for a tenancy.
   */
  async createCharge({
    tenancyId,
    billingMonth,
    dueDate,
    amountDue,
    description = 'Monthly Rent',
    chargeType = 'rent'
  }) {
    const monthStart = toIsoDate(billingMonth).slice(0, 7) + '-01'
    const row = {
      tenancy_id: tenancyId,
      billing_month: monthStart,
      due_date: toIsoDate(dueDate),
      amount_due: Number(amountDue),
      description,
      charge_type: chargeType
    }

    let { data, error } = await supabase
      .from('rent_charges')
      .insert(row)
      .select()
      .single()

    // Graceful fallback if additive charge_type column has not been applied yet
    if (error && /charge_type/i.test(String(error.message || ''))) {
      const { charge_type, ...legacyRow } = row
      const retry = await supabase.from('rent_charges').insert(legacyRow).select().single()
      data = retry.data ? { ...retry.data, charge_type: chargeType } : null
      error = retry.error
    }

    if (error) throw error
    return data
  },

  /**
   * Soft-void a charge (preserves audit trail; never deletes financial records).
   */
  async voidCharge(chargeId, reason = 'Adjusted by landlord') {
    const { data, error } = await supabase
      .from('rent_charges')
      .update({
        voided_at: new Date().toISOString(),
        void_reason: reason
      })
      .eq('id', chargeId)
      .select()
      .single()

    if (error) throw error
    return data
  },

  /**
   * Persist a WhatsApp/SMS reminder log record in public.reminder_log.
   */
  async logReminder({ tenancyId, channel = 'whatsapp', reminderType = 'upcoming', deliveryStatus = 'delivered' }) {
    if (!tenancyId) return null
    const { data, error } = await supabase
      .from('reminder_log')
      .insert({
        tenancy_id: tenancyId,
        channel,
        reminder_type: reminderType,
        delivery_status: deliveryStatus
      })
      .select()
      .single()

    if (error) {
      console.warn('Reminder log persistence note:', error.message)
      return null
    }
    return data
  },

  /**
   * Fetch recent reminder logs visible to the landlord.
   */
  async getReminderLogs() {
    const { data, error } = await supabase
      .from('reminder_log')
      .select('*')
      .order('sent_at', { ascending: false })
      .limit(50)

    if (error) return []
    return data || []
  }
}
