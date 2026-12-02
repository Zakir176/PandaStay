/**
 * Superadmin Command Center & Landlord Account Hold Verification Suite
 */
import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'
import { resolveGuardRedirect } from '../src/router/guard.js'
import { buildLandlordWhatsAppNudgeLink, exportPaymentsToCsv } from '../src/lib/adminUtils.js'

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
const migSql = read('supabase/migrations/20261204_superadmin_subscriptions.sql')
assert(migSql.includes('CREATE TABLE IF NOT EXISTS public.platform_admins'), 'Migration creates public.platform_admins')
assert(migSql.includes('REVOKE ALL ON public.platform_admins FROM anon, authenticated;'), 'platform_admins has zero client write grants')
assert(migSql.includes('REVOKE ALL ON public.admin_audit_log FROM anon, authenticated;'), 'admin_audit_log locked strictly to backend service_role')
assert(migSql.includes('GRANT UPDATE (name, phone, whatsapp_reminder_days_before) ON public.landlords TO authenticated;'), 'Landlords cannot self-edit account_status or subscription fields')
assert(migSql.includes('CREATE TABLE IF NOT EXISTS public.landlord_subscription_payments'), 'Migration creates landlord_subscription_payments ledger')

console.log(`\nSummary: ${passed} Passed, ${failed} Failed`)
process.exit(failed > 0 ? 1 : 0)
