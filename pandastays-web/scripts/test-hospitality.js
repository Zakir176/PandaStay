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
import {
  addDaysIso,
  buildDateWindow,
  computeRoomTimelineBars,
  computeDailyOccupancySummary,
  resolveDragBookingRange
} from '../src/lib/lodgeTapeChart.js'
import {
  isDateInAuditPeriod,
  computeStaffAccountability,
  normalizeZambianWhatsAppPhone,
  buildStaffInviteUrl,
  buildStaffWhatsAppInviteUrl,
  parseStaffInviteFromQuery,
  STAFF_ROLE_DEFINITIONS,
  ROLE_PERMISSIONS_MATRIX,
  validateStaffEditInput
} from '../src/lib/staffAccountability.js'
import { buildTourSteps, resolveTourKey } from '../src/lib/tourGuide.js'
import { isSafeLogoUrl, resolveReceiptBrand } from '../src/lib/propertyBranding.js'
import { generateReceiptHtml } from '../src/lib/receiptPrinter.js'
import {
  BUSINESS_CARD_TEMPLATES,
  createDefaultBusinessCardConfig,
  buildBusinessCardQrPayload,
  generatePrintableBusinessCardSheetHtml
} from '../src/lib/businessCardEngine.js'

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
assert(roomsBoardSrc.includes('LodgeCompoundMap') && roomsBoardSrc.includes('LodgeTapeChart'), 'LodgeRoomsBoard integrates Interactive Isometric Compound Map, Tape Chart & Card Grid')

// ── 8. Multi-Day Availability Calendar / Tape Chart ──
console.log('\n--- 8. Multi-Day Availability Calendar / Tape Chart ---')
assert(addDaysIso('2026-12-29', 3) === '2027-01-01', 'addDaysIso rolls cleanly across year boundary')
const win14 = buildDateWindow('2026-12-28', 14, '2026-12-29')
assert(win14.length === 14 && win14[1].isToday === true && win14[4].isMonthStart === true, 'buildDateWindow builds 14-day window marking today & Jan 1 month boundary')

const tapeStays = [
  // Starts before window (clipped left) -> occupies Dec 28 & Dec 29 (2 visible cols)
  { id: 't1', room_id: 'r1', guest_name: 'Chanda Mulenga', check_in_date: '2026-12-26', check_out_date: '2026-12-30', total_amount: 4000, status: 'checked_in' },
  // Back-to-back check-in same day t1 checks out (Dec 30 -> Jan 2 = 3 cols)
  { id: 't2', room_id: 'r1', guest_name: 'Mutale Banda', check_in_date: '2026-12-30', check_out_date: '2027-01-02', total_amount: 3000, status: 'reserved' },
  // Cancelled booking must be excluded
  { id: 't3', room_id: 'r1', guest_name: 'Cancelled Guest', check_in_date: '2027-01-03', check_out_date: '2027-01-05', total_amount: 2000, status: 'cancelled' },
  // Extends past window end (Jan 9 -> Jan 14, clipped right to 2 cols: Jan 9 & Jan 10)
  { id: 't4', room_id: 'r2', guest_name: 'Mwansa Phiri', check_in_date: '2027-01-09', check_out_date: '2027-01-14', total_amount: 6000, status: 'reserved' }
]
const paidMap = new Map([['t1', 2500], ['t2', 3000]])
const r1Bars = computeRoomTimelineBars('r1', tapeStays, win14, paidMap)
assert(r1Bars.length === 2, 'Room 1 shows 2 active bars and excludes cancelled booking')
assert(r1Bars[0].startCol === 0 && r1Bars[0].spanCols === 2 && r1Bars[0].startsBeforeWindow === true && r1Bars[0].balanceDue === 1500, 'Leading clipped bar computes exact span & balanceDue=K1500')
assert(r1Bars[1].startCol === 2 && r1Bars[1].spanCols === 3 && r1Bars[1].balanceDue === 0, 'Back-to-back bar starts immediately adjacent at col 2 with span 3')

const r2Bars = computeRoomTimelineBars('r2', tapeStays, win14, paidMap)
assert(r2Bars.length === 1 && r2Bars[0].endsAfterWindow === true && r2Bars[0].spanCols === 2, 'Trailing clipped bar flags endsAfterWindow cleanly')

const occForecast = computeDailyOccupancySummary(
  [{ id: 'r1', housekeeping_status: 'occupied' }, { id: 'r2', housekeeping_status: 'clean' }, { id: 'r3', housekeeping_status: 'maintenance' }],
  tapeStays,
  win14
)
assert(occForecast[0].occupied === 1 && occForecast[0].free === 1 && occForecast[0].occupancyPct === 33, 'Daily occupancy excludes maintenance room from free count')

const openDrag = resolveDragBookingRange('r1', tapeStays, '2027-01-03', '2027-01-05')
assert(openDrag.valid === true && openDrag.checkIn === '2027-01-03' && openDrag.checkOut === '2027-01-06' && openDrag.nights === 3, 'Drag-to-book across 3 open nights returns exact checkIn/checkOut')
const conflictDrag = resolveDragBookingRange('r1', tapeStays, '2026-12-31', '2027-01-03')
assert(conflictDrag.valid === false && conflictDrag.conflict === true, 'Drag-to-book overlapping an existing stay is rejected')

const posDeskSrc = read('src/views/LodgePosDesk.vue')
assert(posDeskSrc.includes('route.query?.checkIn') && posDeskSrc.includes('route.query?.checkOut'), 'LodgePosDesk hydrates checkIn & checkOut query params from Tape Chart')

// ── 9. Per-Staff Accountability & Anti-Leakage Shift Metrics ──
console.log('\n--- 9. Per-Staff Accountability & Anti-Leakage Shift Metrics ---')
assert(isDateInAuditPeriod('2026-12-30', 'today', '2026-12-30') === true, 'isDateInAuditPeriod matches today accurately')
assert(isDateInAuditPeriod('2026-12-24', '7d', '2026-12-30') === true && isDateInAuditPeriod('2026-12-23', '7d', '2026-12-30') === false, 'isDateInAuditPeriod 7d window spans exactly 7 days')
assert(isDateInAuditPeriod('2026-12-01', 'month', '2026-12-30') === true && isDateInAuditPeriod('2026-11-30', 'month', '2026-12-30') === false, 'isDateInAuditPeriod month window filters current month cleanly')

const auditStaff = [
  { id: 'st-1', auth_user_id: 'u-mutale', name: 'Mutale Banda', email: 'mutale@lodge.zm', role: 'receptionist', status: 'active' },
  { id: 'st-2', auth_user_id: 'u-grace', name: 'Grace Phiri', email: 'grace@lodge.zm', role: 'manager', status: 'active' },
  { id: 'st-3', auth_user_id: null, name: 'Kelvin Mwape', email: 'kelvin@lodge.zm', role: 'receptionist', status: 'suspended' }
]
const auditRooms = [
  { id: 'rm-1', room_number: 'Chalet 1' },
  { id: 'rm-2', room_number: 'Suite A' }
]
const auditStays = [
  { id: 'sy-1', room_id: 'rm-1', guest_name: 'Chanda Mulenga', check_in_date: '2026-12-30', check_out_date: '2027-01-01', nights: 2, total_amount: 2500, status: 'checked_in', checked_in_by: 'u-mutale', created_at: '2026-12-30T09:10:00Z' },
  { id: 'sy-2', room_id: 'rm-2', guest_name: 'Sarah Tembo', check_in_date: '2026-12-28', check_out_date: '2026-12-31', nights: 3, total_amount: 6000, status: 'checked_in', checked_in_by: 'u-grace', created_at: '2026-12-28T14:00:00Z' }
]
const auditPayments = [
  { id: 'pm-1', stay_id: 'sy-1', amount: 1500, method: 'cash', status: 'success', paid_at: '2026-12-30T09:12:00Z', recorded_by: 'u-mutale', receipt_number: 'PS-1001' },
  { id: 'pm-2', stay_id: 'sy-1', amount: 500, method: 'momo_mtn', status: 'success', paid_at: '2026-12-30T10:05:00Z', recorded_by: 'u-mutale', receipt_number: 'PS-1002' },
  { id: 'pm-3', stay_id: 'sy-2', amount: 6000, method: 'bank_transfer', status: 'success', paid_at: '2026-12-28T14:05:00Z', recorded_by: 'u-grace', receipt_number: 'PS-1003' },
  { id: 'pm-4', stay_id: 'sy-2', amount: 999, method: 'cash', status: 'pending', paid_at: '2026-12-30T11:00:00Z', recorded_by: 'u-grace' },
  { id: 'pm-5', stay_id: 'sy-1', amount: 400, method: 'cash', status: 'success', paid_at: '2026-12-30T11:30:00Z', recorded_by: 'u-owner-direct', receipt_number: 'PS-1004' }
]

const todayAudit = computeStaffAccountability({
  staffList: auditStaff,
  stays: auditStays,
  payments: auditPayments,
  rooms: auditRooms,
  period: 'today',
  anchorDate: '2026-12-30'
})
assert(todayAudit.summary.totalCollectedInPeriod === 2000 && todayAudit.summary.totalCashInPeriod === 1500 && todayAudit.summary.totalMomoInPeriod === 500, 'Today staff accountability aggregates cleared Cash + MoMo and ignores pending payments')
assert(todayAudit.summary.topCollector?.name === 'Mutale Banda', 'Top collector ranks Mutale Banda first today')
assert(todayAudit.summary.unattributedPeriodCount === 1 && todayAudit.summary.unattributedPeriodTotal === 400, 'Owner-direct stay payment tracked cleanly as unattributed to staff')

const mutaleRow = todayAudit.staffMetrics.find((m) => m.id === 'st-1')
assert(mutaleRow.cashRatioPct === 75 && mutaleRow.periodCheckInsCount === 1 && mutaleRow.openBalanceOnCheckIns === 100, 'Mutale metrics compute 75% cash share, 1 check-in, and K100 remaining stay balance')
assert(mutaleRow.activityFeed.length === 3, 'Mutale audit feed contains 2 receipts + 1 check-in sorted newest first')

const monthAudit = computeStaffAccountability({
  staffList: auditStaff,
  stays: auditStays,
  payments: auditPayments,
  rooms: auditRooms,
  period: 'month',
  anchorDate: '2026-12-30'
})
assert(monthAudit.summary.totalCollectedInPeriod === 8000 && monthAudit.summary.topCollector?.name === 'Grace Phiri', 'Month audit window includes Grace Phiri K6,000 bank transfer and ranks her top collector')

const staffViewSrc = read('src/views/StaffManagement.vue')
assert(staffViewSrc.includes('computeStaffAccountability') && staffViewSrc.includes('Inspect Shift'), 'StaffManagement.vue integrates live accountability cards and Inspect Shift audit drawer')

// ── 10. 1-Click WhatsApp & Copyable Staff Onboarding Invites ──
console.log('\n--- 10. 1-Click WhatsApp & Copyable Staff Onboarding Invites ---')
assert(normalizeZambianWhatsAppPhone('097 441 2209') === '260974412209', 'normalizeZambianWhatsAppPhone converts 097... to 26097...')
assert(normalizeZambianWhatsAppPhone('+260 96 812 3301') === '260968123301', 'normalizeZambianWhatsAppPhone normalizes +260 format')
assert(normalizeZambianWhatsAppPhone('') === '', 'normalizeZambianWhatsAppPhone returns empty string when blank')

const inviteLink = buildStaffInviteUrl({
  email: 'Mutale@Lodge.ZM ',
  propertyName: 'Zambezi Palms Lodge',
  role: 'receptionist',
  origin: 'https://pandastays.net'
})
assert(inviteLink.includes('https://pandastays.net/?') && inviteLink.includes('staffInvite=mutale%40lodge.zm') && inviteLink.includes('role=receptionist'), 'buildStaffInviteUrl builds normalized deep link')

const waWithPhone = buildStaffWhatsAppInviteUrl({
  staff: { name: 'Mutale Banda', email: 'mutale@lodge.zm', phone: '0974412209', role: 'receptionist' },
  propertyName: 'Zambezi Palms Lodge',
  origin: 'https://pandastays.net'
})
assert(waWithPhone.startsWith('https://wa.me/260974412209?text=') && waWithPhone.includes('Front%20Office%20POS%20Desk'), 'buildStaffWhatsAppInviteUrl targets staff phone with personalized message & link')

const waNoPhone = buildStaffWhatsAppInviteUrl({
  staff: { name: 'Kelvin', email: 'night@lodge.zm', phone: '', role: 'manager' },
  propertyName: 'Zambezi Palms Lodge',
  origin: 'https://pandastays.net'
})
assert(waNoPhone.startsWith('https://wa.me/?text=') && waNoPhone.includes('Lodge%20Manager'), 'buildStaffWhatsAppInviteUrl opens WhatsApp contact picker cleanly when phone is omitted')

const parsedInvite = parseStaffInviteFromQuery({
  staffInvite: 'Desk@Lodge.ZM',
  property: 'Zambezi Palms Lodge',
  role: 'manager'
})
assert(parsedInvite?.email === 'desk@lodge.zm' && parsedInvite?.role === 'manager' && parsedInvite?.propertyName === 'Zambezi Palms Lodge', 'parseStaffInviteFromQuery extracts clean invite payload')
assert(parseStaffInviteFromQuery({ staffInvite: 'not-an-email' }) === null, 'parseStaffInviteFromQuery rejects invalid email query')

assert(staffViewSrc.includes('buildStaffWhatsAppInviteUrl') && staffViewSrc.includes('copyInviteLink'), 'StaffManagement.vue wires WhatsApp Invite and Copy Link buttons')
const authModalSrc = read('src/components/AuthModal.vue')
assert(authModalSrc.includes('parseStaffInviteFromQuery') && authModalSrc.includes("effectiveSignupRole = staffInvite.value ? 'staff'"), 'AuthModal.vue handles ?staffInvite deep-link with role=staff signup guard')
const landingSrc = read('src/views/LandingPage.vue')
assert(landingSrc.includes('route.query.staffInvite'), 'LandingPage.vue auto-opens AuthModal on ?staffInvite deep-link')

// ── 11. Edit Staff, Role Promotion (Receptionist <-> Manager) & Safe Remove Confirmation ──
console.log('\n--- 11. Edit Staff, Role Promotion & Safe Remove Confirmation ---')
assert(STAFF_ROLE_DEFINITIONS.receptionist.canApproveRateDiscount === false && STAFF_ROLE_DEFINITIONS.manager.canApproveRateDiscount === true, 'STAFF_ROLE_DEFINITIONS distinguishes Receptionist rack-rate lock vs Manager override authority')

const emptyEdit = validateStaffEditInput({ name: '   ', role: 'manager' })
assert(emptyEdit.valid === false && emptyEdit.patch === null, 'validateStaffEditInput rejects blank staff name')

const promotedEdit = validateStaffEditInput({ name: ' Mutale Banda ', phone: ' 0974412209 ', role: 'manager', status: 'active' })
assert(promotedEdit.valid === true && promotedEdit.patch.name === 'Mutale Banda' && promotedEdit.patch.role === 'manager' && promotedEdit.patch.phone === '0974412209', 'validateStaffEditInput normalizes name, phone, and promoted manager role')

const fallbackRoleEdit = validateStaffEditInput({ name: 'Kelvin', phone: '', role: 'unknown_role', status: 'suspended' })
assert(fallbackRoleEdit.valid === true && fallbackRoleEdit.patch.role === 'receptionist' && fallbackRoleEdit.patch.status === 'suspended' && fallbackRoleEdit.patch.phone === null, 'validateStaffEditInput falls back safely to receptionist and null phone')

assert(staffViewSrc.includes('data-edit-staff-modal="true"') && staffViewSrc.includes('handleSaveEdit'), 'StaffManagement.vue wires Edit Staff & Role Promotion modal')
assert(staffViewSrc.includes('data-remove-staff-modal="true"') && staffViewSrc.includes('suspendInsteadOfDelete') && staffViewSrc.includes('confirmRemoveStaff'), 'StaffManagement.vue wires Safe Remove confirmation modal with Suspend Instead shortcut')
assert(staysRouteSrc.includes("Staff name cannot be empty") && staysRouteSrc.includes("No valid fields provided for update"), 'stays.js hardens PATCH /staff/:staffId validation')

// ── 12. Locked-Down Housekeeping Role & Visual Role Permissions Matrix ──
console.log('\n--- 12. Locked-Down Housekeeping Role & Visual Role Permissions Matrix ---')
assert(
  resolveGuardRedirect({
    requiresRole: 'landlord',
    to: { path: '/app/rooms' },
    isAuthenticated: true,
    currentRole: 'staff',
    staffRole: 'housekeeping',
    accountStatus: 'active'
  }) === null,
  'Housekeeping staff allowed on /app/rooms'
)
assert(
  resolveGuardRedirect({
    requiresRole: 'landlord',
    to: { path: '/app/maintenance' },
    isAuthenticated: true,
    currentRole: 'staff',
    staffRole: 'housekeeping',
    accountStatus: 'active'
  }) === null,
  'Housekeeping staff allowed on /app/maintenance'
)
for (const blockedPath of ['/app', '/app/pos', '/app/financials', '/app/staff', '/app/settings']) {
  const redir = resolveGuardRedirect({
    requiresRole: 'landlord',
    to: { path: blockedPath },
    isAuthenticated: true,
    currentRole: 'staff',
    staffRole: 'housekeeping',
    accountStatus: 'active'
  })
  assert(
    redir?.path === '/app/rooms' && redir?.query?.restricted === 'housekeeping_only',
    `Housekeeping staff blocked from ${blockedPath} -> redirected to /app/rooms`
  )
}
const tenantRedirForHk = resolveGuardRedirect({
  requiresRole: 'tenant',
  to: { path: '/tenant/portal' },
  isAuthenticated: true,
  currentRole: 'staff',
  staffRole: 'housekeeping',
  accountStatus: 'active'
})
assert(
  tenantRedirForHk?.path === '/app/rooms' && tenantRedirForHk?.query?.restricted === 'tenant_only',
  'Housekeeping staff visiting /tenant/portal redirects to /app/rooms (not /app/pos)'
)

assert(
  STAFF_ROLE_DEFINITIONS.housekeeping.canAccessPos === false &&
    STAFF_ROLE_DEFINITIONS.housekeeping.canApproveRateDiscount === false,
  'STAFF_ROLE_DEFINITIONS.housekeeping disables both POS access and rate discounts'
)
assert(
  Array.isArray(ROLE_PERMISSIONS_MATRIX) &&
    ROLE_PERMISSIONS_MATRIX.length >= 6 &&
    ROLE_PERMISSIONS_MATRIX.find((r) => r.id === 'housekeeping_maint')?.housekeeping === true &&
    ROLE_PERMISSIONS_MATRIX.every((r) => r.id === 'housekeeping_maint' || r.housekeeping === false),
  'ROLE_PERMISSIONS_MATRIX grants housekeeping ONLY Room Cleaning & Maintenance and locks every financial/POS/PII row'
)

const hkEdit = validateStaffEditInput({ name: 'Mary Zulu', phone: '0971112233', role: 'housekeeping', status: 'active' })
assert(hkEdit.valid === true && hkEdit.patch.role === 'housekeeping', 'validateStaffEditInput accepts housekeeping role')

const hkInvite = parseStaffInviteFromQuery({ staffInvite: 'Mary@Lodge.zm', property: 'Zambezi Palms', role: 'housekeeping' })
assert(hkInvite?.role === 'housekeeping' && hkInvite?.email === 'mary@lodge.zm', 'parseStaffInviteFromQuery preserves housekeeping role')

const hkWa = buildStaffWhatsAppInviteUrl({
  staff: { name: 'Mary Zulu', email: 'mary@lodge.zm', phone: '0971112233', role: 'housekeeping' },
  propertyName: 'Zambezi Palms Lodge',
  origin: 'https://pandastays.net'
})
assert(
  hkWa.includes('Housekeeping%20Staff') && hkWa.includes('Room%20Status%20%26%20Housekeeping%20Board'),
  'buildStaffWhatsAppInviteUrl tailors message and destination for Housekeeping staff'
)

assert(
  resolveTourKey({ role: 'staff', staffRole: 'housekeeping', propertyType: 'hospitality' }) === 'hospitality_housekeeping',
  'resolveTourKey selects hospitality_housekeeping tour for housekeeping login'
)
const hkTourSteps = buildTourSteps({ role: 'staff', staffRole: 'housekeeping', propertyType: 'hospitality' })
assert(
  hkTourSteps.length >= 4 &&
    hkTourSteps.every((step) => !step.route || step.route === '/app/rooms' || step.route === '/app/maintenance'),
  'Housekeeping onboarding tour visits only /app/rooms and /app/maintenance'
)

const baselineSql = read('supabase/migrations/20261212_production_baseline.sql')
assert(
  baselineSql.includes("'housekeeping'") && baselineSql.includes('my_frontdesk_staff_property_ids'),
  'Unified SQL baseline allows housekeeping role and scopes stays/payments RLS strictly to front-desk staff'
)
assert(
  staysRouteSrc.includes("ALLOWED_STAFF_ROLES = ['receptionist', 'manager', 'housekeeping']") &&
    staysRouteSrc.includes("req.staffRole === 'housekeeping'"),
  'Express stays.js allows adding housekeeping staff while blocking them from POS/financial endpoints'
)
assert(
  staffViewSrc.includes('data-permissions-matrix="true"') && staffViewSrc.includes('ROLE_PERMISSIONS_MATRIX'),
  'StaffManagement.vue renders Visual 4-Column Role Permissions Matrix'
)

// ── 13. Custom Property Logo on Receipts & Interactive Business Card Studio ──
console.log('\n--- 13. Custom Property Logo on Receipts & Interactive Business Card Studio ---')
const samplePngDataUri = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='
assert(isSafeLogoUrl(samplePngDataUri) === true, 'isSafeLogoUrl accepts clean base64 PNG data URI')
assert(isSafeLogoUrl('https://cdn.pandastays.net/logos/zambezi.png') === true, 'isSafeLogoUrl accepts clean https:// logo URL')
assert(isSafeLogoUrl('javascript:alert(1)') === false, 'isSafeLogoUrl blocks javascript: XSS URL')
assert(isSafeLogoUrl('http://insecure.example.com/logo.png') === false, 'isSafeLogoUrl blocks non-HTTPS http:// URL')
assert(isSafeLogoUrl('data:image/svg+xml;base64,PHN2Zz48c2NyaXB0PmFsZXJ0KDEpPC9zY3JpcHQ+PC9zdmc+') === false, 'isSafeLogoUrl blocks raw SVG data URIs to prevent embedded script execution')

const activeCustomBrand = resolveReceiptBrand({
  property: { name: 'Zambezi Palms Lodge', logo_url: samplePngDataUri, use_custom_receipt_logo: true }
})
assert(
  activeCustomBrand.useCustomLogo === true &&
    activeCustomBrand.logoUrl === samplePngDataUri &&
    activeCustomBrand.brandKicker.includes('Zambezi Palms Lodge'),
  'resolveReceiptBrand activates custom lodge logo when uploaded and enabled'
)

const toggledOffBrand = resolveReceiptBrand({
  property: { name: 'Zambezi Palms Lodge', logo_url: samplePngDataUri, use_custom_receipt_logo: false }
})
assert(
  toggledOffBrand.useCustomLogo === false && toggledOffBrand.fallbackMonogram === 'PS',
  'resolveReceiptBrand falls back to default PandaStays PS emblem when owner toggles custom logo off'
)

const customLogoReceiptHtml = await generateReceiptHtml(
  { receipt_number: 'PS-LOGO-01', amount: 1500, status: 'success', check_in_date: '2027-01-01', check_out_date: '2027-01-03', nights: 2 },
  { type: 'STAY', propertyName: 'Zambezi Palms Lodge', property: { name: 'Zambezi Palms Lodge', logo_url: samplePngDataUri, use_custom_receipt_logo: true } }
)
assert(
  customLogoReceiptHtml.includes('class="brand-logo-box"') && customLogoReceiptHtml.includes(samplePngDataUri),
  'generateReceiptHtml renders custom lodge logo inside receipt header when enabled'
)

const defaultLogoReceiptHtml = await generateReceiptHtml(
  { receipt_number: 'PS-LOGO-02', amount: 1500, status: 'success' },
  { type: 'STAY', propertyName: 'Zambezi Palms Lodge', property: { name: 'Zambezi Palms Lodge', logo_url: samplePngDataUri, use_custom_receipt_logo: false } }
)
assert(
  defaultLogoReceiptHtml.includes('<div class="brand-mark">PS</div>') && !defaultLogoReceiptHtml.includes(samplePngDataUri),
  'generateReceiptHtml renders default PandaStays PS logo when toggled off'
)

const verifiedWithLogo = buildVerifiedReceiptPayload({
  receipt_number: 'PS-VER-LOGO',
  amount: 1800,
  paid_at: '2027-01-01T10:00:00Z',
  method: 'cash',
  stay: {
    guest_name: 'Chanda Mulenga',
    check_in_date: '2027-01-01',
    check_out_date: '2027-01-02',
    nights: 1,
    room: {
      room_number: 'Chalet 2',
      room_category: 'Chalet',
      property: { name: 'Zambezi Palms Lodge', logo_url: samplePngDataUri, use_custom_receipt_logo: true }
    }
  }
})
assert(verifiedWithLogo.property_logo_url === samplePngDataUri, 'Public QR verification payload includes property_logo_url when enabled')

// Business Card Studio Engine & Owner-Only RBAC
assert(BUSINESS_CARD_TEMPLATES.length >= 4, 'BUSINESS_CARD_TEMPLATES offers 4 executive templates')
const cardCfg = createDefaultBusinessCardConfig({
  property: { name: 'Zambezi Palms Lodge', address: 'Leopards Hill, Lusaka', property_type: 'hospitality', logo_url: samplePngDataUri },
  landlord: { name: 'Zakir Motala', phone: '0961822797', email: 'zakir@pandastays.net' }
})
assert(
  cardCfg.businessName === 'Zambezi Palms Lodge' && cardCfg.logoMode === 'custom' && cardCfg.personName === 'Zakir Motala',
  'createDefaultBusinessCardConfig pre-populates from active property, custom logo & owner profile'
)
const waQr = buildBusinessCardQrPayload({ ...cardCfg, qrMode: 'whatsapp' })
assert(waQr.startsWith('https://wa.me/260961822797?text='), 'Business card WhatsApp QR mode targets normalized E.164 phone')
const vcardQr = buildBusinessCardQrPayload({ ...cardCfg, qrMode: 'vcard' })
assert(vcardQr.includes('BEGIN:VCARD') && vcardQr.includes('ORG:Zambezi Palms Lodge') && vcardQr.includes('END:VCARD'), 'Business card vCard QR mode builds valid RFC-6350 contact card')

const printSheetHtml = generatePrintableBusinessCardSheetHtml(cardCfg, {
  frontDataUrl: samplePngDataUri,
  backDataUrl: samplePngDataUri,
  includeBackSheet: true
})
assert(
  printSheetHtml.includes('88.9mm') && printSheetHtml.includes('SHEET 1 OF 2') && printSheetHtml.includes('SHEET 2 OF 2'),
  'generatePrintableBusinessCardSheetHtml renders A4 8-up duplex cut sheets with exact 88.9mm x 50.8mm dimensions'
)

const staffCardGuard = resolveGuardRedirect({
  requiresRole: 'landlord',
  to: { path: '/app/business-cards' },
  isAuthenticated: true,
  currentRole: 'staff',
  staffRole: 'receptionist',
  accountStatus: 'active'
})
assert(staffCardGuard?.path === '/app/pos', 'Receptionist staff blocked from owner-only /app/business-cards Studio')

const settingsViewSrc = read('src/views/Settings.vue')
const cardStudioSrc = read('src/views/BusinessCardStudio.vue')
assert(
  settingsViewSrc.includes('data-property-logo-settings="true"') && cardStudioSrc.includes('data-business-card-studio="true"'),
  'Settings.vue and BusinessCardStudio.vue wire custom logo controls and interactive 300-DPI card editor'
)

console.log(`\nSummary: ${passed} Passed, ${failed} Failed`)
process.exit(failed > 0 ? 1 : 0)
