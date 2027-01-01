/**
 * Superadmin Command Center & Landlord Account Hold Verification Suite
 */
import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'
import { resolveGuardRedirect } from '../src/router/guard.js'
import {
  buildLandlordWhatsAppNudgeLink,
  exportPaymentsToCsv,
  recommendPlanForLandlord,
  computeTrialStatus,
  computeOnboardingHealth,
  computeSixMonthFounderSeries,
  generateSubscriptionReceiptHtml,
  buildSubscriptionReceiptWhatsAppLink
} from '../src/lib/adminUtils.js'
import {
  computeAgentCommissions,
  buildAgentMarketingKitWhatsAppUrl
} from '../src/lib/referralEngine.js'
import { getDefaultFeeForPlan } from '../src/lib/pricingPlans.js'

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

console.log('🧪 Superadmin Command Center & Hold Enforcement Suite\n')

// 1. Route Guard: Superadmin isolation & landlord hold enforcement
console.log('--- SA-1: Route guard isolation & hold enforcement ---')
const g = (requiresRole, isAuthenticated, currentRole, accountStatus = 'active', to = null) =>
  resolveGuardRedirect({ requiresRole, isAuthenticated, currentRole, accountStatus, to })

assert(g('superadmin', true, 'superadmin') === null, 'Verified superadmin allowed on /admin')
assert(g('superadmin', false, null)?.query?.auth_required === '1', 'Signed-out user redirected from /admin to login')
assert(g('superadmin', true, 'landlord')?.path === '/app', 'Regular landlord blocked from /admin -> /app')
assert(g('superadmin', true, 'tenant')?.path === '/tenant/portal', 'Tenant blocked from /admin -> /tenant/portal')
assert(g('superadmin', true, null)?.path === '/account-pending', 'Null role blocked from /admin -> /account-pending')
assert(g('landlord', true, 'superadmin')?.path === '/admin', 'Superadmin routed from /app -> /admin')

// Hold / Suspension enforcement
assert(g('landlord', true, 'landlord', 'on_hold')?.path === '/account-held', 'Held landlord blocked from /app -> /account-held')
assert(g('landlord', true, 'landlord', 'suspended')?.path === '/account-held', 'Suspended landlord blocked from /app -> /account-held')
assert(g('landlord', true, 'landlord', 'active') === null, 'Active landlord allowed on /app')
assert(g(null, true, 'landlord', 'on_hold', { name: 'AccountHeld' }) === null, 'Held landlord allowed on /account-held')
assert(g(null, true, 'landlord', 'active', { name: 'AccountHeld' })?.path === '/app', 'Active landlord leaving /account-held -> /app')

// Student Safety Shield: tenant portal remains unaffected
assert(g('tenant', true, 'tenant', 'active') === null, 'Student tenant retains access to /tenant/portal')

// 2. Superadmin Utilities (WhatsApp Landlord Nudge & CSV Export)
console.log('\n--- SA-2: Landlord WhatsApp nudge & CSV income export ---')
const nudgeUrl = buildLandlordWhatsAppNudgeLink({
  name: 'Chanda Mulenga',
  phone: '0977112233',
  monthly_subscription_fee: 450,
  account_status: 'on_hold',
  hold_reason: 'January subscription unpaid'
})
assert(nudgeUrl && nudgeUrl.startsWith('https://wa.me/260977112233?text='), 'Builds valid wa.me billing nudge link for landlord')
assert(decodeURIComponent(nudgeUrl).includes('ZMW 450.00') && decodeURIComponent(nudgeUrl).includes('on hold'), 'WhatsApp nudge includes exact subscription fee and hold context')

const csv = exportPaymentsToCsv([
  {
    paid_at: '2026-01-05T10:15:00Z',
    billing_month: '2026-01-01',
    landlord_name: 'Chanda, Mulenga',
    landlord_email: 'chanda@example.zm',
    amount: 450,
    method: 'momo_mtn',
    reference: 'SUB-202601-ABCD',
    status: 'paid',
    notes: 'Paid via "MTN MoMo"'
  }
])
assert(csv.includes('"Chanda, Mulenga"') && csv.includes('450.00') && csv.includes('""MTN MoMo""'), 'CSV export properly escapes commas and quotes')

// 3. Backend Middleware & Routes Security Checks
console.log('\n--- SA-3: Backend security & hold enforcement ---')
const authMw = read('server/middleware/auth.js')
assert(authMw.includes('export async function requireSuperAdmin'), 'server/middleware/auth.js exports requireSuperAdmin')
assert(authMw.includes("from('platform_admins')"), 'requireSuperAdmin verifies against platform_admins table')
assert(authMw.includes("code: 'ACCOUNT_ON_HOLD'"), 'requireLandlord enforces ACCOUNT_ON_HOLD at API layer')

const adminRoute = read('server/routes/admin.js')
assert(adminRoute.includes('router.use(requireSuperAdmin)'), '/api/admin enforces requireSuperAdmin on all endpoints')
assert(adminRoute.includes("router.patch('/landlords/:id/status'"), 'Admin API exposes landlord hold/reactivate endpoint')
assert(adminRoute.includes("router.post('/subscriptions/payments'"), 'Admin API exposes landlord subscription payment recording')
assert(adminRoute.includes("router.get('/reviews'"), 'Admin API exposes cross-platform needs_review radar')
assert(adminRoute.includes('writeAuditLog('), 'Admin mutations write to immutable admin_audit_log')

// 4. SQL Migration Least-Privilege Security Checks
console.log('\n--- SA-4: Superadmin SQL migration security ---')
const migSql = read('supabase/migrations/20261212_production_baseline.sql')
assert(migSql.includes('CREATE TABLE IF NOT EXISTS public.platform_admins'), 'Migration creates public.platform_admins')
assert(migSql.includes('REVOKE ALL ON public.platform_admins FROM anon, authenticated;'), 'platform_admins has zero client write grants')
assert(migSql.includes('REVOKE ALL ON public.admin_audit_log FROM anon, authenticated;'), 'admin_audit_log locked strictly to backend service_role')
assert(migSql.includes('GRANT UPDATE (name, phone, whatsapp_reminder_days_before) ON public.landlords TO authenticated;'), 'Landlords cannot self-edit account_status or subscription fields')
assert(migSql.includes('CREATE TABLE IF NOT EXISTS public.landlord_subscription_payments'), 'Migration creates landlord_subscription_payments ledger')

// 5. Agent Commission Payouts, Post-Signup Attribution & Marketing Kit
console.log('\n--- SA-5: Agent commission payouts, post-signup attribution & pitch kit ---')
const commLedger = computeAgentCommissions({
  agents: [{ id: 'ag-1', code: 'bwalya15', name: 'Bwalya Tembo', phone: '0974412209', status: 'active' }],
  landlords: [{ id: 'll-1', name: 'Mutale House', email: 'm@house.zm', subscription_plan: 'silver', monthly_subscription_fee: 200, referred_by_code: 'BWALYA15' }],
  subPayments: [
    { landlord_id: 'll-1', billing_month: '2026-10-01', amount: 200, status: 'paid' },
    { landlord_id: 'll-1', billing_month: '2026-11-01', amount: 200, status: 'paid' }
  ],
  agentPayouts: [
    { id: 'po-1', agent_code: 'bwalya15', amount: 30, method: 'momo_mtn', reference: 'AGT-M1', paid_at: '2026-10-05T10:00:00Z' }
  ]
})
assert(
  commLedger.agents[0].commission_earned === 60 &&
    commLedger.agents[0].commission_paid_out === 30 &&
    commLedger.agents[0].commission_balance_owed === 30,
  'computeAgentCommissions tracks earned (K60), paid out (K30), and remaining balance owed (K30)'
)
const kitHref = buildAgentMarketingKitWhatsAppUrl({ agent: commLedger.agents[0], origin: 'https://pandastays.net' })
assert(
  kitHref.startsWith('https://wa.me/260974412209?text=') && decodeURIComponent(kitHref).includes('https://pandastays.net/?ref=BWALYA15'),
  'buildAgentMarketingKitWhatsAppUrl builds personalized wa.me pitch kit with tracking link'
)
assert(
  adminRoute.includes('referred_by_code') && adminRoute.includes("router.post('/referrals/payouts'"),
  'Admin API supports post-signup referred_by_code updates and recording sales agent payouts'
)
assert(
  migSql.includes('CREATE TABLE IF NOT EXISTS public.sales_agent_payouts') &&
    migSql.includes('REVOKE ALL ON TABLE public.sales_agent_payouts FROM anon, authenticated;'),
  'Unified SQL baseline creates service_role-locked sales_agent_payouts table'
)

// 6. 30-Day Free Trial Countdown, Recommended Tiers & Lodge Fee Presets
console.log('\n--- SA-6: 30-day free trial countdown, auto-sized tiers & lodge presets ---')
assert(getDefaultFeeForPlan('silver', 'boarding_house') === 200, 'Silver boarding preset = K200')
assert(getDefaultFeeForPlan('silver', 'residential') === 300, 'Silver residential preset = K300')
assert(getDefaultFeeForPlan('silver', 'hospitality') === 450, 'Silver hospitality lodge preset = K450')
assert(
  recommendPlanForLandlord({ portfolio_mode: 'hospitality', hospitality_rooms_count: 10 }).fee === 450,
  'recommendPlanForLandlord recommends Silver Lodge (K450) for 10-room lodge'
)
const expiringTrial = computeTrialStatus(
  {
    subscription_plan: 'pilot_free',
    portfolio_mode: 'boarding_house',
    boarding_beds_count: 18,
    created_at: '2026-12-06T08:00:00Z'
  },
  new Date('2027-01-01T08:00:00Z')
)
assert(
  expiringTrial.isPilot && expiringTrial.daysRemaining === 4 && expiringTrial.isExpiringSoon && expiringTrial.recommendedFee === 200,
  'computeTrialStatus flags 4-day remaining free trial as expiring soon and recommends Silver Boarding K200'
)
const trialNudge = buildLandlordWhatsAppNudgeLink({
  name: 'Grace Phiri',
  phone: '0971112233',
  subscription_plan: 'pilot_free',
  property_names: ['Zambezi Boarding'],
  trial_status: expiringTrial
})
assert(
  trialNudge && decodeURIComponent(trialNudge).includes('4 day(s)') && decodeURIComponent(trialNudge).includes('Silver Boarding (K200/mo)'),
  'buildLandlordWhatsAppNudgeLink generates personalized Month 2 conversion message for pilot_free accounts'
)

// 7. 5-Step Landlord Onboarding Health & Workspace Inspector
console.log('\n--- SA-7: 5-step onboarding health & workspace inspector ---')
const partialHealth = computeOnboardingHealth({
  properties_count: 1,
  rooms_count: 4,
  active_tenants_count: 0,
  active_stays_count: 0,
  staff_count: 0,
  student_gmv_total: 0
})
assert(
  partialHealth.completedSteps === 3 && partialHealth.percent === 60 && partialHealth.nextActionLabel.includes('Tenants / Staff'),
  'computeOnboardingHealth pinpoints exact stalled step (3/5 = 60%)'
)
const adminLandlordsView = read('src/views/AdminLandlords.vue')
assert(
  adminRoute.includes("router.get('/landlords/:id/inspect'") &&
    adminLandlordsView.includes('data-landlord-inspector="true"') &&
    adminLandlordsView.includes("'hospitality'"),
  'AdminLandlords.vue & API wire Executive Lodges filter and White-Glove Workspace Inspector'
)

// 8. Printable SaaS Subscription Receipt & 6-Month Founder Net Profit Series
console.log('\n--- SA-8: Printable SaaS subscription receipt & 6-month profit cockpit ---')
const subReceiptHtml = await generateSubscriptionReceiptHtml(
  { reference: 'SUB-202701-ABCD', amount: 450, billing_month: '2027-01-01', method: 'momo_mtn', paid_at: '2027-01-01T09:00:00Z' },
  { name: 'Zambezi Palms Lodge', email: 'owner@zambezi.zm', subscription_plan: 'silver' }
)
assert(
  subReceiptHtml.includes('Official Subscription Receipt') && subReceiptHtml.includes('SUB-202701-ABCD') && subReceiptHtml.includes('ZMW 450.00'),
  'generateSubscriptionReceiptHtml renders official printable PandaStays SaaS subscription receipt'
)
const subWa = buildSubscriptionReceiptWhatsAppLink(
  { reference: 'SUB-202701-ABCD', amount: 450, billing_month: '2027-01-01', landlord_phone: '0971112233', landlord_name: 'Grace' }
)
assert(subWa.startsWith('https://wa.me/260971112233?text=') && decodeURIComponent(subWa).includes('SUB-202701-ABCD'), 'buildSubscriptionReceiptWhatsAppLink builds confirmation link')

const series = computeSixMonthFounderSeries({
  anchorMonthIso: '2027-01-01',
  landlords: [{ id: 'll-1', referred_by_code: 'BWALYA15' }],
  agents: [{ code: 'BWALYA15', commission_rate: 0.15, max_months: 3 }],
  subPayments: [
    { landlord_id: 'll-1', billing_month: '2026-12-01', amount: 200, status: 'paid' },
    { landlord_id: 'll-1', billing_month: '2027-01-01', amount: 600, status: 'paid' }
  ]
})
assert(
  series.months.length === 6 &&
    series.currentMonthGross === 600 &&
    series.currentMonthAgentCut === 90 &&
    series.currentMonthNet === 510,
  'computeSixMonthFounderSeries accurately deducts 15% agent cut from gross SaaS income per month'
)

console.log(`\nSummary: ${passed} Passed, ${failed} Failed`)
process.exit(failed > 0 ? 1 : 0)
