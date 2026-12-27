import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  escapeCsvCell,
  escapeHtml,
  exportLedgerToCsv,
  buildPrintableLedgerHtml
} from '../src/lib/ledgerExporter.js'
import {
  searchWorkspace,
  buildLiveNotifications
} from '../src/lib/workspaceSearchAndAlerts.js'
import {
  resolveTourKey,
  getTourStorageKey,
  buildTourSteps,
  tourState,
  startOnboardingTour,
  stopOnboardingTour
} from '../src/lib/tourGuide.js'
import {
  normalizePropertyType,
  isResidentialProperty,
  formatNewSpaceLabel,
  formatNewSpaceShortLabel,
  getPropertyTerms
} from '../src/lib/propertyTerminology.js'
import {
  AGENT_COMMISSION_RATE,
  AGENT_COMMISSION_MONTH_CAP,
  normalizeReferralCode,
  buildReferralShareUrl,
  computeAgentCommissions
} from '../src/lib/referralEngine.js'
import {
  UTILITY_CHARGE_CATEGORIES,
  validateUtilityCharge,
  formatChargeCategoryBadge,
  summarizeChargesByCategory
} from '../src/lib/utilityCharges.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const rootDir = path.resolve(__dirname, '..')

let passed = 0
let failed = 0

function test(name, fn) {
  try {
    fn()
    console.log(`  PASS  ${name}`)
    passed++
  } catch (err) {
    console.error(`  FAIL  ${name}\n        ${err.message}`)
    failed++
  }
}

console.log('\n=== Workflow Tests: Password Reset, Ledger Export, ⌘K Search & Live Alerts ===\n')

// --- 1. Forgot & Reset Password Flow ---
test('auth.js defines and exposes requestPasswordReset and updatePassword with /reset-password redirect', () => {
  const authSrc = fs.readFileSync(path.join(rootDir, 'src/lib/auth.js'), 'utf8')
  assert.match(authSrc, /const requestPasswordReset\s*=/)
  assert.match(authSrc, /resetPasswordForEmail/)
  assert.match(authSrc, /\/reset-password/)
  assert.match(authSrc, /const updatePassword\s*=/)
  assert.match(authSrc, /updateUser\(\{\s*password/)
  assert.match(authSrc, /return\s*\{[\s\S]*requestPasswordReset[\s\S]*updatePassword/)
})

test('AuthModal.vue wires Forgot password trigger and reset flow', () => {
  const modalSrc = fs.readFileSync(path.join(rootDir, 'src/components/AuthModal.vue'), 'utf8')
  assert.match(modalSrc, /requestPasswordReset/)
  assert.match(modalSrc, /Forgot password\?/i)
  assert.match(modalSrc, /authMethod\s*===\s*'reset'/)
})

test('ResetPassword.vue exists and /reset-password route is registered as public', () => {
  const resetViewPath = path.join(rootDir, 'src/views/ResetPassword.vue')
  assert.equal(fs.existsSync(resetViewPath), true)
  const resetSrc = fs.readFileSync(resetViewPath, 'utf8')
  assert.match(resetSrc, /PASSWORD_RECOVERY/)
  assert.match(resetSrc, /updatePassword/)

  const routerSrc = fs.readFileSync(path.join(rootDir, 'src/router/index.js'), 'utf8')
  assert.match(routerSrc, /path:\s*'\/reset-password'/)
  assert.match(routerSrc, /ResetPassword\.vue/)
})

// --- 2. Financial Ledger CSV & Printable PDF Export ---
test('escapeCsvCell handles commas, quotes, and newlines per RFC-4180', () => {
  assert.equal(escapeCsvCell('Simple'), 'Simple')
  assert.equal(escapeCsvCell('Lusaka, Zambia'), '"Lusaka, Zambia"')
  assert.equal(escapeCsvCell('Room "101"'), '"Room ""101"""')
  assert.equal(escapeCsvCell('Line1\nLine2'), '"Line1\nLine2"')
  assert.equal(escapeCsvCell(null), '')
})

test('exportLedgerToCsv outputs UTF-8 BOM, headers, rows, and ZMW totals', () => {
  const csv = exportLedgerToCsv(
    [
      {
        receipt_number: 'PS-2026-001',
        paid_at: '2026-10-05 14:22',
        tenant_name: 'Chanda, Bwalya',
        bed_label: 'Room 101 • Bed A',
        method_label: 'MTN MoMo',
        gateway_reference: 'LNC-9988',
        status: 'success',
        amount: 1500
      },
      {
        receipt_number: 'PS-2026-002',
        paid_at: '2026-10-06 09:10',
        tenant_name: 'Mutale Phiri',
        bed_label: 'Room 102 • Bed B',
        method_label: 'Airtel Money',
        gateway_reference: 'LNC-9989',
        status: 'success',
        amount: 1250.5
      }
    ],
    { propertyName: 'Mukuba House', filterLabel: 'All Channels' }
  )

  assert.equal(csv.startsWith('\uFEFF'), true, 'CSV should include UTF-8 BOM for Excel')
  assert.match(csv, /PandaStays Financial Ledger — Mukuba House/)
  assert.match(csv, /"Chanda, Bwalya"/)
  assert.match(csv, /TOTAL,,,,,,,2750\.50/)
})

test('buildPrintableLedgerHtml escapes untrusted values and renders totals', () => {
  const html = buildPrintableLedgerHtml(
    [
      {
        receipt_number: 'PS-XSS-1',
        paid_at: '2026-10-05',
        tenant_name: '<script>alert(1)</script>Chanda',
        bed_label: 'Bed A',
        method_label: 'MTN MoMo',
        gateway_reference: 'REF-1',
        status: 'needs_review',
        amount: 900
      }
    ],
    {
      propertyName: '<b>Mukuba</b> House',
      filterLabel: 'MTN',
      totalCollected: 5000,
      outstandingBalance: 1200
    }
  )

  assert.equal(html.includes('<script>alert(1)</script>'), false)
  assert.equal(html.includes('&lt;script&gt;alert(1)&lt;/script&gt;Chanda'), true)
  assert.equal(html.includes('&lt;b&gt;Mukuba&lt;/b&gt; House'), true)
  assert.match(html, /ZMW 900\.00/)
  assert.match(html, /ZMW 5,000\.00/)
  assert.match(html, /ZMW 1,200\.00/)
  assert.equal(escapeHtml(`"a'&<>`), '&quot;a&#39;&amp;&lt;&gt;')
})

test('Financials.vue wires Export CSV and Export PDF actions', () => {
  const finSrc = fs.readFileSync(path.join(rootDir, 'src/views/Financials.vue'), 'utf8')
  assert.match(finSrc, /downloadLedgerCsv/)
  assert.match(finSrc, /printLedgerPdf/)
  assert.match(finSrc, /Export CSV/)
  assert.match(finSrc, /Export PDF/)
})

// --- 3. Global ⌘K Search & Live Notifications Bell ---
const mockState = {
  rooms: [
    { id: 'r1', room_number: '101', capacity: 2 },
    { id: 'r2', room_number: '204', capacity: 1 }
  ],
  bedSpaces: [
    { id: 'b1', room_id: 'r1', label: 'Room 101 - Bed A', status: 'occupied', tenantName: 'Chanda Bwalya', overdueAmount: 0 },
    { id: 'b2', room_id: 'r2', label: 'Room 204 - Single', status: 'reserved', tenantName: 'Kabwe Tembo', overdueAmount: 0 }
  ],
  tenants: [
    { id: 't1', name: 'Chanda Bwalya', email: 'chanda@student.zm', phone: '+260977111222', id_number: '123456/10/1', bed_label: 'Room 101 - Bed A', status: 'active' }
  ],
  tenancies: [
    { id: 'tc1', tenant_id: 't1', bed_space_id: 'b1', status: 'active', end_date: '2026-12-25' }
  ],
  payments: [
    { id: 'p1', receipt_number: 'PS-2026-088', gateway_reference: 'LNC-771', tenant_name: 'Chanda Bwalya', method_label: 'MTN MoMo', amount: 1500, status: 'needs_review', paid_at: '2026-12-01' }
  ],
  rentCharges: [
    { id: 'c1', tenancy_id: 'tc1', charge_status: 'overdue', balance_due: 750 }
  ],
  reports: [
    { id: 'm1', category: 'Plumbing', description: 'Leaking tap in Room 101', tenant_name: 'Chanda Bwalya', status: 'open' },
    { id: 'm2', category: 'Lighting', description: 'Fixed bulb', status: 'resolved' }
  ]
}

test('searchWorkspace matches across tenants, beds, receipts, and maintenance', () => {
  const empty = searchWorkspace('   ', mockState)
  assert.equal(empty.total, 0)
  assert.deepEqual(empty.groups, [])

  const chanda = searchWorkspace('chanda', mockState)
  assert.equal(chanda.total, 4)
  assert.deepEqual(
    chanda.groups.map((g) => g.key),
    ['tenants', 'beds', 'payments', 'maintenance']
  )

  const receipt = searchWorkspace('PS-2026-088', mockState)
  assert.equal(receipt.total, 1)
  assert.equal(receipt.groups[0].items[0].to, '/app/financials')

  const room = searchWorkspace('204', mockState)
  assert.equal(room.total, 1)
  assert.equal(room.groups[0].items[0].to, '/app/rooms')
})

test('buildLiveNotifications prioritizes real alerts and ignores resolved items', () => {
  const alerts = buildLiveNotifications(mockState, new Date('2026-12-10T12:00:00Z'))
  assert.equal(alerts.length, 5)
  assert.equal(alerts[0].id, 'review-p1')
  assert.equal(alerts[0].severity, 'high')
  assert.equal(alerts[1].id, 'overdue-charges-summary')
  assert.equal(alerts[2].id, 'open-maintenance-summary')
  assert.match(alerts[2].title, /1 open maintenance ticket/)
  assert.equal(alerts[3].id, 'expiring-leases-summary')
  assert.equal(alerts[4].id, 'reserved-beds-summary')
})

test('buildLiveNotifications returns empty array when workspace is all clear', () => {
  const cleanAlerts = buildLiveNotifications(
    {
      payments: [{ id: 'p1', status: 'success', amount: 1500 }],
      rentCharges: [{ id: 'c1', charge_status: 'paid', balance_due: 0 }],
      reports: [{ id: 'm1', status: 'resolved' }],
      tenancies: [{ id: 'tc1', status: 'active', end_date: '2027-06-01' }],
      bedSpaces: [{ id: 'b1', status: 'occupied', overdueAmount: 0 }]
    },
    new Date('2026-12-10T12:00:00Z')
  )
  assert.equal(cleanAlerts.length, 0)
})

test('AppLayout.vue wires Ctrl/Cmd+K shortcut and dynamic notification count badge', () => {
  const layoutSrc = fs.readFileSync(path.join(rootDir, 'src/layouts/AppLayout.vue'), 'utf8')
  assert.match(layoutSrc, /searchWorkspace/)
  assert.match(layoutSrc, /buildLiveNotifications/)
  assert.match(layoutSrc, /e\.key\.toLowerCase\(\)\s*===\s*'k'/)
  assert.match(layoutSrc, /liveNotifications\.length > 0/)
})

// --- 4. Universal Property Mode (Boarding House + Residential Units) ---
test('propertyTerminology defaults cleanly to boarding_house and switches cleanly for residential', () => {
  assert.equal(normalizePropertyType(null), 'boarding_house')
  assert.equal(normalizePropertyType({ property_type: 'residential' }), 'residential')
  assert.equal(isResidentialProperty({ property_type: 'residential' }), true)
  assert.equal(isResidentialProperty({ property_type: 'boarding_house' }), false)

  assert.equal(formatNewSpaceLabel('Flat 2', 0, 'residential'), 'Flat 2')
  assert.equal(formatNewSpaceShortLabel('Flat 2', 0, 'residential'), 'Flat 2')
  assert.equal(formatNewSpaceLabel('101', 0, 'boarding_house'), 'Bed 101-A (Window)')
  assert.equal(formatNewSpaceLabel('101', 1, 'boarding_house'), 'Bed 101-B')

  const resTerms = getPropertyTerms({ property_type: 'residential' })
  assert.equal(resTerms.inventoryNavLabel, 'Units & Flats')
  assert.equal(resTerms.leasesNavLabel, 'Leases & Renewals')
  assert.equal(resTerms.tenantNavHome, 'My Unit & Home')

  const bhTerms = getPropertyTerms({ property_type: 'boarding_house' })
  assert.equal(bhTerms.inventoryNavLabel, 'Rooms & Beds')
  assert.equal(bhTerms.leasesNavLabel, 'Semester & Leases')
})

test('CreatePropertyModal and AddRoomModal wire property_type selection and residential mode', () => {
  const createSrc = fs.readFileSync(path.join(rootDir, 'src/components/CreatePropertyModal.vue'), 'utf8')
  assert.match(createSrc, /PROPERTY_TYPES/)
  assert.match(createSrc, /propertyType:\s*propertyType\.value/)

  const addRoomSrc = fs.readFileSync(path.join(rootDir, 'src/components/AddRoomModal.vue'), 'utf8')
  assert.match(addRoomSrc, /getPropertyTerms/)
  assert.match(addRoomSrc, /terms\.value\.isResidential \? 1/)
})

// --- 5. Sales Agent Referral Tracking (15% x 3 Paid Months Cap) ---
test('referralEngine normalizes codes and enforces 15% x 3 paid month cap (Month 4+ 100% founder)', () => {
  assert.equal(AGENT_COMMISSION_RATE, 0.15)
  assert.equal(AGENT_COMMISSION_MONTH_CAP, 3)
  assert.equal(normalizeReferralCode(' chanda-01! '), 'CHANDA-01')
  assert.equal(buildReferralShareUrl('chanda01'), 'https://pandastays.net/?ref=CHANDA01')

  const result = computeAgentCommissions({
    agents: [{ id: 'a1', name: 'Chanda Rep', code: 'CHANDA01', status: 'active' }],
    landlords: [
      { id: 'l1', name: 'Silver House', email: 'silver@test.zm', subscription_plan: 'silver', monthly_subscription_fee: 200, referred_by_code: 'CHANDA01' },
      { id: 'l2', name: 'Bronze House', email: 'bronze@test.zm', subscription_plan: 'bronze', monthly_subscription_fee: 120, referred_by_code: 'AD_HOC' }
    ],
    subPayments: [
      // 4 paid Silver months (K200 each = K800 total): agent earns 15% on first 3 months ONLY (K90), Month 4 is 100% founder (K710 net)
      { landlord_id: 'l1', billing_month: '2026-10-01', amount: 200, status: 'paid' },
      { landlord_id: 'l1', billing_month: '2026-11-01', amount: 200, status: 'paid' },
      { landlord_id: 'l1', billing_month: '2026-12-01', amount: 200, status: 'paid' },
      { landlord_id: 'l1', billing_month: '2027-01-01', amount: 200, status: 'paid' },
      // 1 unpaid / pending invoice must be ignored
      { landlord_id: 'l1', billing_month: '2027-02-01', amount: 200, status: 'pending' },
      // 1 paid Bronze month (K120): agent earns K18, founder keeps K102
      { landlord_id: 'l2', billing_month: '2026-12-01', amount: 120, status: 'paid' }
    ]
  })

  assert.equal(result.summary.totalAgents, 1)
  assert.equal(result.summary.totalReferredLandlords, 2)
  assert.equal(result.summary.totalCommissionOwed, 108) // K90 + K18
  assert.equal(result.summary.totalFounderNet, 812) // K710 + K102

  const silverRef = result.referrals.find((r) => r.landlord_id === 'l1')
  assert.equal(silverRef.paid_months_count, 4)
  assert.equal(silverRef.commission_months_count, 3)
  assert.equal(silverRef.cap_reached, true)
  assert.equal(silverRef.commission_earned, 90)
  assert.equal(silverRef.founder_net, 710)
})

test('AuthModal, admin API, and router wire referral codes and /admin/referrals', () => {
  const modalSrc = fs.readFileSync(path.join(rootDir, 'src/components/AuthModal.vue'), 'utf8')
  assert.match(modalSrc, /referralCode/)
  assert.match(modalSrc, /pandastays_ref_code/)

  const adminApiSrc = fs.readFileSync(path.join(rootDir, 'server/routes/admin.js'), 'utf8')
  assert.match(adminApiSrc, /router\.get\('\/referrals'/)
  assert.match(adminApiSrc, /router\.post\('\/referrals\/agents'/)

  const routerSrc = fs.readFileSync(path.join(rootDir, 'src/router/index.js'), 'utf8')
  assert.match(routerSrc, /path:\s*'referrals'/)
  assert.match(routerSrc, /AdminReferrals/)
})

// --- 6. Utility & Extra Charges + Unified 20261214 Migration ---
test('utilityCharges validates inputs, labels categories, and summarizes rent vs utilities', () => {
  assert.equal(UTILITY_CHARGE_CATEGORIES.length >= 6, true)

  const invalidZero = validateUtilityCharge({ tenancyId: 'tc1', category: 'water', amount: 0 })
  assert.equal(invalidZero.valid, false)

  const invalidRent = validateUtilityCharge({ tenancyId: 'tc1', category: 'rent', amount: 150 })
  assert.equal(invalidRent.valid, false)

  const ok = validateUtilityCharge({
    tenancyId: 'tc1',
    category: 'electricity',
    amount: 325.5,
    billingMonth: '2026-12',
    dueDate: '2026-12-10'
  })
  assert.equal(ok.valid, true)
  assert.equal(ok.payload.chargeType, 'electricity')
  assert.equal(ok.payload.billingMonth, '2026-12-01')
  assert.equal(ok.payload.amountDue, 325.5)
  assert.match(ok.payload.description, /ZESCO \/ Electricity/)

  assert.equal(formatChargeCategoryBadge('rent').isUtility, false)
  assert.equal(formatChargeCategoryBadge('water').label, 'Water')
  assert.equal(formatChargeCategoryBadge('electricity').label, 'ZESCO')

  const sums = summarizeChargesByCategory([
    { charge_type: 'rent', amount_due: 2500, balance_due: 0, charge_status: 'paid' },
    { charge_type: 'water', amount_due: 150, balance_due: 150, charge_status: 'unpaid' },
    { charge_type: 'garbage', amount_due: 100, balance_due: 50, charge_status: 'partial' },
    { charge_type: 'electricity', amount_due: 300, balance_due: 0, charge_status: 'voided' }
  ])
  assert.equal(sums.rentTotal, 2500)
  assert.equal(sums.utilitiesTotal, 250)
  assert.equal(sums.combinedDue, 2750)
  assert.equal(sums.unpaidUtilitiesTotal, 200)
})

test('unified production baseline migration adds property_type, sales_agents (service_role locked), and charge_type cleanly', () => {
  const migPath = path.join(rootDir, 'supabase/migrations/20261212_production_baseline.sql')
  assert.equal(fs.existsSync(migPath), true)
  const sql = fs.readFileSync(migPath, 'utf8')
  assert.match(sql, /ADD COLUMN IF NOT EXISTS property_type/)
  assert.match(sql, /CREATE TABLE IF NOT EXISTS public\.sales_agents/)
  assert.match(sql, /REVOKE ALL ON TABLE public\.sales_agents FROM anon, authenticated/)
  assert.match(sql, /referred_by_code/)
  assert.match(sql, /ADD COLUMN IF NOT EXISTS charge_type/)
  assert.match(sql, /WHERE voided_at IS NULL AND charge_type = 'rent'/)
  assert.match(sql, /security_invoker = true/)
  assert.match(sql, /tenants_landlord_update/)
  assert.match(sql, /tenants_landlord_delete/)
})

// --- 7. Pitch-Readiness 16-Item Sprint Regressions ---
const {
  ZAMBIA_PROVINCES,
  OTHER_CITY_VALUE,
  getCitiesForProvince,
  formatZambianPropertyAddress
} = await import('../src/lib/zambiaLocations.js')
const {
  PRICING_PLANS,
  RESIDENTIAL_PRICING_PLANS,
  getDefaultFeeForPlan
} = await import('../src/lib/pricingPlans.js')

test('zambiaLocations covers all 10 provinces, cascades cities, and handles custom Other towns', () => {
  assert.equal(ZAMBIA_PROVINCES.length, 10)
  const copperbeltCities = getCitiesForProvince('Copperbelt')
  assert.equal(copperbeltCities.includes('Kitwe'), true)
  assert.equal(copperbeltCities.includes('Ndola'), true)
  assert.equal(copperbeltCities[copperbeltCities.length - 1], OTHER_CITY_VALUE)

  const formattedStandard = formatZambianPropertyAddress({
    streetAddress: 'Plot 14, Independence Ave',
    province: 'Lusaka',
    city: 'Lusaka'
  })
  assert.equal(formattedStandard, 'Plot 14, Independence Ave, Lusaka, Zambia')

  const formattedCustom = formatZambianPropertyAddress({
    streetAddress: 'Plot 7, Main Road',
    province: 'Southern',
    city: OTHER_CITY_VALUE,
    customCity: 'Gwembe'
  })
  assert.equal(formattedCustom, 'Plot 7, Main Road, Gwembe, Southern Province, Zambia')
})

test('Dual-Tier Pricing Matrix matches Boarding (K120-K500) and Rental (K180-K750) tiers', () => {
  assert.deepEqual(
    PRICING_PLANS.map((p) => p.priceZmw),
    [120, 200, 320, 500]
  )
  assert.deepEqual(
    RESIDENTIAL_PRICING_PLANS.map((p) => p.priceZmw),
    [180, 300, 480, 750]
  )
  assert.equal(getDefaultFeeForPlan('bronze', 'boarding_house'), 120)
  assert.equal(getDefaultFeeForPlan('bronze', 'residential'), 180)
  assert.equal(getDefaultFeeForPlan('silver', 'residential'), 300)
  assert.equal(getDefaultFeeForPlan('gold', 'residential'), 480)
  assert.equal(getDefaultFeeForPlan('platinum', 'residential'), 750)
})

test('store.js removes sneaky +100 surcharge, parses comma amounts, and exposes tenant CRUD & vacate', () => {
  const storeSrc = fs.readFileSync(path.join(rootDir, 'src/lib/store.js'), 'utf8')
  assert.equal(storeSrc.includes('i === 0 ? 100 : 0'), false)
  assert.match(storeSrc, /export const parseAmountInput/)
  assert.match(storeSrc, /Promise\.all\(/)
  assert.match(storeSrc, /updateTenantProfile/)
  assert.match(storeSrc, /vacateTenant/)
  assert.match(storeSrc, /deleteTenantProfile/)
})

test('auth.js rate-limit parser, non-reloading tab switch, and ?verified=1 redirect are wired', () => {
  const authSrc = fs.readFileSync(path.join(rootDir, 'src/lib/auth.js'), 'utf8')
  assert.match(authSrc, /export function parseRateLimitCooldownSeconds/)
  assert.match(authSrc, /export function formatCooldownDuration/)
  assert.match(authSrc, /rateLimitSeconds/)
  assert.match(authSrc, /\?verified=1/)
  assert.match(authSrc, /TOKEN_REFRESHED/)

  const modalSrc = fs.readFileSync(path.join(rootDir, 'src/components/AuthModal.vue'), 'utf8')
  assert.match(modalSrc, /formattedCooldown/)
  assert.match(modalSrc, /startCooldown/)
})

test('theme.js non-persisting landing preview and LandingPage auth callback + high-contrast CTA are wired', () => {
  const themeSrc = fs.readFileSync(path.join(rootDir, 'src/lib/theme.js'), 'utf8')
  assert.match(themeSrc, /options\?\.persist !== false/)
  assert.match(themeSrc, /export const restoreSavedTheme/)

  const landingSrc = fs.readFileSync(path.join(rootDir, 'src/views/LandingPage.vue'), 'utf8')
  assert.match(landingSrc, /applyTheme\('Forest', null, \{ persist: false \}\)/)
  assert.match(landingSrc, /restoreSavedTheme\(\)/)
  assert.match(landingSrc, /handleEmailAuthCallback/)
  assert.match(landingSrc, /RESIDENTIAL_PRICING_PLANS/)
  // Ensure no invisible white-on-white btn-pill-outline text-white regressions remain
  assert.equal(/btn-pill-outline[^"]*text-white/.test(landingSrc), false)
})

test('PublicVerification.vue renders distinct Live Registry Certificate & Admin splits Boarding vs Residential', () => {
  const verifySrc = fs.readFileSync(path.join(rootDir, 'src/views/PublicVerification.vue'), 'utf8')
  assert.match(verifySrc, /LIVE SERVER AUDIT PASSED/)
  assert.match(verifySrc, /Automated Ledger Checks Passed/)

  const adminApiSrc = fs.readFileSync(path.join(rootDir, 'server/routes/admin.js'), 'utf8')
  assert.match(adminApiSrc, /portfolio_mode/)
  assert.match(adminApiSrc, /trialToPaidPercent/)
  assert.match(adminApiSrc, /boardingThisMonth/)
  assert.match(adminApiSrc, /residentialThisMonth/)

  const adminDashSrc = fs.readFileSync(path.join(rootDir, 'src/views/AdminDashboard.vue'), 'utf8')
  assert.match(adminDashSrc, /Boarding Houses/)
  assert.match(adminDashSrc, /Rental Houses &amp; Flats/)
  assert.match(adminDashSrc, /ARPU/)
})

// --- 8. Interactive Playground & Live Theme Studio ---
const {
  STUDIO_PRESETS,
  buildStudioThemeVars,
  getContrastRatio,
  encodeStudioRecipe,
  decodeStudioRecipe
} = await import('../src/lib/theme.js')
const {
  createInitialPlaygroundData,
  addPlaygroundSpace,
  assignPlaygroundTenant,
  vacatePlaygroundSpace,
  recordPlaygroundPayment,
  logPlaygroundTicket,
  cyclePlaygroundTicketStatus,
  refundPlaygroundDeposit
} = await import('../src/lib/playgroundEngine.js')

test('theme.js studio engine generates full surface tokens, contrast ratios, and URL round-trips', () => {
  assert.equal(STUDIO_PRESETS.length >= 6, true)
  const darkPreset = STUDIO_PRESETS.find((p) => p.id === 'obsidian-gold')
  assert.ok(darkPreset)

  const vars = buildStudioThemeVars(darkPreset.recipe)
  assert.equal(vars['--color-primary'], '#D97706')
  assert.equal(vars['--color-background'], '#0B0E11')
  assert.equal(vars['--color-surface'], '#141920')
  assert.equal(vars['--color-on-primary'], '#09090B')

  assert.equal(getContrastRatio('#000000', '#FFFFFF'), 21)
  assert.equal(getContrastRatio('#144D2F', '#FFFFFF') >= 7, true)

  const encoded = encodeStudioRecipe(darkPreset.recipe)
  const decoded = decodeStudioRecipe(encoded)
  assert.equal(decoded.primary, '#D97706')
  assert.equal(decoded.background, '#0B0E11')
  assert.equal(decoded.darkMode, true)
})

test('playgroundEngine supports full zero-DB CRUD lifecycle across Boarding & Residential modes', () => {
  const data = createInitialPlaygroundData()
  assert.equal(data.properties.length, 2)

  const added = addPlaygroundSpace(data, {
    propertyId: 'pg-prop-residential',
    roomNumber: 'Villa 5E',
    capacity: 1,
    rentAmount: 9500,
    isResidential: true
  })
  assert.equal(added.length, 1)
  assert.equal(added[0].label, 'Villa 5E')

  assignPlaygroundTenant(data, {
    spaceId: added[0].id,
    name: 'Test Prospect',
    phone: '+260 977 123 456',
    depositAmount: 9500
  })
  assert.equal(added[0].status, 'occupied')
  assert.equal(added[0].balance_due, 9500)

  const pay = recordPlaygroundPayment(data, {
    spaceId: added[0].id,
    amount: 9500,
    method: 'cash'
  })
  assert.equal(pay.method, 'cash')
  assert.equal(added[0].balance_due, 0)

  const tk = logPlaygroundTicket(data, {
    propertyId: 'pg-prop-residential',
    tenantName: 'Test Prospect',
    spaceLabel: 'Villa 5E',
    category: 'Plumbing',
    description: 'Garden tap loose'
  })
  assert.equal(tk.status, 'open')
  cyclePlaygroundTicketStatus(data, tk.id)
  assert.equal(tk.status, 'in_progress')

  refundPlaygroundDeposit(data, { spaceId: added[0].id, deduction: 500 })
  assert.equal(added[0].tenant.deposit_status, 'partially_refunded')

  vacatePlaygroundSpace(data, added[0].id)
  assert.equal(added[0].status, 'vacant')
  assert.equal(added[0].tenant, null)
})

test('/app/playground is landlord-gated, linked from Settings.vue appearance, and has replayable interactive tutorial', () => {
  const routerSrc = fs.readFileSync(path.join(rootDir, 'src/router/index.js'), 'utf8')
  assert.match(routerSrc, /path:\s*'\/app\/playground'/)
  assert.match(routerSrc, /InteractivePlayground/)
  assert.match(routerSrc, /meta:\s*\{\s*role:\s*'landlord'\s*\}/)

  const settingsSrc = fs.readFileSync(path.join(rootDir, 'src/views/Settings.vue'), 'utf8')
  assert.match(settingsSrc, /Workspace Appearance & Color Themes/)
  assert.match(settingsSrc, /to="\/app\/playground"/)
  assert.match(settingsSrc, /Enter Live Playground/)

  const landingSrc = fs.readFileSync(path.join(rootDir, 'src/views/LandingPage.vue'), 'utf8')
  assert.doesNotMatch(landingSrc, /to="\/playground"/)

  const playgroundSrc = fs.readFileSync(path.join(rootDir, 'src/views/InteractivePlayground.vue'), 'utf8')
  assert.match(playgroundSrc, /PlaygroundTutorialModal/)
  assert.match(playgroundSrc, /pandastays_playground_tutorial_seen/)
  assert.match(playgroundSrc, /replayTutorial/)
})

test('tourGuide engine builds tailored, RBAC-safe onboarding tours per role & property mode', () => {
  assert.equal(resolveTourKey({ role: 'landlord', propertyType: 'boarding_house' }), 'boarding_landlord')
  assert.equal(resolveTourKey({ role: 'landlord', propertyType: 'residential' }), 'residential_landlord')
  assert.equal(resolveTourKey({ role: 'landlord', propertyType: 'hospitality' }), 'hospitality_owner')
  assert.equal(resolveTourKey({ role: 'staff', propertyType: 'hospitality' }), 'hospitality_staff')
  assert.equal(resolveTourKey({ role: 'tenant', propertyType: 'boarding_house' }), 'tenant')

  assert.equal(getTourStorageKey('u-123', 'boarding_landlord'), 'pandastays_onboarded_v1:u-123:boarding_landlord')

  const bhSteps = buildTourSteps({ role: 'landlord', propertyType: 'boarding_house', propertyName: 'Copperbelt House' })
  assert.ok(bhSteps.length >= 10)
  assert.equal(bhSteps[0].targetSelector, undefined)
  assert.ok(bhSteps.some((s) => s.targetSelector === '#tour-sidebar-nav' && s.needsSidebar === true))
  assert.ok(bhSteps.some((s) => s.route === '/app/rooms' && /Rooms & Bed/i.test(s.title)))

  const resSteps = buildTourSteps({ role: 'landlord', propertyType: 'residential', propertyName: 'Ibex Flats' })
  assert.ok(resSteps.some((s) => s.route === '/app/rooms' && /Rental Units/i.test(s.title)))

  const hospOwnerSteps = buildTourSteps({ role: 'landlord', propertyType: 'hospitality', propertyName: 'Zambezi Palms' })
  assert.ok(hospOwnerSteps.some((s) => s.route === '/app/pos'))
  assert.ok(hospOwnerSteps.some((s) => s.route === '/app/staff'))

  const hospStaffSteps = buildTourSteps({ role: 'staff', propertyType: 'hospitality', propertyName: 'Zambezi Palms' })
  assert.equal(hospStaffSteps[0].route, '/app/pos')
  assert.equal(hospStaffSteps.some((s) => s.route === '/app/staff' || s.route === '/app/settings'), false)

  const tenantSteps = buildTourSteps({ role: 'tenant', propertyType: 'boarding_house', propertyName: 'Copperbelt House' })
  assert.ok(tenantSteps.some((s) => s.targetSelector === '#tour-tenant-nav'))
  assert.ok(tenantSteps.some((s) => s.route === '/tenant/payments'))

  startOnboardingTour({ userId: 'u-1', role: 'landlord', propertyType: 'hospitality', propertyName: 'Test Lodge' })
  assert.equal(tourState.active, true)
  assert.equal(tourState.currentStep, 0)
  assert.equal(tourState.tourKey, 'hospitality_owner')
  stopOnboardingTour(false)
  assert.equal(tourState.active, false)
})

test('TourGuide.vue is mounted in AppLayout and TenantLayout with spotlight targets and replay controls', () => {
  const tourSrc = fs.readFileSync(path.join(rootDir, 'src/components/TourGuide.vue'), 'utf8')
  assert.match(tourSrc, /class="tour-spot"/)
  assert.match(tourSrc, /class="tour-card/)
  assert.match(tourSrc, /ArrowRight/)
  assert.match(tourSrc, /Escape/)

  const appLayoutSrc = fs.readFileSync(path.join(rootDir, 'src/layouts/AppLayout.vue'), 'utf8')
  assert.match(appLayoutSrc, /<TourGuide\s*\/>/)
  assert.match(appLayoutSrc, /id="tour-property-switcher"/)
  assert.match(appLayoutSrc, /id="tour-sidebar-nav"/)
  assert.match(appLayoutSrc, /id="tour-header-actions"/)
  assert.match(appLayoutSrc, /launchUserGuide/)

  const tenantLayoutSrc = fs.readFileSync(path.join(rootDir, 'src/layouts/TenantLayout.vue'), 'utf8')
  assert.match(tenantLayoutSrc, /<TourGuide\s*\/>/)
  assert.match(tenantLayoutSrc, /id="tour-tenant-nav"/)
  assert.match(tenantLayoutSrc, /id="tour-tenant-pay"/)
  assert.match(tenantLayoutSrc, /launchTenantGuide/)
})

console.log(`\nResult: ${passed} passed, ${failed} failed\n`)
if (failed > 0) process.exit(1)
