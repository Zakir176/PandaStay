import express from 'express'
import { supabase } from '../config/supabase.js'

const router = express.Router()

/**
 * Masks any full name to initials only ("Mwape Kunda" -> "M. K.") so public
 * receipt verification never exposes guest/tenant PII.
 */
export function maskNameToInitials(name) {
  return String(name || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((p) => p[0].toUpperCase() + '.')
    .join(' ')
}

/**
 * Builds the privacy-safe public verification payload for BOTH residential tenancy
 * receipts and hospitality lodge stay receipts.
 */
export function buildVerifiedReceiptPayload(data) {
  if (!data) return null

  const isStay = Boolean(data.stay && !data.tenancy)
  if (isStay) {
    const roomNum = data.stay.room?.room_number || ''
    const roomCat = data.stay.room?.room_category || ''
    const roomLabel = roomNum
      ? `Room ${roomNum}${roomCat ? ` (${roomCat})` : ''}`
      : roomCat || 'Lodge Room'

    return {
      verified: true,
      receipt_type: 'stay',
      receipt_number: data.receipt_number,
      amount: data.amount,
      currency: 'ZMW',
      paid_at: data.paid_at,
      method: data.method,
      property: data.stay.room?.property?.name,
      bed: roomLabel,
      room_number: roomNum || null,
      check_in_date: data.stay.check_in_date || null,
      check_out_date: data.stay.check_out_date || null,
      nights: data.stay.nights || null,
      payer: maskNameToInitials(data.stay.guest_name)
    }
  }

  return {
    verified: true,
    receipt_type: 'tenancy',
    receipt_number: data.receipt_number,
    amount: data.amount,
    currency: 'ZMW',
    paid_at: data.paid_at,
    method: data.method,
    property: data.tenancy?.bed_space?.room?.property?.name,
    bed: data.tenancy?.bed_space?.label,
    payer: maskNameToInitials(data.tenancy?.tenant?.name)
  }
}

/**
 * GET /api/receipts/verify/:token
 * Public, server-side verified receipt lookup (supports both tenancy and lodge stay receipts)
 */
router.get('/verify/:token', async (req, res) => {
  try {
    const { token } = req.params
    if (!/^[0-9a-f-]{36}$/i.test(token)) {
      return res.status(404).json({ verified: false })
    }

    const { data, error } = await supabase
      .from('payments')
      .select(`
        receipt_number, amount, paid_at, method, status,
        tenancy:tenancies (
          tenant:tenants ( name ),
          bed_space:bed_spaces (
            label,
            room:rooms (
              property:properties ( name )
            )
          )
        ),
        stay:stays (
          guest_name, check_in_date, check_out_date, nights,
          room:rooms (
            room_number,
            room_category,
            property:properties ( name )
          )
        )
      `)
      .eq('verification_token', token)
      .eq('status', 'success')
      .maybeSingle()

    if (error || !data) {
      return res.status(404).json({ verified: false })
    }

    return res.json(buildVerifiedReceiptPayload(data))
  } catch (err) {
    console.error('Error verifying receipt:', err)
    return res.status(500).json({ error: 'Internal server error' })
  }
})

export default router
