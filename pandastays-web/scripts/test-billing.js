/**
 * Phase 2 — Monthly Billing FIFO, Collection Fee, WhatsApp Reminder & Migration Test Suite
 */
import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'
import {
  computeTenancyBilling,
  synthesizeMonthlyChargesForTenancy,
  calculateCollectionFeeBreakdown,
  formatZambianWhatsAppPhone,
  buildWhatsAppReminderLink
} from '../src/lib/billingEngine.js'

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

console.log('🧪 Phase 2 Billing, Fee Breakdown, WhatsApp & Reservations Suite\n')

// 1. FIFO Multi-Month Allocation
console.log('--- P2-1: FIFO multi-month allocation ---')
const threeMonths = [
  { id: 'c1', billing_month: '2026-01-01', due_date: '2026-01-05', amount_due: 2500 },
  { id: 'c2', billing_month: '2026-02-01', due_date: '2026-02-05', amount_due: 2500 },
  { id: 'c3', billing_month: '2026-03-01', due_date: '2026-03-05', amount_due: 2500 }
]
const fifoRes = computeTenancyBilling({
  charges: threeMonths,
  payments: [
    { amount: 2500, status: 'success' },
    { amount: 1500, status: 'success' }
  ],
  asOfDate: '2026-02-03'
})
assert(fifoRes.charges[0].charge_status === 'paid' && fifoRes.charges[0].balance_due === 0, 'Jan fully paid (ZMW 2,500)')
assert(fifoRes.charges[1].charge_status === 'partial' && fifoRes.charges[1].amount_paid === 1500 && fifoRes.charges[1].balance_due === 1000, 'Feb partially paid (ZMW 1,500 paid, ZMW 1,000 due)')
assert(fifoRes.charges[2].charge_status === 'unpaid' && fifoRes.charges[2].amount_paid === 0 && fifoRes.charges[2].balance_due === 2500, 'Mar unpaid (ZMW 2,500 due)')
assert(fifoRes.totalBalanceDue === 3500 && fifoRes.billingStatus === 'partial', 'Total balance = ZMW 3,500 and status = partial')

// 2. Exact Due-Date Off-by-One Boundary
console.log('\n--- P2-2: Exact due-date boundary (no off-by-one) ---')
const singleCharge = [{ id: 'c-jan', billing_month: '2026-01-01', due_date: '2026-01-05', amount_due: 2500 }]
const beforeDue = computeTenancyBilling({ charges: singleCharge, payments: [], asOfDate: '2026-01-04' })
const onDue = computeTenancyBilling({ charges: singleCharge, payments: [], asOfDate: '2026-01-05' })
const dayAfterDue = computeTenancyBilling({ charges: singleCharge, payments: [], asOfDate: '2026-01-06' })
assert(beforeDue.charges[0].charge_status === 'unpaid' && beforeDue.charges[0].days_overdue === 0, 'Day before due date is unpaid (0 days overdue)')
assert(onDue.charges[0].charge_status === 'unpaid' && onDue.charges[0].days_overdue === 0, 'On due date itself is still unpaid (0 days overdue)')
assert(dayAfterDue.charges[0].charge_status === 'overdue' && dayAfterDue.charges[0].days_overdue === 1 && dayAfterDue.billingStatus === 'overdue', 'Day after due date is overdue (1 day overdue)')

// 3. Failed, Pending, and needs_review payments
console.log('\n--- P2-3: Non-success payments never credit balance ---')
const failedPay = computeTenancyBilling({
  charges: singleCharge,
  payments: [
    { amount: 2500, status: 'failed' },
    { amount: 2500, status: 'pending' }
  ],
  asOfDate: '2026-01-10'
})
assert(failedPay.totalVerifiedPaid === 0 && failedPay.totalBalanceDue === 2500 && failedPay.billingStatus === 'overdue', 'Failed & pending payments do NOT reduce balance or mark partial')

const reviewPay = computeTenancyBilling({
  charges: singleCharge,
  payments: [{ amount: 2500, status: 'needs_review' }],
  asOfDate: '2026-01-10'
})
assert(reviewPay.totalVerifiedPaid === 0 && reviewPay.billingStatus === 'under_review', 'needs_review surfaces as under_review without crediting balance')

// 4. Voided charges & advance credit carry-forward
console.log('\n--- P2-4: Voided charges & credit carry-forward ---')
const voidRes = computeTenancyBilling({
  charges: [
    { id: 'c-void', billing_month: '2026-01-01', due_date: '2026-01-05', amount_due: 2500, voided_at: '2026-01-02T10:00:00Z' },
    { id: 'c-active', billing_month: '2026-01-01', due_date: '2026-01-05', amount_due: 2000 }
  ],
  payments: [{ amount: 2500, status: 'success' }],
  asOfDate: '2026-01-10'
})
const voidedRow = voidRes.charges.find(c => c.id === 'c-void')
const activeRow = voidRes.charges.find(c => c.id === 'c-active')
assert(voidedRow.charge_status === 'voided' && voidedRow.amount_paid === 0 && voidedRow.balance_due === 0, 'Voided charge consumes zero payment')
assert(activeRow.charge_status === 'paid' && activeRow.amount_paid === 2000 && voidRes.creditBalance === 500, 'Active charge fully paid with ZMW 500 credit balance carried forward')

// 5. Synthesized Monthly Schedule
console.log('\n--- P2-5: Monthly charge synthesis ---')
const synth = synthesizeMonthlyChargesForTenancy(
  { id: 't1', status: 'active', rent_amount: 2200, start_date: '2026-01-01' },
  '2026-03-10',
  5
)
assert(synth.length === 3 && synth[0].billing_month === '2026-01-01' && synth[2].due_date === '2026-03-05', 'Synthesizes Jan–Mar monthly charges accurately')

// 6. Tenant-Paid Collection Fee Breakdown
console.log('\n--- P2-6: Tenant-paid collection fee breakdown ---')
const customerFee = calculateCollectionFeeBreakdown(2500, { feePercent: 1.5, feeBearer: 'customer' })
assert(customerFee.rentAmount === 2500 && customerFee.collectionFee === 37.5 && customerFee.platformFee === 0 && customerFee.totalPayable === 2537.5, 'Customer bearer adds 1.5% MoMo fee (ZMW 37.50) with ZMW 0 platform fee')
const merchantFee = calculateCollectionFeeBreakdown(2500, { feePercent: 1.5, feeBearer: 'merchant' })
assert(merchantFee.collectionFee === 0 && merchantFee.totalPayable === 2500, 'Merchant bearer charges tenant exact rent amount')

// 7. WhatsApp Reminder Link
console.log('\n--- P2-7: WhatsApp reminder link builder ---')
assert(formatZambianWhatsAppPhone('097 712 3456') === '260977123456', 'Normalizes 097... to 26097...')
assert(formatZambianWhatsAppPhone('+260 96 1112223') === '260961112223', 'Normalizes +260 96... to 26096...')
const waUrl = buildWhatsAppReminderLink({
  phone: '0977123456',
  tenantName: 'Natasha Zimba',
  propertyName: 'Riverside Lodge',
  bedLabel: 'Bed 101-A',
  balanceDue: 1500,
  dueDate: '2026-01-05',
  daysOverdue: 4,
  checkoutUrl: 'https://pandastays.zm/pay'
})
assert(waUrl && waUrl.startsWith('https://wa.me/260977123456?text='), 'Generates valid wa.me link with normalized Zambian number')
assert(decodeURIComponent(waUrl).includes('4 days overdue') && decodeURIComponent(waUrl).includes('ZMW 1,500.00'), 'WhatsApp message includes exact overdue days and formatted balance')

// 8. SQL Migrations & README
console.log('\n--- P2-8: SQL migrations & documentation ---')
const billingSql = read('supabase/migrations/20261202_billing_monthly.sql')
const resSql = read('supabase/migrations/20261203_reservations_and_reminders.sql')
const readme = read('supabase/README.md')
assert(billingSql.includes('CREATE TABLE IF NOT EXISTS public.rent_charges'), 'Billing migration creates rent_charges table')
assert(billingSql.includes('WITH (security_invoker = true)'), 'Billing views enforce security_invoker = true')
assert(billingSql.includes("WHERE status = 'success'"), 'FIFO view only allocates verified success payments')
assert(billingSql.includes('REVOKE ALL ON public.rent_charges FROM anon, authenticated;'), 'Billing migration applies explicit least-privilege grants')
assert(billingSql.includes('CREATE OR REPLACE FUNCTION public.generate_monthly_rent_charges'), 'Billing migration defines idempotent monthly charge generator RPC')
assert(resSql.includes('reserved_by_name') && resSql.includes('reserved_until'), 'Reservations migration adds persistent bed_spaces reservation columns')
assert(resSql.includes('reminder_log_landlord_insert'), 'Reminders migration adds landlord INSERT policy on reminder_log')
assert(readme.includes('20261202_billing_monthly.sql') && readme.includes('20261203_reservations_and_reminders.sql'), 'supabase/README.md documents both Phase 2 migrations')

console.log(`\nSummary: ${passed} Passed, ${failed} Failed`)
process.exit(failed > 0 ? 1 : 0)
