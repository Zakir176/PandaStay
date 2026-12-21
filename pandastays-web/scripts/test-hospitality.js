/**
 * Executive Suite (Hospitality / Lodge POS) Automated Test Suite
 * Verifies:
 *  1. Date-overlap prevention (back-to-back allowed; overlaps rejected) & nights math
 *  2. Occupancy %, ADR, RevPAR, arrivals/departures, and daily shift cash-up by staff
 *  3. Receptionist / Staff RBAC in src/router/guard.js
 *  4. Dual QR receipt verification PII masking (tenancy + lodge stay)
 *  5. Hospitality terminology mode, PAYMENTS_ENABLED=false manual mode & SQL migration guards
 */
process.env.NODE_ENV = 'development'
process.env.SUPABASE_SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || 'test-service-role-key'

import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'
import {
  calculateNights,
  hasDateOverlap,
  computeHospitalityKPIs,
  buildDailyCashUpByStaff
} from '../src/lib/hospitalityEngine.js'
import { resolveGuardRedirect } from '../src/router/guard.js'
import { getPropertyTerms, isHospitalityProperty, normalizePropertyType } from '../src/lib/propertyTerminology.js'
import { maskNameToInitials, buildVerifiedReceiptPayload } from '../server/routes/receipts.js'
import { searchWorkspace, buildLiveNotifications } from '../src/lib/workspaceSearchAndAlerts.js'
import { computeLodgeCompoundLayout, resolveBuildingStyle } from '../src/lib/lodgeMapLayout.js'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8')

let passed = 0
let failed = 0
function assert(ok, name, detail = '') {
  if (ok) {
    console.log(`  ✅ PASS: ${name}`)
    passed++
  } else {
    console.error(`  ❌ FAIL: ${name}${detail ? ` — ${detail}` : ''}`)
    failed++
  }
}

console.log('🧪 Executive Suite (Hospitality / Lodge POS) Test Suite\n')

// ── 1. Nights & Date-Overlap Detection ──
console.log('--- 1. Nights & Date-Overlap Prevention ---')
assert(calculateNights('2026-12-20', '2026-12-21') === 1, '1-night stay returns 1')
assert(calculateNights('2026-12-20', '2026-12-25') === 5, '5-night stay returns 5')
assert(calculateNights('2026-12-20', '2026-12-20') === 0, 'Same-day check-in/out returns 0')
assert(calculateNights('2026-12-22', '2026-12-20') === 0, 'Inverted dates return 0')

const sampleStays = [
  { id: 'stay-1', room_id: 'room-101', check_in_date: '2026-12-20', check_out_date: '2026-12-23', status: 'checked_in' },
  { id: 'stay-2', room_id: 'room-101', check_in_date: '2026-12-10', check_out_date: '2026-12-15', status: 'checked_out' },
  { id: 'stay-3', room_id: 'room-101', check_in_date: '2026-12-25', check_out_date: '2026-12-28', status: 'cancelled' },
  { id: 'stay-4', room_id: 'room-102', check_in_date: '2026-12-20', check_out_date: '2026-12-22', status: 'reserved' }
]

assert(
  hasDateOverlap(sampleStays, 'room-101', '2026-12-23', '2026-12-25') === false,
  'Back-to-back check-in on existing check-out day is ALLOWED'
)
assert(
  hasDateOverlap(sampleStays, 'room-101', '2026-12-18', '2026-12-20') === false,
  'Back-to-back check-out on existing check-in day is ALLOWED'
)
assert(
  hasDateOverlap(sampleStays, 'room-101', '2026-12-22', '2026-12-24') === true,
  'Overlapping tail night is REJECTED'
)
assert(
  hasDateOverlap(sampleStays, 'room-101', '2026-12-19', '2026-12-21') === true,
  'Overlapping head night is REJECTED'
)
assert(
  hasDateOverlap(sampleStays, 'room-101', '2026-12-21', '2026-12-22') === true,
  'Fully enclosed stay is REJECTED'
)
assert(
  hasDateOverlap(sampleStays, 'room-101', '2026-12-26', '2026-12-27') === false,
  'Cancelled stay does not block dates'
)
assert(
  hasDateOverlap(sampleStays, 'room-101', '2026-12-11', '2026-12-13') === false,
  'Checked-out stay does not block dates'
)
assert(
  hasDateOverlap(sampleStays, 'room-103', '2026-12-20', '2026-12-23') === false,
  'Different room is not blocked'
)
assert(
  hasDateOverlap(sampleStays, 'room-101', '2026-12-20', '2026-12-23', 'stay-1') === false,
  'Excluding self stay ID allows in-place edit'
)

// ── 2. Hospitality KPIs & Daily Staff Cash-Up Math ──
console.log('\n--- 2. ADR, RevPAR, Occupancy & Staff Cash-Up Math ---')
const rooms = [
  { id: 'r1', room_number: '101', nightly_rate: 800, housekeeping_status: 'occupied' },
  { id: 'r2', room_number: '102', nightly_rate: 1200, housekeeping_status: 'occupied' },
  { id: 'r3', room_number: '103', nightly_rate: 600, housekeeping_status: 'clean' },
  { id: 'r4', room_number: '104', nightly_rate: 600, housekeeping_status: 'dirty' }
]
const stays = [
  { id: 's1', room_id: 'r1', check_in_date: '2026-12-20', check_out_date: '2026-12-22', nightly_rate: 800, status: 'checked_in' },
  { id: 's2', room_id: 'r2', check_in_date: '2026-12-19', check_out_date: '2026-12-21', nightly_rate: 1200, status: 'checked_in' },
  { id: 's3', room_id: 'r4', check_in_date: '2026-12-18', check_out_date: '2026-12-20', nightly_rate: 600, status: 'checked_out' }
]
const staff = [
  { id: 'st-1', auth_user_id: 'u-rec-1', name: 'Mutale Banda', role: 'receptionist', status: 'active' },
  { id: 'st-2', auth_user_id: 'u-rec-2', name: 'Grace Phiri', role: 'receptionist', status: 'active' }
]
const payments = [
  { id: 'p1', stay_id: 's1', amount: 800, method: 'cash', status: 'success', paid_at: '2026-12-20T09:15:00Z', recorded_by: 'u-rec-1' },
  { id: 'p2', stay_id: 's2', amount: 1200, method: 'momo_mtn', status: 'success', paid_at: '2026-12-20T11:30:00Z', recorded_by: 'u-rec-1' },
  { id: 'p3', stay_id: 's2', amount: 500, method: 'bank_transfer', status: 'success', paid_at: '2026-12-20T14:00:00Z', recorded_by: 'u-rec-2' },
  { id: 'p4', stay_id: 's1', amount: 999, method: 'cash', status: 'pending', paid_at: '2026-12-20T15:00:00Z', recorded_by: 'u-rec-2' },
  { id: 'p5', stay_id: 's3', amount: 600, method: 'cash', status: 'success', paid_at: '2026-12-19T12:00:00Z', recorded_by: 'u-rec-1' }
]

const kpis = computeHospitalityKPIs(rooms, stays, payments, '2026-12-20')
assert(kpis.occupancyRate === 50, `Occupancy is 50% (2/4 rooms), got ${kpis.occupancyRate}`)
assert(kpis.adr === 1000, `ADR is K1000 ((800+1200)/2), got ${kpis.adr}`)
assert(kpis.revpar === 500, `RevPAR is K500 ((800+1200)/4), got ${kpis.revpar}`)
assert(kpis.checkInsToday === 1 && kpis.checkOutsToday === 1, 'Arrivals=1 and Departures=1 on 2026-12-20')
assert(kpis.cashToday === 800 && kpis.momoToday === 1200 && kpis.bankCardToday === 500, 'Method splits ignore pending & prior-day rows')
assert(kpis.totalRevenueToday === 2500, `Total collected today is K2500, got ${kpis.totalRevenueToday}`)

const cashUp = buildDailyCashUpByStaff(payments, staff, '2026-12-20')
assert(cashUp.totalCollected === 2500 && cashUp.paymentCount === 3, 'Daily cash-up counts 3 cleared payments totaling K2500')
assert(cashUp.byStaff.length === 2, 'Daily cash-up splits across 2 staff members')
assert(cashUp.byStaff[0].name === 'Mutale Banda' && cashUp.byStaff[0].total === 2000 && cashUp.byStaff[0].cash === 800 && cashUp.byStaff[0].momo === 1200, 'Staff #1 totals match exactly')
assert(cashUp.byStaff[1].name === 'Grace Phiri' && cashUp.byStaff[1].total === 500 && cashUp.byStaff[1].bank_card === 500, 'Staff #2 totals match exactly')

// ── 3. Receptionist / Staff RBAC ──
console.log('\n--- 3. Receptionist / Staff RBAC ---')
assert(
  resolveGuardRedirect({ requiresRole: 'landlord', isAuthenticated: true, currentRole: 'staff', to: { path: '/app/pos' } }) === null,
  'Receptionist allowed on /app/pos'
)
assert(
  resolveGuardRedirect({ requiresRole: 'landlord', isAuthenticated: true, currentRole: 'staff', to: { path: '/app/rooms' } }) === null,
  'Receptionist allowed on /app/rooms'
)
assert(
  resolveGuardRedirect({ requiresRole: 'landlord', isAuthenticated: true, currentRole: 'staff', to: { path: '/app/financials' } }) === null,
  'Receptionist allowed on /app/financials'
)
assert(
  resolveGuardRedirect({ requiresRole: 'landlord', isAuthenticated: true, currentRole: 'staff', to: { path: '/app/staff', meta: { ownerOnly: true } } })?.path === '/app/pos',
  'Receptionist blocked from /app/staff -> /app/pos'
)
assert(
  resolveGuardRedirect({ requiresRole: 'landlord', isAuthenticated: true, currentRole: 'staff', to: { path: '/app/settings', meta: { ownerOnly: true } } })?.path === '/app/pos',
  'Receptionist blocked from /app/settings -> /app/pos'
)
assert(
  resolveGuardRedirect({ requiresRole: 'landlord', isAuthenticated: true, currentRole: 'staff', accountStatus: 'suspended', to: { path: '/app/pos' } })?.path === '/account-held',
  'Suspended receptionist blocked -> /account-held'
)
assert(
  resolveGuardRedirect({ requiresRole: 'superadmin', isAuthenticated: true, currentRole: 'staff', to: { path: '/admin' } })?.path === '/app/pos',
  'Receptionist blocked from /admin -> /app/pos'
)
assert(
  resolveGuardRedirect({ requiresRole: 'landlord', isAuthenticated: true, currentRole: 'landlord', to: { path: '/app/staff', meta: { ownerOnly: true } } }) === null,
  'Property owner allowed on /app/staff'
)

// ── 4. Dual QR Receipt Verification & PII Masking ──
console.log('\n--- 4. Dual QR Verification & PII Masking ---')
assert(maskNameToInitials('Chanda Mulenga') === 'C. M.', 'maskNameToInitials masks full names cleanly')

const tenancyPayload = buildVerifiedReceiptPayload({
  receipt_number: 'REC-2026-000101',
  amount: 1500,
  paid_at: '2026-12-20T10:00:00Z',
  method: 'momo_mtn',
  tenancy: {
    tenant: { name: 'Mwape Kunda', phone: '0977111222' },
    bed_space: { label: 'Bed 101-A', room: { property: { name: 'Greenview House' } } }
  },
  stay: null
})
assert(
  tenancyPayload.verified === true && tenancyPayload.receipt_type === 'tenancy' && tenancyPayload.payer === 'M. K.' && tenancyPayload.bed === 'Bed 101-A',
  'Tenancy QR verification payload masks payer to initials'
)
assert(!JSON.stringify(tenancyPayload).includes('0977111222') && !JSON.stringify(tenancyPayload).includes('Mwape'), 'Tenancy QR payload leaks zero full name or phone')

const stayPayload = buildVerifiedReceiptPayload({
  receipt_number: 'REC-2026-000202',
  amount: 1600,
  paid_at: '2026-12-20T11:00:00Z',
  method: 'cash',
  tenancy: null,
  stay: {
    guest_name: 'Chanda Mulenga',
    guest_phone: '0966555444',
    guest_id_number: '223344/10/1',
    check_in_date: '2026-12-20',
    check_out_date: '2026-12-22',
    nights: 2,
    room: { room_number: '104', room_category: 'Deluxe', property: { name: 'Zambezi Palms Lodge' } }
  }
})
assert(
  stayPayload.verified === true &&
    stayPayload.receipt_type === 'stay' &&
    stayPayload.payer === 'C. M.' &&
    stayPayload.bed === 'Room 104 (Deluxe)' &&
    stayPayload.check_in_date === '2026-12-20' &&
    stayPayload.check_out_date === '2026-12-22' &&
    stayPayload.nights === 2,
  'Stay QR verification payload returns masked initials, room & stay dates'
)
assert(
  !JSON.stringify(stayPayload).includes('0966555444') &&
    !JSON.stringify(stayPayload).includes('223344/10/1') &&
    !JSON.stringify(stayPayload).includes('Chanda'),
  'Stay QR payload leaks zero guest phone, NRC, or full name'
)

// ── 5. Terminology, Manual Mode & SQL Migration Guards ──
console.log('\n--- 5. Terminology, PAYMENTS_ENABLED=false Manual Mode & Migration ---')
assert(normalizePropertyType('hospitality') === 'hospitality', 'normalizePropertyType recognizes hospitality')
assert(isHospitalityProperty({ property_type: 'hospitality' }) === true, 'isHospitalityProperty returns true for hospitality')
const hTerms = getPropertyTerms({ property_type: 'hospitality' })
assert(hTerms.isHospitality === true && hTerms.shortBadge === 'Executive • Lodge POS', 'getPropertyTerms returns Executive • Lodge POS metadata')
assert(getPropertyTerms({ property_type: 'boarding_house' }).isHospitality === false, 'Basic Suite boarding_house keeps isHospitality=false')
assert(getPropertyTerms({ property_type: 'residential' }).isHospitality === false, 'Basic Suite residential keeps isHospitality=false')

const staysRouteSrc = read('server/routes/stays.js')
assert(staysRouteSrc.includes("router.post('/check-in'"), 'stays.js defines POST /check-in')
assert(staysRouteSrc.includes("router.post('/:id/payment'"), 'stays.js defines POST /:id/payment')
assert(staysRouteSrc.includes("router.post('/:id/check-out'"), 'stays.js defines POST /:id/check-out')
assert(staysRouteSrc.includes("router.patch('/rooms/:roomId/housekeeping'"), 'stays.js defines PATCH /rooms/:roomId/housekeeping')
assert(staysRouteSrc.includes("router.get('/cash-up'"), 'stays.js defines GET /cash-up')
assert(staysRouteSrc.includes('use_momo_stk') && staysRouteSrc.includes("PAYMENTS_ENABLED === 'false'"), 'Manual Cash/MoMo recording stays active while Lenco STK respects PAYMENTS_ENABLED=false')
assert(staysRouteSrc.includes("req.staffRole === 'receptionist'") && staysRouteSrc.includes("req.staffRole !== 'owner'"), 'stays.js enforces anti-leakage rack-rate floor & owner-only staff endpoints')

const migSql = read('supabase/migrations/20261212_production_baseline.sql')
assert(migSql.includes("'hospitality'"), 'Migration widens properties.property_type to include hospitality')
assert(migSql.includes('CREATE TABLE IF NOT EXISTS public.property_staff'), 'Migration creates public.property_staff')
assert(migSql.includes('CREATE TABLE IF NOT EXISTS public.stays'), 'Migration creates public.stays')
assert(migSql.includes('prevent_stay_date_overlap'), 'Migration adds overlap-prevention trigger')
assert(migSql.includes('enforce_stay_anti_leakage'), 'Migration adds anti-leakage trigger')
assert(migSql.includes('payments_tenancy_or_stay_xor_check'), 'Migration enforces tenancy_id XOR stay_id on payments')
assert(migSql.includes('REVOKE INSERT, UPDATE, DELETE ON public.payments'), 'Migration preserves server-only writes on payments')
assert(!fs.existsSync(path.join(root, 'supabase/migrations/20261220_hospitality_lodge_pos.sql')), 'Hospitality SQL merged cleanly into unified 20261212_production_baseline.sql')

// ── 6. Hospitality Global Search, Live Alerts & 3-Way Superadmin Split ──
console.log('\n--- 6. Hospitality Global Search, Live Alerts & Superadmin 3-Way Split ---')
const hospState = {
  currentProperty: { id: 'p-1', property_type: 'hospitality' },
  rooms: [
    { id: 'rm-1', room_number: '201', room_category: 'Suite', nightly_rate: 1200, housekeeping_status: 'dirty' }
  ],
  stays: [
    { id: 'st-1', room_id: 'rm-1', room_number: '201', guest_name: 'Chanda Mulenga', check_in_date: '2026-12-19', check_out_date: '2026-12-20', status: 'checked_in' }
  ],
  payments: [],
  reports: []
}
const searchRes = searchWorkspace('Chanda', hospState)
assert(searchRes.total === 1 && searchRes.groups[0].key === 'stays' && searchRes.groups[0].items[0].to === '/app/pos', '⌘K search finds hospitality guests and routes to /app/pos')
const roomSearchRes = searchWorkspace('Suite', hospState)
assert(roomSearchRes.total === 1 && roomSearchRes.groups[0].items[0].to === '/app/rooms', '⌘K search finds lodge rooms by category and routes to /app/rooms')
const hospAlerts = buildLiveNotifications(hospState, new Date('2026-12-20T09:00:00Z'))
assert(hospAlerts.some(a => a.id === 'hospitality-departures-today') && hospAlerts.some(a => a.id === 'hospitality-dirty-rooms'), 'Live alerts flag today departures and dirty rooms')

const adminRouteSrc = read('server/routes/admin.js')
assert(adminRouteSrc.includes('hospitalityProps') && adminRouteSrc.includes('hospitalityGmvThisMonth'), 'Superadmin /api/admin/overview & /landlords include 3-way hospitality split and stay GMV')

// ── 7. Interactive Isometric Lodge Compound Map Layout ──
console.log('\n--- 7. Interactive Isometric Lodge Compound Map ---')
assert(resolveBuildingStyle('Chalet') === 'chalet', 'resolveBuildingStyle maps Chalet -> chalet')
assert(resolveBuildingStyle('Executive') === 'suite' && resolveBuildingStyle('Suite') === 'suite', 'resolveBuildingStyle maps Suite/Executive -> suite')
assert(resolveBuildingStyle('Apartment') === 'apartment', 'resolveBuildingStyle maps Apartment -> apartment')
assert(resolveBuildingStyle('Standard') === 'cottage', 'resolveBuildingStyle maps Standard -> cottage')

const sixRoomsLayout = computeLodgeCompoundLayout([
  { id: '1', room_number: 'Chalet 1', room_category: 'Chalet' },
  { id: '2', room_number: 'Chalet 2', room_category: 'Chalet' },
  { id: '3', room_number: 'Suite A', room_category: 'Suite' },
  { id: '4', room_number: 'Room 101', room_category: 'Standard' },
  { id: '5', room_number: 'Apt 1', room_category: 'Apartment' },
  { id: '6', room_number: 'Chalet 3', room_category: 'Chalet' }
])
assert(sixRoomsLayout.nodes.length === 6, 'computeLodgeCompoundLayout plots all 6 rooms cleanly')
assert(sixRoomsLayout.paths.length === 7, 'computeLodgeCompoundLayout connects Main Reception spine + 6 room spurs')
const minPairDist = (() => {
  let min = Infinity
  for (let i = 0; i < sixRoomsLayout.nodes.length; i++) {
    for (let j = i + 1; j < sixRoomsLayout.nodes.length; j++) {
      const a = sixRoomsLayout.nodes[i]
      const b = sixRoomsLayout.nodes[j]
      min = Math.min(min, Math.hypot(a.x - b.x, a.y - b.y))
    }
  }
  return min
})()
assert(minPairDist >= 120, `All isometric buildings keep generous spacing (min=${Math.round(minPairDist)}px >= 120px)`)
const largeLayout = computeLodgeCompoundLayout(Array.from({ length: 16 }, (_, i) => ({ id: `r-${i}`, room_number: `${101 + i}`, room_category: 'Standard' })))
assert(largeLayout.nodes.length === 16 && largeLayout.viewBox.height > sixRoomsLayout.viewBox.height, 'Compound canvas scales height dynamically for 16+ room lodges')

const roomsBoardSrc = read('src/views/LodgeRoomsBoard.vue')
assert(roomsBoardSrc.includes('LodgeCompoundMap') && roomsBoardSrc.includes("viewMode = ref('map')"), 'LodgeRoomsBoard defaults to Interactive Isometric Compound Map with Grid toggle')

console.log(`\nSummary: ${passed} Passed, ${failed} Failed`)
process.exit(failed > 0 ? 1 : 0)
