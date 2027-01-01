/**
 * Pure Staff Accountability & Anti-Leakage Shift Audit Engine
 * Computes per-staff collections (Cash vs MoMo vs Bank/Card), check-ins,
 * receipt counts, cash-drawer ratio, unpaid stay balance alerts, and
 * chronological shift audit trails with zero Vue/Supabase dependencies.
 */

import { toIsoDateKey } from './hospitalityEngine.js'

const MS_PER_DAY = 86400000

function shiftIsoDate(iso, deltaDays) {
  const baseMs = Date.parse(`${iso}T00:00:00Z`)
  return new Date(baseMs + deltaDays * MS_PER_DAY).toISOString().slice(0, 10)
}

/**
 * Checks whether an ISO date key falls inside the selected audit period.
 * period: 'today' | '7d' | 'month' | 'all'
 */
export function isDateInAuditPeriod(dateKey, period = 'today', anchorDate = '') {
  if (!dateKey) return false
  if (period === 'all') return true
  const anchor = toIsoDateKey(anchorDate) || toIsoDateKey(new Date())
  if (period === 'today') return dateKey === anchor
  if (period === '7d') {
    const start = shiftIsoDate(anchor, -6)
    return dateKey >= start && dateKey <= anchor
  }
  if (period === 'month') {
    return dateKey.slice(0, 7) === anchor.slice(0, 7) && dateKey <= anchor
  }
  return dateKey === anchor
}

/**
 * Computes comprehensive anti-leakage accountability metrics for every
 * property_staff record across Today, Selected Period, and This Month.
 */
export function computeStaffAccountability({
  staffList = [],
  stays = [],
  payments = [],
  rooms = [],
  period = 'today',
  anchorDate = ''
} = {}) {
  const todayKey = toIsoDateKey(anchorDate) || toIsoDateKey(new Date())
  const monthPrefix = todayKey.slice(0, 7)

  const staffArr = Array.isArray(staffList) ? staffList : []
  const stayArr = Array.isArray(stays) ? stays : []
  const payArr = Array.isArray(payments) ? payments : []
  const roomMap = new Map((rooms || []).map((r) => [r.id, r]))
  const stayMap = new Map(stayArr.map((s) => [s.id, s]))

  // Pre-compute paid totals per stay so we can flag unpaid balances on check-ins
  const paidByStay = new Map()
  for (const p of payArr) {
    if (p?.stay_id && p.status === 'success') {
      paidByStay.set(p.stay_id, Number(((paidByStay.get(p.stay_id) || 0) + Number(p.amount || 0)).toFixed(2)))
    }
  }

  // Build lookup from auth_user_id or staff.id -> staff metric bucket
  const buckets = new Map()
  const authIndex = new Map()

  for (const member of staffArr) {
    const bucket = {
      staff: member,
      id: member.id,
      auth_user_id: member.auth_user_id || null,
      name: member.name || 'Staff Member',
      email: member.email || '',
      phone: member.phone || '',
      role: member.role || 'receptionist',
      status: member.status || 'active',
      isLinked: Boolean(member.auth_user_id),

      // Selected period metrics
      periodTotal: 0,
      periodCash: 0,
      periodMomo: 0,
      periodBankCard: 0,
      periodReceiptsCount: 0,
      periodCheckInsCount: 0,

      // Quick reference counters (always computed regardless of period filter)
      todayTotal: 0,
      todayCash: 0,
      todayMomo: 0,
      todayReceiptsCount: 0,
      monthTotal: 0,
      monthReceiptsCount: 0,

      // Anti-leakage indicators
      cashRatioPct: 0,
      openBalanceOnCheckIns: 0,
      lastActivityAt: null,
      activityFeed: []
    }
    buckets.set(member.id, bucket)
    authIndex.set(member.id, bucket)
    if (member.auth_user_id) {
      authIndex.set(member.auth_user_id, bucket)
    }
  }

  const touchLastActive = (bucket, isoTimestamp) => {
    if (!isoTimestamp) return
    if (!bucket.lastActivityAt || String(isoTimestamp) > String(bucket.lastActivityAt)) {
      bucket.lastActivityAt = isoTimestamp
    }
  }

  // 1. Attribute stay check-ins to staff members
  for (const stay of stayArr) {
    if (!stay || stay.status === 'cancelled' || stay.status === 'no_show') continue
    const bucket = stay.checked_in_by ? authIndex.get(stay.checked_in_by) : null
    if (!bucket) continue

    const stayDateKey = toIsoDateKey(stay.created_at || stay.check_in_date)
    const room = roomMap.get(stay.room_id)
    const totalAmt = Number(stay.total_amount || 0)
    const paidAmt = paidByStay.get(stay.id) || 0
    const balanceDue = Math.max(0, Number((totalAmt - paidAmt).toFixed(2)))

    touchLastActive(bucket, stay.created_at || `${stay.check_in_date}T00:00:00Z`)

    if (stay.status === 'checked_in' || stay.status === 'reserved') {
      bucket.openBalanceOnCheckIns = Number((bucket.openBalanceOnCheckIns + balanceDue).toFixed(2))
    }

    if (isDateInAuditPeriod(stayDateKey, period, todayKey)) {
      bucket.periodCheckInsCount += 1
      bucket.activityFeed.push({
        id: `checkin-${stay.id}`,
        type: 'check_in',
        timestamp: stay.created_at || `${stay.check_in_date}T00:00:00Z`,
        dateKey: stayDateKey,
        guestName: stay.guest_name || 'Guest',
        roomLabel: room ? `Room ${room.room_number}` : 'Lodge Unit',
        amount: totalAmt,
        balanceDue,
        status: stay.status,
        detail: `${stay.check_in_date} → ${stay.check_out_date} (${stay.nights || 1} nt)`
      })
    }
  }

  // 2. Attribute cleared stay payments to staff members
  let unattributedPeriodTotal = 0
  let unattributedPeriodCount = 0

  for (const pay of payArr) {
    if (!pay || pay.status !== 'success') continue
    // Only count payments tied to lodge stays (or any payment recorded_by a staff member)
    const bucket = pay.recorded_by ? authIndex.get(pay.recorded_by) : null
    const payDateKey = toIsoDateKey(pay.paid_at || pay.created_at)
    const amt = Number(pay.amount || 0)
    const inPeriod = isDateInAuditPeriod(payDateKey, period, todayKey)

    if (!bucket) {
      if (pay.stay_id && inPeriod) {
        unattributedPeriodTotal = Number((unattributedPeriodTotal + amt).toFixed(2))
        unattributedPeriodCount += 1
      }
      continue
    }

    const method = String(pay.method || 'cash')
    const isCash = method === 'cash'
    const isMomo = method.startsWith('momo')

    touchLastActive(bucket, pay.paid_at || pay.created_at)

    // Always track Today + Month quick reference
    if (payDateKey === todayKey) {
      bucket.todayTotal = Number((bucket.todayTotal + amt).toFixed(2))
      bucket.todayReceiptsCount += 1
      if (isCash) bucket.todayCash = Number((bucket.todayCash + amt).toFixed(2))
      else if (isMomo) bucket.todayMomo = Number((bucket.todayMomo + amt).toFixed(2))
    }

    if (payDateKey && payDateKey.slice(0, 7) === monthPrefix && payDateKey <= todayKey) {
      bucket.monthTotal = Number((bucket.monthTotal + amt).toFixed(2))
      bucket.monthReceiptsCount += 1
    }

    if (inPeriod) {
      bucket.periodTotal = Number((bucket.periodTotal + amt).toFixed(2))
      bucket.periodReceiptsCount += 1
      if (isCash) bucket.periodCash = Number((bucket.periodCash + amt).toFixed(2))
      else if (isMomo) bucket.periodMomo = Number((bucket.periodMomo + amt).toFixed(2))
      else bucket.periodBankCard = Number((bucket.periodBankCard + amt).toFixed(2))

      const stay = pay.stay_id ? stayMap.get(pay.stay_id) : null
      const room = stay ? roomMap.get(stay.room_id) : null
      bucket.activityFeed.push({
        id: `pay-${pay.id}`,
        type: 'payment',
        timestamp: pay.paid_at || pay.created_at || `${todayKey}T00:00:00Z`,
        dateKey: payDateKey,
        receiptNumber: pay.receipt_number || pay.gateway_reference || 'QR Receipt',
        guestName: stay?.guest_name || pay.tenant_name || 'Guest',
        roomLabel: room ? `Room ${room.room_number}` : 'Lodge Payment',
        method,
        amount: amt,
        status: pay.status
      })
    }
  }

  // Finalize derived ratios & sort activity feeds newest-first
  const staffMetrics = Array.from(buckets.values()).map((b) => {
    b.cashRatioPct = b.periodTotal > 0 ? Math.round((b.periodCash / b.periodTotal) * 100) : 0
    b.activityFeed.sort((a, x) => String(x.timestamp || '').localeCompare(String(a.timestamp || '')))
    return b
  })

  // Sort staff roster: highest collections in period first, then active before suspended
  staffMetrics.sort((a, b) => {
    if (b.periodTotal !== a.periodTotal) return b.periodTotal - a.periodTotal
    if (a.status !== b.status) return a.status === 'active' ? -1 : 1
    return a.name.localeCompare(b.name)
  })

  const totalCollectedInPeriod = Number(
    staffMetrics.reduce((s, r) => s + r.periodTotal, 0).toFixed(2)
  )
  const totalCashInPeriod = Number(
    staffMetrics.reduce((s, r) => s + r.periodCash, 0).toFixed(2)
  )
  const totalMomoInPeriod = Number(
    staffMetrics.reduce((s, r) => s + r.periodMomo, 0).toFixed(2)
  )
  const totalBankCardInPeriod = Number(
    staffMetrics.reduce((s, r) => s + r.periodBankCard, 0).toFixed(2)
  )
  const totalReceiptsInPeriod = staffMetrics.reduce((s, r) => s + r.periodReceiptsCount, 0)
  const totalCheckInsInPeriod = staffMetrics.reduce((s, r) => s + r.periodCheckInsCount, 0)
  const activeStaffCount = staffMetrics.filter((r) => r.status === 'active').length
  const linkedStaffCount = staffMetrics.filter((r) => r.isLinked).length
  const suspendedStaffCount = staffMetrics.filter((r) => r.status !== 'active').length

  const topCollector =
    staffMetrics.find((r) => r.periodTotal > 0) || null

  return {
    period,
    anchorDate: todayKey,
    staffMetrics,
    summary: {
      totalStaff: staffMetrics.length,
      activeStaffCount,
      linkedStaffCount,
      suspendedStaffCount,
      totalCollectedInPeriod,
      totalCashInPeriod,
      totalMomoInPeriod,
      totalBankCardInPeriod,
      cashSharePct:
        totalCollectedInPeriod > 0
          ? Math.round((totalCashInPeriod / totalCollectedInPeriod) * 100)
          : 0,
      totalReceiptsInPeriod,
      totalCheckInsInPeriod,
      topCollector,
      unattributedPeriodTotal,
      unattributedPeriodCount
    }
  }
}

/**
 * Normalizes a Zambian phone number into E.164 digits-only format for wa.me links
 * (e.g. "097 441 2209" -> "260974412209", "+260 96 812 3301" -> "260968123301").
 * Returns empty string if no valid phone digits are present so wa.me opens contact picker.
 */
export function normalizeZambianWhatsAppPhone(phone = '') {
  const digits = String(phone || '').replace(/\D/g, '')
  if (!digits || digits.length < 9) return ''
  if (digits.startsWith('260') && digits.length >= 12) return digits
  if (digits.startsWith('0') && digits.length === 10) return `260${digits.slice(1)}`
  if (digits.length === 9 && /^[79]/.test(digits)) return `260${digits}`
  return digits
}

/**
 * Builds the shareable deep-link that opens PandaStays AuthModal pre-filled
 * with the invited staff member's email, property name, and role.
 */
export function buildStaffInviteUrl({
  email = '',
  propertyName = '',
  role = 'receptionist',
  origin = ''
} = {}) {
  const baseOrigin =
    String(origin || '').replace(/\/$/, '') ||
    (typeof window !== 'undefined' && window.location?.origin
      ? window.location.origin
      : 'https://pandastays.net')
  const params = new URLSearchParams()
  const cleanEmail = String(email || '').trim().toLowerCase()
  if (cleanEmail) params.set('staffInvite', cleanEmail)
  if (propertyName) params.set('property', String(propertyName).trim())
  if (role) params.set('role', String(role).trim().toLowerCase())
  return `${baseOrigin}/?${params.toString()}`
}

/**
 * Builds a ready-to-send WhatsApp deep-link containing a clear onboarding message
 * and the staff member's personalized PandaStays sign-up/sign-in link.
 */
export function buildStaffWhatsAppInviteUrl({
  staff = {},
  propertyName = 'our lodge',
  origin = ''
} = {}) {
  const firstName = String(staff?.name || 'there').trim().split(/\s+/)[0] || 'there'
  const rawRole = String(staff?.role || 'receptionist').trim().toLowerCase()
  const roleLabel =
    rawRole === 'manager'
      ? 'Lodge Manager'
      : rawRole === 'housekeeping'
        ? 'Housekeeping Staff'
        : 'Receptionist'
  const destinationLabel =
    rawRole === 'housekeeping'
      ? 'Room Status & Housekeeping Board'
      : 'Front Office POS Desk'
  const propLabel = String(propertyName || 'our lodge').trim()
  const inviteUrl = buildStaffInviteUrl({
    email: staff?.email || '',
    propertyName: propLabel,
    role: rawRole,
    origin
  })

  const message = [
    `Hello ${firstName}, you have been authorized as ${roleLabel} for ${propLabel} on PandaStays.`,
    `Tap your invite link below and create your password (or sign in) using ${String(staff?.email || '').trim().toLowerCase()} to open the ${destinationLabel}:`,
    inviteUrl
  ].join('\n\n')

  const phone = normalizeZambianWhatsAppPhone(staff?.phone || '')
  const encoded = encodeURIComponent(message)
  return phone ? `https://wa.me/${phone}?text=${encoded}` : `https://wa.me/?text=${encoded}`
}

export const STAFF_ROLE_DEFINITIONS = {
  receptionist: {
    id: 'receptionist',
    label: 'Receptionist',
    badge: 'Rack-Rate Locked',
    canApproveRateDiscount: false,
    canAccessPos: true,
    summary: 'Front-desk check-ins, Cash/MoMo receipts, check-outs & housekeeping. Cannot discount below room rack rate.',
    permissions: [
      { allowed: true, text: 'Walk-in & phone check-ins, check-outs & QR receipts' },
      { allowed: true, text: 'Update room housekeeping (Clean / Dirty / Maintenance)' },
      { allowed: false, text: 'Cannot discount nightly rate below configured rack rate' },
      { allowed: false, text: 'Cannot delete stays, edit payments, or open Owner Settings' }
    ]
  },
  manager: {
    id: 'manager',
    label: 'Lodge Manager',
    badge: 'Rate Override Allowed',
    canApproveRateDiscount: true,
    canAccessPos: true,
    summary: 'Full front-office operations plus authority to approve custom or corporate nightly rate discounts at check-in.',
    permissions: [
      { allowed: true, text: 'Walk-in & phone check-ins, check-outs & QR receipts' },
      { allowed: true, text: 'Update room housekeeping (Clean / Dirty / Maintenance)' },
      { allowed: true, text: 'Can approve custom / corporate rate discounts at check-in' },
      { allowed: false, text: 'Cannot delete stays, edit payments, or modify Staff Roster' }
    ]
  },
  housekeeping: {
    id: 'housekeeping',
    label: 'Housekeeping',
    badge: 'Zero Finance / Zero PII',
    canApproveRateDiscount: false,
    canAccessPos: false,
    summary: 'Rooms & Maintenance only. Marks rooms Clean, Dirty, or Maintenance with zero access to money, POS, or guest PII.',
    permissions: [
      { allowed: true, text: 'Update room status (Clean / Dirty / Maintenance)' },
      { allowed: true, text: 'View & log Maintenance repair tickets' },
      { allowed: false, text: 'Blocked from POS, financial totals & room rack rates' },
      { allowed: false, text: 'Blocked from guest names, phone numbers & NRC/Passport IDs' }
    ]
  }
}

export const ROLE_PERMISSIONS_MATRIX = [
  {
    id: 'housekeeping_maint',
    capability: 'Room Cleaning & Maintenance',
    owner: true,
    manager: true,
    receptionist: true,
    housekeeping: true
  },
  {
    id: 'pos_checkin',
    capability: 'Walk-In POS & Check-Out',
    owner: true,
    manager: true,
    receptionist: true,
    housekeeping: false
  },
  {
    id: 'qr_receipts',
    capability: 'Collect Cash/MoMo & QR Receipts',
    owner: true,
    manager: true,
    receptionist: true,
    housekeeping: false
  },
  {
    id: 'guest_pii_rates',
    capability: 'View Guest PII & Rack Rates',
    owner: true,
    manager: true,
    receptionist: true,
    housekeeping: false
  },
  {
    id: 'rate_discounts',
    capability: 'Approve Custom Rate Discounts',
    owner: true,
    manager: true,
    receptionist: false,
    housekeeping: false
  },
  {
    id: 'cancel_stays',
    capability: 'Cancel Stays / Financial Ledger',
    owner: true,
    manager: false,
    receptionist: false,
    housekeeping: false
  },
  {
    id: 'staff_settings',
    capability: 'Manage Staff & Property Settings',
    owner: true,
    manager: false,
    receptionist: false,
    housekeeping: false
  }
]

function normalizeAllowedStaffRole(role = '') {
  const clean = String(role || '').trim().toLowerCase()
  if (clean === 'manager' || clean === 'housekeeping') return clean
  return 'receptionist'
}

/**
 * Validates and normalizes staff profile & role updates before sending PATCH /api/stays/staff/:staffId.
 */
export function validateStaffEditInput({ name, phone = '', role = 'receptionist', status = 'active' } = {}) {
  const cleanName = String(name || '').trim()
  if (!cleanName) {
    return { valid: false, error: 'Staff member full name is required.', patch: null }
  }
  const cleanRole = normalizeAllowedStaffRole(role)
  const cleanStatus = status === 'suspended' ? 'suspended' : 'active'
  const cleanPhone = String(phone || '').trim()
  return {
    valid: true,
    error: '',
    patch: {
      name: cleanName,
      phone: cleanPhone || null,
      role: cleanRole,
      status: cleanStatus
    }
  }
}

/**
 * Safely parses staff invite metadata from URL query parameters.
 */
export function parseStaffInviteFromQuery(query = {}) {
  const rawEmail = String(query?.staffInvite || '').trim().toLowerCase()
  if (!rawEmail || !rawEmail.includes('@')) return null
  return {
    email: rawEmail,
    propertyName: String(query?.property || '').trim(),
    role: normalizeAllowedStaffRole(query?.role)
  }
}

