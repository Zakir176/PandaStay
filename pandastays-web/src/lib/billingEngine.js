/**
 * PandaStays Monthly Billing, FIFO Payment Allocation, Fee Breakdown & WhatsApp Reminder Helpers
 *
 * Pure, deterministic functions mirrored by supabase/migrations/20261202_billing_monthly.sql.
 * - Only verified payments (`status === 'success'`) reduce rent balances.
 * - `needs_review` surfaces as `under_review` (never falsely paid or unpaid).
 * - Strict due-date boundary: on `due_date` itself a charge is NOT overdue yet;
 *   `todayIso > due_date` is overdue with exact day count.
 */

/**
 * Format a Date or ISO string to YYYY-MM-DD (UTC date-only safe for date arithmetic).
 */
export function toIsoDate(input = new Date()) {
  if (typeof input === 'string' && /^\d{4}-\d{2}-\d{2}/.test(input)) {
    return input.slice(0, 10)
  }
  const d = input instanceof Date ? input : new Date(input)
  const year = d.getUTCFullYear()
  const month = String(d.getUTCMonth() + 1).padStart(2, '0')
  const day = String(d.getUTCDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

/**
 * Difference in whole calendar days between two YYYY-MM-DD strings (a - b).
 */
export function diffCalendarDays(dateA, dateB) {
  const [ya, ma, da] = toIsoDate(dateA).split('-').map(Number)
  const [yb, mb, db] = toIsoDate(dateB).split('-').map(Number)
  const utcA = Date.UTC(ya, ma - 1, da)
  const utcB = Date.UTC(yb, mb - 1, db)
  return Math.round((utcA - utcB) / 86400000)
}

/**
 * Generate synthesized monthly charge periods from a tenancy's start_date through target month
 * when the database does not yet have explicit rent_charges rows.
 */
export function synthesizeMonthlyChargesForTenancy(tenancy, asOfDate = new Date(), dueDay = 5) {
  if (!tenancy || tenancy.status !== 'active' || !(Number(tenancy.rent_amount) > 0)) {
    return []
  }

  const todayIso = toIsoDate(asOfDate)
  const [endY, endM] = todayIso.split('-').map(Number)
  const startIso = toIsoDate(tenancy.start_date || todayIso)
  const [startY, startM] = startIso.split('-').map(Number)
  const clampedDueDay = Math.max(1, Math.min(28, Number(dueDay) || 5))

  const charges = []
  let y = startY
  let m = startM

  // Cap synthesis to a sane window (max 24 months)
  let guard = 0
  while ((y < endY || (y === endY && m <= endM)) && guard < 24) {
    const mm = String(m).padStart(2, '0')
    const dd = String(clampedDueDay).padStart(2, '0')
    const billingMonth = `${y}-${mm}-01`
    const dueDate = `${y}-${mm}-${dd}`

    // Stop if tenancy explicitly ended before this billing month
    if (tenancy.end_date && toIsoDate(tenancy.end_date) < billingMonth) {
      break
    }

    const monthName = new Date(Date.UTC(y, m - 1, 1)).toLocaleString('en-US', {
      month: 'long',
      year: 'numeric',
      timeZone: 'UTC'
    })

    charges.push({
      id: `synth-${tenancy.id}-${billingMonth}`,
      tenancy_id: tenancy.id,
      billing_month: billingMonth,
      due_date: dueDate,
      amount_due: Number(tenancy.rent_amount),
      description: `Monthly Rent — ${monthName}`,
      voided_at: null,
      synthetic: true
    })

    m += 1
    if (m > 12) {
      m = 1
      y += 1
    }
    guard += 1
  }

  return charges
}

/**
 * Allocate verified payments (`status === 'success'`) FIFO across rent charges for a single tenancy.
 * Mirrors SQL view `public.rent_charge_balances` + `public.tenancy_billing_summary`.
 */
export function computeTenancyBilling({ charges = [], payments = [], asOfDate = new Date() }) {
  const todayIso = toIsoDate(asOfDate)

  const totalVerifiedPaid = payments
    .filter(p => p.status === 'success')
    .reduce((sum, p) => sum + Number(p.amount || 0), 0)

  const hasNeedsReview = payments.some(p => p.status === 'needs_review')

  const sortedCharges = [...charges].sort((a, b) => {
    const dueCmp = toIsoDate(a.due_date).localeCompare(toIsoDate(b.due_date))
    if (dueCmp !== 0) return dueCmp
    const monthCmp = toIsoDate(a.billing_month).localeCompare(toIsoDate(b.billing_month))
    if (monthCmp !== 0) return monthCmp
    return String(a.id || '').localeCompare(String(b.id || ''))
  })

  let remainingPaid = Number(totalVerifiedPaid.toFixed(2))
  let totalCharged = 0
  let totalBalanceDue = 0
  let overdueAmount = 0
  let overdueChargesCount = 0
  let maxDaysOverdue = 0
  let nextDueDate = null

  const evaluatedCharges = sortedCharges.map(charge => {
    const amountDue = Number(Number(charge.amount_due || 0).toFixed(2))
    const dueDateIso = toIsoDate(charge.due_date)

    if (charge.voided_at) {
      return {
        ...charge,
        amount_due: amountDue,
        amount_paid: 0,
        balance_due: 0,
        charge_status: 'voided',
        days_overdue: 0
      }
    }

    totalCharged = Number((totalCharged + amountDue).toFixed(2))

    const amountPaid = Number(Math.max(0, Math.min(amountDue, remainingPaid)).toFixed(2))
    remainingPaid = Number(Math.max(0, remainingPaid - amountPaid).toFixed(2))
    const balanceDue = Number(Math.max(0, amountDue - amountPaid).toFixed(2))

    const isOverdue = balanceDue > 0 && todayIso > dueDateIso
    const daysOverdue = isOverdue ? diffCalendarDays(todayIso, dueDateIso) : 0

    let chargeStatus = 'unpaid'
    if (balanceDue <= 0) {
      chargeStatus = 'paid'
    } else if (isOverdue) {
      chargeStatus = 'overdue'
    } else if (amountPaid > 0) {
      chargeStatus = 'partial'
    }

    if (balanceDue > 0) {
      totalBalanceDue = Number((totalBalanceDue + balanceDue).toFixed(2))
      if (!nextDueDate || dueDateIso < nextDueDate) {
        nextDueDate = dueDateIso
      }
    }

    if (isOverdue) {
      overdueAmount = Number((overdueAmount + balanceDue).toFixed(2))
      overdueChargesCount += 1
      if (daysOverdue > maxDaysOverdue) maxDaysOverdue = daysOverdue
    }

    return {
      ...charge,
      amount_due: amountDue,
      amount_paid: amountPaid,
      balance_due: balanceDue,
      charge_status: chargeStatus,
      days_overdue: daysOverdue
    }
  })

  const creditBalance = Number(Math.max(0, totalVerifiedPaid - totalCharged).toFixed(2))

  let billingStatus = 'paid'
  if (hasNeedsReview) {
    billingStatus = 'under_review'
  } else if (overdueChargesCount > 0) {
    billingStatus = 'overdue'
  } else if (totalBalanceDue > 0 && totalVerifiedPaid > 0) {
    billingStatus = 'partial'
  } else if (totalBalanceDue > 0) {
    billingStatus = 'unpaid'
  }

  return {
    charges: evaluatedCharges,
    totalCharged,
    totalVerifiedPaid: Number(totalVerifiedPaid.toFixed(2)),
    totalBalanceDue,
    creditBalance,
    overdueAmount,
    overdueChargesCount,
    maxDaysOverdue,
    nextDueDate,
    hasNeedsReview,
    billingStatus
  }
}

/**
 * Tenant-Paid Mobile Money Collection Fee Calculator.
 * Pilot pricing: PandaStays platform fee = ZMW 0; tenant pays Mobile Money gateway collection fee.
 * Default gateway fee rate (configurable via VITE_MOMO_FEE_PERCENT / options): 1.5%.
 */
export function calculateCollectionFeeBreakdown(rentAmount, options = {}) {
  const rent = Math.max(0, Number(rentAmount) || 0)
  const feePercent = options.feePercent !== undefined
    ? Number(options.feePercent)
    : Number((typeof import.meta !== 'undefined' && import.meta.env?.VITE_MOMO_FEE_PERCENT) || 1.5)
  const flatFee = Number(options.flatFee || 0)
  const feeBearer = options.feeBearer || 'customer' // 'customer' (tenant pays) | 'merchant'

  const rawFee = feeBearer === 'customer'
    ? (rent * (feePercent / 100)) + flatFee
    : 0
  const collectionFee = Number(rawFee.toFixed(2))
  const totalPayable = Number((rent + collectionFee).toFixed(2))

  return {
    rentAmount: Number(rent.toFixed(2)),
    feePercent: feeBearer === 'customer' ? feePercent : 0,
    collectionFee,
    platformFee: 0,
    totalPayable,
    feeBearer
  }
}

/**
 * Normalize a Zambian phone number to international digits (260XXXXXXXXX) for wa.me links.
 */
export function formatZambianWhatsAppPhone(rawPhone) {
  const digits = String(rawPhone || '').replace(/\D/g, '')
  if (!digits) return ''
  if (digits.startsWith('260')) return digits
  if (digits.startsWith('0')) return `260${digits.slice(1)}`
  if (digits.length === 9) return `260${digits}`
  return digits
}

/**
 * Build a one-tap WhatsApp reminder URL (https://wa.me/260...?text=...)
 * Works immediately without waiting on WhatsApp Business API / Meta approval.
 */
export function buildWhatsAppReminderLink({
  phone,
  tenantName,
  propertyName,
  bedLabel,
  balanceDue,
  dueDate,
  daysOverdue = 0,
  checkoutUrl = ''
}) {
  const waPhone = formatZambianWhatsAppPhone(phone)
  if (!waPhone) return null

  const firstName = String(tenantName || 'Resident').trim().split(/\s+/)[0]
  const amountText = Number(balanceDue || 0).toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  })
  const propertyLine = propertyName ? ` at ${propertyName}` : ''
  const bedLine = bedLabel ? ` (${bedLabel})` : ''

  const statusLine = daysOverdue > 0
    ? `Your monthly rent balance of ZMW ${amountText}${bedLine}${propertyLine} is now ${daysOverdue} day${daysOverdue === 1 ? '' : 's'} overdue${dueDate ? ` (due ${dueDate})` : ''}.`
    : `Friendly reminder: your monthly rent of ZMW ${amountText}${bedLine}${propertyLine} is due${dueDate ? ` on ${dueDate}` : ' soon'}.`

  const lines = [
    `Hello ${firstName},`,
    statusLine,
    checkoutUrl ? `Pay or view your receipt here: ${checkoutUrl}` : 'Please settle via Mobile Money or contact management once paid so your verified receipt can be issued.',
    `Thank you — ${propertyName || 'PandaStays Management'}`
  ]

  return `https://wa.me/${waPhone}?text=${encodeURIComponent(lines.join('\n\n'))}`
}
