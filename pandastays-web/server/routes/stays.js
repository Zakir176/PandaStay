import express from 'express'
import crypto from 'crypto'
import { supabase } from '../config/supabase.js'
import { requirePropertyAccess } from '../middleware/auth.js'
import { triggerMoMoCollection } from '../services/lenco.js'
import { ALLOWED_PAYMENT_METHODS, buildManualReference } from './payments.js'

const router = express.Router()

const ALLOWED_HOUSEKEEPING = ['clean', 'occupied', 'dirty', 'maintenance']
const ALLOWED_STAY_SOURCES = ['walk_in', 'phone', 'online']
const ALLOWED_STAFF_ROLES = ['receptionist', 'manager', 'housekeeping']
const ALLOWED_STAFF_STATUS = ['active', 'suspended']
const MOMO_OPERATOR_MAP = {
  mtn: 'momo_mtn',
  airtel: 'momo_airtel',
  zamtel: 'momo_zamtel'
}

function parseIsoDate(raw) {
  const s = String(raw || '').trim().slice(0, 10)
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return null
  const ms = Date.parse(`${s}T00:00:00Z`)
  return Number.isNaN(ms) ? null : { str: s, ms }
}

/**
 * POST /api/stays/check-in
 * Registers a walk-in check-in or advance reservation, enforces overlap prevention,
 * optionally records immediate payment (Cash / Card / Bank / manual MoMo),
 * marks room occupied, and returns stay + payment + QR receipt metadata.
 */
router.post('/check-in', requirePropertyAccess, async (req, res) => {
  if (req.staffRole === 'housekeeping') {
    return res.status(403).json({
      success: false,
      error: 'Housekeeping accounts cannot check in guests or record payments'
    })
  }
  try {
    const {
      room_id,
      guest_name,
      guest_phone = '',
      guest_id_number = '',
      check_in_date,
      check_out_date,
      nightly_rate,
      source = 'walk_in',
      stay_status = 'checked_in',
      notes = '',
      payment_amount = 0,
      payment_method = 'cash',
      gateway_reference = ''
    } = req.body || {}

    const cleanGuestName = String(guest_name || '').trim()
    if (!room_id || !cleanGuestName || !check_in_date || !check_out_date) {
      return res.status(400).json({
        success: false,
        error: 'room_id, guest_name, check_in_date, and check_out_date are required'
      })
    }

    const inDate = parseIsoDate(check_in_date)
    const outDate = parseIsoDate(check_out_date)
    if (!inDate || !outDate || outDate.ms <= inDate.ms) {
      return res.status(400).json({
        success: false,
        error: 'check_out_date must be at least 1 night after check_in_date'
      })
    }

    const nights = Math.round((outDate.ms - inDate.ms) / 86400000)
    const normalizedSource = ALLOWED_STAY_SOURCES.includes(source) ? source : 'walk_in'
    const normalizedStatus = stay_status === 'reserved' ? 'reserved' : 'checked_in'

    // Verify room belongs to this property
    const { data: room, error: roomErr } = await supabase
      .from('rooms')
      .select('id, property_id, room_number, room_category, nightly_rate, housekeeping_status')
      .eq('id', room_id)
      .eq('property_id', req.propertyId)
      .maybeSingle()

    if (roomErr || !room) {
      return res.status(404).json({ success: false, error: 'Room not found in this property' })
    }

    // Application-layer overlap check (DB trigger also enforces atomically)
    const { data: conflicts, error: conflictErr } = await supabase
      .from('stays')
      .select('id, guest_name, check_in_date, check_out_date, status')
      .eq('room_id', room.id)
      .in('status', ['reserved', 'checked_in'])
      .lt('check_in_date', outDate.str)
      .gt('check_out_date', inDate.str)
      .limit(1)

    if (conflictErr) {
      console.error('Overlap check error:', conflictErr)
      return res.status(500).json({ success: false, error: 'Could not verify room availability' })
    }

    if (conflicts && conflicts.length > 0) {
      return res.status(409).json({
        success: false,
        code: 'DATE_OVERLAP',
        error: `Room ${room.room_number} is already booked (${conflicts[0].check_in_date} to ${conflicts[0].check_out_date}).`
      })
    }

    const defaultRate = Number(room.nightly_rate || 0)
    let effectiveRate =
      nightly_rate !== undefined && nightly_rate !== null && nightly_rate !== ''
        ? Number(nightly_rate)
        : defaultRate

    if (!Number.isFinite(effectiveRate) || effectiveRate < 0) {
      return res.status(400).json({ success: false, error: 'Invalid nightly_rate' })
    }

    // Anti-leakage: receptionists cannot discount below the room's configured rack rate
    if (req.staffRole === 'receptionist' && defaultRate > 0 && effectiveRate < defaultRate) {
      return res.status(403).json({
        success: false,
        error: `Receptionists cannot discount below the room rack rate (K${defaultRate.toLocaleString()}). Ask the owner or manager to approve discounts.`
      })
    }

    const totalAmount = Number((nights * effectiveRate).toFixed(2))
    const paidAmount = Number(payment_amount || 0)

    if (paidAmount > 0 && !ALLOWED_PAYMENT_METHODS.includes(payment_method)) {
      return res.status(400).json({ success: false, error: 'Invalid payment_method' })
    }

    const { data: stay, error: stayErr } = await supabase
      .from('stays')
      .insert({
        property_id: req.propertyId,
        room_id: room.id,
        guest_name: cleanGuestName,
        guest_phone: String(guest_phone || '').trim() || null,
        guest_id_number: String(guest_id_number || '').trim() || null,
        check_in_date: inDate.str,
        check_out_date: outDate.str,
        nights,
        nightly_rate: effectiveRate,
        total_amount: totalAmount,
        source: normalizedSource,
        status: normalizedStatus,
        checked_in_by: req.userId,
        notes: String(notes || '').trim() || null
      })
      .select()
      .single()

    if (stayErr || !stay) {
      if (stayErr?.code === '23P01') {
        return res.status(409).json({ success: false, code: 'DATE_OVERLAP', error: stayErr.message })
      }
      console.error('Insert stay error:', stayErr)
      return res.status(500).json({ success: false, error: 'Failed to create stay' })
    }

    if (normalizedStatus === 'checked_in') {
      await supabase
        .from('rooms')
        .update({ housekeeping_status: 'occupied' })
        .eq('id', room.id)
    }

    let payment = null
    if (paidAmount > 0) {
      const refNum = buildManualReference(gateway_reference)
      const { data: insertedPay, error: payErr } = await supabase
        .from('payments')
        .insert({
          stay_id: stay.id,
          amount: paidAmount,
          paid_at: new Date().toISOString(),
          method: payment_method,
          gateway_reference: refNum,
          status: 'success',
          recorded_by: req.userId
        })
        .select()
        .single()

      if (payErr) {
        console.error('Stay immediate payment insert error:', payErr)
      } else {
        payment = insertedPay
      }
    }

    return res.status(201).json({
      success: true,
      stay,
      payment,
      receipt_number: payment?.receipt_number || null,
      verification_token: payment?.verification_token || null
    })
  } catch (err) {
    console.error('POST /api/stays/check-in error:', err)
    return res.status(500).json({ success: false, error: 'Internal server error' })
  }
})

/**
 * POST /api/stays/:id/payment
 * Records a balance settlement (Cash, Card, Bank Transfer, or manual MoMo) against a stay,
 * OR initiates a live Lenco MoMo STK push when use_momo_stk=true and PAYMENTS_ENABLED!=='false'.
 */
router.post('/:id/payment', requirePropertyAccess, async (req, res) => {
  if (req.staffRole === 'housekeeping') {
    return res.status(403).json({
      success: false,
      error: 'Housekeeping accounts cannot record or access payments'
    })
  }
  try {
    const stayId = req.params.id
    const {
      amount,
      method = 'cash',
      gateway_reference = '',
      use_momo_stk = false,
      phone_number = '',
      operator = ''
    } = req.body || {}

    const value = Number(amount)
    if (!Number.isFinite(value) || value <= 0) {
      return res.status(400).json({ success: false, error: 'Amount must be greater than 0' })
    }

    const { data: stay, error: stayErr } = await supabase
      .from('stays')
      .select('id, property_id, total_amount, status')
      .eq('id', stayId)
      .eq('property_id', req.propertyId)
      .maybeSingle()

    if (stayErr || !stay) {
      return res.status(404).json({ success: false, error: 'Stay not found' })
    }

    // Live Lenco MoMo STK Push path (when requested)
    if (use_momo_stk) {
      if (process.env.PAYMENTS_ENABLED === 'false') {
        return res.status(503).json({
          success: false,
          code: 'PAYMENTS_DISABLED',
          error: 'Mobile Money STK push is pending gateway activation. Record as Cash, Bank Transfer, or Manual MoMo instead.'
        })
      }

      const cleanPhone = String(phone_number || '').replace(/\s/g, '')
      if (!/^(?:\+?260|0)?(?:95|96|97|75|76|77)\d{7}$/.test(cleanPhone)) {
        return res.status(400).json({ success: false, error: 'Invalid Zambian mobile number' })
      }

      const opKey = String(operator || '').toLowerCase()
      const momoMethod = MOMO_OPERATOR_MAP[opKey]
      if (!momoMethod) {
        return res.status(400).json({ success: false, error: 'Unsupported mobile operator' })
      }

      const reference = `PS-${crypto.randomBytes(8).toString('hex')}`
      const { data: pendingPayment, error: dbErr } = await supabase
        .from('payments')
        .insert({
          stay_id: stay.id,
          amount: value,
          method: momoMethod,
          status: 'pending',
          gateway_reference: reference,
          recorded_by: req.userId,
          paid_at: new Date().toISOString()
        })
        .select()
        .single()

      if (dbErr || !pendingPayment) {
        return res.status(500).json({ success: false, error: 'Could not initiate MoMo payment' })
      }

      try {
        const lenco = await triggerMoMoCollection({
          amount: value,
          phone: cleanPhone,
          operator: opKey,
          reference
        })
        return res.json({
          success: true,
          payment: pendingPayment,
          reference,
          receipt_number: pendingPayment.receipt_number,
          verification_token: pendingPayment.verification_token,
          lenco
        })
      } catch (e) {
        console.error('Stay MoMo initiation error:', e)
        await supabase.from('payments').update({ status: 'failed' }).eq('id', pendingPayment.id)
        return res.status(502).json({ success: false, error: 'Payment provider error' })
      }
    }

    // Manual Cash / Card / Bank Transfer / Manual MoMo recording (always active, even with PAYMENTS_ENABLED=false)
    if (!ALLOWED_PAYMENT_METHODS.includes(method)) {
      return res.status(400).json({ success: false, error: 'Invalid payment method' })
    }

    const refNum = buildManualReference(gateway_reference)
    const { data: payment, error: insertErr } = await supabase
      .from('payments')
      .insert({
        stay_id: stay.id,
        amount: value,
        paid_at: new Date().toISOString(),
        method,
        gateway_reference: refNum,
        status: 'success',
        recorded_by: req.userId
      })
      .select()
      .single()

    if (insertErr || !payment) {
      console.error('Stay manual payment insert error:', insertErr)
      return res.status(500).json({ success: false, error: 'Failed to record stay payment' })
    }

    return res.status(200).json({
      success: true,
      payment,
      receipt_number: payment.receipt_number,
      verification_token: payment.verification_token
    })
  } catch (err) {
    console.error('POST /api/stays/:id/payment error:', err)
    return res.status(500).json({ success: false, error: 'Internal server error' })
  }
})

/**
 * POST /api/stays/:id/check-out
 * Marks stay checked_out, records checked_out_at timestamp, and sets room housekeeping_status = 'dirty'.
 */
router.post('/:id/check-out', requirePropertyAccess, async (req, res) => {
  if (req.staffRole === 'housekeeping') {
    return res.status(403).json({
      success: false,
      error: 'Housekeeping accounts cannot check out stays'
    })
  }
  try {
    const stayId = req.params.id
    const { data: stay, error: fetchErr } = await supabase
      .from('stays')
      .select('id, room_id, property_id, status')
      .eq('id', stayId)
      .eq('property_id', req.propertyId)
      .maybeSingle()

    if (fetchErr || !stay) {
      return res.status(404).json({ success: false, error: 'Stay not found' })
    }

    const { data: updatedStay, error: updateErr } = await supabase
      .from('stays')
      .update({
        status: 'checked_out',
        checked_out_at: new Date().toISOString()
      })
      .eq('id', stay.id)
      .select()
      .single()

    if (updateErr) {
      console.error('Check-out update error:', updateErr)
      return res.status(500).json({ success: false, error: 'Failed to check out stay' })
    }

    await supabase
      .from('rooms')
      .update({ housekeeping_status: 'dirty' })
      .eq('id', stay.room_id)

    return res.json({ success: true, stay: updatedStay })
  } catch (err) {
    console.error('POST /api/stays/:id/check-out error:', err)
    return res.status(500).json({ success: false, error: 'Internal server error' })
  }
})

/**
 * PATCH /api/stays/rooms/:roomId/housekeeping
 * Updates room housekeeping_status ('clean' | 'occupied' | 'dirty' | 'maintenance').
 */
router.patch('/rooms/:roomId/housekeeping', requirePropertyAccess, async (req, res) => {
  try {
    const { housekeeping_status } = req.body || {}
    if (!ALLOWED_HOUSEKEEPING.includes(housekeeping_status)) {
      return res.status(400).json({
        success: false,
        error: `housekeeping_status must be one of: ${ALLOWED_HOUSEKEEPING.join(', ')}`
      })
    }

    const { data: room, error } = await supabase
      .from('rooms')
      .update({ housekeeping_status })
      .eq('id', req.params.roomId)
      .eq('property_id', req.propertyId)
      .select()
      .single()

    if (error || !room) {
      return res.status(404).json({ success: false, error: 'Room not found' })
    }

    return res.json({ success: true, room })
  } catch (err) {
    console.error('PATCH /api/stays/rooms/:roomId/housekeeping error:', err)
    return res.status(500).json({ success: false, error: 'Internal server error' })
  }
})

/**
 * GET /api/stays/cash-up?property_id=...&date=YYYY-MM-DD
 * Returns daily shift cash-up totals broken down by payment method and staff member,
 * plus live Occupancy %, ADR, and RevPAR.
 */
router.get('/cash-up', requirePropertyAccess, async (req, res) => {
  if (req.staffRole === 'housekeeping') {
    return res.status(403).json({
      success: false,
      error: 'Housekeeping accounts do not have access to financial cash-up data'
    })
  }
  try {
    const dateParam = parseIsoDate(req.query?.date)?.str || new Date().toISOString().slice(0, 10)
    const dayStart = `${dateParam}T00:00:00.000Z`
    const dayEnd = `${dateParam}T23:59:59.999Z`

    const [
      { data: rooms = [] },
      { data: stays = [] },
      { data: staffRows = [] },
      { data: ownerRow }
    ] = await Promise.all([
      supabase.from('rooms').select('id, room_number, room_category, nightly_rate, housekeeping_status').eq('property_id', req.propertyId),
      supabase.from('stays').select('*').eq('property_id', req.propertyId),
      supabase.from('property_staff').select('id, auth_user_id, name, email, role, status').eq('property_id', req.propertyId),
      supabase.from('landlords').select('id, name, email').eq('id', req.landlordId).maybeSingle()
    ])

    const stayIds = (stays || []).map((s) => s.id)
    let payments = []
    if (stayIds.length > 0) {
      const { data: payRows = [] } = await supabase
        .from('payments')
        .select('id, stay_id, amount, method, status, paid_at, receipt_number, verification_token, recorded_by')
        .in('stay_id', stayIds)
        .eq('status', 'success')
        .gte('paid_at', dayStart)
        .lte('paid_at', dayEnd)
      payments = payRows || []
    }

    const staffNameByAuthId = new Map()
    if (ownerRow?.id) {
      staffNameByAuthId.set(ownerRow.id, { name: ownerRow.name || 'Owner', role: 'owner' })
    }
    for (const s of staffRows || []) {
      if (s.auth_user_id) {
        staffNameByAuthId.set(s.auth_user_id, { name: s.name, role: s.role })
      }
    }

    const byMethod = {
      cash: 0,
      momo_mtn: 0,
      momo_airtel: 0,
      momo_zamtel: 0,
      bank_transfer: 0,
      card: 0
    }
    const staffBuckets = new Map()
    let totalCollected = 0

    for (const p of payments) {
      const amt = Number(p.amount || 0)
      totalCollected += amt
      if (Object.prototype.hasOwnProperty.call(byMethod, p.method)) {
        byMethod[p.method] += amt
      }
      const key = p.recorded_by || 'unassigned'
      const meta = staffNameByAuthId.get(key) || { name: 'Front Desk Staff', role: 'staff' }
      if (!staffBuckets.has(key)) {
        staffBuckets.set(key, {
          user_id: key,
          name: meta.name,
          role: meta.role,
          total: 0,
          cash: 0,
          momo: 0,
          bank_card: 0,
          count: 0
        })
      }
      const bucket = staffBuckets.get(key)
      bucket.total += amt
      bucket.count += 1
      if (p.method === 'cash') bucket.cash += amt
      else if (String(p.method || '').startsWith('momo')) bucket.momo += amt
      else bucket.bank_card += amt
    }

    const totalRooms = (rooms || []).length
    const activeOnDate = (stays || []).filter(
      (s) =>
        (s.status === 'checked_in' || s.status === 'reserved') &&
        s.check_in_date <= dateParam &&
        s.check_out_date > dateParam
    )
    const occupiedRooms = new Set(activeOnDate.map((s) => s.room_id)).size
    const occupancyRate = totalRooms > 0 ? Math.round((occupiedRooms / totalRooms) * 100) : 0
    const roomNightRevenue = activeOnDate.reduce((sum, s) => sum + Number(s.nightly_rate || 0), 0)
    const adr = occupiedRooms > 0 ? Number((roomNightRevenue / occupiedRooms).toFixed(2)) : 0
    const revpar = totalRooms > 0 ? Number((roomNightRevenue / totalRooms).toFixed(2)) : 0

    const checkInsToday = (stays || []).filter(
      (s) => s.check_in_date === dateParam && s.status !== 'cancelled' && s.status !== 'no_show'
    ).length
    const checkOutsToday = (stays || []).filter(
      (s) => s.check_out_date === dateParam && s.status !== 'cancelled' && s.status !== 'no_show'
    ).length

    return res.json({
      success: true,
      date: dateParam,
      property_id: req.propertyId,
      total_collected: Number(totalCollected.toFixed(2)),
      by_method: byMethod,
      by_staff: Array.from(staffBuckets.values()).sort((a, b) => b.total - a.total),
      occupancy_rate: occupancyRate,
      occupied_rooms: occupiedRooms,
      total_rooms: totalRooms,
      adr,
      revpar,
      check_ins_today: checkInsToday,
      check_outs_today: checkOutsToday,
      payments_count: payments.length
    })
  } catch (err) {
    console.error('GET /api/stays/cash-up error:', err)
    return res.status(500).json({ success: false, error: 'Internal server error' })
  }
})

/**
 * Owner-only Staff Management endpoints (Receptionists & Managers)
 */
router.get('/staff', requirePropertyAccess, async (req, res) => {
  if (req.staffRole !== 'owner') {
    return res.status(403).json({ success: false, error: 'Only the property owner can manage staff accounts' })
  }
  const { data, error } = await supabase
    .from('property_staff')
    .select('*')
    .eq('property_id', req.propertyId)
    .order('created_at', { ascending: false })

  if (error) return res.status(500).json({ success: false, error: 'Failed to load staff' })
  return res.json({ success: true, staff: data || [] })
})

router.post('/staff', requirePropertyAccess, async (req, res) => {
  if (req.staffRole !== 'owner') {
    return res.status(403).json({ success: false, error: 'Only the property owner can add staff accounts' })
  }
  const { name, email, phone = '', role = 'receptionist' } = req.body || {}
  const cleanName = String(name || '').trim()
  const cleanEmail = String(email || '').trim().toLowerCase()
  if (!cleanName || !cleanEmail) {
    return res.status(400).json({ success: false, error: 'Staff name and email are required' })
  }
  const cleanRole = ALLOWED_STAFF_ROLES.includes(role) ? role : 'receptionist'

  const { data, error } = await supabase
    .from('property_staff')
    .insert({
      property_id: req.propertyId,
      landlord_id: req.landlordId,
      name: cleanName,
      email: cleanEmail,
      phone: String(phone || '').trim() || null,
      role: cleanRole,
      status: 'active'
    })
    .select()
    .single()

  if (error) {
    const msg =
      error.code === '23505'
        ? 'A staff member with this email already exists on this property.'
        : 'Failed to add staff member'
    return res.status(error.code === '23505' ? 409 : 500).json({ success: false, error: msg })
  }

  return res.status(201).json({ success: true, staff: data })
})

router.patch('/staff/:staffId', requirePropertyAccess, async (req, res) => {
  if (req.staffRole !== 'owner') {
    return res.status(403).json({ success: false, error: 'Only the property owner can update staff accounts' })
  }
  const patch = {}
  if (req.body?.status !== undefined) {
    if (!ALLOWED_STAFF_STATUS.includes(req.body.status)) {
      return res.status(400).json({ success: false, error: 'Invalid staff status' })
    }
    patch.status = req.body.status
  }
  if (req.body?.role !== undefined) {
    if (!ALLOWED_STAFF_ROLES.includes(req.body.role)) {
      return res.status(400).json({ success: false, error: 'Invalid staff role' })
    }
    patch.role = req.body.role
  }
  if (req.body?.name !== undefined) {
    const cleanName = String(req.body.name || '').trim()
    if (!cleanName) {
      return res.status(400).json({ success: false, error: 'Staff name cannot be empty' })
    }
    patch.name = cleanName
  }
  if (req.body?.phone !== undefined) {
    patch.phone = String(req.body.phone || '').trim() || null
  }
  if (Object.keys(patch).length === 0) {
    return res.status(400).json({ success: false, error: 'No valid fields provided for update' })
  }

  const { data, error } = await supabase
    .from('property_staff')
    .update(patch)
    .eq('id', req.params.staffId)
    .eq('property_id', req.propertyId)
    .select()
    .single()

  if (error || !data) {
    return res.status(404).json({ success: false, error: 'Staff member not found' })
  }
  return res.json({ success: true, staff: data })
})

router.delete('/staff/:staffId', requirePropertyAccess, async (req, res) => {
  if (req.staffRole !== 'owner') {
    return res.status(403).json({ success: false, error: 'Only the property owner can remove staff accounts' })
  }
  const { error } = await supabase
    .from('property_staff')
    .delete()
    .eq('id', req.params.staffId)
    .eq('property_id', req.propertyId)

  if (error) {
    return res.status(500).json({ success: false, error: 'Failed to remove staff member' })
  }
  return res.json({ success: true })
})

export default router
