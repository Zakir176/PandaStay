import express from 'express'
import crypto from 'crypto'
import { supabase } from '../config/supabase.js'
import { requireSuperAdmin } from '../middleware/auth.js'
import {
  AGENT_COMMISSION_RATE,
  AGENT_COMMISSION_MONTH_CAP,
  normalizeReferralCode,
  computeAgentCommissions
} from '../../src/lib/referralEngine.js'
import {
  computeTrialStatus,
  computeOnboardingHealth,
  computeSixMonthFounderSeries
} from '../../src/lib/adminUtils.js'

const router = express.Router()

const VALID_ACCOUNT_STATUSES = ['active', 'on_hold', 'suspended', 'pending_approval']
const VALID_PLANS = ['pilot_free', 'bronze', 'silver', 'gold', 'platinum', 'starter', 'growth', 'enterprise']
const VALID_SUB_METHODS = ['momo_mtn', 'momo_airtel', 'momo_zamtel', 'bank_transfer', 'cash', 'card']

// Protect every route in /api/admin with database-verified Superadmin authentication
router.use(requireSuperAdmin)

async function safeSelect(table, orderCol = null, ascending = false) {
  let q = supabase.from(table).select('*')
  if (orderCol) q = q.order(orderCol, { ascending })
  const { data, error } = await q
  if (error) {
    console.warn(`[Admin API] table '${table}' query note:`, error.message)
    return []
  }
  return data || []
}

async function writeAuditLog({ req, action, targetLandlordId = null, reason = null, metadata = {} }) {
  try {
    await supabase.from('admin_audit_log').insert({
      admin_user_id: req.userId,
      admin_email: req.admin?.email || req.userEmail || null,
      action,
      target_landlord_id: targetLandlordId,
      reason,
      metadata
    })
  } catch (err) {
    console.warn('[Admin Audit] Failed to write audit log:', err.message)
  }
}

function getCurrentMonthIso() {
  const now = new Date()
  const y = now.getUTCFullYear()
  const m = String(now.getUTCMonth() + 1).padStart(2, '0')
  return `${y}-${m}-01`
}

function getMonthEndIso(monthStartIso) {
  const [y, m] = String(monthStartIso).slice(0, 7).split('-').map(Number)
  const lastDay = new Date(Date.UTC(y, m, 0))
  return lastDay.toISOString().slice(0, 10)
}

function buildEnrichedLandlords({ landlords, properties, rooms, bedSpaces, tenancies, stays = [], propertyStaff = [], payments, subPayments }) {
  const currentMonth = getCurrentMonthIso()
  const todayIso = new Date().toISOString().slice(0, 10)

  const propsByLandlord = new Map()
  for (const p of properties) {
    if (!propsByLandlord.has(p.landlord_id)) propsByLandlord.set(p.landlord_id, [])
    propsByLandlord.get(p.landlord_id).push(p)
  }

  const roomsByProperty = new Map()
  for (const r of rooms) {
    if (!roomsByProperty.has(r.property_id)) roomsByProperty.set(r.property_id, [])
    roomsByProperty.get(r.property_id).push(r)
  }

  const bedsByRoom = new Map()
  for (const b of bedSpaces) {
    if (!bedsByRoom.has(b.room_id)) bedsByRoom.set(b.room_id, [])
    bedsByRoom.get(b.room_id).push(b)
  }

  const tenanciesByBed = new Map()
  for (const tc of tenancies) {
    if (!tenanciesByBed.has(tc.bed_space_id)) tenanciesByBed.set(tc.bed_space_id, [])
    tenanciesByBed.get(tc.bed_space_id).push(tc)
  }

  const staysByProperty = new Map()
  for (const s of stays) {
    if (!staysByProperty.has(s.property_id)) staysByProperty.set(s.property_id, [])
    staysByProperty.get(s.property_id).push(s)
  }

  const staffByProperty = new Map()
  for (const st of propertyStaff) {
    if (!staffByProperty.has(st.property_id)) staffByProperty.set(st.property_id, [])
    staffByProperty.get(st.property_id).push(st)
  }

  const paymentsByTenancy = new Map()
  const paymentsByStay = new Map()
  for (const pay of payments) {
    if (pay.tenancy_id) {
      if (!paymentsByTenancy.has(pay.tenancy_id)) paymentsByTenancy.set(pay.tenancy_id, [])
      paymentsByTenancy.get(pay.tenancy_id).push(pay)
    }
    if (pay.stay_id) {
      if (!paymentsByStay.has(pay.stay_id)) paymentsByStay.set(pay.stay_id, [])
      paymentsByStay.get(pay.stay_id).push(pay)
    }
  }

  return landlords.map(l => {
    const lProps = propsByLandlord.get(l.id) || []
    const boardingProps = lProps.filter((p) => (p.property_type || 'boarding_house') === 'boarding_house')
    const residentialProps = lProps.filter((p) => p.property_type === 'residential')
    const hospitalityProps = lProps.filter((p) => p.property_type === 'hospitality')

    const boardingRooms = boardingProps.flatMap((p) => roomsByProperty.get(p.id) || [])
    const residentialRooms = residentialProps.flatMap((p) => roomsByProperty.get(p.id) || [])
    const hospitalityRooms = hospitalityProps.flatMap((p) => roomsByProperty.get(p.id) || [])

    const boardingBeds = boardingRooms.flatMap((r) => bedsByRoom.get(r.id) || [])
    const residentialUnits = residentialRooms.flatMap((r) => bedsByRoom.get(r.id) || [])
    const lStays = hospitalityProps.flatMap((p) => staysByProperty.get(p.id) || [])
    const lStaff = hospitalityProps.flatMap((p) => staffByProperty.get(p.id) || [])

    const lRooms = [...boardingRooms, ...residentialRooms, ...hospitalityRooms]
    const lBeds = [...boardingBeds, ...residentialUnits]
    const lTenancies = lBeds.flatMap(b => tenanciesByBed.get(b.id) || [])
    const activeTenancies = lTenancies.filter(tc => tc.status === 'active')
    const activeStays = lStays.filter(s => s.status === 'checked_in' || s.status === 'reserved')

    const lTenancyPayments = lTenancies.flatMap(tc => paymentsByTenancy.get(tc.id) || [])
    const lStayPayments = lStays.flatMap(s => paymentsByStay.get(s.id) || [])
    const lPayments = [...lTenancyPayments, ...lStayPayments]

    const modeCount = [boardingProps.length > 0, residentialProps.length > 0, hospitalityProps.length > 0].filter(Boolean).length
    const portfolioMode =
      modeCount > 1
        ? 'mixed'
        : hospitalityProps.length > 0
          ? 'hospitality'
          : residentialProps.length > 0
            ? 'residential'
            : boardingProps.length > 0
              ? 'boarding_house'
              : 'none'

    const studentGmvTotal = lPayments
      .filter(p => p.status === 'success')
      .reduce((sum, p) => sum + Number(p.amount || 0), 0)

    const studentGmvThisMonth = lPayments
      .filter(p => p.status === 'success' && String(p.paid_at || '').startsWith(currentMonth.slice(0, 7)))
      .reduce((sum, p) => sum + Number(p.amount || 0), 0)

    const lSubPayments = subPayments.filter(sp => sp.landlord_id === l.id && sp.status === 'paid')
    const paidThisMonthAmount = lSubPayments
      .filter(sp => String(sp.billing_month || '').startsWith(currentMonth.slice(0, 7)))
      .reduce((sum, sp) => sum + Number(sp.amount || 0), 0)

    const monthlyFee = Number(l.monthly_subscription_fee || 0)
    const plan = l.subscription_plan || 'pilot_free'
    const accountStatus = l.account_status || 'active'
    const paidUntil = l.subscription_paid_until || null

    const isPaidPlan = plan !== 'pilot_free' && monthlyFee > 0
    const isPaidForCurrentMonth =
      !isPaidPlan ||
      paidThisMonthAmount >= monthlyFee ||
      (paidUntil && paidUntil >= todayIso)

    const enrichedRow = {
      id: l.id,
      name: l.name,
      email: l.email,
      phone: l.phone || '',
      referred_by_code: l.referred_by_code || null,
      lenco_subaccount_id: l.lenco_subaccount_id || null,
      account_status: accountStatus,
      hold_reason: l.hold_reason || null,
      held_at: l.held_at || null,
      subscription_plan: plan,
      monthly_subscription_fee: monthlyFee,
      subscription_paid_until: paidUntil,
      paid_this_month_amount: paidThisMonthAmount,
      is_paid_for_current_month: Boolean(isPaidForCurrentMonth),
      subscription_overdue: Boolean(isPaidPlan && !isPaidForCurrentMonth),
      portfolio_mode: portfolioMode,
      properties_count: lProps.length,
      boarding_properties_count: boardingProps.length,
      residential_properties_count: residentialProps.length,
      hospitality_properties_count: hospitalityProps.length,
      property_names: lProps.map(p => p.name),
      rooms_count: lRooms.length,
      hospitality_rooms_count: hospitalityRooms.length,
      active_stays_count: activeStays.length,
      staff_count: lStaff.length,
      bed_spaces_count: lBeds.length,
      boarding_beds_count: boardingBeds.length,
      boarding_beds_occupied: boardingBeds.filter(b => b.status === 'occupied').length,
      residential_units_count: residentialUnits.length,
      residential_units_occupied: residentialUnits.filter(b => b.status === 'occupied').length,
      beds_occupied: lBeds.filter(b => b.status === 'occupied').length,
      beds_vacant: lBeds.filter(b => b.status === 'vacant').length,
      beds_reserved: lBeds.filter(b => b.status === 'reserved').length,
      active_tenants_count: activeTenancies.length,
      student_gmv_this_month: studentGmvThisMonth,
      student_gmv_total: studentGmvTotal,
      created_at: l.created_at
    }

    enrichedRow.trial_status = computeTrialStatus(enrichedRow)
    enrichedRow.onboarding_health = computeOnboardingHealth(enrichedRow)
    return enrichedRow
  })
}

/**
 * GET /api/admin/me
 */
router.get('/me', (req, res) => {
  res.json({ isSuperAdmin: true, admin: req.admin })
})

/**
 * GET /api/admin/overview
 * Platform-wide executive KPIs: Founder MRR/income, active subscriptions, users, properties, beds, GMV.
 */
router.get('/overview', async (req, res) => {
  try {
    const [landlords, properties, rooms, bedSpaces, tenants, tenancies, stays, propertyStaff, payments, subPayments, salesAgents] = await Promise.all([
      safeSelect('landlords', 'created_at', false),
      safeSelect('properties'),
      safeSelect('rooms'),
      safeSelect('bed_spaces'),
      safeSelect('tenants'),
      safeSelect('tenancies'),
      safeSelect('stays'),
      safeSelect('property_staff'),
      safeSelect('payments', 'paid_at', false),
      safeSelect('landlord_subscription_payments', 'paid_at', false),
      safeSelect('sales_agents')
    ])

    const currentMonth = getCurrentMonthIso()
    const currentMonthPrefix = currentMonth.slice(0, 7)

    const enrichedLandlords = buildEnrichedLandlords({
      landlords,
      properties,
      rooms,
      bedSpaces,
      tenancies,
      stays,
      propertyStaff,
      payments,
      subPayments
    })

    const paidSubs = subPayments.filter(p => p.status === 'paid')
    const collectedThisMonth = paidSubs
      .filter(p => String(p.billing_month || p.paid_at || '').startsWith(currentMonthPrefix))
      .reduce((sum, p) => sum + Number(p.amount || 0), 0)

    const totalCollectedAllTime = paidSubs.reduce((sum, p) => sum + Number(p.amount || 0), 0)

    const expectedMrr = enrichedLandlords
      .filter(l => l.account_status !== 'suspended' && l.subscription_plan !== 'pilot_free')
      .reduce((sum, l) => sum + Number(l.monthly_subscription_fee || 0), 0)

    const activeTenantIds = new Set(tenancies.filter(t => t.status === 'active').map(t => t.tenant_id))
    const bedsOccupied = bedSpaces.filter(b => b.status === 'occupied').length
    const bedsVacant = bedSpaces.filter(b => b.status === 'vacant').length
    const bedsReserved = bedSpaces.filter(b => b.status === 'reserved').length
    const occupancyPercent = bedSpaces.length > 0 ? Math.round((bedsOccupied / bedSpaces.length) * 100) : 0

    // 3-Way Segment Split: Boarding Houses vs Standalone Rental Units vs Executive Suite Lodges
    const normalizeType = (pt) => (pt === 'residential' ? 'residential' : pt === 'hospitality' ? 'hospitality' : 'boarding_house')
    const propTypeById = new Map(properties.map((p) => [p.id, normalizeType(p.property_type)]))
    const roomTypeById = new Map(rooms.map((r) => [r.id, propTypeById.get(r.property_id) || 'boarding_house']))
    const bedTypeById = new Map(bedSpaces.map((b) => [b.id, roomTypeById.get(b.room_id) || 'boarding_house']))
    const tenancyTypeById = new Map(tenancies.map((tc) => [tc.id, bedTypeById.get(tc.bed_space_id) || 'boarding_house']))

    const boardingProps = properties.filter((p) => normalizeType(p.property_type) === 'boarding_house')
    const residentialProps = properties.filter((p) => normalizeType(p.property_type) === 'residential')
    const hospitalityProps = properties.filter((p) => normalizeType(p.property_type) === 'hospitality')

    const boardingRooms = rooms.filter((r) => roomTypeById.get(r.id) === 'boarding_house')
    const hospitalityRooms = rooms.filter((r) => roomTypeById.get(r.id) === 'hospitality')
    const boardingBeds = bedSpaces.filter((b) => bedTypeById.get(b.id) === 'boarding_house')
    const residentialUnits = bedSpaces.filter((b) => bedTypeById.get(b.id) === 'residential')

    const boardingOccupied = boardingBeds.filter((b) => b.status === 'occupied').length
    const residentialOccupied = residentialUnits.filter((b) => b.status === 'occupied').length
    const todayIso = new Date().toISOString().slice(0, 10)
    const activeHospitalityStays = stays.filter(
      (s) => (s.status === 'checked_in' || s.status === 'reserved') && s.check_in_date <= todayIso && s.check_out_date > todayIso
    )
    const hospitalityOccupiedRooms = new Set(activeHospitalityStays.map((s) => s.room_id)).size

    const verifiedStudentPayments = payments.filter(p => p.status === 'success')
    const studentRentAllTime = verifiedStudentPayments.reduce((sum, p) => sum + Number(p.amount || 0), 0)
    const studentRentThisMonth = verifiedStudentPayments
      .filter(p => String(p.paid_at || '').startsWith(currentMonthPrefix))
      .reduce((sum, p) => sum + Number(p.amount || 0), 0)

    const boardingGmvAllTime = verifiedStudentPayments
      .filter((p) => p.tenancy_id && tenancyTypeById.get(p.tenancy_id) === 'boarding_house')
      .reduce((sum, p) => sum + Number(p.amount || 0), 0)
    const residentialGmvAllTime = verifiedStudentPayments
      .filter((p) => p.tenancy_id && tenancyTypeById.get(p.tenancy_id) === 'residential')
      .reduce((sum, p) => sum + Number(p.amount || 0), 0)
    const hospitalityGmvAllTime = verifiedStudentPayments
      .filter((p) => Boolean(p.stay_id))
      .reduce((sum, p) => sum + Number(p.amount || 0), 0)

    const boardingGmvThisMonth = verifiedStudentPayments
      .filter((p) => p.tenancy_id && tenancyTypeById.get(p.tenancy_id) === 'boarding_house' && String(p.paid_at || '').startsWith(currentMonthPrefix))
      .reduce((sum, p) => sum + Number(p.amount || 0), 0)
    const residentialGmvThisMonth = verifiedStudentPayments
      .filter((p) => p.tenancy_id && tenancyTypeById.get(p.tenancy_id) === 'residential' && String(p.paid_at || '').startsWith(currentMonthPrefix))
      .reduce((sum, p) => sum + Number(p.amount || 0), 0)
    const hospitalityGmvThisMonth = verifiedStudentPayments
      .filter((p) => Boolean(p.stay_id) && String(p.paid_at || '').startsWith(currentMonthPrefix))
      .reduce((sum, p) => sum + Number(p.amount || 0), 0)

    const needsReviewCount = payments.filter(p => p.status === 'needs_review').length

    const landlordsNeedingAction = enrichedLandlords.filter(
      l => l.account_status !== 'active' || l.subscription_overdue
    )

    // Founder SaaS Analytics (ARPU, Trial->Paid %, MRR Collection %, Portfolio & Tier Breakdown)
    const paidLandlordsCount = enrichedLandlords.filter(l => l.subscription_plan !== 'pilot_free' && l.account_status === 'active').length
    const pilotLandlordsCount = enrichedLandlords.filter(l => l.subscription_plan === 'pilot_free' && l.account_status === 'active').length
    const activeLandlordsTotal = paidLandlordsCount + pilotLandlordsCount
    const arpu = paidLandlordsCount > 0 ? Math.round(expectedMrr / paidLandlordsCount) : 0
    const trialToPaidPercent = activeLandlordsTotal > 0 ? Math.round((paidLandlordsCount / activeLandlordsTotal) * 100) : 0
    const mrrCollectionRatePercent = expectedMrr > 0 ? Math.min(100, Math.round((collectedThisMonth / expectedMrr) * 100)) : 100

    const referredLandlords = enrichedLandlords.filter((l) => Boolean(l.referred_by_code))
    const estimatedAgentCommissionThisMonth = Math.round(
      referredLandlords
        .filter((l) => l.subscription_plan !== 'pilot_free' && l.account_status === 'active')
        .reduce((sum, l) => sum + Number(l.monthly_subscription_fee || 0) * AGENT_COMMISSION_RATE, 0)
    )

    const tierBreakdown = ['pilot_free', 'bronze', 'silver', 'gold', 'platinum'].map((tier) => {
      const matching = enrichedLandlords.filter((l) => l.subscription_plan === tier && l.account_status !== 'suspended')
      return {
        tier,
        count: matching.length,
        mrr: matching.reduce((sum, l) => sum + Number(l.monthly_subscription_fee || 0), 0)
      }
    })

    const revenueSeries = computeSixMonthFounderSeries({
      subPayments,
      landlords,
      agents: salesAgents
    })

    const trialRadar = enrichedLandlords
      .filter((l) => l.subscription_plan === 'pilot_free' && l.account_status !== 'suspended')
      .slice()
      .sort((a, b) => (a.trial_status?.daysRemaining ?? 30) - (b.trial_status?.daysRemaining ?? 30))

    res.json({
      currentMonth,
      revenue: {
        collectedThisMonth,
        expectedMrr,
        totalCollectedAllTime,
        paidLandlordsCount,
        pilotLandlordsCount,
        unpaidDueCount: enrichedLandlords.filter(l => l.subscription_overdue).length
      },
      revenueSeries,
      trialRadar,
      analytics: {
        arpu,
        trialToPaidPercent,
        mrrCollectionRatePercent,
        referredLandlordsCount: referredLandlords.length,
        estimatedAgentCommissionThisMonth,
        boardingLandlordsCount: enrichedLandlords.filter((l) => l.portfolio_mode === 'boarding_house').length,
        residentialLandlordsCount: enrichedLandlords.filter((l) => l.portfolio_mode === 'residential').length,
        hospitalityLandlordsCount: enrichedLandlords.filter((l) => l.portfolio_mode === 'hospitality').length,
        mixedLandlordsCount: enrichedLandlords.filter((l) => l.portfolio_mode === 'mixed').length,
        tierBreakdown
      },
      users: {
        totalUsers: landlords.length + tenants.length + propertyStaff.length,
        landlordsTotal: landlords.length,
        landlordsActive: enrichedLandlords.filter(l => l.account_status === 'active').length,
        landlordsOnHold: enrichedLandlords.filter(l => l.account_status === 'on_hold').length,
        landlordsSuspended: enrichedLandlords.filter(l => l.account_status === 'suspended').length,
        landlordsPending: enrichedLandlords.filter(l => l.account_status === 'pending_approval').length,
        tenantsTotal: tenants.length,
        tenantsActive: activeTenantIds.size,
        tenantsUnassigned: Math.max(0, tenants.length - activeTenantIds.size),
        staffTotal: propertyStaff.length,
        staffActive: propertyStaff.filter((s) => s.status === 'active').length
      },
      inventory: {
        propertiesTotal: properties.length,
        roomsTotal: rooms.length,
        bedSpacesTotal: bedSpaces.length,
        bedsOccupied,
        bedsVacant,
        bedsReserved,
        occupancyPercent,
        boarding: {
          properties: boardingProps.length,
          rooms: boardingRooms.length,
          beds: boardingBeds.length,
          occupied: boardingOccupied,
          vacant: boardingBeds.filter((b) => b.status === 'vacant').length,
          reserved: boardingBeds.filter((b) => b.status === 'reserved').length,
          occupancyPercent: boardingBeds.length > 0 ? Math.round((boardingOccupied / boardingBeds.length) * 100) : 0
        },
        residential: {
          properties: residentialProps.length,
          units: residentialUnits.length,
          occupied: residentialOccupied,
          vacant: residentialUnits.filter((b) => b.status === 'vacant').length,
          reserved: residentialUnits.filter((b) => b.status === 'reserved').length,
          occupancyPercent: residentialUnits.length > 0 ? Math.round((residentialOccupied / residentialUnits.length) * 100) : 0
        },
        hospitality: {
          properties: hospitalityProps.length,
          rooms: hospitalityRooms.length,
          occupied: hospitalityOccupiedRooms,
          activeStays: activeHospitalityStays.length,
          staff: propertyStaff.filter((s) => s.status === 'active').length,
          occupancyPercent: hospitalityRooms.length > 0 ? Math.round((hospitalityOccupiedRooms / hospitalityRooms.length) * 100) : 0
        }
      },
      gmv: {
        studentRentThisMonth,
        studentRentAllTime,
        boardingThisMonth: boardingGmvThisMonth,
        boardingAllTime: boardingGmvAllTime,
        residentialThisMonth: residentialGmvThisMonth,
        residentialAllTime: residentialGmvAllTime,
        hospitalityThisMonth: hospitalityGmvThisMonth,
        hospitalityAllTime: hospitalityGmvAllTime,
        verifiedTransactionsCount: verifiedStudentPayments.length,
        needsReviewCount
      },
      gateway: {
        paymentsEnabled: process.env.PAYMENTS_ENABLED !== 'false',
        feeBearer: process.env.LENCO_FEE_BEARER || 'customer'
      },
      landlordsNeedingAction
    })
  } catch (err) {
    console.error('[Admin API] overview error:', err)
    res.status(500).json({ error: 'Failed to load platform overview' })
  }
})

/**
 * GET /api/admin/landlords
 */
router.get('/landlords', async (req, res) => {
  try {
    const [landlords, properties, rooms, bedSpaces, tenancies, stays, propertyStaff, payments, subPayments] = await Promise.all([
      safeSelect('landlords', 'created_at', false),
      safeSelect('properties'),
      safeSelect('rooms'),
      safeSelect('bed_spaces'),
      safeSelect('tenancies'),
      safeSelect('stays'),
      safeSelect('property_staff'),
      safeSelect('payments'),
      safeSelect('landlord_subscription_payments')
    ])

    const enriched = buildEnrichedLandlords({
      landlords,
      properties,
      rooms,
      bedSpaces,
      tenancies,
      stays,
      propertyStaff,
      payments,
      subPayments
    })

    res.json({ landlords: enriched })
  } catch (err) {
    console.error('[Admin API] landlords error:', err)
    res.status(500).json({ error: 'Failed to load landlords directory' })
  }
})

/**
 * GET /api/admin/landlords/:id/inspect
 * Read-only white-glove workspace drill-down for onboarding support & setup health verification.
 */
router.get('/landlords/:id/inspect', async (req, res) => {
  try {
    const landlordId = req.params.id
    const [landlords, properties, rooms, bedSpaces, tenancies, stays, propertyStaff, payments, subPayments] = await Promise.all([
      safeSelect('landlords'),
      safeSelect('properties'),
      safeSelect('rooms'),
      safeSelect('bed_spaces'),
      safeSelect('tenancies'),
      safeSelect('stays'),
      safeSelect('property_staff'),
      safeSelect('payments', 'paid_at', false),
      safeSelect('landlord_subscription_payments', 'paid_at', false)
    ])

    const enriched = buildEnrichedLandlords({
      landlords,
      properties,
      rooms,
      bedSpaces,
      tenancies,
      stays,
      propertyStaff,
      payments,
      subPayments
    })

    const landlord = enriched.find((l) => l.id === landlordId)
    if (!landlord) {
      return res.status(404).json({ error: 'Landlord not found' })
    }

    const lProps = properties.filter((p) => p.landlord_id === landlordId)
    const propIds = new Set(lProps.map((p) => p.id))
    const lRooms = rooms.filter((r) => propIds.has(r.property_id))
    const roomIds = new Set(lRooms.map((r) => r.id))
    const lBeds = bedSpaces.filter((b) => roomIds.has(b.room_id))
    const bedIds = new Set(lBeds.map((b) => b.id))
    const lTenancies = tenancies.filter((tc) => bedIds.has(tc.bed_space_id))
    const tenancyIds = new Set(lTenancies.map((tc) => tc.id))
    const lStays = stays.filter((s) => propIds.has(s.property_id))
    const stayIds = new Set(lStays.map((s) => s.id))
    const lStaff = propertyStaff
      .filter((st) => propIds.has(st.property_id))
      .map((st) => ({
        id: st.id,
        property_id: st.property_id,
        name: st.name,
        email: st.email,
        phone: st.phone || '',
        role: st.role,
        status: st.status,
        is_linked: Boolean(st.auth_user_id)
      }))

    const detailedProperties = lProps.map((p) => {
      const pRooms = lRooms.filter((r) => r.property_id === p.id)
      const pRoomIds = new Set(pRooms.map((r) => r.id))
      const pBeds = lBeds.filter((b) => pRoomIds.has(b.room_id))
      const pStays = lStays.filter((s) => s.property_id === p.id && (s.status === 'checked_in' || s.status === 'reserved'))
      const pStaff = lStaff.filter((st) => st.property_id === p.id)
      return {
        id: p.id,
        name: p.name,
        address: p.address,
        property_type: p.property_type || 'boarding_house',
        has_custom_logo: Boolean(p.logo_url),
        use_custom_receipt_logo: p.use_custom_receipt_logo !== false,
        rooms_count: pRooms.length,
        beds_total: pBeds.length,
        beds_occupied: pBeds.filter((b) => b.status === 'occupied').length,
        active_stays_count: pStays.length,
        staff_count: pStaff.length,
        rooms_preview: pRooms.slice(0, 12).map((r) => ({
          id: r.id,
          room_number: r.room_number,
          room_category: r.room_category || 'Standard',
          nightly_rate: Number(r.nightly_rate || 0),
          housekeeping_status: r.housekeeping_status || 'clean',
          beds_count: pBeds.filter((b) => b.room_id === r.id).length
        }))
      }
    })

    const recentPayments = payments
      .filter((pay) => (pay.tenancy_id && tenancyIds.has(pay.tenancy_id)) || (pay.stay_id && stayIds.has(pay.stay_id)))
      .slice(0, 10)
      .map((pay) => ({
        id: pay.id,
        receipt_number: pay.receipt_number || pay.gateway_reference || 'REC',
        amount: Number(pay.amount || 0),
        method: pay.method,
        status: pay.status,
        paid_at: pay.paid_at,
        type: pay.stay_id ? 'stay' : 'tenancy'
      }))

    const subscriptionHistory = subPayments
      .filter((sp) => sp.landlord_id === landlordId)
      .slice(0, 12)

    res.json({
      landlord,
      properties: detailedProperties,
      staff: lStaff,
      recentPayments,
      subscriptionPayments: subscriptionHistory
    })
  } catch (err) {
    console.error('[Admin API] inspect landlord error:', err)
    res.status(500).json({ error: 'Failed to inspect landlord workspace' })
  }
})

/**
 * PATCH /api/admin/landlords/:id/status
 * Hold, suspend, or reactivate a landlord's account.
 */
router.patch('/landlords/:id/status', async (req, res) => {
  try {
    const landlordId = req.params.id
    const { account_status, hold_reason = '' } = req.body || {}

    if (!VALID_ACCOUNT_STATUSES.includes(account_status)) {
      return res.status(400).json({ error: `Invalid account_status. Must be one of: ${VALID_ACCOUNT_STATUSES.join(', ')}` })
    }

    const isRestricted = account_status === 'on_hold' || account_status === 'suspended'
    const cleanReason = isRestricted
      ? (String(hold_reason || '').trim() || 'Monthly PandaStays subscription pending.')
      : null

    const { data: updated, error } = await supabase
      .from('landlords')
      .update({
        account_status,
        hold_reason: cleanReason,
        held_at: isRestricted ? new Date().toISOString() : null
      })
      .eq('id', landlordId)
      .select()
      .single()

    if (error) {
      return res.status(400).json({ error: error.message || 'Could not update landlord status' })
    }

    const actionMap = {
      active: 'REACTIVATE_LANDLORD',
      on_hold: 'HOLD_LANDLORD',
      suspended: 'SUSPEND_LANDLORD',
      pending_approval: 'SET_LANDLORD_PENDING'
    }

    await writeAuditLog({
      req,
      action: actionMap[account_status],
      targetLandlordId: landlordId,
      reason: cleanReason || 'Account reactivated by superadmin',
      metadata: { account_status }
    })

    res.json({ success: true, landlord: updated })
  } catch (err) {
    console.error('[Admin API] update status error:', err)
    res.status(500).json({ error: 'Failed to update landlord status' })
  }
})

/**
 * PATCH /api/admin/landlords/:id/subscription
 * Update plan, monthly fee, paid-until date, and Lenco sub-account ID.
 */
router.patch('/landlords/:id/subscription', async (req, res) => {
  try {
    const landlordId = req.params.id
    const {
      subscription_plan,
      monthly_subscription_fee,
      subscription_paid_until,
      lenco_subaccount_id,
      referred_by_code
    } = req.body || {}

    const patch = {}
    if (subscription_plan !== undefined) {
      if (!VALID_PLANS.includes(subscription_plan)) {
        return res.status(400).json({ error: `Invalid subscription_plan. Allowed: ${VALID_PLANS.join(', ')}` })
      }
      patch.subscription_plan = subscription_plan
    }

    if (monthly_subscription_fee !== undefined) {
      const fee = Number(monthly_subscription_fee)
      if (isNaN(fee) || fee < 0) {
        return res.status(400).json({ error: 'monthly_subscription_fee must be a non-negative number' })
      }
      patch.monthly_subscription_fee = fee
    }

    if (subscription_paid_until !== undefined) {
      patch.subscription_paid_until = subscription_paid_until || null
    }

    if (lenco_subaccount_id !== undefined) {
      patch.lenco_subaccount_id = String(lenco_subaccount_id || '').trim() || null
    }

    if (referred_by_code !== undefined) {
      const normalizedRef = normalizeReferralCode(String(referred_by_code || ''))
      patch.referred_by_code = normalizedRef || null
    }

    if (Object.keys(patch).length === 0) {
      return res.status(400).json({ error: 'No valid fields supplied to update' })
    }

    const { data: updated, error } = await supabase
      .from('landlords')
      .update(patch)
      .eq('id', landlordId)
      .select()
      .single()

    if (error) {
      return res.status(400).json({ error: error.message || 'Failed to update landlord subscription' })
    }

    await writeAuditLog({
      req,
      action: 'UPDATE_LANDLORD_SUBSCRIPTION',
      targetLandlordId: landlordId,
      reason: `Updated plan/payout settings`,
      metadata: patch
    })

    res.json({ success: true, landlord: updated })
  } catch (err) {
    console.error('[Admin API] update subscription error:', err)
    res.status(500).json({ error: 'Failed to update landlord subscription' })
  }
})

/**
 * GET /api/admin/subscriptions/payments
 */
router.get('/subscriptions/payments', async (req, res) => {
  try {
    const [subPayments, landlords, salesAgents] = await Promise.all([
      safeSelect('landlord_subscription_payments', 'paid_at', false),
      safeSelect('landlords'),
      safeSelect('sales_agents')
    ])

    const landlordMap = new Map(landlords.map(l => [l.id, l]))
    const rows = subPayments.map(sp => {
      const l = landlordMap.get(sp.landlord_id)
      return {
        ...sp,
        amount: Number(sp.amount),
        landlord_name: l?.name || 'Landlord',
        landlord_email: l?.email || '',
        landlord_phone: l?.phone || '',
        landlord_subscription_plan: l?.subscription_plan || 'silver'
      }
    })

    const revenueSeries = computeSixMonthFounderSeries({
      subPayments,
      landlords,
      agents: salesAgents
    })

    res.json({ payments: rows, revenueSeries })
  } catch (err) {
    console.error('[Admin API] subscription payments error:', err)
    res.status(500).json({ error: 'Failed to load subscription payments' })
  }
})

/**
 * POST /api/admin/subscriptions/payments
 * Record a landlord's monthly PandaStays subscription payment + optional auto-unlock & extend.
 */
router.post('/subscriptions/payments', async (req, res) => {
  try {
    const {
      landlord_id,
      billing_month = getCurrentMonthIso(),
      amount,
      method = 'momo_mtn',
      reference = '',
      notes = '',
      auto_unlock = true
    } = req.body || {}

    if (!landlord_id) return res.status(400).json({ error: 'landlord_id is required' })
    const numericAmount = Number(amount)
    if (!(numericAmount > 0)) return res.status(400).json({ error: 'amount must be greater than 0' })
    if (!VALID_SUB_METHODS.includes(method)) {
      return res.status(400).json({ error: `Invalid method. Allowed: ${VALID_SUB_METHODS.join(', ')}` })
    }

    const monthStart = `${String(billing_month).slice(0, 7)}-01`
    const cleanRef = String(reference || '')
      .replace(/[^a-zA-Z0-9-_]/g, '')
      .slice(0, 32)
    const finalRef = cleanRef
      ? `SUB-${cleanRef}-${crypto.randomBytes(3).toString('hex')}`
      : `SUB-${monthStart.slice(0, 7).replace('-', '')}-${crypto.randomBytes(4).toString('hex').toUpperCase()}`

    const { data: inserted, error: insertErr } = await supabase
      .from('landlord_subscription_payments')
      .insert({
        landlord_id,
        billing_month: monthStart,
        amount: numericAmount,
        method,
        reference: finalRef,
        status: 'paid',
        notes: String(notes || '').trim() || null,
        recorded_by: req.userId
      })
      .select()
      .single()

    if (insertErr) {
      return res.status(400).json({ error: insertErr.message || 'Failed to record subscription payment' })
    }

    let unlockedLandlord = null
    if (auto_unlock) {
      const paidUntil = getMonthEndIso(monthStart)
      const { data: updatedLandlord } = await supabase
        .from('landlords')
        .update({
          account_status: 'active',
          hold_reason: null,
          held_at: null,
          subscription_paid_until: paidUntil
        })
        .eq('id', landlord_id)
        .select()
        .single()
      unlockedLandlord = updatedLandlord || null
    }

    await writeAuditLog({
      req,
      action: 'RECORD_SUBSCRIPTION_PAYMENT',
      targetLandlordId: landlord_id,
      reason: `Recorded ZMW ${numericAmount} for ${monthStart.slice(0, 7)}${auto_unlock ? ' (auto-unlocked)' : ''}`,
      metadata: { amount: numericAmount, billing_month: monthStart, method, reference: finalRef, auto_unlock }
    })

    res.status(201).json({
      success: true,
      payment: inserted,
      landlord: unlockedLandlord
    })
  } catch (err) {
    console.error('[Admin API] record subscription payment error:', err)
    res.status(500).json({ error: 'Failed to record subscription payment' })
  }
})

/**
 * GET /api/admin/reviews
 * Cross-platform needs_review payment radar.
 */
router.get('/reviews', async (req, res) => {
  try {
    const [payments, tenancies, tenants, bedSpaces, rooms, properties, landlords] = await Promise.all([
      safeSelect('payments', 'paid_at', false),
      safeSelect('tenancies'),
      safeSelect('tenants'),
      safeSelect('bed_spaces'),
      safeSelect('rooms'),
      safeSelect('properties'),
      safeSelect('landlords')
    ])

    const tenancyMap = new Map(tenancies.map(t => [t.id, t]))
    const tenantMap = new Map(tenants.map(t => [t.id, t]))
    const bedMap = new Map(bedSpaces.map(b => [b.id, b]))
    const roomMap = new Map(rooms.map(r => [r.id, r]))
    const propMap = new Map(properties.map(p => [p.id, p]))
    const landlordMap = new Map(landlords.map(l => [l.id, l]))

    const flagged = payments
      .filter(p => p.status === 'needs_review')
      .map(p => {
        const tc = tenancyMap.get(p.tenancy_id)
        const te = tc ? tenantMap.get(tc.tenant_id) : null
        const bed = tc ? bedMap.get(tc.bed_space_id) : null
        const room = bed ? roomMap.get(bed.room_id) : null
        const prop = room ? propMap.get(room.property_id) : null
        const landlord = prop ? landlordMap.get(prop.landlord_id) : null
        return {
          ...p,
          amount: Number(p.amount),
          tenant_name: te?.name || 'Resident',
          tenant_phone: te?.phone || '',
          bed_label: bed?.label || 'Bed Space',
          property_name: prop?.name || 'Property',
          landlord_id: landlord?.id || null,
          landlord_name: landlord?.name || 'Landlord'
        }
      })

    res.json({ reviews: flagged })
  } catch (err) {
    console.error('[Admin API] reviews error:', err)
    res.status(500).json({ error: 'Failed to load payment reviews' })
  }
})

/**
 * PATCH /api/admin/reviews/:paymentId
 * Resolve a flagged needs_review student payment (approve -> success | reject -> failed).
 */
router.patch('/reviews/:paymentId', async (req, res) => {
  try {
    const { paymentId } = req.params
    const { decision, note = '' } = req.body || {}
    if (!['approve', 'reject'].includes(decision)) {
      return res.status(400).json({ error: 'decision must be "approve" or "reject"' })
    }

    const nextStatus = decision === 'approve' ? 'success' : 'failed'
    const { data: updated, error } = await supabase
      .from('payments')
      .update({ status: nextStatus })
      .eq('id', paymentId)
      .eq('status', 'needs_review')
      .select()
      .single()

    if (error || !updated) {
      return res.status(404).json({ error: 'Flagged payment not found or already resolved' })
    }

    await writeAuditLog({
      req,
      action: decision === 'approve' ? 'APPROVE_FLAGGED_PAYMENT' : 'REJECT_FLAGGED_PAYMENT',
      reason: String(note || '').trim() || `Marked payment ${updated.gateway_reference || paymentId} as ${nextStatus}`,
      metadata: { payment_id: paymentId, nextStatus, amount: updated.amount, gateway_reference: updated.gateway_reference }
    })

    res.json({ success: true, payment: updated })
  } catch (err) {
    console.error('[Admin API] resolve review error:', err)
    res.status(500).json({ error: 'Failed to resolve flagged payment' })
  }
})

/**
 * GET /api/admin/referrals
 * Sales agents, referred landlords, and automated 15% x 3-paid-month commission ledger.
 */
router.get('/referrals', async (req, res) => {
  try {
    const [agents, landlords, subPayments, agentPayouts] = await Promise.all([
      safeSelect('sales_agents', 'created_at', false),
      safeSelect('landlords', 'created_at', false),
      safeSelect('landlord_subscription_payments', 'billing_month', true),
      safeSelect('sales_agent_payouts', 'paid_at', false)
    ])

    const computed = computeAgentCommissions({
      agents,
      landlords,
      subPayments,
      agentPayouts,
      defaultRate: AGENT_COMMISSION_RATE,
      defaultMaxMonths: AGENT_COMMISSION_MONTH_CAP
    })

    res.json(computed)
  } catch (err) {
    console.error('[Admin API] referrals error:', err)
    res.status(500).json({ error: 'Failed to load sales agent referrals' })
  }
})

/**
 * POST /api/admin/referrals/agents
 * Register a new field/student sales agent with a unique referral code.
 */
router.post('/referrals/agents', async (req, res) => {
  try {
    const {
      name,
      code,
      phone = '',
      email = '',
      commission_rate = AGENT_COMMISSION_RATE,
      max_months = AGENT_COMMISSION_MONTH_CAP,
      notes = ''
    } = req.body || {}

    const cleanName = String(name || '').trim()
    const cleanCode = normalizeReferralCode(code)
    if (!cleanName) return res.status(400).json({ error: 'Agent full name is required.' })
    if (!cleanCode || cleanCode.length < 3) {
      return res.status(400).json({ error: 'Agent code must be at least 3 alphanumeric characters.' })
    }

    const rateNum = Number(commission_rate)
    const capNum = Number(max_months)
    if (!Number.isFinite(rateNum) || rateNum <= 0 || rateNum > 0.5) {
      return res.status(400).json({ error: 'commission_rate must be between 0.01 and 0.50 (e.g. 0.15 for 15%).' })
    }
    if (!Number.isFinite(capNum) || capNum < 1 || capNum > 12) {
      return res.status(400).json({ error: 'max_months must be between 1 and 12.' })
    }

    const { data: created, error } = await supabase
      .from('sales_agents')
      .insert({
        name: cleanName,
        code: cleanCode,
        phone: String(phone || '').trim() || null,
        email: String(email || '').trim().toLowerCase() || null,
        commission_rate: rateNum,
        max_months: Math.round(capNum),
        status: 'active',
        notes: String(notes || '').trim() || null
      })
      .select()
      .single()

    if (error) {
      if (error.code === '23505') {
        return res.status(409).json({ error: `Agent code "${cleanCode}" is already registered.` })
      }
      throw error
    }

    await writeAuditLog({
      req,
      action: 'CREATE_SALES_AGENT',
      reason: `Registered sales agent ${cleanName} (${cleanCode}) at ${Math.round(rateNum * 100)}% x ${Math.round(capNum)} paid mos`,
      metadata: { agent_id: created.id, code: cleanCode, commission_rate: rateNum, max_months: Math.round(capNum) }
    })

    res.status(201).json({ success: true, agent: created })
  } catch (err) {
    console.error('[Admin API] create sales agent error:', err)
    res.status(500).json({ error: err?.message || 'Failed to register sales agent' })
  }
})

/**
 * PATCH /api/admin/referrals/agents/:id
 * Pause/reactivate or edit a sales agent's contact & commission details.
 */
router.patch('/referrals/agents/:id', async (req, res) => {
  try {
    const { id } = req.params
    const { status, notes, name, phone, email } = req.body || {}
    const patch = {}
    if (status) {
      if (!['active', 'paused'].includes(status)) {
        return res.status(400).json({ error: 'status must be "active" or "paused"' })
      }
      patch.status = status
    }
    if (name !== undefined) {
      const cleanName = String(name || '').trim()
      if (!cleanName) return res.status(400).json({ error: 'Agent name cannot be empty.' })
      patch.name = cleanName
    }
    if (phone !== undefined) patch.phone = String(phone || '').trim() || null
    if (email !== undefined) patch.email = String(email || '').trim().toLowerCase() || null
    if (notes !== undefined) patch.notes = String(notes || '').trim() || null
    if (Object.keys(patch).length === 0) {
      return res.status(400).json({ error: 'Provide status, name, phone, email, or notes to update.' })
    }

    const { data: updated, error } = await supabase
      .from('sales_agents')
      .update(patch)
      .eq('id', id)
      .select()
      .single()

    if (error || !updated) {
      return res.status(404).json({ error: 'Sales agent not found' })
    }

    await writeAuditLog({
      req,
      action: 'UPDATE_SALES_AGENT',
      reason: `Updated sales agent ${updated.code} (${updated.status})`,
      metadata: { agent_id: id, patch }
    })

    res.json({ success: true, agent: updated })
  } catch (err) {
    console.error('[Admin API] update sales agent error:', err)
    res.status(500).json({ error: 'Failed to update sales agent' })
  }
})

/**
 * POST /api/admin/referrals/payouts
 * Record a verified MoMo/Bank/Cash commission payout sent to a sales agent.
 */
router.post('/referrals/payouts', async (req, res) => {
  try {
    const {
      agent_code,
      agent_id = null,
      amount,
      method = 'momo_mtn',
      reference = '',
      notes = ''
    } = req.body || {}

    const cleanCode = normalizeReferralCode(String(agent_code || ''))
    if (!cleanCode) {
      return res.status(400).json({ error: 'agent_code is required' })
    }
    const numericAmount = Number(amount)
    if (!(numericAmount > 0)) {
      return res.status(400).json({ error: 'amount must be greater than 0' })
    }
    const allowedPayoutMethods = ['momo_mtn', 'momo_airtel', 'momo_zamtel', 'bank_transfer', 'cash']
    if (!allowedPayoutMethods.includes(method)) {
      return res.status(400).json({ error: `Invalid payout method. Allowed: ${allowedPayoutMethods.join(', ')}` })
    }

    const cleanRef = String(reference || '')
      .replace(/[^a-zA-Z0-9-_]/g, '')
      .slice(0, 32)
    const finalRef = cleanRef
      ? `AGT-${cleanRef}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`
      : `AGT-${cleanCode.slice(0, 8)}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`

    const validUuid = typeof agent_id === 'string' && /^[0-9a-f-]{36}$/i.test(agent_id) ? agent_id : null

    const { data: created, error } = await supabase
      .from('sales_agent_payouts')
      .insert({
        agent_code: cleanCode,
        agent_id: validUuid,
        amount: numericAmount,
        method,
        reference: finalRef,
        notes: String(notes || '').trim() || null,
        recorded_by: req.userId
      })
      .select()
      .single()

    if (error) {
      return res.status(400).json({ error: error.message || 'Failed to record agent payout' })
    }

    await writeAuditLog({
      req,
      action: 'RECORD_AGENT_PAYOUT',
      reason: `Paid ZMW ${numericAmount} commission to agent ${cleanCode} (${finalRef})`,
      metadata: { agent_code: cleanCode, amount: numericAmount, method, reference: finalRef }
    })

    res.status(201).json({ success: true, payout: created })
  } catch (err) {
    console.error('[Admin API] record agent payout error:', err)
    res.status(500).json({ error: 'Failed to record agent payout' })
  }
})

/**
 * GET /api/admin/audit-log
 */
router.get('/audit-log', async (req, res) => {
  try {
    const [logs, landlords] = await Promise.all([
      safeSelect('admin_audit_log', 'created_at', false),
      safeSelect('landlords')
    ])

    const landlordMap = new Map(landlords.map(l => [l.id, l]))
    const enriched = logs.slice(0, 100).map(entry => ({
      ...entry,
      target_landlord_name: entry.target_landlord_id ? (landlordMap.get(entry.target_landlord_id)?.name || 'Landlord') : null
    }))

    res.json({ logs: enriched })
  } catch (err) {
    console.error('[Admin API] audit-log error:', err)
    res.status(500).json({ error: 'Failed to load admin audit log' })
  }
})

export default router
