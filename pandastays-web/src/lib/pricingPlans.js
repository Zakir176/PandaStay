/**
 * PandaStays Official Pricing Tiers & Contact Details
 * Shared across LandingPage.vue, ContactPage.vue, AdminLandlords.vue, and PDF price list generation.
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
  regions: 'Serving all boarding houses and student hostels nationwide across Zambia'
}

export const LAUNCH_OFFER = {
  badge: 'First Month Free',
  headline: 'Start Free — Billing Only Begins in Month 2',
  rateLockNote: 'Founding Launch Rates — Lock in your rate for 12 months.',
  subtext:
    'Set up your rooms, onboard students, and collect Mobile Money rent for an entire month at K0. No setup fee and no long-term lock-in — your monthly plan only starts in Month 2.'
}

export const PRICING_PLANS = [
  {
    id: 'bronze',
    name: 'Bronze',
    bedsLabel: '1–10 beds',
    priceZmw: 120,
    priceFormatted: 'K120',
    period: '/mo',
    badge: 'Starter',
    popular: false,
    summary: 'Essential tools for smaller boarding houses ready to go digital.',
    features: [
      'Visual room & bed-space occupancy map',
      'MTN, Airtel & Zamtel MoMo STK Push checkout',
      'Cryptographic QR receipts with online verification',
      'Dedicated Student Resident Portal access'
    ]
  },
  {
    id: 'silver',
    name: 'Silver',
    bedsLabel: '11–25 beds',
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
    priceZmw: 320,
    priceFormatted: 'K320',
    period: '/mo',
    badge: 'Multi-House',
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
    priceZmw: 500,
    priceFormatted: 'K500',
    period: '/mo',
    badge: 'Scale',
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

export const ADMIN_PLAN_PRESETS = [
  { id: 'pilot_free', label: 'First Month Free (Pilot — K0)', defaultFee: 0 },
  { id: 'bronze', label: 'Bronze (1–10 beds — K120/mo)', defaultFee: 120 },
  { id: 'silver', label: 'Silver (11–25 beds — K200/mo)', defaultFee: 200 },
  { id: 'gold', label: 'Gold (26–50 beds — K320/mo)', defaultFee: 320 },
  { id: 'platinum', label: 'Platinum (51+ beds — K500/mo)', defaultFee: 500 }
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

export function getDefaultFeeForPlan(planId) {
  const preset = ADMIN_PLAN_PRESETS.find((p) => p.id === planId)
  return preset ? preset.defaultFee : null
}

export function buildWhatsAppUrl(message) {
  const text = encodeURIComponent(
    message ||
      'Hi Zakir, I would like to learn more about PandaStays and start my free first month for my boarding house.'
  )
  return `${CONTACT_INFO.whatsappBaseUrl}?text=${text}`
}

export function buildPlanWhatsAppUrl(plan) {
  if (!plan) return buildWhatsAppUrl()
  return buildWhatsAppUrl(
    `Hi Zakir, I am interested in the PandaStays ${plan.name} plan (${plan.bedsLabel} — ${plan.priceFormatted}/mo, with the first month free). Could we set up my boarding house?`
  )
}
