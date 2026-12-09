/**
 * Pure Lease Lifecycle & Security Deposit Escrow Engine
 * Zero Vue / Supabase imports so every calculation and validation is 100% unit-testable.
 */

const MONTH_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

/**
 * Format an ISO date string (YYYY-MM-DD or full ISO timestamp) safely without timezone drift.
 */
export function formatLeaseDate(value) {
  if (!value) return 'Ongoing'
  const str = String(value).slice(0, 10)
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(str)
  if (!match) return str
  const year = Number(match[1])
  const monthIdx = Number(match[2]) - 1
  const day = Number(match[3])
  if (monthIdx < 0 || monthIdx > 11 || day < 1 || day > 31) return str
  return `${MONTH_SHORT[monthIdx]} ${String(day).padStart(2, '0')}, ${year}`
}

/**
 * Add `months` to a YYYY-MM-DD date string, clamping day to the target month's last day
 * (e.g., 2026-01-31 + 1 month -> 2026-02-28).
 */
export function addMonthsIso(isoDate, months = 6) {
  const base = isoDate && /^\d{4}-\d{2}-\d{2}/.test(String(isoDate))
    ? String(isoDate).slice(0, 10)
    : new Date().toISOString().slice(0, 10)
  const [y, m, d] = base.split('-').map(Number)
  const totalMonths = (m - 1) + Number(months)
  const targetYear = y + Math.floor(totalMonths / 12)
  const targetMonthIdx = ((totalMonths % 12) + 12) % 12
  const lastDayOfTarget = new Date(Date.UTC(targetYear, targetMonthIdx + 1, 0)).getUTCDate()
  const clampedDay = Math.min(d, lastDayOfTarget)
  return `${targetYear}-${String(targetMonthIdx + 1).padStart(2, '0')}-${String(clampedDay).padStart(2, '0')}`
}

/**
 * Compute default next renewal end date given a tenancy's current end_date or start_date.
 */
export function computeRenewalEndDate({ currentEndDate, startDate, months = 6, todayIso = null } = {}) {
  const today = todayIso || new Date().toISOString().slice(0, 10)
  const anchor = currentEndDate && String(currentEndDate).slice(0, 10) >= today
    ? String(currentEndDate).slice(0, 10)
    : (today || startDate)
  return addMonthsIso(anchor, months)
}

/**
 * Dynamic academic semester label based on current calendar date (no hardcoded 2026 strings).
 */
export function getCurrentAcademicTermLabel(now = new Date()) {
  const year = now.getUTCFullYear()
  const month = now.getUTCMonth() + 1 // 1..12
  if (month <= 6) {
    return `Semester 1 (Jan – Jun ${year})`
  }
  return `Semester 2 (Jul – Dec ${year})`
}

/**
 * Summarize lease portfolio metrics from real tenancy records.
 */
export function computeLeaseSummary(tenancies = [], todayIso = null) {
  const today = todayIso || new Date().toISOString().slice(0, 10)
  const todayMs = Date.parse(`${today}T00:00:00Z`)
  const thirtyDaysMs = 30 * 24 * 60 * 60 * 1000

  let activeCount = 0
  let endedCount = 0
  let expiringSoonCount = 0
  let monthlyRentRoll = 0

  for (const tc of tenancies) {
    if (tc.status === 'active') {
      activeCount += 1
      monthlyRentRoll += Number(tc.rent_amount || 0)
      if (tc.end_date) {
        const endMs = Date.parse(`${String(tc.end_date).slice(0, 10)}T00:00:00Z`)
        if (!Number.isNaN(endMs) && endMs >= todayMs && endMs - todayMs <= thirtyDaysMs) {
          expiringSoonCount += 1
        }
      }
    } else if (tc.status === 'ended') {
      endedCount += 1
    }
  }

  return {
    totalCount: tenancies.length,
    activeCount,
    endedCount,
    expiringSoonCount,
    monthlyRentRoll: Number(monthlyRentRoll.toFixed(2))
  }
}

/**
 * Normalize a tenancy row's deposit fields cleanly (no invented defaults like 1250).
 */
export function normalizeDepositState(tenancy = {}) {
  const amount = Math.max(0, Number(tenancy.deposit_amount ?? 0))
  const deduction = Math.max(0, Number(tenancy.deposit_deduction ?? 0))
  let status = tenancy.deposit_status || (amount > 0 ? 'held' : 'none')
  if (!['none', 'held', 'partially_refunded', 'refunded'].includes(status)) {
    status = amount > 0 ? 'held' : 'none'
  }
  const netRefundable = Math.max(0, Number((amount - deduction).toFixed(2)))
  return {
    deposit_amount: Number(amount.toFixed(2)),
    deposit_status: status,
    deposit_deduction: Number(deduction.toFixed(2)),
    deposit_deduction_notes: tenancy.deposit_deduction_notes || '',
    deposit_refunded_at: tenancy.deposit_refunded_at || null,
    deposit_refund_method: tenancy.deposit_refund_method || null,
    deposit_refund_reference: tenancy.deposit_refund_reference || null,
    net_refundable: netRefundable
  }
}

/**
 * Summarize real security deposit escrow balances across tenancies.
 */
export function computeDepositSummary(tenancies = []) {
  let totalHeld = 0
  let totalRefunded = 0
  let totalDeductions = 0
  let heldCount = 0
  let refundedCount = 0
  let unrecordedCount = 0
  let withDeductionsCount = 0

  for (const tc of tenancies) {
    const dep = normalizeDepositState(tc)
    if (dep.deposit_status === 'held' && dep.deposit_amount > 0) {
      totalHeld += dep.deposit_amount
      heldCount += 1
    } else if (dep.deposit_status === 'refunded' || dep.deposit_status === 'partially_refunded') {
      totalRefunded += dep.net_refundable
      totalDeductions += dep.deposit_deduction
      refundedCount += 1
      if (dep.deposit_deduction > 0) {
        withDeductionsCount += 1
      }
    } else {
      unrecordedCount += 1
    }
  }

  return {
    totalHeld: Number(totalHeld.toFixed(2)),
    totalRefunded: Number(totalRefunded.toFixed(2)),
    totalDeductions: Number(totalDeductions.toFixed(2)),
    heldCount,
    refundedCount,
    unrecordedCount,
    withDeductionsCount
  }
}

/**
 * Validate recording a security deposit amount.
 */
export function validateDepositRecord({ depositAmount }) {
  const amt = Number(depositAmount)
  if (!Number.isFinite(amt) || amt <= 0) {
    throw new Error('Enter a valid security deposit amount greater than ZMW 0.')
  }
  return {
    depositAmount: Number(amt.toFixed(2))
  }
}

/**
 * Validate move-out deposit refund & optional damage/key deductions.
 */
export function validateDepositRefund({
  depositAmount,
  deductionAmount = 0,
  deductionNotes = '',
  refundMethod = 'momo_mtn',
  refundReference = ''
}) {
  const held = Number(depositAmount)
  const deduction = Number(deductionAmount || 0)

  if (!Number.isFinite(held) || held <= 0) {
    throw new Error('Cannot refund a tenancy with no held security deposit.')
  }
  if (!Number.isFinite(deduction) || deduction < 0) {
    throw new Error('Deduction amount cannot be negative.')
  }
  if (deduction > held) {
    throw new Error(`Deduction (ZMW ${deduction.toLocaleString()}) cannot exceed held deposit (ZMW ${held.toLocaleString()}).`)
  }
  const cleanNotes = String(deductionNotes || '').trim()
  if (deduction > 0 && !cleanNotes) {
    throw new Error('Provide a brief inspection note explaining the damage or key deduction.')
  }

  const netRefund = Number((held - deduction).toFixed(2))
  const nextStatus = deduction > 0 && netRefund > 0 ? 'partially_refunded' : 'refunded'

  return {
    depositAmount: Number(held.toFixed(2)),
    deductionAmount: Number(deduction.toFixed(2)),
    deductionNotes: cleanNotes || null,
    netRefund,
    nextStatus,
    refundMethod: String(refundMethod || 'momo_mtn').trim(),
    refundReference: String(refundReference || '').trim() || null
  }
}

/**
 * Normalize Zambian phone number to digits (260...) and build a pre-filled WhatsApp renewal link.
 */
export function buildLeaseRenewalWhatsAppLink({
  phone,
  tenantName,
  propertyName,
  bedLabel,
  currentEndDate,
  monthlyRent
}) {
  const digits = String(phone || '').replace(/\D/g, '')
  if (!digits) return ''
  let normalized = digits
  if (normalized.startsWith('0') && normalized.length === 10) {
    normalized = `260${normalized.slice(1)}`
  }
  const firstName = String(tenantName || 'Resident').trim().split(' ')[0]
  const prop = propertyName || 'our boarding house'
  const bed = bedLabel || 'your bed-space'
  const endText = currentEndDate ? ` ending ${formatLeaseDate(currentEndDate)}` : ''
  const rentText = Number(monthlyRent) > 0 ? ` at ZMW ${Number(monthlyRent).toLocaleString()}/month` : ''

  const message = `Hi ${firstName}, this is management at ${prop}. Your tenancy for ${bed}${endText} is up for renewal${rentText}. Please reply to confirm if you would like to keep your bed-space for the upcoming term.`
  return `https://wa.me/${normalized}?text=${encodeURIComponent(message)}`
}
