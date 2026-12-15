import { supabase } from '../lib/supabaseClient'
import { validateDepositRecord, validateDepositRefund } from '../lib/leaseDepositEngine'

/**
 * Tenant & Tenancy Data Service
 * Handles onboarding, reservations, lease lifecycle, and security deposit escrow.
 */

const isMissingColumnError = (err) => {
  const msg = String(err?.message || '').toLowerCase()
  const code = String(err?.code || '')
  return code === '42703' || code === 'PGRST204' || msg.includes('column') && msg.includes('does not exist') || msg.includes('schema cache')
}

export const tenantService = {
  /**
   * Fetch all tenants
   */
  async getTenants() {
    const { data, error } = await supabase.from('tenants').select('*')
    if (error) throw error
    return data || []
  },

  /**
   * Fetch all active tenancies
   */
  async getTenancies() {
    const { data, error } = await supabase.from('tenancies').select('*')
    if (error) throw error
    return data || []
  },

  /**
   * Validate + normalize tenant input. Name, email and phone are required;
   * NRC and emergency contact are optional and stored as NULL when blank.
   * Throws an Error with a user-facing message on invalid input.
   */
  normalizeTenantInput({ name, email, phone, idNumber, emergencyName, emergencyPhone }) {
    const clean = (v) => (typeof v === 'string' ? v.trim() : '')
    const orNull = (v) => clean(v) || null

    const cleanName = clean(name)
    const normalizedEmail = clean(email).toLowerCase()
    const cleanPhone = clean(phone)

    if (!cleanName) throw new Error('Tenant name is required.')
    if (!normalizedEmail) throw new Error('Tenant email is required.')
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) throw new Error('Enter a valid tenant email address.')
    if (!cleanPhone) throw new Error('Tenant phone number is required.')

    return {
      name: cleanName,
      email: normalizedEmail,
      phone: cleanPhone,
      id_number: orNull(idNumber),
      emergency_contact_name: orNull(emergencyName),
      emergency_contact_phone: orNull(emergencyPhone)
    }
  },

  /**
   * Find a tenant row visible to this landlord by exact normalized email,
   * or create a new one. A matched row is reused as-is (its id) and never updated.
   * No phone matching, no filter-string interpolation.
   */
  async findOrCreateTenant(input) {
    const fields = this.normalizeTenantInput(input)

    const { data: existing, error: lookupErr } = await supabase
      .from('tenants')
      .select('id')
      .eq('email', fields.email)
      .limit(1)
    if (lookupErr) throw lookupErr

    if (existing && existing.length > 0) {
      return { tenantId: existing[0].id, created: false, fields }
    }

    // Client-generated id: the landlord SELECT policy only exposes a tenant once a
    // tenancy exists, so INSERT ... RETURNING would be rejected by RLS.
    const tenantId = crypto.randomUUID()
    const { error: createErr } = await supabase.from('tenants').insert({ id: tenantId, ...fields })
    if (createErr) throw createErr

    return { tenantId, created: true, fields }
  },

  /**
   * Onboard a tenant and create their tenancy agreement.
   * Throws on any database error; nothing is invented locally.
   */
  async onboardTenant({
    name,
    email,
    phone,
    idNumber,
    emergencyName,
    emergencyPhone,
    bedSpaceId,
    rentAmount,
    startDate = new Date().toISOString().substring(0, 10),
    endDate = null,
    billingCycle = 'monthly',
    depositAmount = 0
  }) {
    if (!bedSpaceId) throw new Error('A bed space is required.')
    if (!(Number(rentAmount) > 0)) throw new Error('A valid rent amount is required.')

    // 1. Tenant (validated, normalized, reused only on exact email match)
    const { tenantId, fields } = await this.findOrCreateTenant({
      name, email, phone, idNumber, emergencyName, emergencyPhone
    })

    // 2. Create Tenancy (include deposit columns when depositAmount > 0, falling back gracefully if migration not yet applied)
    const cleanDeposit = Number(depositAmount) > 0 ? Number(Number(depositAmount).toFixed(2)) : 0
    const baseTenancyPayload = {
      bed_space_id: bedSpaceId,
      tenant_id: tenantId,
      start_date: startDate,
      ...(endDate ? { end_date: endDate } : {}),
      rent_amount: Number(rentAmount),
      billing_cycle: billingCycle,
      status: 'active'
    }
    const fullTenancyPayload = cleanDeposit > 0
      ? { ...baseTenancyPayload, deposit_amount: cleanDeposit, deposit_status: 'held' }
      : baseTenancyPayload

    let { data: tenancy, error: tenancyErr } = await supabase
      .from('tenancies')
      .insert(fullTenancyPayload)
      .select()
      .single()

    if (tenancyErr && cleanDeposit > 0 && isMissingColumnError(tenancyErr)) {
      const retry = await supabase
        .from('tenancies')
        .insert(baseTenancyPayload)
        .select()
        .single()
      tenancy = retry.data
      tenancyErr = retry.error
    }

    if (tenancyErr) throw tenancyErr

    // 3. Mark Bed Space occupied
    const { error: bedErr } = await supabase.from('bed_spaces').update({ status: 'occupied' }).eq('id', bedSpaceId)
    if (bedErr) throw bedErr

    return {
      tenantId,
      tenancyId: tenancy.id,
      tenancy,
      tenant: fields
    }
  },

  /**
   * Reserve bed space
   */
  async reserveBed(bedSpaceId) {
    const { error } = await supabase
      .from('bed_spaces')
      .update({ status: 'reserved' })
      .eq('id', bedSpaceId)
    if (error) throw error
    return true
  },

  /**
   * Release bed space back to vacant
   */
  async releaseBed(bedSpaceId) {
    const { error } = await supabase
      .from('bed_spaces')
      .update({
        status: 'vacant',
        reserved_by_name: null,
        reserved_by_phone: null,
        reservation_notes: null,
        reserved_at: null,
        reserved_until: null
      })
      .eq('id', bedSpaceId)
    if (error && isMissingColumnError(error)) {
      const retry = await supabase
        .from('bed_spaces')
        .update({ status: 'vacant' })
        .eq('id', bedSpaceId)
      if (retry.error) throw retry.error
      return true
    }
    if (error) throw error
    return true
  },

  /**
   * Renew an existing tenancy with a new end date and optional updated monthly rent.
   */
  async renewTenancy(tenancyId, { newEndDate, newRentAmount = null } = {}) {
    if (!tenancyId) throw new Error('A tenancy ID is required to renew a lease.')
    if (!newEndDate || !/^\d{4}-\d{2}-\d{2}$/.test(String(newEndDate))) {
      throw new Error('Select a valid renewal end date (YYYY-MM-DD).')
    }
    const baseUpdate = {
      end_date: newEndDate,
      status: 'active'
    }
    if (newRentAmount !== null && newRentAmount !== undefined && newRentAmount !== '') {
      const parsed = Number(newRentAmount)
      if (!Number.isFinite(parsed) || parsed <= 0) {
        throw new Error('Monthly rent must be greater than ZMW 0.')
      }
      baseUpdate.rent_amount = Number(parsed.toFixed(2))
    }

    const fullUpdate = { ...baseUpdate, renewed_at: new Date().toISOString() }
    let { data, error } = await supabase
      .from('tenancies')
      .update(fullUpdate)
      .eq('id', tenancyId)
      .select()
      .single()

    if (error && isMissingColumnError(error)) {
      const retry = await supabase
        .from('tenancies')
        .update(baseUpdate)
        .eq('id', tenancyId)
        .select()
        .single()
      data = retry.data
      error = retry.error
    }
    if (error) throw error
    return data
  },

  /**
   * End an active tenancy in Supabase and immediately release its bed-space back to vacant.
   */
  async endTenancy(tenancyId, bedSpaceId, { endDate = new Date().toISOString().slice(0, 10) } = {}) {
    if (!tenancyId) throw new Error('A tenancy ID is required to end a lease.')
    const baseUpdate = {
      status: 'ended',
      end_date: endDate
    }
    const fullUpdate = { ...baseUpdate, ended_at: new Date().toISOString() }

    let { data, error } = await supabase
      .from('tenancies')
      .update(fullUpdate)
      .eq('id', tenancyId)
      .select()
      .single()

    if (error && isMissingColumnError(error)) {
      const retry = await supabase
        .from('tenancies')
        .update(baseUpdate)
        .eq('id', tenancyId)
        .select()
        .single()
      data = retry.data
      error = retry.error
    }
    if (error) throw error

    if (bedSpaceId) {
      await this.releaseBed(bedSpaceId)
    }

    return data
  },

  /**
   * Record or update a held security deposit for a tenancy in Supabase.
   */
  async recordDeposit(tenancyId, { depositAmount }) {
    if (!tenancyId) throw new Error('A tenancy ID is required to record a deposit.')
    const { depositAmount: cleanAmount } = validateDepositRecord({ depositAmount })

    const { data, error } = await supabase
      .from('tenancies')
      .update({
        deposit_amount: cleanAmount,
        deposit_status: 'held',
        deposit_deduction: 0,
        deposit_deduction_notes: null,
        deposit_refunded_at: null,
        deposit_refund_method: null,
        deposit_refund_reference: null
      })
      .eq('id', tenancyId)
      .select()
      .single()

    if (error) {
      if (isMissingColumnError(error)) {
        throw new Error('Security deposit columns are not yet enabled in Supabase. Run migration 20261209_leases_and_deposits.sql first.')
      }
      throw error
    }
    return data
  },

  /**
   * Process a security deposit refund (with optional damage/key deduction) in Supabase.
   */
  async processDepositRefund(tenancyId, payload) {
    if (!tenancyId) throw new Error('A tenancy ID is required to process a deposit refund.')
    const validated = validateDepositRefund(payload)

    const { data, error } = await supabase
      .from('tenancies')
      .update({
        deposit_status: validated.nextStatus,
        deposit_deduction: validated.deductionAmount,
        deposit_deduction_notes: validated.deductionNotes,
        deposit_refunded_at: new Date().toISOString(),
        deposit_refund_method: validated.refundMethod,
        deposit_refund_reference: validated.refundReference
      })
      .eq('id', tenancyId)
      .select()
      .single()

    if (error) {
      if (isMissingColumnError(error)) {
        throw new Error('Security deposit columns are not yet enabled in Supabase. Run migration 20261209_leases_and_deposits.sql first.')
      }
      throw error
    }
    return { tenancy: data, ...validated }
  },

  /**
   * Update a tenant's profile details (name, email, phone, NRC/ID, emergency contact).
   */
  async updateTenant(tenantId, input) {
    if (!tenantId) throw new Error('A tenant ID is required to update a profile.')
    const fields = this.normalizeTenantInput(input)

    const { data, error } = await supabase
      .from('tenants')
      .update(fields)
      .eq('id', tenantId)
      .select()
      .single()

    if (error) {
      if (error.code === '42501') {
        throw new Error('Tenant profile update requires applying the latest Supabase baseline SQL (20261212_production_baseline.sql).')
      }
      throw error
    }
    return data
  },

  /**
   * Delete a tenant record that has no active tenancy or payment history (e.g. accidental entry).
   */
  async deleteTenant(tenantId) {
    if (!tenantId) throw new Error('A tenant ID is required to delete a profile.')
    const { error } = await supabase
      .from('tenants')
      .delete()
      .eq('id', tenantId)

    if (error) {
      if (error.code === '23503') {
        throw new Error('Cannot delete a tenant with existing lease or payment history. Vacate their unit instead so receipts remain auditable.')
      }
      if (error.code === '42501') {
        throw new Error('Only unassigned or ended tenant profiles can be deleted. Vacate their active unit first.')
      }
      throw error
    }
    return true
  }
}
