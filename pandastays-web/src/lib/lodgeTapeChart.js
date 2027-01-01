/**
 * Pure Multi-Day Lodge Booking Tape Chart Engine
 * Computes 7/14-day calendar columns, clipped stay bars, daily occupancy forecasts,
 * and drag-to-book availability spans with zero Vue/Supabase dependencies.
 */

import { calculateNights, hasDateOverlap, toIsoDateKey } from './hospitalityEngine.js'

const MS_PER_DAY = 86400000

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

/**
 * Adds `offsetDays` calendar days to an ISO YYYY-MM-DD date string safely in UTC.
 */
export function addDaysIso(isoDate, offsetDays = 0) {
  const key = toIsoDateKey(isoDate) || toIsoDateKey(new Date())
  const baseMs = Date.parse(`${key}T00:00:00Z`)
  const target = new Date(baseMs + offsetDays * MS_PER_DAY)
  return target.toISOString().slice(0, 10)
}

/**
 * Builds an ordered array of visible day columns starting at `startDateStr`.
 */
export function buildDateWindow(startDateStr, days = 14, todayOverride = '') {
  const startKey = toIsoDateKey(startDateStr) || toIsoDateKey(new Date())
  const todayKey = toIsoDateKey(todayOverride) || toIsoDateKey(new Date())
  const count = Math.max(1, Math.min(31, Number(days) || 14))

  const cols = []
  for (let i = 0; i < count; i++) {
    const iso = addDaysIso(startKey, i)
    const dt = new Date(`${iso}T00:00:00Z`)
    const dow = dt.getUTCDay()
    cols.push({
      index: i,
      iso,
      dayNum: dt.getUTCDate(),
      weekday: WEEKDAYS[dow],
      monthShort: MONTHS[dt.getUTCMonth()],
      isToday: iso === todayKey,
      isWeekend: dow === 0 || dow === 5 || dow === 6,
      isMonthStart: i === 0 || dt.getUTCDate() === 1
    })
  }
  return cols
}

/**
 * Computes clipped horizontal timeline stay bars for a single room across `dateWindow`.
 * Each night of a stay occupies column [check_in_date .. check_out_date - 1].
 * Back-to-back stays (Stay A ends Tue, Stay B starts Tue) sit cleanly adjacent with zero overlap.
 */
export function computeRoomTimelineBars(roomId, stays = [], dateWindow = [], paidByStayMap = null) {
  if (!roomId || !Array.isArray(dateWindow) || dateWindow.length === 0) return []

  const windowStart = dateWindow[0].iso
  const windowEndExclusive = addDaysIso(dateWindow[dateWindow.length - 1].iso, 1)
  const colIndexByIso = new Map(dateWindow.map((c) => [c.iso, c.index]))

  const bars = []

  for (const stay of stays || []) {
    if (!stay || stay.room_id !== roomId) continue
    if (stay.status === 'cancelled' || stay.status === 'no_show') continue

    const sIn = toIsoDateKey(stay.check_in_date)
    const sOut = toIsoDateKey(stay.check_out_date)
    if (!sIn || !sOut || sOut <= sIn) continue

    // Skip stays completely outside the visible date window
    if (sOut <= windowStart || sIn >= windowEndExclusive) continue

    const clippedStart = sIn < windowStart ? windowStart : sIn
    const clippedEnd = sOut > windowEndExclusive ? windowEndExclusive : sOut

    const startCol = colIndexByIso.get(clippedStart)
    if (startCol === undefined) continue

    const spanCols = Math.max(1, calculateNights(clippedStart, clippedEnd))
    const totalNights = calculateNights(sIn, sOut) || Number(stay.nights || 1)
    const totalAmount = Number(stay.total_amount || 0)
    const paidAmount =
      paidByStayMap instanceof Map ? Number(paidByStayMap.get(stay.id) || 0) : 0
    const balanceDue = Math.max(0, Number((totalAmount - paidAmount).toFixed(2)))

    bars.push({
      id: stay.id,
      stay,
      startCol,
      spanCols,
      startsBeforeWindow: sIn < windowStart,
      endsAfterWindow: sOut > windowEndExclusive,
      status: stay.status,
      guestName: stay.guest_name || 'Guest',
      guestInitials: String(stay.guest_name || 'G')
        .split(/\s+/)
        .filter(Boolean)
        .slice(0, 2)
        .map((w) => w[0].toUpperCase())
        .join(''),
      nights: totalNights,
      totalAmount,
      paidAmount,
      balanceDue
    })
  }

  return bars.sort((a, b) => a.startCol - b.startCol)
}

/**
 * Computes daily occupancy count, free rooms count, and occupancy % for every column in `dateWindow`.
 */
export function computeDailyOccupancySummary(rooms = [], stays = [], dateWindow = []) {
  const roomList = Array.isArray(rooms) ? rooms : []
  const stayList = Array.isArray(stays) ? stays : []
  const totalRooms = roomList.length
  const maintenanceIds = new Set(
    roomList.filter((r) => r.housekeeping_status === 'maintenance').map((r) => r.id)
  )

  return (dateWindow || []).map((col) => {
    const occupiedRoomIds = new Set()
    for (const s of stayList) {
      if (!s || (s.status !== 'checked_in' && s.status !== 'reserved')) continue
      const sIn = toIsoDateKey(s.check_in_date)
      const sOut = toIsoDateKey(s.check_out_date)
      if (sIn && sOut && sIn <= col.iso && sOut > col.iso) {
        occupiedRoomIds.add(s.room_id)
      }
    }

    const occupied = occupiedRoomIds.size
    const free = Math.max(
      0,
      roomList.filter((r) => !occupiedRoomIds.has(r.id) && !maintenanceIds.has(r.id)).length
    )
    const occupancyPct = totalRooms > 0 ? Math.round((occupied / totalRooms) * 100) : 0

    return {
      iso: col.iso,
      occupied,
      free,
      totalRooms,
      occupancyPct
    }
  })
}

/**
 * Validates a user's selected/dragged date range [startIso .. endInclusiveIso] on a room
 * and returns { checkIn, checkOut, nights, valid, conflict }.
 */
export function resolveDragBookingRange(roomId, stays = [], anchorIso, hoverIso) {
  const a = toIsoDateKey(anchorIso)
  const b = toIsoDateKey(hoverIso || anchorIso)
  if (!roomId || !a || !b) {
    return { checkIn: '', checkOut: '', nights: 0, valid: false, conflict: false }
  }
  const checkIn = a <= b ? a : b
  const lastNight = a <= b ? b : a
  const checkOut = addDaysIso(lastNight, 1)
  const nights = calculateNights(checkIn, checkOut)
  const conflict = hasDateOverlap(stays, roomId, checkIn, checkOut)
  return {
    checkIn,
    checkOut,
    nights,
    valid: nights >= 1 && !conflict,
    conflict
  }
}
