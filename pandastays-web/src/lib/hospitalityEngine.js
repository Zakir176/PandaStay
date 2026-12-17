/**
 * Pure Hospitality / Executive Suite Calculation Engine
 * Zero Vue or Supabase imports so every rule is 100% unit-testable.
 */

export const ROOM_CATEGORIES = [
  'Standard',
  'Deluxe',
  'Executive',
  'Suite',
  'Chalet',
  'Apartment'
]

export const HOUSEKEEPING_STATUSES = [
  { id: 'clean', label: 'Available / Clean', shortLabel: 'Clean', icon: 'check_circle', tone: 'primary' },
  { id: 'occupied', label: 'Checked-In', shortLabel: 'Occupied', icon: 'bed', tone: 'dark' },
  { id: 'dirty', label: 'Dirty / Needs Cleaning', shortLabel: 'Dirty', icon: 'cleaning_services', tone: 'warning' },
  { id: 'maintenance', label: 'Out of Order', shortLabel: 'Maintenance', icon: 'build', tone: 'error' }
]

const MS_PER_DAY = 86400000

/**
 * Normalizes any Date or ISO string into a YYYY-MM-DD calendar key.
 */
export function toIsoDateKey(input) {
  if (!input) return ''
  if (input instanceof Date) {
    if (Number.isNaN(input.getTime())) return ''
    return input.toISOString().slice(0, 10)
  }
  const s = String(input).trim().slice(0, 10)
  return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : ''
}

/**
 * Computes whole nights between check-in and check-out ISO dates.
 * Returns 0 if dates are invalid or check-out is on/before check-in.
 */
export function calculateNights(checkIn, checkOut) {
  const inKey = toIsoDateKey(checkIn)
  const outKey = toIsoDateKey(checkOut)
  if (!inKey || !outKey) return 0
  const diff = Date.parse(`${outKey}T00:00:00Z`) - Date.parse(`${inKey}T00:00:00Z`)
  if (!Number.isFinite(diff) || diff <= 0) return 0
  return Math.round(diff / MS_PER_DAY)
}

/**
 * Detects whether a proposed [checkIn, checkOut) stay overlaps any active
 * ('reserved' | 'checked_in') stay on the same room.
 * Back-to-back stays (existing.check_out_date === checkIn OR checkOut === existing.check_in_date)
 * return false (cleanly allowed).
 */
export function hasDateOverlap(existingStays = [], roomId, checkIn, checkOut, excludeStayId = null) {
  const inKey = toIsoDateKey(checkIn)
  const outKey = toIsoDateKey(checkOut)
  if (!roomId || !inKey || !outKey || outKey <= inKey) return false

  return (existingStays || []).some((stay) => {
    if (!stay) return false
    if (excludeStayId && stay.id === excludeStayId) return false
    if (stay.room_id !== roomId) return false
    if (stay.status !== 'reserved' && stay.status !== 'checked_in') return false

    const sIn = toIsoDateKey(stay.check_in_date)
    const sOut = toIsoDateKey(stay.check_out_date)
    if (!sIn || !sOut) return false

    return inKey < sOut && outKey > sIn
  })
}

/**
 * Computes live Hospitality KPIs for a given calendar date (defaults to today):
 * Occupancy %, ADR (Average Daily Rate), RevPAR (Revenue Per Available Room),
 * Today's Arrivals / Departures, and Cash vs. MoMo vs. Bank/Card Today.
 */
export function computeHospitalityKPIs(rooms = [], stays = [], payments = [], todayStr = '') {
  const dayKey = toIsoDateKey(todayStr) || new Date().toISOString().slice(0, 10)
  const roomList = Array.isArray(rooms) ? rooms : []
  const stayList = Array.isArray(stays) ? stays : []
  const payList = Array.isArray(payments) ? payments : []

  const totalRooms = roomList.length

  // Rooms occupied on dayKey (checked_in or reserved covering dayKey)
  const activeTonight = stayList.filter((s) => {
    if (s.status !== 'checked_in' && s.status !== 'reserved') return false
    const inK = toIsoDateKey(s.check_in_date)
    const outK = toIsoDateKey(s.check_out_date)
    return Boolean(inK && outK && inK <= dayKey && outK > dayKey)
  })

  const occupiedRoomIds = new Set(activeTonight.map((s) => s.room_id))
  const occupiedRooms = occupiedRoomIds.size

  const dirtyRooms = roomList.filter((r) => r.housekeeping_status === 'dirty').length
  const maintenanceRooms = roomList.filter((r) => r.housekeeping_status === 'maintenance').length
  const availableRooms = roomList.filter(
    (r) => !occupiedRoomIds.has(r.id) && r.housekeeping_status !== 'maintenance' && r.housekeeping_status !== 'dirty'
  ).length

  const occupancyRate = totalRooms > 0 ? Math.round((occupiedRooms / totalRooms) * 100) : 0

  // Room-night revenue from active tonight stays
  const tonightRoomRevenue = activeTonight.reduce((sum, s) => sum + Number(s.nightly_rate || 0), 0)
  const adr = occupiedRooms > 0 ? Number((tonightRoomRevenue / occupiedRooms).toFixed(2)) : 0
  const revpar = totalRooms > 0 ? Number((tonightRoomRevenue / totalRooms).toFixed(2)) : 0

  const checkInsToday = stayList.filter(
    (s) =>
      toIsoDateKey(s.check_in_date) === dayKey &&
      s.status !== 'cancelled' &&
      s.status !== 'no_show'
  ).length

  const checkOutsToday = stayList.filter(
    (s) =>
      toIsoDateKey(s.check_out_date) === dayKey &&
      s.status !== 'cancelled' &&
      s.status !== 'no_show'
  ).length

  let cashToday = 0
  let momoToday = 0
  let bankCardToday = 0

  for (const p of payList) {
    if (p.status !== 'success') continue
    const paidKey = toIsoDateKey(p.paid_at || p.created_at)
    if (paidKey !== dayKey) continue
    const amt = Number(p.amount || 0)
    if (p.method === 'cash') cashToday += amt
    else if (String(p.method || '').startsWith('momo')) momoToday += amt
    else bankCardToday += amt
  }

  const totalRevenueToday = Number((cashToday + momoToday + bankCardToday).toFixed(2))

  return {
    date: dayKey,
    totalRooms,
    occupiedRooms,
    availableRooms,
    dirtyRooms,
    maintenanceRooms,
    occupancyRate,
    adr,
    revpar,
    checkInsToday,
    checkOutsToday,
    cashToday: Number(cashToday.toFixed(2)),
    momoToday: Number(momoToday.toFixed(2)),
    bankCardToday: Number(bankCardToday.toFixed(2)),
    totalRevenueToday
  }
}

/**
 * Builds the anti-leakage Daily Shift Cash-Up breakdown by payment method and by staff member
 * (using payments.recorded_by).
 */
export function buildDailyCashUpByStaff(payments = [], staffList = [], dateStr = '', ownerProfile = null) {
  const dayKey = toIsoDateKey(dateStr) || new Date().toISOString().slice(0, 10)
  const byMethod = {
    cash: 0,
    momo_mtn: 0,
    momo_airtel: 0,
    momo_zamtel: 0,
    bank_transfer: 0,
    card: 0
  }

  const staffLookup = new Map()
  if (ownerProfile?.id) {
    staffLookup.set(ownerProfile.id, {
      name: ownerProfile.name || 'Property Owner',
      role: 'owner'
    })
  }
  for (const s of staffList || []) {
    if (s.auth_user_id) {
      staffLookup.set(s.auth_user_id, { name: s.name || s.email || 'Staff', role: s.role || 'receptionist' })
    }
    if (s.id) {
      staffLookup.set(s.id, { name: s.name || s.email || 'Staff', role: s.role || 'receptionist' })
    }
  }

  const buckets = new Map()
  let totalCollected = 0
  let paymentCount = 0

  for (const p of payments || []) {
    if (p.status !== 'success') continue
    const paidKey = toIsoDateKey(p.paid_at || p.created_at)
    if (paidKey !== dayKey) continue

    const amt = Number(p.amount || 0)
    totalCollected += amt
    paymentCount += 1

    if (Object.prototype.hasOwnProperty.call(byMethod, p.method)) {
      byMethod[p.method] = Number((byMethod[p.method] + amt).toFixed(2))
    }

    const recorderId = p.recorded_by || 'unassigned'
    const meta = staffLookup.get(recorderId) || { name: 'Front Desk Staff', role: 'staff' }
    if (!buckets.has(recorderId)) {
      buckets.set(recorderId, {
        user_id: recorderId,
        name: meta.name,
        role: meta.role,
        total: 0,
        cash: 0,
        momo: 0,
        bank_card: 0,
        count: 0
      })
    }
    const row = buckets.get(recorderId)
    row.total = Number((row.total + amt).toFixed(2))
    row.count += 1
    if (p.method === 'cash') row.cash = Number((row.cash + amt).toFixed(2))
    else if (String(p.method || '').startsWith('momo')) row.momo = Number((row.momo + amt).toFixed(2))
    else row.bank_card = Number((row.bank_card + amt).toFixed(2))
  }

  return {
    date: dayKey,
    totalCollected: Number(totalCollected.toFixed(2)),
    paymentCount,
    byMethod,
    byStaff: Array.from(buckets.values()).sort((a, b) => b.total - a.total)
  }
}
