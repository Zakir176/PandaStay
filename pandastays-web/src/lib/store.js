import { reactive, computed } from 'vue'
import { supabase } from './supabaseClient.js'
import { paymentService } from '../services/paymentService.js'
import { tenantService } from '../services/tenantService.js'
import { propertyService } from '../services/propertyService.js'
import { billingService } from '../services/billingService.js'
import { stayService } from '../services/stayService.js'
import {
  computeTenancyBilling,
  synthesizeMonthlyChargesForTenancy,
  buildWhatsAppReminderLink
} from './billingEngine.js'
import { normalizeDepositState } from './leaseDepositEngine.js'
import {
  isResidentialProperty,
  isHospitalityProperty,
  formatNewSpaceLabel,
  formatNewSpaceShortLabel
} from './propertyTerminology.js'
import { loadCachedPropertyBranding } from './propertyBranding.js'

const getStoredActivePropertyId = () => {
  try {
    return typeof localStorage !== 'undefined' ? localStorage.getItem('pandastays_active_property_id') : null
  } catch {
    return null
  }
}

// Clean-slate state initialized empty until live Supabase data loads
const state = reactive({
  isLiveDbConnected: false,
  isLoading: true,
  hasSynced: false,
  properties: [],
  activePropertyId: getStoredActivePropertyId(),
  currentLandlord: null,
  currentProperty: null,
  rooms: [],
  bedSpaces: [],
  tenants: [],
  tenancies: [],
  payments: [],
  stays: [],
  propertyStaff: [],
  rentCharges: [],
  tenancyBilling: {},
  billingSupported: false,
  reports: [],
  reminderLogs: []
})

export const parseAmountInput = (raw, fallback = 0) => {
  if (typeof raw === 'number') return Number.isFinite(raw) ? raw : fallback
  const cleaned = String(raw ?? '')
    .replace(/zmw|k/gi, '')
    .replace(/[\s,]/g, '')
    .trim()
  if (!cleaned) return fallback
  const num = Number(cleaned)
  return Number.isFinite(num) ? num : fallback
}

let syncInFlight = null

// Async synchronization with Supabase (parallelized + deduplicated so tab switches never reload UI)
export const syncWithSupabase = async ({ silent = false } = {}) => {
  if (syncInFlight) return syncInFlight
  const shouldShowSpinner = !silent && !state.hasSynced
  if (shouldShowSpinner) {
    state.isLoading = true
  }

  syncInFlight = (async () => {
  try {
    const { data: { session } } = await supabase.auth.getSession()
    const user = session?.user || null

    // Do not query authenticated-only tables/views while signed out (prevents 401 console spam)
    if (!user) {
      state.rooms = []
      state.bedSpaces = []
      state.tenants = []
      state.tenancies = []
      state.payments = []
      state.stays = []
      state.propertyStaff = []
      state.rentCharges = []
      state.tenancyBilling = {}
      state.reports = []
      state.properties = []
      state.currentProperty = null
      state.currentLandlord = null
      state.reminderLogs = []
      return
    }

    // 1. Fetch Landlord & Properties in parallel (strictly scoped to signed-in user)
    const [{ data: ownLandlord }, { data: allProps }] = await Promise.all([
      supabase.from('landlords').select('*').eq('id', user.id).maybeSingle(),
      supabase.from('properties').select('*').order('created_at', { ascending: true })
    ])

    const rawProperties = ownLandlord
      ? (allProps || []).filter(p => p.landlord_id === user.id)
      : (allProps || [])
    const properties = rawProperties.map((p) => {
      const cached = loadCachedPropertyBranding(p.id)
      if (!cached) return p
      return {
        ...p,
        logo_url: p.logo_url ?? cached.logo_url ?? null,
        use_custom_receipt_logo:
          typeof p.use_custom_receipt_logo === 'boolean'
            ? p.use_custom_receipt_logo
            : typeof cached.use_custom_receipt_logo === 'boolean'
              ? cached.use_custom_receipt_logo
              : true,
        business_card_config:
          p.business_card_config && Object.keys(p.business_card_config).length > 0
            ? p.business_card_config
            : cached.business_card_config || {}
      }
    })
    state.properties = properties

    if (state.properties.length > 0) {
      const selectedProperty =
        state.properties.find(p => p.id === state.activePropertyId) || state.properties[0]
      state.currentProperty = selectedProperty
      state.activePropertyId = selectedProperty.id
      try {
        if (typeof localStorage !== 'undefined') {
          localStorage.setItem('pandastays_active_property_id', selectedProperty.id)
        }
      } catch {}
      state.isLiveDbConnected = true

      if (ownLandlord && ownLandlord.id === selectedProperty.landlord_id) {
        state.currentLandlord = ownLandlord
      } else {
        const { data: landlords } = await supabase.from('landlords').select('*').eq('id', selectedProperty.landlord_id)
        if (landlords && landlords.length > 0) {
          state.currentLandlord = landlords[0]
        }
      }
    } else {
      state.currentProperty = null
      state.activePropertyId = null
      try {
        if (typeof localStorage !== 'undefined') {
          localStorage.removeItem('pandastays_active_property_id')
        }
      } catch {}
      if (ownLandlord) {
        state.currentLandlord = ownLandlord
        state.isLiveDbConnected = true
        state.rooms = []
        state.bedSpaces = []
        state.tenants = []
        state.tenancies = []
        state.payments = []
        state.stays = []
        state.propertyStaff = []
        state.rentCharges = []
        state.tenancyBilling = {}
        state.reports = []
        state.reminderLogs = []
        // Brand-new landlord with zero properties: stop cleanly so onboarding modal opens on an empty workspace
        return
      }
    }

    const activePropId = state.currentProperty?.id || null
    const isHospitalityMode = isHospitalityProperty(state.currentProperty)

    // 2. Fetch ALL workspace tables in parallel (cuts sequential round-trips down to 1!)
    let roomsQuery = supabase.from('rooms').select('*').order('room_number', { ascending: true })
    if (activePropId) roomsQuery = roomsQuery.eq('property_id', activePropId)

    let reportsQuery = supabase.from('reports').select('*').order('priority_rank', { ascending: true })
    if (activePropId) reportsQuery = reportsQuery.eq('property_id', activePropId)

    const [
      { data: dbRooms },
      { data: dbBeds },
      { data: dbTenants },
      { data: dbTenancies },
      { data: dbPayments },
      billingRes,
      dbReminders,
      { data: dbReports },
      dbStays,
      dbStaff
    ] = await Promise.all([
      roomsQuery,
      supabase.from('bed_spaces').select('*'),
      supabase.from('tenants').select('*'),
      supabase.from('tenancies').select('*'),
      supabase.from('payments').select('*').order('paid_at', { ascending: false }),
      billingService.getRentChargeBalances(),
      billingService.getReminderLogs(),
      reportsQuery,
      isHospitalityMode && activePropId ? stayService.getStaysForProperty(activePropId).catch(() => []) : Promise.resolve([]),
      isHospitalityMode && activePropId ? stayService.getStaffForProperty(activePropId).catch(() => []) : Promise.resolve([])
    ])

    state.rooms = (dbRooms || []).map(r => ({
      id: r.id,
      property_id: r.property_id,
      room_number: r.room_number,
      capacity: r.capacity,
      room_category: r.room_category || 'Standard',
      nightly_rate: Number(r.nightly_rate || 0),
      housekeeping_status: r.housekeeping_status || 'clean',
      status: 'Active'
    }))

    state.stays = (dbStays || []).map(s => {
      const room = state.rooms.find(r => r.id === s.room_id)
      return {
        ...s,
        nightly_rate: Number(s.nightly_rate || 0),
        total_amount: Number(s.total_amount || 0),
        room_number: room?.room_number || '',
        room_category: room?.room_category || 'Standard'
      }
    })
    state.propertyStaff = dbStaff || []

    const activeRoomIds = new Set(state.rooms.map(r => r.id))

    if (dbBeds) {
      let savedReservations = {}
      try {
        savedReservations = JSON.parse(localStorage.getItem('pandastays_reservations') || '{}')
      } catch (e) {}

      const scopedBeds = activePropId
        ? dbBeds.filter(b => activeRoomIds.has(b.room_id))
        : dbBeds

      state.bedSpaces = scopedBeds.map(b => {
        const resInfo = savedReservations[b.id] || {}
        const reservedName = b.reserved_by_name || resInfo.name || null
        const reservedPhone = b.reserved_by_phone || resInfo.phone || null
        const reservedNotes = b.reservation_notes || resInfo.notes || null
        return {
          id: b.id,
          room_id: b.room_id,
          label: b.label,
          shortLabel: b.label.replace(/Bed\s*/i, '').replace(/\s*\(.*\)/, ''),
          rent_amount: Number(b.rent_amount),
          status: b.status,
          tenantId: null,
          tenantName: b.status === 'reserved' ? (reservedName || 'Reserved (Deposit Pending)') : null,
          tenantPhone: b.status === 'reserved' ? reservedPhone : null,
          reservationNotes: b.status === 'reserved' ? reservedNotes : null,
          reservedAt: b.reserved_at || resInfo.reservedAt || null,
          reservedUntil: b.reserved_until || null,
          balanceDue: 0,
          overdueAmount: 0,
          daysOverdue: 0,
          nextDueDate: null
        }
      })
    } else {
      state.bedSpaces = []
    }

    const activeBedIds = new Set(state.bedSpaces.map(b => b.id))

    const scopedTenancies = activePropId
      ? (dbTenancies || []).filter(tc => activeBedIds.has(tc.bed_space_id))
      : (dbTenancies || [])
    state.tenancies = scopedTenancies

    const activeTenantIds = new Set(scopedTenancies.map(tc => tc.tenant_id))

    if (dbTenants) {
      const relevantTenants = activePropId && state.properties.length > 1
        ? dbTenants.filter(t => activeTenantIds.has(t.id))
        : dbTenants

      // Deduplicate tenant records by email or phone, prioritizing the record with an active tenancy or verified ID
      const deduplicatedMap = new Map()

      for (const t of relevantTenants) {
        const key = (t.email || t.phone || t.id).toLowerCase().trim()
        const existing = deduplicatedMap.get(key)
        const hasTenancy = scopedTenancies.some(tc => tc.tenant_id === t.id && tc.status === 'active')
        
        if (!existing) {
          deduplicatedMap.set(key, t)
        } else {
          const existingHasTenancy = scopedTenancies.some(tc => tc.tenant_id === existing.id && tc.status === 'active')
          if ((!existingHasTenancy && hasTenancy) || (!existing.id_number && t.id_number)) {
            deduplicatedMap.set(key, t)
          }
        }
      }

      state.tenants = Array.from(deduplicatedMap.values()).map(t => {
        const activeTenancy = scopedTenancies.find(tc => tc.tenant_id === t.id && tc.status === 'active')
        const fallbackTenancy = activeTenancy || scopedTenancies.find(tc => tc.tenant_id === t.id)
        const bed = state.bedSpaces.find(b => b.id === activeTenancy?.bed_space_id)
        const fallbackBed = bed || state.bedSpaces.find(b => b.id === fallbackTenancy?.bed_space_id)
        if (bed) {
          bed.tenantId = t.id
          bed.tenantName = t.name
          bed.tenantInitials = t.name.split(' ').map(n => n[0]).join('').substring(0, 2).toUpperCase()
          bed.status = 'occupied'
        }
        const dep = normalizeDepositState(fallbackTenancy || {})
        return {
          id: t.id,
          name: t.name,
          email: t.email,
          phone: t.phone,
          id_number: t.id_number,
          emergency_contact_name: t.emergency_contact_name,
          emergency_contact_phone: t.emergency_contact_phone,
          bed_label: fallbackBed?.label || (fallbackTenancy ? 'Bed Space' : 'Unallocated'),
          bed_id: fallbackBed?.id || null,
          room_number: fallbackBed?.label?.match(/\d+/)?.[0] || '',
          rent_amount: Number(fallbackTenancy?.rent_amount ?? fallbackBed?.rent_amount ?? 0),
          start_date: fallbackTenancy?.start_date || null,
          end_date: fallbackTenancy?.end_date || null,
          billing_cycle: fallbackTenancy?.billing_cycle || 'monthly',
          ...dep,
          status: activeTenancy ? 'active' : (fallbackTenancy?.status || 'unassigned'),
          tenancy_id: fallbackTenancy?.id || null
        }
      })

      // Enrich tenancies (both active and ended) for Leases & Security Deposits views
      const tenantsById = new Map((dbTenants || []).map(t => [t.id, t]))
      state.tenancies = [...scopedTenancies]
        .sort((a, b) => {
          if (a.status !== b.status) return a.status === 'active' ? -1 : 1
          return String(b.start_date || '').localeCompare(String(a.start_date || ''))
        })
        .map(tc => {
          const tenantRow = tenantsById.get(tc.tenant_id) || {}
          const bed = state.bedSpaces.find(b => b.id === tc.bed_space_id)
          const room = state.rooms.find(r => r.id === bed?.room_id)
          const dep = normalizeDepositState(tc)
          return {
            ...tc,
            rent_amount: Number(tc.rent_amount ?? bed?.rent_amount ?? 0),
            tenant_name: tenantRow.name || 'Student Tenant',
            tenant_email: tenantRow.email || '',
            tenant_phone: tenantRow.phone || '',
            id_number: tenantRow.id_number || '',
            bed_label: bed?.label || 'Bed Space',
            room_number: room?.room_number || bed?.label?.match(/\d+/)?.[0] || '',
            ...dep
          }
        })
    }

    const activeTenancyIds = new Set(scopedTenancies.map(tc => tc.id))
    const activeStayIds = new Set(state.stays.map(s => s.id))

    // 5. Hydrate Payments (fetched in parallel above — supports both tenancies and lodge stays)
    if (dbPayments) {
      const scopedPayments = activePropId
        ? dbPayments.filter(p => (p.tenancy_id && activeTenancyIds.has(p.tenancy_id)) || (p.stay_id && activeStayIds.has(p.stay_id)))
        : dbPayments

      // needs_review = customer paid but ledger disagrees: show "Under review",
      // never unpaid/partial. Only 'success' payments credit a bed as paid.
      const reviewBedIds = new Set()
      const paidBedIds = new Set()
      state.payments = scopedPayments.map(p => {
        const tenancy = p.tenancy_id ? scopedTenancies.find(tc => tc.id === p.tenancy_id) : null
        const stay = p.stay_id ? state.stays.find(s => s.id === p.stay_id) : null
        const tenant = tenancy ? state.tenants.find(t => t.id === tenancy?.tenant_id) : null
        const bed = tenancy ? state.bedSpaces.find(b => b.id === tenancy?.bed_space_id) : null
        if (bed) {
          if (p.status === 'success') paidBedIds.add(bed.id)
          if (p.status === 'needs_review') reviewBedIds.add(bed.id)
        }
        return {
          id: p.id,
          tenancy_id: p.tenancy_id || null,
          stay_id: p.stay_id || null,
          recorded_by: p.recorded_by || null,
          tenant_name: stay ? stay.guest_name : (tenant?.name || 'Student Tenant'),
          bed_label: stay
            ? `Room ${stay.room_number || ''} (${stay.room_category || 'Standard'})`.trim()
            : (bed?.label || 'Bed Space'),
          check_in_date: stay?.check_in_date || null,
          check_out_date: stay?.check_out_date || null,
          nights: stay?.nights || null,
          amount: Number(p.amount),
          paid_at: p.paid_at?.substring(0, 16).replace('T', ' ') || '',
          method: p.method,
          method_label: p.method === 'momo_mtn' ? 'MTN MoMo' : p.method === 'momo_airtel' ? 'Airtel Money' : p.method === 'momo_zamtel' ? 'Zamtel Kwacha' : p.method === 'cash' ? 'Cash' : p.method === 'bank_transfer' ? 'Bank Transfer' : 'Card',
          gateway_reference: p.gateway_reference,
          status: p.status,
          receipt_number: p.receipt_number,
          verification_token: p.verification_token
        }
      })
      state.bedSpaces.forEach(b => {
        if (reviewBedIds.has(b.id)) {
          b.paymentStatus = 'under_review'
        } else if (paidBedIds.has(b.id)) {
          b.paymentStatus = 'paid'
        }
      })
    }

    // 5b. Monthly Billing Engine (FIFO allocation against rent_charges or synthesized monthly schedule)
    const { charges: dbCharges, supported: billingSupported } = billingRes || { charges: [], supported: false }
    state.billingSupported = billingSupported
    state.tenancyBilling = {}
    const scopedCharges = activePropId
      ? dbCharges.filter(c => activeTenancyIds.has(c.tenancy_id))
      : dbCharges

    const allEvaluatedCharges = []
    for (const tenancy of scopedTenancies.filter(tc => tc.status === 'active')) {
      const tenancyPayments = state.payments.filter(p => p.tenancy_id === tenancy.id)
      const explicitCharges = scopedCharges.filter(c => c.tenancy_id === tenancy.id)
      const sourceCharges = explicitCharges.length > 0
        ? explicitCharges
        : synthesizeMonthlyChargesForTenancy(tenancy)

      const billing = computeTenancyBilling({
        charges: sourceCharges,
        payments: tenancyPayments
      })

      state.tenancyBilling[tenancy.id] = billing
      allEvaluatedCharges.push(...billing.charges)

      const bed = state.bedSpaces.find(b => b.id === tenancy.bed_space_id)
      const tenant = state.tenants.find(t => t.id === tenancy.tenant_id)
      if (bed) {
        bed.paymentStatus = billing.billingStatus
        bed.balanceDue = billing.totalBalanceDue
        bed.overdueAmount = billing.overdueAmount
        bed.daysOverdue = billing.maxDaysOverdue
        bed.nextDueDate = billing.nextDueDate
        bed.creditBalance = billing.creditBalance
      }
      if (tenant) {
        tenant.billingStatus = billing.billingStatus
        tenant.balanceDue = billing.totalBalanceDue
        tenant.overdueAmount = billing.overdueAmount
        tenant.daysOverdue = billing.maxDaysOverdue
        tenant.nextDueDate = billing.nextDueDate
        tenant.creditBalance = billing.creditBalance
      }
    }
    state.rentCharges = allEvaluatedCharges

    // 5c. Hydrate persisted reminder logs (fetched in parallel above)
    if (dbReminders && dbReminders.length > 0) {
      const scopedReminders = activePropId
        ? dbReminders.filter(r => activeTenancyIds.has(r.tenancy_id))
        : dbReminders
      state.reminderLogs = scopedReminders.map(r => {
        const tenancy = scopedTenancies.find(tc => tc.id === r.tenancy_id)
        const tenant = state.tenants.find(t => t.id === tenancy?.tenant_id)
        const bed = state.bedSpaces.find(b => b.id === tenancy?.bed_space_id)
        return {
          id: r.id,
          tenancy_id: r.tenancy_id,
          tenant_name: tenant?.name || 'Resident',
          phone: tenant?.phone || '',
          bed_label: bed?.label || 'Bed Space',
          sent_at: r.sent_at?.substring(0, 16).replace('T', ' ') || '',
          channel: r.channel,
          reminder_type: r.reminder_type,
          delivery_status: r.delivery_status
        }
      })
    }

    // 6. Hydrate Reports (fetched in parallel above)
    if (dbReports) {
      state.reports = dbReports.map(r => {
        const matchedTenant = state.tenants.find(t => t.id === r.tenant_id)
        return {
          id: r.id,
          property_id: r.property_id,
          tenant_name: matchedTenant?.name || 'Tenant',
          tenant_phone: matchedTenant?.phone || '',
          room_number: matchedTenant?.room_number || '',
          description: r.description,
          category: r.category,
          status: r.status,
          priority_rank: r.priority_rank,
          created_at: r.created_at?.substring(0, 16).replace('T', ' ') || ''
        }
      })
    } else {
      state.reports = []
    }
  } catch (err) {
    console.warn('Supabase sync note:', err)
  } finally {
    state.isLoading = false
    state.hasSynced = true
    syncInFlight = null
  }
  })()

  return syncInFlight
}

// Auto-trigger sync on load
syncWithSupabase()

// Computed rooms with their respective bed spaces attached
export const roomsWithBeds = computed(() => {
  return state.rooms.map(room => {
    const beds = state.bedSpaces.filter(b => b.room_id === room.id)
    return {
      ...room,
      beds
    }
  })
})

// Occupancy stats
export const occupancyStats = computed(() => {
  const totalBeds = state.bedSpaces.length
  const occupiedBeds = state.bedSpaces.filter(b => b.status === 'occupied').length
  const vacantBeds = state.bedSpaces.filter(b => b.status === 'vacant').length
  const reservedBeds = state.bedSpaces.filter(b => b.status === 'reserved').length
  const percentage = totalBeds > 0 ? Math.round((occupiedBeds / totalBeds) * 100) : 0

  const totalRentCollected = state.payments
    .filter(p => p.status === 'success')
    .reduce((sum, p) => sum + Number(p.amount), 0)

  const overdueBedSpaces = state.bedSpaces
    .filter(b => b.status === 'occupied' && (b.paymentStatus === 'overdue' || b.paymentStatus === 'partial' || (b.balanceDue || 0) > 0))

  const strictlyOverdueBeds = state.bedSpaces
    .filter(b => b.status === 'occupied' && b.paymentStatus === 'overdue')

  const overdueRent = overdueBedSpaces
    .reduce((sum, b) => sum + Number(b.balanceDue || b.overdueAmount || 0), 0)

  const strictlyOverdueAmount = strictlyOverdueBeds
    .reduce((sum, b) => sum + Number(b.overdueAmount || b.balanceDue || 0), 0)

  return {
    totalBeds,
    occupiedBeds,
    vacantBeds,
    reservedBeds,
    percentage,
    totalRentCollected,
    overdueRent,
    strictlyOverdueAmount,
    overdueTenantCount: strictlyOverdueBeds.length,
    outstandingTenantCount: overdueBedSpaces.length
  }
})

export const topPriorityReport = computed(() => {
  return state.reports.find(r => r.status !== 'resolved') || null
})

export const termProgress = computed(() => {
  const activeTenancies = state.tenancies.filter(t => t.status === 'active' && t.start_date && t.end_date)

  if (activeTenancies.length === 0) {
    return { hasData: false, percentage: 0, daysElapsed: 0, totalDays: 0 }
  }

  const starts = activeTenancies.map(t => new Date(t.start_date).getTime())
  const ends = activeTenancies.map(t => new Date(t.end_date).getTime())
  const termStart = new Date(Math.min(...starts))
  const termEnd = new Date(Math.max(...ends))
  const now = new Date()

  const totalDays = Math.max(1, Math.round((termEnd - termStart) / 86400000))
  const daysElapsed = Math.min(totalDays, Math.max(0, Math.round((now - termStart) / 86400000)))
  const percentage = Math.round((daysElapsed / totalDays) * 100)

  return { hasData: true, percentage, daysElapsed, totalDays }
})

// Actions
export const useStore = () => {
  // Create a new property for the authenticated landlord
  const createProperty = async ({ name, address, propertyType = 'boarding_house' }) => {
    const { data: { user } } = await supabase.auth.getUser()
    const landlordId = state.currentLandlord?.id || user?.id
    if (!landlordId) {
      throw new Error('You must be signed in as a landlord to create a property.')
    }

    const created = await propertyService.createProperty(landlordId, { name, address, propertyType })
    state.properties = [...state.properties, created]
    state.currentProperty = created
    state.activePropertyId = created.id
    state.isLiveDbConnected = true
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem('pandastays_active_property_id', created.id)
      }
    } catch {}
    await syncWithSupabase()
    return created
  }

  // Switch active property (multi-property landlord support)
  const switchProperty = async (propertyId) => {
    const target = state.properties.find(p => p.id === propertyId)
    if (!target) return null
    state.activePropertyId = target.id
    state.currentProperty = target
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem('pandastays_active_property_id', target.id)
      }
    } catch {}
    await syncWithSupabase()
    return target
  }

  // Ensure property exists (never fabricates demo property names)
  const ensureProperty = async (propertyData = null) => {
    if (state.currentProperty?.id) return state.currentProperty

    const { data: { user } } = await supabase.auth.getUser()
    const landlordId = state.currentLandlord?.id || user?.id
    if (!landlordId) {
      throw new Error('You must be signed in as a landlord first.')
    }

    const property = await propertyService.ensureProperty(landlordId, propertyData)
    if (!state.properties.some(p => p.id === property.id)) {
      state.properties = [...state.properties, property]
    }
    state.currentProperty = property
    state.activePropertyId = property.id
    state.isLiveDbConnected = true
    return state.currentProperty
  }

  // Add Room (boarding house) or Whole Unit / Flat (residential) and generate rentable space(s)
  const addRoomWithBeds = async (roomData) => {
    await ensureProperty()
    const propertyId = state.currentProperty.id
    const residential = isResidentialProperty(state.currentProperty)
    const effectiveCapacity = residential ? 1 : Math.max(1, Number(roomData.capacity) || 1)

    const { data: dbRoom } = await supabase.from('rooms').insert({
      property_id: propertyId,
      room_number: roomData.roomNumber,
      capacity: effectiveCapacity
    }).select().single()

    const roomId = dbRoom?.id || `room-${Date.now()}`
    state.rooms.push({
      id: roomId,
      property_id: propertyId,
      room_number: roomData.roomNumber,
      capacity: effectiveCapacity,
      status: 'Vacant'
    })

    // Generate rentable space(s) at the exact rent entered by the landlord (no hidden surcharge)
    const exactRent = parseAmountInput(roomData.bedRent, 0)
    for (let i = 0; i < effectiveCapacity; i++) {
      const label = formatNewSpaceLabel(roomData.roomNumber, i, state.currentProperty)
      const shortLabel = formatNewSpaceShortLabel(roomData.roomNumber, i, state.currentProperty)
      const rentAmount = exactRent

      const { data: dbBed } = await supabase.from('bed_spaces').insert({
        room_id: roomId,
        label: label,
        rent_amount: rentAmount,
        status: 'vacant'
      }).select().single()

      state.bedSpaces.push({
        id: dbBed?.id || `bed-${Date.now()}-${i}`,
        room_id: roomId,
        label: label,
        shortLabel,
        rent_amount: rentAmount,
        status: 'vacant',
        tenantId: null,
        tenantName: null
      })
    }
  }

  // Update Room and adjust Bed-Spaces
  const updateRoom = async ({ roomId, roomNumber, capacity, bedUpdates = [] }) => {
    const targetRoom = state.rooms.find(r => r.id === roomId)
    if (!targetRoom) return

    const oldRoomNumber = targetRoom.room_number
    targetRoom.room_number = roomNumber
    targetRoom.capacity = Number(capacity)

    try {
      await supabase.from('rooms').update({
        room_number: roomNumber,
        capacity: Number(capacity)
      }).eq('id', roomId)
    } catch (err) {
      console.warn('Supabase update room note:', err.message)
    }

    // Handle bed updates (labels and rent amounts)
    const roomBeds = state.bedSpaces.filter(b => b.room_id === roomId)

    for (const bed of roomBeds) {
      const update = bedUpdates.find(u => u.id === bed.id)
      let newLabel = bed.label
      let newRent = Number(bed.rent_amount)

      if (update) {
        newLabel = update.label || newLabel
        newRent = Number(update.rent_amount || newRent)
      } else if (oldRoomNumber !== roomNumber && bed.label.includes(oldRoomNumber)) {
        newLabel = bed.label.replace(oldRoomNumber, roomNumber)
      }

      bed.label = newLabel
      bed.shortLabel = newLabel.replace(/Bed\s*/i, '').replace(/\s*\(.*\)/, '')
      bed.rent_amount = newRent

      try {
        await supabase.from('bed_spaces').update({
          label: newLabel,
          rent_amount: newRent
        }).eq('id', bed.id)
      } catch (err) {
        console.warn('Supabase update bed note:', err.message)
      }
    }

    // Handle capacity adjustments
    const newCapacity = Number(capacity)
    const currentBedCount = roomBeds.length

    if (newCapacity > currentBedCount) {
      const defaultRent = roomBeds[0]?.rent_amount || 2500
      for (let i = currentBedCount; i < newCapacity; i++) {
        const letter = String.fromCharCode(65 + i)
        const label = `Bed ${roomNumber}-${letter}`
        const tempBedId = crypto.randomUUID ? crypto.randomUUID() : `bed-${Date.now()}-${i}`

        try {
          const { data: dbBed } = await supabase.from('bed_spaces').insert({
            id: tempBedId,
            room_id: roomId,
            label: label,
            rent_amount: defaultRent,
            status: 'vacant'
          }).select().single()

          state.bedSpaces.push({
            id: dbBed?.id || tempBedId,
            room_id: roomId,
            label: label,
            shortLabel: `${roomNumber}${letter}`,
            rent_amount: defaultRent,
            status: 'vacant',
            tenantId: null,
            tenantName: null
          })
        } catch (err) {
          console.warn('Supabase insert extra bed note:', err.message)
          state.bedSpaces.push({
            id: tempBedId,
            room_id: roomId,
            label: label,
            shortLabel: `${roomNumber}${letter}`,
            rent_amount: defaultRent,
            status: 'vacant',
            tenantId: null,
            tenantName: null
          })
        }
      }
    } else if (newCapacity < currentBedCount) {
      const excessCount = currentBedCount - newCapacity
      const vacantBeds = roomBeds.filter(b => b.status === 'vacant')
      const bedsToRemove = vacantBeds.slice(-excessCount)

      for (const b of bedsToRemove) {
        try {
          await supabase.from('bed_spaces').delete().eq('id', b.id)
        } catch (err) {
          console.warn('Supabase delete bed note:', err.message)
        }
        const idx = state.bedSpaces.findIndex(item => item.id === b.id)
        if (idx !== -1) state.bedSpaces.splice(idx, 1)
      }
    }

    return targetRoom
  }

  // Delete Room and cascade-remove its Bed-Spaces
  const deleteRoom = async (roomId) => {
    const roomBeds = state.bedSpaces.filter(b => b.room_id === roomId)
    const occupiedBeds = roomBeds.filter(b => b.status === 'occupied')

    if (occupiedBeds.length > 0) {
      throw new Error(`Cannot delete room with active tenants (${occupiedBeds.map(b => b.tenantName).join(', ')}). Please vacate or reassign tenants first.`)
    }

    // Clear reservations from localStorage if any
    try {
      const saved = JSON.parse(localStorage.getItem('pandastays_reservations') || '{}')
      roomBeds.forEach(b => {
        delete saved[b.id]
      })
      localStorage.setItem('pandastays_reservations', JSON.stringify(saved))
    } catch (e) {}

    // Delete from Supabase
    try {
      await supabase.from('bed_spaces').delete().eq('room_id', roomId)
      await supabase.from('rooms').delete().eq('id', roomId)
    } catch (err) {
      console.warn('Supabase delete room note:', err.message)
    }

    // Remove from local reactive state
    state.bedSpaces = state.bedSpaces.filter(b => b.room_id !== roomId)
    const roomIdx = state.rooms.findIndex(r => r.id === roomId)
    if (roomIdx !== -1) {
      state.rooms.splice(roomIdx, 1)
    }

    return { success: true }
  }

  // Onboard Tenant & assign to Bed-Space.
  // All validation and DB writes live in tenantService; any error propagates to the caller
  // (no local-only tenants are ever invented).
  const onboardTenant = async (tenantData) => {
    const result = await tenantService.onboardTenant({
      name: tenantData.name,
      email: tenantData.email,
      phone: tenantData.phone,
      idNumber: tenantData.idNumber,
      emergencyName: tenantData.emergencyName,
      emergencyPhone: tenantData.emergencyPhone,
      bedSpaceId: tenantData.bedSpaceId,
      rentAmount: tenantData.rentAmount
    })
    const { tenantId, tenancyId, tenancy, tenant } = result

    if (tenancy) {
      state.tenancies.push(tenancy)
    }

    const targetBed = state.bedSpaces.find(b => b.id === tenantData.bedSpaceId)
    if (targetBed) {
      targetBed.status = 'occupied'
      targetBed.tenantId = tenantId
      targetBed.tenantName = tenant.name
      targetBed.tenantInitials = tenant.name.split(' ').map(n=>n[0]).join('').substring(0, 2).toUpperCase()
      targetBed.paymentStatus = 'paid'
    }

    const initialDeposit = normalizeDepositState({
      deposit_amount: Number(tenantData.depositAmount || 0),
      deposit_status: Number(tenantData.depositAmount || 0) > 0 ? 'held' : 'none'
    })
    const startDate = tenantData.startDate || new Date().toISOString().slice(0, 10)
    const rentAmount = Number(tenantData.rentAmount || targetBed?.rent_amount || 0)

    const newOrUpdatedTenant = {
      id: tenantId,
      name: tenant.name,
      email: tenant.email,
      phone: tenant.phone,
      id_number: tenant.id_number,
      emergency_contact_name: tenant.emergency_contact_name,
      emergency_contact_phone: tenant.emergency_contact_phone,
      bed_label: targetBed?.label || 'Bed Space',
      bed_id: tenantData.bedSpaceId,
      room_number: targetBed?.label?.match(/\d+/)?.[0] || '',
      rent_amount: rentAmount,
      start_date: startDate,
      end_date: tenantData.endDate || null,
      billing_cycle: tenantData.billingCycle || 'monthly',
      ...initialDeposit,
      status: 'active',
      tenancy_id: tenancyId
    }

    const existingIdx = state.tenants.findIndex(t => t.id === tenantId)
    if (existingIdx !== -1) {
      state.tenants[existingIdx] = newOrUpdatedTenant
    } else {
      state.tenants.push(newOrUpdatedTenant)
    }

    state.tenancies.unshift({
      id: tenancyId,
      tenant_id: tenantId,
      bed_space_id: tenantData.bedSpaceId,
      start_date: startDate,
      end_date: tenantData.endDate || null,
      rent_amount: rentAmount,
      billing_cycle: tenantData.billingCycle || 'monthly',
      status: 'active',
      tenant_name: tenant.name,
      tenant_email: tenant.email,
      tenant_phone: tenant.phone,
      id_number: tenant.id_number,
      bed_label: targetBed?.label || 'Bed Space',
      room_number: targetBed?.label?.match(/\d+/)?.[0] || '',
      ...initialDeposit
    })

    // If bed was previously reserved, clear its reservation entry
    try {
      const saved = JSON.parse(localStorage.getItem('pandastays_reservations') || '{}')
      delete saved[tenantData.bedSpaceId]
      localStorage.setItem('pandastays_reservations', JSON.stringify(saved))
    } catch (e) {}

    return { tenantId, tenancyId }
  }

  // Reserve Bed-Space (persists reservation metadata to Supabase bed_spaces columns)
  const reserveBedSpace = async ({ bedSpaceId, studentName, studentPhone, notes, reservedUntil = null }) => {
    const cleanName = (studentName || '').trim() || 'Reserved (Deposit Pending)'
    const cleanPhone = (studentPhone || '').trim() || null
    const cleanNotes = (notes || '').trim() || null
    const reservedAt = new Date().toISOString()

    // Attempt full DB persistence (requires 20261203_reservations_and_reminders.sql);
    // fall back to status-only update if columns are not yet migrated on remote DB.
    const { error: fullErr } = await supabase
      .from('bed_spaces')
      .update({
        status: 'reserved',
        reserved_by_name: cleanName,
        reserved_by_phone: cleanPhone,
        reservation_notes: cleanNotes,
        reserved_at: reservedAt,
        reserved_until: reservedUntil
      })
      .eq('id', bedSpaceId)

    if (fullErr) {
      const { error: fallbackErr } = await supabase
        .from('bed_spaces')
        .update({ status: 'reserved' })
        .eq('id', bedSpaceId)
      if (fallbackErr) console.warn('Supabase reserve note:', fallbackErr.message)
    }

    const targetBed = state.bedSpaces.find(b => b.id === bedSpaceId)
    if (targetBed) {
      targetBed.status = 'reserved'
      targetBed.tenantName = cleanName
      targetBed.tenantPhone = cleanPhone
      targetBed.reservationNotes = cleanNotes
      targetBed.reservedAt = reservedAt
      targetBed.reservedUntil = reservedUntil
      targetBed.paymentStatus = 'unpaid'
    }

    // Mirror locally only as fallback for pre-migration environments
    try {
      const saved = JSON.parse(localStorage.getItem('pandastays_reservations') || '{}')
      saved[bedSpaceId] = {
        name: cleanName,
        phone: cleanPhone || '',
        notes: cleanNotes || '',
        reservedAt
      }
      localStorage.setItem('pandastays_reservations', JSON.stringify(saved))
    } catch (e) {}

    return { success: true, bed: targetBed, persistedToDb: !fullErr }
  }

  // Release Bed-Space back to vacant and clear reservation metadata in Supabase
  const releaseBedSpace = async (bedSpaceId) => {
    const { error: fullErr } = await supabase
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

    if (fullErr) {
      const { error: fallbackErr } = await supabase
        .from('bed_spaces')
        .update({ status: 'vacant' })
        .eq('id', bedSpaceId)
      if (fallbackErr) console.warn('Supabase release note:', fallbackErr.message)
    }

    const targetBed = state.bedSpaces.find(b => b.id === bedSpaceId)
    if (targetBed) {
      targetBed.status = 'vacant'
      targetBed.tenantId = null
      targetBed.tenantName = null
      targetBed.tenantPhone = null
      targetBed.reservationNotes = null
      targetBed.reservedAt = null
      targetBed.reservedUntil = null
      targetBed.paymentStatus = null
    }

    try {
      const saved = JSON.parse(localStorage.getItem('pandastays_reservations') || '{}')
      delete saved[bedSpaceId]
      localStorage.setItem('pandastays_reservations', JSON.stringify(saved))
    } catch (e) {}

    return { success: true }
  }

  // Record Payment — routed exclusively through backend service role endpoint (RLS rejects client direct insert)
  const recordPayment = async (paymentData) => {
    // Resolve tenancy_id strictly
    let tenancyId = paymentData.tenancyId
    if (!tenancyId && paymentData.tenantName) {
      const matchingTenant = state.tenants.find(t => t.name === paymentData.tenantName || t.id === paymentData.tenantId)
      tenancyId = matchingTenant?.tenancy_id
    }
    if (!tenancyId) {
      throw new Error('Explicit tenancy_id is required to record a payment')
    }

    const refNum = paymentData.reference || `PS-MANUAL-${Date.now().toString(36)}`

    const paymentResult = await paymentService.recordPayment({
      tenancyId,
      amount: Number(paymentData.amount),
      method: paymentData.paymentMethod || 'momo_mtn',
      methodLabel: paymentData.paymentMethodLabel || 'MTN MoMo',
      reference: refNum
    })

    const returned = Array.isArray(paymentResult) ? paymentResult[0] : paymentResult
    const newPayment = {
      id: returned.id,
      tenant_name: paymentData.tenantName || 'Tenant',
      bed_label: paymentData.bedLabel || 'Bed Space',
      amount: Number(returned.amount),
      paid_at: returned.paid_at?.substring(0, 16).replace('T', ' ') || '',
      method: returned.method,
      method_label: paymentData.paymentMethodLabel || 'MTN MoMo',
      gateway_reference: returned.gateway_reference,
      status: returned.status || 'success',
      receipt_number: returned.receipt_number,
      verification_token: returned.verification_token
    }

    state.payments.unshift(newPayment)

    const targetBed = state.bedSpaces.find(b => b.id === paymentData.bedId || b.tenantName === paymentData.tenantName)
    if (targetBed) {
      targetBed.paymentStatus = 'paid'
      targetBed.balanceDue = 0
    }

    return newPayment
  }

  // Add Report
  const addReport = async (reportData) => {
    await ensureProperty()
    const maxRank = state.reports.reduce((max, r) => Math.max(max, r.priority_rank || 0), 0)

    if (!state.currentProperty?.id) {
      throw new Error('Please create your property first before logging maintenance issues.')
    }

    const tenantId = reportData.tenantId || state.tenants[0]?.id || null
    const { data: dbReport, error: reportError } = await supabase.from('reports').insert({
      property_id: state.currentProperty.id,
      ...(tenantId ? { tenant_id: tenantId } : {}),
      description: reportData.description,
      category: reportData.category || 'General',
      status: 'open',
      priority_rank: maxRank + 1
    }).select().single()

    if (reportError) throw reportError

    const newReport = {
      id: dbReport.id,
      property_id: state.currentProperty.id,
      tenant_name: reportData.tenantName || state.tenants[0]?.name || 'Tenant',
      tenant_phone: reportData.phone || state.tenants[0]?.phone || '',
      room_number: reportData.roomNumber || state.tenants[0]?.room_number || '',
      description: reportData.description,
      category: reportData.category || 'General',
      photo_url: null,
      status: 'open',
      priority_rank: maxRank + 1,
      created_at: new Date().toISOString().replace('T', ' ').substring(0, 16)
    }

    state.reports.push(newReport)
    return newReport
  }

  const reorderReport = async (reportId, direction) => {
    const index = state.reports.findIndex(r => r.id === reportId)
    if (index === -1) return
    const targetIndex = direction === 'up' ? index - 1 : index + 1
    if (targetIndex < 0 || targetIndex >= state.reports.length) return

    const temp = state.reports[index]
    state.reports[index] = state.reports[targetIndex]
    state.reports[targetIndex] = temp

    state.reports.forEach((r, idx) => {
      r.priority_rank = idx + 1
    })
  }

  const updateReportStatus = async (reportId, newStatus) => {
    const report = state.reports.find(r => r.id === reportId)
    if (report) {
      report.status = newStatus
      await supabase.from('reports').update({ status: newStatus }).eq('id', reportId)
    }
  }

  // Generate monthly rent charges for all active tenancies in Supabase
  const generateMonthlyBills = async ({ billingMonth = new Date(), dueDay = 5 } = {}) => {
    const count = await billingService.generateMonthlyCharges({ billingMonth, dueDay })
    await syncWithSupabase()
    return count
  }

  // Add a utility or extra charge (Water, ZESCO, Garbage, Security, etc.) to a tenancy's FIFO ledger
  const addUtilityCharge = async ({ tenancyId, chargeType = 'water', amountDue, billingMonth, dueDate, description }) => {
    const created = await billingService.createCharge({
      tenancyId,
      chargeType,
      amountDue,
      billingMonth,
      dueDate,
      description
    })
    await syncWithSupabase()
    return created
  }

  // Soft-void an existing rent charge
  const voidRentCharge = async (chargeId, reason = 'Adjusted by landlord') => {
    const result = await billingService.voidCharge(chargeId, reason)
    await syncWithSupabase()
    return result
  }

  // One-tap WhatsApp reminder: opens pre-filled wa.me link and persists record to reminder_log
  const triggerWhatsAppReminder = async (tenant, { openWindow = true } = {}) => {
    const bedLabel = tenant.bed_label || tenant.bedLabel || 'Bed Space'
    const balanceDue = Number(tenant.balanceDue ?? tenant.overdueAmount ?? 0)
    const daysOverdue = Number(tenant.daysOverdue || 0)
    const reminderType = daysOverdue > 0 ? 'overdue' : 'upcoming'
    const origin = typeof window !== 'undefined' ? window.location.origin : ''
    const checkoutUrl = origin ? `${origin}/pay` : ''

    const whatsappUrl = buildWhatsAppReminderLink({
      phone: tenant.phone,
      tenantName: tenant.name,
      propertyName: state.currentProperty?.name || '',
      bedLabel,
      balanceDue,
      dueDate: tenant.nextDueDate || null,
      daysOverdue,
      checkoutUrl
    })

    if (openWindow && whatsappUrl && typeof window !== 'undefined') {
      window.open(whatsappUrl, '_blank', 'noopener,noreferrer')
    }

    const matchedTenant = state.tenants.find(t => t.id === tenant.id || t.name === tenant.name)
    const tenancyId = tenant.tenancy_id || matchedTenant?.tenancy_id || null

    const savedLog = tenancyId
      ? await billingService.logReminder({
          tenancyId,
          channel: 'whatsapp',
          reminderType,
          deliveryStatus: 'delivered'
        })
      : null

    const newReminder = {
      id: savedLog?.id || `rem-${Date.now()}`,
      tenancy_id: tenancyId,
      tenant_name: tenant.name,
      phone: tenant.phone,
      bed_label: bedLabel,
      sent_at: (savedLog?.sent_at || new Date().toISOString()).replace('T', ' ').substring(0, 16),
      channel: 'whatsapp',
      reminder_type: reminderType,
      delivery_status: 'delivered',
      whatsappUrl
    }
    state.reminderLogs.unshift(newReminder)
    return newReminder
  }

  // Renew an active tenancy in Supabase and resync live state
  const renewLeaseTenancy = async (tenancyId, { newEndDate, newRentAmount = null } = {}) => {
    const updated = await tenantService.renewTenancy(tenancyId, { newEndDate, newRentAmount })
    await syncWithSupabase()
    return updated
  }

  // End a tenancy in Supabase, release its bed-space to vacant, and resync live state
  const endLeaseTenancy = async (tenancyId, bedSpaceId, { endDate = new Date().toISOString().slice(0, 10) } = {}) => {
    const updated = await tenantService.endTenancy(tenancyId, bedSpaceId, { endDate })
    await syncWithSupabase()
    return updated
  }

  // Record a security deposit held in escrow in Supabase and resync live state
  const recordTenancyDeposit = async (tenancyId, { depositAmount }) => {
    const updated = await tenantService.recordDeposit(tenancyId, { depositAmount })
    await syncWithSupabase()
    return updated
  }

  // Process a security deposit refund (with optional deductions) in Supabase and resync live state
  const refundTenancyDeposit = async (tenancyId, payload) => {
    const result = await tenantService.processDepositRefund(tenancyId, payload)
    await syncWithSupabase()
    return result
  }

  // Update a tenant's profile fields (Name, Email, Phone, NRC, Emergency Contact)
  const updateTenantProfile = async (tenantId, payload) => {
    const updated = await tenantService.updateTenant(tenantId, payload)
    const idx = state.tenants.findIndex((t) => t.id === tenantId)
    if (idx !== -1 && updated) {
      state.tenants[idx] = {
        ...state.tenants[idx],
        name: updated.name,
        email: updated.email,
        phone: updated.phone,
        id_number: updated.id_number,
        emergency_contact_name: updated.emergency_contact_name,
        emergency_contact_phone: updated.emergency_contact_phone
      }
    }
    state.bedSpaces.forEach((b) => {
      if (b.tenantId === tenantId && updated) {
        b.tenantName = updated.name
        b.tenantPhone = updated.phone
        b.tenantInitials = updated.name
          .split(' ')
          .map((n) => n[0])
          .join('')
          .substring(0, 2)
          .toUpperCase()
      }
    })
    await syncWithSupabase({ silent: true })
    return updated
  }

  // Vacate a tenant from their current bed/unit cleanly (ends active tenancy + releases bed/unit)
  const vacateTenant = async ({ tenancyId, bedSpaceId, tenantId, endDate = new Date().toISOString().slice(0, 10) } = {}) => {
    let resolvedTenancyId = tenancyId
    let resolvedBedId = bedSpaceId

    if (!resolvedTenancyId && tenantId) {
      const activeTc = state.tenancies.find((tc) => tc.tenant_id === tenantId && tc.status === 'active')
      if (activeTc) {
        resolvedTenancyId = activeTc.id
        resolvedBedId = resolvedBedId || activeTc.bed_space_id
      }
    }
    if (!resolvedTenancyId && resolvedBedId) {
      const activeTc = state.tenancies.find((tc) => tc.bed_space_id === resolvedBedId && tc.status === 'active')
      if (activeTc) {
        resolvedTenancyId = activeTc.id
      }
    }

    if (resolvedTenancyId) {
      await tenantService.endTenancy(resolvedTenancyId, resolvedBedId, { endDate })
    } else if (resolvedBedId) {
      await tenantService.releaseBed(resolvedBedId)
    } else {
      throw new Error('Could not find an active tenancy or occupied unit to vacate.')
    }

    await syncWithSupabase({ silent: true })
    return { success: true, tenancyId: resolvedTenancyId, bedSpaceId: resolvedBedId }
  }

  // Delete an erroneous/unassigned tenant profile (no active tenancy or payment history)
  const deleteTenantProfile = async (tenantId) => {
    const hasActiveTenancy = state.tenancies.some((tc) => tc.tenant_id === tenantId && tc.status === 'active')
    if (hasActiveTenancy) {
      throw new Error('This tenant still occupies a unit. Vacate them first before deleting the profile.')
    }
    await tenantService.deleteTenant(tenantId)
    state.tenants = state.tenants.filter((t) => t.id !== tenantId)
    await syncWithSupabase({ silent: true })
    return { success: true }
  }

  // ─── Executive Suite (Hospitality / Lodge POS) Actions ───
  const checkInGuest = async (payload) => {
    const propertyId = payload.property_id || state.currentProperty?.id
    if (!propertyId) throw new Error('No active property selected.')
    const res = await stayService.checkInGuest({ ...payload, property_id: propertyId })
    await syncWithSupabase({ silent: true })
    return res
  }

  const recordStayPayment = async (stayId, payload) => {
    const res = await stayService.recordStayPayment(stayId, payload)
    await syncWithSupabase({ silent: true })
    return res
  }

  const checkOutGuest = async (stayId) => {
    const res = await stayService.checkOutGuest(stayId)
    await syncWithSupabase({ silent: true })
    return res
  }

  const updateRoomHousekeeping = async (roomId, housekeepingStatus) => {
    const res = await stayService.updateRoomHousekeeping(roomId, housekeepingStatus)
    const target = state.rooms.find(r => r.id === roomId)
    if (target) target.housekeeping_status = housekeepingStatus
    await syncWithSupabase({ silent: true })
    return res
  }

  const addLodgeRoom = async ({ room_number, room_category = 'Standard', nightly_rate = 0, capacity = 2 }) => {
    const propertyId = state.currentProperty?.id
    if (!propertyId) throw new Error('No active property selected.')
    const created = await stayService.createLodgeRoom(propertyId, {
      room_number,
      room_category,
      nightly_rate: parseAmountInput(nightly_rate, 0),
      capacity
    })
    await syncWithSupabase({ silent: true })
    return created
  }

  const updateLodgeRoom = async (roomId, patch) => {
    const cleanPatch = { ...patch }
    if (cleanPatch.nightly_rate !== undefined) {
      cleanPatch.nightly_rate = parseAmountInput(cleanPatch.nightly_rate, 0)
    }
    const updated = await stayService.updateLodgeRoom(roomId, cleanPatch)
    await syncWithSupabase({ silent: true })
    return updated
  }

  const addStaffMember = async ({ name, email, phone = '', role = 'receptionist' }) => {
    const propertyId = state.currentProperty?.id
    if (!propertyId) throw new Error('No active property selected.')
    const res = await stayService.addStaff(propertyId, { name, email, phone, role })
    await syncWithSupabase({ silent: true })
    return res.staff
  }

  const updateStaffMember = async (staffId, patch) => {
    const res = await stayService.updateStaff(staffId, patch)
    await syncWithSupabase({ silent: true })
    return res.staff
  }

  const deleteStaffMember = async (staffId) => {
    await stayService.deleteStaff(staffId)
    await syncWithSupabase({ silent: true })
    return { success: true }
  }

  const updateCurrentPropertyBranding = async (patch = {}) => {
    if (!state.currentProperty?.id) throw new Error('No active property selected.')
    const propId = state.currentProperty.id
    const saved = await propertyService.updatePropertyBranding(propId, patch)
    state.currentProperty = {
      ...state.currentProperty,
      ...patch,
      ...(saved && !saved._cachedOnly ? saved : {})
    }
    state.properties = state.properties.map((p) =>
      p.id === propId ? { ...p, ...state.currentProperty } : p
    )
    return state.currentProperty
  }

  return {
    state,
    roomsWithBeds,
    occupancyStats,
    topPriorityReport,
    termProgress,
    createProperty,
    switchProperty,
    updateCurrentPropertyBranding,
    ensureProperty,
    addRoomWithBeds,
    updateRoom,
    deleteRoom,
    onboardTenant,
    updateTenantProfile,
    vacateTenant,
    deleteTenantProfile,
    reserveBedSpace,
    releaseBedSpace,
    syncWithSupabase,
    recordPayment,
    generateMonthlyBills,
    addUtilityCharge,
    voidRentCharge,
    addReport,
    reorderReport,
    updateReportStatus,
    triggerWhatsAppReminder,
    renewLeaseTenancy,
    endLeaseTenancy,
    recordTenancyDeposit,
    refundTenancyDeposit,
    checkInGuest,
    recordStayPayment,
    checkOutGuest,
    updateRoomHousekeeping,
    addLodgeRoom,
    updateLodgeRoom,
    addStaffMember,
    updateStaffMember,
    deleteStaffMember
  }
}
