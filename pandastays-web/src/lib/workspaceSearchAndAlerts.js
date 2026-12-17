/**
 * Pure helpers for Top-Bar Global Search (⌘K / Ctrl+K) and Live Workspace Notifications.
 * Designed for direct reactivity in AppLayout.vue and standalone unit testing.
 */

const normalizeText = (val) => String(val ?? '').trim().toLowerCase()

const matchesQuery = (q, fields) => {
  if (!q) return false
  return fields.some((f) => normalizeText(f).includes(q))
}

/**
 * Searches across tenants, bed spaces, payments/receipts, and maintenance reports.
 * Returns flat list of grouped categories (omitting empty groups) and total count.
 */
export const searchWorkspace = (query, state = {}, options = {}) => {
  const q = normalizeText(query)
  const limitPerGroup = options.limitPerGroup ?? 4
  if (!q) {
    return { groups: [], total: 0 }
  }

  const roomsById = new Map((state.rooms || []).map((r) => [r.id, r]))

  // 1. Tenants
  const tenantMatches = (state.tenants || [])
    .filter((t) => matchesQuery(q, [t.name, t.email, t.phone, t.id_number, t.bed_label]))
    .slice(0, limitPerGroup)
    .map((t) => ({
      id: `tenant-${t.id}`,
      title: t.name || 'Unnamed Tenant',
      subtitle: [t.bed_label || 'Unallocated', t.phone || t.email].filter(Boolean).join(' • '),
      badge: t.status || 'active',
      icon: 'person',
      to: '/app/tenants'
    }))

  // 1b. Hospitality Stays & Guests (Executive Suite)
  const stayMatches = (state.stays || [])
    .filter((s) =>
      matchesQuery(q, [
        s.guest_name,
        s.guest_phone,
        s.guest_id_number,
        s.room_number ? `Room ${s.room_number}` : '',
        s.room_category,
        s.status,
        s.check_in_date,
        s.check_out_date
      ])
    )
    .slice(0, limitPerGroup)
    .map((s) => ({
      id: `stay-${s.id}`,
      title: s.guest_name || 'Lodge Guest',
      subtitle: [
        s.room_number ? `Room ${s.room_number}` : 'Lodge Room',
        `${s.check_in_date || ''} → ${s.check_out_date || ''}`
      ]
        .filter(Boolean)
        .join(' • '),
      badge: String(s.status || 'checked_in').replace('_', ' '),
      icon: 'luggage',
      to: '/app/pos'
    }))

  // 2. Rooms & Beds (also matches hospitality rooms directly when bedSpaces are absent)
  const isHospitality = state.currentProperty?.property_type === 'hospitality'
  const bedMatches = isHospitality
    ? (state.rooms || [])
        .filter((r) =>
          matchesQuery(q, [
            `Room ${r.room_number}`,
            r.room_number,
            r.room_category,
            r.housekeeping_status
          ])
        )
        .slice(0, limitPerGroup)
        .map((r) => ({
          id: `room-${r.id}`,
          title: `Room ${r.room_number}`,
          subtitle: `${r.room_category || 'Standard'} • K${Number(r.nightly_rate || 0).toLocaleString()}/night`,
          badge: r.housekeeping_status || 'clean',
          icon: 'meeting_room',
          to: '/app/rooms'
        }))
    : (state.bedSpaces || [])
        .filter((b) => {
          const room = roomsById.get(b.room_id)
          return matchesQuery(q, [
            b.label,
            b.shortLabel,
            b.tenantName,
            b.status,
            room ? `Room ${room.room_number}` : '',
            room?.room_number
          ])
        })
        .slice(0, limitPerGroup)
        .map((b) => {
          const room = roomsById.get(b.room_id)
          const roomLabel = room ? `Room ${room.room_number}` : ''
          return {
            id: `bed-${b.id}`,
            title: b.label || 'Bed Space',
            subtitle: [roomLabel, b.tenantName || (b.status === 'vacant' ? 'Available' : b.status)]
              .filter(Boolean)
              .join(' • '),
            badge: b.status || 'vacant',
            icon: 'bed',
            to: '/app/rooms'
          }
        })

  // 3. Payments & Receipts
  const paymentMatches = (state.payments || [])
    .filter((p) =>
      matchesQuery(q, [
        p.receipt_number,
        p.gateway_reference,
        p.tenant_name,
        p.bed_label,
        p.method_label,
        p.method
      ])
    )
    .slice(0, limitPerGroup)
    .map((p) => ({
      id: `payment-${p.id}`,
      title: `${p.receipt_number || 'Receipt'} — K${Number(p.amount || 0).toLocaleString()}`,
      subtitle: [p.tenant_name || 'Resident', p.method_label || p.method || 'MoMo', p.paid_at]
        .filter(Boolean)
        .join(' • '),
      badge: p.status || 'success',
      icon: 'receipt_long',
      to: '/app/financials'
    }))

  // 4. Maintenance Reports
  const reportMatches = (state.reports || [])
    .filter((r) =>
      matchesQuery(q, [r.category, r.description, r.title, r.tenant_name, r.room_number, r.status])
    )
    .slice(0, limitPerGroup)
    .map((r) => ({
      id: `report-${r.id}`,
      title: r.category || r.title || 'Maintenance Ticket',
      subtitle: [r.tenant_name || r.room_number, r.description].filter(Boolean).join(' • '),
      badge: r.status || 'open',
      icon: 'handyman',
      to: '/app/maintenance'
    }))

  const groups = [
    { key: 'stays', label: 'Guests & Stays', items: stayMatches },
    { key: 'tenants', label: 'Tenants', items: tenantMatches },
    { key: 'beds', label: isHospitality ? 'Lodge Rooms' : 'Rooms & Beds', items: bedMatches },
    { key: 'payments', label: 'Payments & Receipts', items: paymentMatches },
    { key: 'maintenance', label: 'Maintenance', items: reportMatches }
  ].filter((g) => g.items.length > 0)

  const total = groups.reduce((sum, g) => sum + g.items.length, 0)
  return { groups, total }
}

/**
 * Builds prioritized live notifications strictly from real workspace state.
 * Returns an empty array when the property has zero pending actions.
 */
export const buildLiveNotifications = (state = {}, now = new Date()) => {
  const alerts = []
  const nowMs = now instanceof Date ? now.getTime() : new Date(now).getTime()
  const dayMs = 24 * 60 * 60 * 1000

  // 1. Payments needing manual review (high priority)
  const reviewPayments = (state.payments || []).filter(
    (p) => normalizeText(p.status) === 'needs_review'
  )
  for (const p of reviewPayments) {
    alerts.push({
      id: `review-${p.id}`,
      severity: 'high',
      icon: 'warning',
      title: `Payment needs review (${p.receipt_number || 'Unverified'})`,
      subtitle: `${p.tenant_name || 'Resident'} • K${Number(p.amount || 0).toLocaleString()}`,
      to: '/app/financials'
    })
  }

  // 2. Overdue rent balances (high priority)
  const overdueCharges = (state.rentCharges || []).filter(
    (c) => c.charge_status === 'overdue' && Number(c.balance_due || 0) > 0
  )
  if (overdueCharges.length > 0) {
    const totalOverdue = overdueCharges.reduce((s, c) => s + Number(c.balance_due || 0), 0)
    alerts.push({
      id: 'overdue-charges-summary',
      severity: 'high',
      icon: 'payments',
      title: `${overdueCharges.length} overdue rent bill${overdueCharges.length === 1 ? '' : 's'}`,
      subtitle: `K${totalOverdue.toLocaleString()} outstanding — send WhatsApp reminders`,
      to: '/app/financials'
    })
  } else {
    const overdueBeds = (state.bedSpaces || []).filter((b) => Number(b.overdueAmount || 0) > 0)
    if (overdueBeds.length > 0) {
      const totalOverdue = overdueBeds.reduce((s, b) => s + Number(b.overdueAmount || 0), 0)
      alerts.push({
        id: 'overdue-beds-summary',
        severity: 'high',
        icon: 'payments',
        title: `${overdueBeds.length} resident${overdueBeds.length === 1 ? '' : 's'} with overdue rent`,
        subtitle: `K${totalOverdue.toLocaleString()} outstanding across active beds`,
        to: '/app/financials'
      })
    }
  }

  // 3. Open or in-progress maintenance tickets (medium priority)
  const openTickets = (state.reports || []).filter((r) => {
    const st = normalizeText(r.status)
    return st !== 'resolved' && st !== 'closed' && st !== 'completed'
  })
  if (openTickets.length > 0) {
    const first = openTickets[0]
    alerts.push({
      id: 'open-maintenance-summary',
      severity: 'medium',
      icon: 'handyman',
      title: `${openTickets.length} open maintenance ticket${openTickets.length === 1 ? '' : 's'}`,
      subtitle:
        openTickets.length === 1
          ? `${first.category || 'Repair'}: ${first.description || 'Action required'}`
          : `Latest: ${first.category || 'Repair'} (${first.status || 'open'})`,
      to: '/app/maintenance'
    })
  }

  // 4. Leases expiring within 30 days (info priority)
  const expiringLeases = (state.tenancies || []).filter((tc) => {
    if (normalizeText(tc.status) !== 'active' || !tc.end_date) return false
    const endMs = new Date(tc.end_date).getTime()
    if (Number.isNaN(endMs)) return false
    const daysLeft = Math.ceil((endMs - nowMs) / dayMs)
    return daysLeft >= 0 && daysLeft <= 30
  })
  if (expiringLeases.length > 0) {
    alerts.push({
      id: 'expiring-leases-summary',
      severity: 'info',
      icon: 'event_upcoming',
      title: `${expiringLeases.length} lease${expiringLeases.length === 1 ? '' : 's'} expiring within 30 days`,
      subtitle: 'Review semester renewals or deposit settlements',
      to: '/app/leases'
    })
  }

  // 5. Pending bed reservations (info priority)
  const reservedBeds = (state.bedSpaces || []).filter((b) => normalizeText(b.status) === 'reserved')
  if (reservedBeds.length > 0) {
    alerts.push({
      id: 'reserved-beds-summary',
      severity: 'info',
      icon: 'bookmark_added',
      title: `${reservedBeds.length} reserved bed${reservedBeds.length === 1 ? '' : 's'} awaiting check-in`,
      subtitle: reservedBeds
        .slice(0, 2)
        .map((b) => b.label)
        .join(', '),
      to: '/app/rooms'
    })
  }

  // 6. Executive Suite Hospitality Alerts (Today's Departures & Dirty Rooms)
  if (state.currentProperty?.property_type === 'hospitality' || (state.stays || []).length > 0) {
    const todayIso = (now instanceof Date ? now : new Date(now)).toISOString().slice(0, 10)
    const departuresToday = (state.stays || []).filter(
      (s) => s.status === 'checked_in' && String(s.check_out_date || '').slice(0, 10) === todayIso
    )
    if (departuresToday.length > 0) {
      alerts.push({
        id: 'hospitality-departures-today',
        severity: 'medium',
        icon: 'logout',
        title: `${departuresToday.length} guest check-out${departuresToday.length === 1 ? '' : 's'} due today`,
        subtitle: departuresToday
          .slice(0, 2)
          .map((s) => `${s.guest_name}${s.room_number ? ` (Rm ${s.room_number})` : ''}`)
          .join(', '),
        to: '/app/pos'
      })
    }

    const dirtyRooms = (state.rooms || []).filter((r) => r.housekeeping_status === 'dirty')
    if (dirtyRooms.length > 0) {
      alerts.push({
        id: 'hospitality-dirty-rooms',
        severity: 'info',
        icon: 'cleaning_services',
        title: `${dirtyRooms.length} room${dirtyRooms.length === 1 ? '' : 's'} awaiting housekeeping`,
        subtitle: dirtyRooms
          .slice(0, 3)
          .map((r) => `Room ${r.room_number}`)
          .join(', '),
        to: '/app/rooms'
      })
    }
  }

  return alerts
}
