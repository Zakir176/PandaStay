/**
 * PandaStays Official Pricing Tiers & Contact Details
 * Shared across LandingPage.vue, ContactPage.vue, AdminLandlords.vue, and PDF price list generation.
 *
 * Dual-Tier Pricing Matrix:
 *   - Boarding Houses (per bed capacity): K120 / K200 / K320 / K500
 *   - Rental Houses & Flats (per door / unit): K180 / K300 / K480 / K750
 */

export const CONTACT_INFO = {
  name: 'Zakir Motala',
  role: 'Founder & Onboarding Lead',
  phoneDisplay: '+260 961 822 797',
  phoneE164: '260961822797',
  telHref: 'tel:+260961822797',
  whatsappBaseUrl: 'https://wa.me/260961822797',
  supportEmail: 'support@pandastays.net',
  websiteUrl: 'https://pandastays.net',
  regions: 'Serving boarding houses, student hostels, and standalone rental properties nationwide across Zambia'
}

export const LAUNCH_OFFER = {
  badge: 'First Month Free',
  headline: 'Start Free — Billing Only Begins in Month 2',
  rateLockNote: 'Founding Launch Rates — Lock in your rate for 12 months.',
  subtext:
    'Set up your property, onboard tenants, and issue QR-verified receipts for an entire month at K0. No setup fee and no long-term lock-in — your monthly plan only starts in Month 2.'
}

// 1. Boarding Houses & Student Hostels (Bed-Space Capacity)
export const PRICING_PLANS = [
  {
    id: 'bronze',
    name: 'Bronze',
    bedsLabel: '1–10 beds',
    capacityLabel: '1–10 beds',
    priceZmw: 120,
    priceFormatted: 'K120',
    period: '/mo',
    badge: 'Starter',
    popular: false,
    summary: 'Essential tools for smaller boarding houses ready to go digital.',
    features: [
      'Visual room & bed-space occupancy map',
      'MTN, Airtel & Zamtel MoMo STK Push checkout',
      'Cryptographic QR receipts with live online verification',
      'Dedicated Student Resident Portal access'
    ]
  },
  {
    id: 'silver',
    name: 'Silver',
    bedsLabel: '11–25 beds',
    capacityLabel: '11–25 beds',
    priceZmw: 200,
    priceFormatted: 'K200',
    period: '/mo',
    badge: 'Most Popular',
    popular: true,
    summary: 'Automate rent follow-ups, security deposits, and monthly financial reports.',
    features: [
      'Everything in Bronze',
      'Automated WhatsApp overdue rent chaser',
      'Security deposit escrow & move-out deduction tracking',
      'One-click CSV & PDF financial ledger exports'
    ]
  },
  {
    id: 'gold',
    name: 'Gold',
    bedsLabel: '26–50 beds',
    capacityLabel: '26–50 beds',
    priceZmw: 320,
    priceFormatted: 'K320',
    period: '/mo',
    badge: 'Multi-Property',
    popular: false,
    summary: 'Built for growing landlords running multiple houses with on-site staff.',
    features: [
      'Everything in Silver',
      'Multi-property support (manage 2–3 houses under one login)',
      'Caretaker & warden sub-accounts with restricted permissions',
      'Portfolio-wide occupancy & collection visibility'
    ]
  },
  {
    id: 'platinum',
    name: 'Platinum',
    bedsLabel: '51+ beds',
    capacityLabel: '51+ beds',
    priceZmw: 500,
    priceFormatted: 'K500',
    period: '/mo',
    badge: 'Scale / Estate',
    popular: false,
    summary: 'Unlimited student residences with priority onboarding and custom leases.',
    features: [
      'Everything in Gold',
      'Unlimited boarding house properties',
      'Priority onboarding & hands-on setup support',
      'Custom semester lease templates'
    ]
  }
]

// 2. Standalone Rental Houses, Flats & Apartments (Unit / Door Capacity)
export const RESIDENTIAL_PRICING_PLANS = [
  {
    id: 'bronze',
    name: 'Bronze',
    unitsLabel: '1–3 houses / flats',
    bedsLabel: '1–3 houses / flats',
    capacityLabel: '1–3 houses / flats',
    priceZmw: 180,
    priceFormatted: 'K180',
    period: '/mo',
    badge: 'Starter',
    popular: false,
    summary: 'Covers private landlords managing 1–3 standalone houses or flats without feeling expensive.',
    features: [
      'Property & unit occupancy dashboard',
      'Bank Transfer, Cash & MTN/Airtel/Zamtel MoMo ledger',
      'Cryptographic QR receipts with live online verification',
      'Dedicated Tenant Portal for rent & maintenance tickets'
    ]
  },
  {
    id: 'silver',
    name: 'Silver',
    unitsLabel: '4–8 houses / flats',
    bedsLabel: '4–8 houses / flats',
    capacityLabel: '4–8 houses / flats',
    priceZmw: 300,
    priceFormatted: 'K300',
    period: '/mo',
    badge: 'Most Popular',
    popular: true,
    summary: 'Ideal for landlords with 4–8 flats wanting full MoMo automation, deposits, and receipts.',
    features: [
      'Everything in Bronze',
      'Automated WhatsApp overdue rent reminders',
      'Security deposit escrow & inspection deduction log',
      'One-click CSV & PDF financial ledger statements'
    ]
  },
  {
    id: 'gold',
    name: 'Gold',
    unitsLabel: '9–20 houses / flats',
    bedsLabel: '9–20 houses / flats',
    capacityLabel: '9–20 houses / flats',
    priceZmw: 480,
    priceFormatted: 'K480',
    period: '/mo',
    badge: 'Multi-Property',
    popular: false,
    summary: 'Built for portfolio landlords and managers overseeing multiple yards or complexes with caretakers.',
    features: [
      'Everything in Silver',
      'Multi-property switching (houses, flats & boarding houses)',
      'Caretaker & manager sub-accounts with scoped access',
      'Portfolio-wide rent roll, arrears & renewal radar'
    ]
  },
  {
    id: 'platinum',
    name: 'Platinum',
    unitsLabel: '21+ houses / flats',
    bedsLabel: '21+ houses / flats',
    capacityLabel: '21+ houses / flats',
    priceZmw: 750,
    priceFormatted: 'K750',
    period: '/mo',
    badge: 'Scale / Estate',
    popular: false,
    summary: 'Unlimited residential estates and mixed rental portfolios with priority hands-on onboarding.',
    features: [
      'Everything in Gold',
      'Unlimited standalone houses, flats & boarding properties',
      'Priority hands-on onboarding & tenant migration',
      'Custom 6-month & annual lease agreement templates'
    ]
  }
]

export const ADMIN_PLAN_PRESETS = [
  { id: 'pilot_free', label: 'First Month Free (Pilot — K0)', defaultFee: 0, residentialFee: 0, hospitalityFee: 0 },
  { id: 'bronze', label: 'Bronze — Boarding K120 / Rental K180 / Lodge K250', defaultFee: 120, residentialFee: 180, hospitalityFee: 250 },
  { id: 'silver', label: 'Silver — Boarding K200 / Rental K300 / Lodge K450', defaultFee: 200, residentialFee: 300, hospitalityFee: 450 },
  { id: 'gold', label: 'Gold — Boarding K320 / Rental K480 / Lodge K750', defaultFee: 320, residentialFee: 480, hospitalityFee: 750 },
  { id: 'platinum', label: 'Platinum — Boarding K500 / Rental K750 / Lodge K1,200', defaultFee: 500, residentialFee: 750, hospitalityFee: 1200 }
]

export const LEGACY_PLAN_LABELS = {
  starter: 'Starter (Legacy)',
  growth: 'Growth (Legacy)',
  enterprise: 'Enterprise (Legacy)'
}

export function formatSubscriptionPlanLabel(planId) {
  const preset = ADMIN_PLAN_PRESETS.find((p) => p.id === planId)
  if (preset) {
    return planId === 'pilot_free' ? 'First Month Free' : preset.id.charAt(0).toUpperCase() + preset.id.slice(1)
  }
  return LEGACY_PLAN_LABELS[planId] || String(planId || 'pilot_free').replace(/_/g, ' ')
}

export function getDefaultFeeForPlan(planId, propertyCategory = 'boarding_house') {
  const preset = ADMIN_PLAN_PRESETS.find((p) => p.id === planId)
  if (!preset) return null
  if (propertyCategory === 'hospitality' && typeof preset.hospitalityFee === 'number') {
    return preset.hospitalityFee
  }
  if (propertyCategory === 'residential' && typeof preset.residentialFee === 'number') {
    return preset.residentialFee
  }
  return preset.defaultFee
}

export function buildWhatsAppUrl(message) {
  const text = encodeURIComponent(
    message ||
      'Hi Zakir, I would like to learn more about PandaStays and start my free first month for my property.'
  )
  return `${CONTACT_INFO.whatsappBaseUrl}?text=${text}`
}

export function buildPlanWhatsAppUrl(plan, propertyCategory = 'boarding_house') {
  if (!plan) return buildWhatsAppUrl()
  const modeLabel = propertyCategory === 'residential' ? 'rental property' : 'boarding house'
  const cap = plan.unitsLabel || plan.bedsLabel || plan.capacityLabel || ''
  return buildWhatsAppUrl(
    `Hi Zakir, I am interested in the PandaStays ${plan.name} ${modeLabel} plan (${cap} — ${plan.priceFormatted}/mo, with the first month free). Could we get started?`
  )
}
