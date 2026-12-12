/**
 * Automated Tests: Lease Lifecycle, Security Deposit Escrow & Lazy Route Splitting
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  formatLeaseDate,
  addMonthsIso,
  computeRenewalEndDate,
  getCurrentAcademicTermLabel,
  computeLeaseSummary,
  normalizeDepositState,
  computeDepositSummary,
  validateDepositRecord,
  validateDepositRefund,
  buildLeaseRenewalWhatsAppLink
} from '../src/lib/leaseDepositEngine.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const root = path.resolve(__dirname, '..')
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8')

let passed = 0
let failed = 0

function assert(condition, label) {
  if (condition) {
    console.log(`  PASS: ${label}`)
    passed++
  } else {
    console.error(`  FAIL: ${label}`)
    failed++
  }
}

function assertThrows(fn, expectedSubstring, label) {
  try {
    fn()
    console.error(`  FAIL: ${label} (did not throw)`)
    failed++
  } catch (err) {
    const ok = !expectedSubstring || String(err?.message || '').toLowerCase().includes(expectedSubstring.toLowerCase())
    if (ok) {
      console.log(`  PASS: ${label}`)
      passed++
    } else {
      console.error(`  FAIL: ${label} (unexpected error: ${err?.message})`)
      failed++
    }
  }
}

console.log('\n=== Lease Lifecycle, Security Deposit Escrow & Code-Splitting Tests ===')

console.log('\n--- LD-1: Date Formatting & Renewal Math ---')
assert(formatLeaseDate('2026-01-05') === 'Jan 05, 2026', 'formats YYYY-MM-DD without timezone drift')
assert(formatLeaseDate('2026-12-09T18:30:00Z') === 'Dec 09, 2026', 'formats full ISO timestamps')
assert(formatLeaseDate(null) === 'Ongoing', 'null end_date formats as Ongoing')
assert(addMonthsIso('2026-01-31', 1) === '2026-02-28', 'clamps month-end Jan 31 + 1m -> Feb 28')
assert(addMonthsIso('2026-06-30', 6) === '2026-12-30', 'adds 6 months cleanly')
assert(
  computeRenewalEndDate({ currentEndDate: '2026-12-31', months: 6, todayIso: '2026-12-09' }) === '2027-06-30',
  'extends from future currentEndDate when still ahead of today'
)
assert(
  computeRenewalEndDate({ currentEndDate: '2026-06-30', months: 6, todayIso: '2026-12-09' }) === '2027-06-09',
  'anchors from today when previous end_date already passed'
)
assert(
  getCurrentAcademicTermLabel(new Date('2026-03-15T00:00:00Z')) === 'Semester 1 (Jan – Jun 2026)',
  'computes Semester 1 dynamically for H1'
)
assert(
  getCurrentAcademicTermLabel(new Date('2027-09-10T00:00:00Z')) === 'Semester 2 (Jul – Dec 2027)',
  'computes Semester 2 dynamically for H2'
)

console.log('\n--- LD-2: Lease & Deposit Summaries ---')
const sampleTenancies = [
  { id: '1', status: 'active', rent_amount: 2500, end_date: '2026-12-20', deposit_amount: 1250, deposit_status: 'held' },
  { id: '2', status: 'active', rent_amount: 2200, end_date: '2027-05-01', deposit_amount: 0, deposit_status: 'none' },
  { id: '3', status: 'ended', rent_amount: 2500, end_date: '2026-11-30', deposit_amount: 1250, deposit_status: 'partially_refunded', deposit_deduction: 250, deposit_deduction_notes: 'Broken key' },
  { id: '4', status: 'ended', rent_amount: 2000, end_date: '2026-10-31', deposit_amount: 1000, deposit_status: 'refunded', deposit_deduction: 0 }
]

const leaseSummary = computeLeaseSummary(sampleTenancies, '2026-12-09')
assert(leaseSummary.activeCount === 2, 'counts active leases accurately')
assert(leaseSummary.endedCount === 2, 'counts ended leases accurately')
assert(leaseSummary.expiringSoonCount === 1, 'identifies leases expiring within 30 days')
assert(leaseSummary.monthlyRentRoll === 4700, 'sums monthly rent roll across active leases only')

const depSummary = computeDepositSummary(sampleTenancies)
assert(depSummary.totalHeld === 1250 && depSummary.heldCount === 1, 'totals only actively held escrow deposits')
assert(depSummary.totalRefunded === 2000 && depSummary.refundedCount === 2, 'sums net refunded amounts (1000 + 1000)')
assert(depSummary.totalDeductions === 250 && depSummary.withDeductionsCount === 1, 'tracks move-out inspection deductions')
assert(depSummary.unrecordedCount === 1, 'counts tenancies with no deposit recorded (never invents 1250)')

const unrecorded = normalizeDepositState({ id: 'x' })
assert(unrecorded.deposit_amount === 0 && unrecorded.deposit_status === 'none', 'normalizeDepositState defaults to 0/none, never hardcoded 1250')

console.log('\n--- LD-3: Deposit Validation & WhatsApp Renewal Link ---')
assert(validateDepositRecord({ depositAmount: '1500' }).depositAmount === 1500, 'accepts valid positive deposit')
assertThrows(() => validateDepositRecord({ depositAmount: 0 }), 'greater than', 'rejects zero deposit')

const fullRefund = validateDepositRefund({ depositAmount: 1250, deductionAmount: 0 })
assert(fullRefund.netRefund === 1250 && fullRefund.nextStatus === 'refunded', 'computes full refund status')

const partialRefund = validateDepositRefund({
  depositAmount: 1250,
  deductionAmount: 300,
  deductionNotes: 'Broken window latch'
})
assert(partialRefund.netRefund === 950 && partialRefund.nextStatus === 'partially_refunded', 'computes partial refund after deduction')

assertThrows(
  () => validateDepositRefund({ depositAmount: 1250, deductionAmount: 200, deductionNotes: '' }),
  'inspection note',
  'requires inspection note when deduction > 0'
)
assertThrows(
  () => validateDepositRefund({ depositAmount: 1250, deductionAmount: 1500, deductionNotes: 'Too high' }),
  'cannot exceed',
  'rejects deduction exceeding held deposit'
)

const waUrl = buildLeaseRenewalWhatsAppLink({
  phone: '0977123456',
  tenantName: 'Chanda Mulenga',
  propertyName: 'Mukuba House',
  bedLabel: 'Room 101 - Bed A',
  currentEndDate: '2026-12-31',
  monthlyRent: 2500
})
assert(waUrl.startsWith('https://wa.me/260977123456?text='), 'normalizes local Zambian 097... number to 260... for WhatsApp')
assert(decodeURIComponent(waUrl).includes('Mukuba House') && decodeURIComponent(waUrl).includes('Dec 31, 2026'), 'includes property and real end date in renewal message')

console.log('\n--- LD-4: Static Persistence & Lazy Code-Splitting Guards ---')
const leasesSrc = read('src/views/Leases.vue')
const depositsSrc = read('src/views/Deposits.vue')
const storeSrc = read('src/lib/store.js')
const routerSrc = read('src/router/index.js')
const migrationSrc = read('supabase/migrations/20261212_production_baseline.sql')

assert(!leasesSrc.includes('all 6 active tenants'), 'Leases.vue removed hardcoded 6 active tenants toast')
assert(!leasesSrc.includes('Jan 05, 2026') && !leasesSrc.includes('June 30, 2026'), 'Leases.vue removed hardcoded 2026 semester dates')
assert(leasesSrc.includes('renewLeaseTenancy') && leasesSrc.includes('endLeaseTenancy'), 'Leases.vue persists renewals & move-outs via store/Supabase')

assert(!depositsSrc.includes('|| 1250'), 'Deposits.vue removed hardcoded || 1250 fallback')
assert(!storeSrc.includes('deposit_amount: 1250'), 'store.js removed hardcoded deposit_amount: 1250')
assert(depositsSrc.includes('recordTenancyDeposit') && depositsSrc.includes('refundTenancyDeposit'), 'Deposits.vue persists escrow deposits & refunds via store/Supabase')

assert(migrationSrc.includes('deposit_amount') && migrationSrc.includes('deposit_deduction') && migrationSrc.includes('renewed_at'), 'migration defines lease & deposit columns')

const lazyImportCount = (routerSrc.match(/\(\)\s*=>\s*import\(/g) || []).length
assert(lazyImportCount >= 25, `router/index.js lazy-loads layouts & views (${lazyImportCount} dynamic imports)`)
assert(!routerSrc.includes("from '../views'"), 'router/index.js no longer eagerly barrel-imports all views')

console.log(`\nResult: ${passed} passed, ${failed} failed`)
if (failed > 0) process.exit(1)
