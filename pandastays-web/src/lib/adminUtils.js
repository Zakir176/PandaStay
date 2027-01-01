import QRCode from 'qrcode'
import { formatZambianWhatsAppPhone } from './billingEngine.js'
import {
  AGENT_COMMISSION_RATE,
  AGENT_COMMISSION_MONTH_CAP,
  normalizeReferralCode
} from './referralEngine.js'
import { CONTACT_INFO, formatSubscriptionPlanLabel } from './pricingPlans.js'

const MS_PER_DAY = 86400000
export const PILOT_TRIAL_DAYS = 30
export const DEFAULT_MONTHLY_HOSTING_COST_ZMW = 525 // ~Supabase Pro ($20-$25) benchmark

/**
 * Recommends the ideal paid tier & ZMW monthly fee for a landlord based on their
 * portfolio mode (boarding_house | residential | hospitality | mixed) and actual inventory count.
 */
export function recommendPlanForLandlord(landlord = {}) {
  const mode = landlord.portfolio_mode || 'boarding_house'
  if (mode === 'hospitality') {
    const rooms = Number(landlord.hospitality_rooms_count || landlord.rooms_count || 0)
    if (rooms <= 6) return { plan: 'bronze', fee: 250, label: 'Bronze Lodge (K250/mo)', capacityText: `${rooms} room(s)` }
    if (rooms <= 15) return { plan: 'silver', fee: 450, label: 'Silver Lodge (K450/mo)', capacityText: `${rooms} rooms` }
    if (rooms <= 30) return { plan: 'gold', fee: 750, label: 'Gold Lodge (K750/mo)', capacityText: `${rooms} rooms` }
    return { plan: 'platinum', fee: 1200, label: 'Platinum Lodge (K1,200/mo)', capacityText: `${rooms} rooms` }
  }

  if (mode === 'residential') {
    const units = Number(landlord.residential_units_count || landlord.bed_spaces_count || 0)
    if (units <= 3) return { plan: 'bronze', fee: 180, label: 'Bronze Rental (K180/mo)', capacityText: `${units} unit(s)` }
    if (units <= 8) return { plan: 'silver', fee: 300, label: 'Silver Rental (K300/mo)', capacityText: `${units} units` }
    if (units <= 20) return { plan: 'gold', fee: 480, label: 'Gold Rental (K480/mo)', capacityText: `${units} units` }
    return { plan: 'platinum', fee: 750, label: 'Platinum Rental (K750/mo)', capacityText: `${units} units` }
  }

  // Boarding house or mixed portfolio
  const beds = Number(landlord.boarding_beds_count || landlord.bed_spaces_count || 0)
  if (beds <= 10) return { plan: 'bronze', fee: 120, label: 'Bronze Boarding (K120/mo)', capacityText: `${beds} bed(s)` }
  if (beds <= 25) return { plan: 'silver', fee: 200, label: 'Silver Boarding (K200/mo)', capacityText: `${beds} beds` }
  if (beds <= 50) return { plan: 'gold', fee: 320, label: 'Gold Boarding (K320/mo)', capacityText: `${beds} beds` }
  return { plan: 'platinum', fee: 500, label: 'Platinum Boarding (K500/mo)', capacityText: `${beds} beds` }
}

/**
 * Computes 30-Day "Month 1 Free" Pilot Trial countdown & conversion urgency.
 */
export function computeTrialStatus(landlord = {}, nowDate = new Date()) {
  const plan = landlord.subscription_plan || 'pilot_free'
  const rec = recommendPlanForLandlord(landlord)

  if (plan !== 'pilot_free') {
    return {
      isPilot: false,
      daysElapsed: 0,
      daysRemaining: null,
      trialEndsIso: null,
      isExpiringSoon: false,
      isExpired: false,
      urgency: 'converted',
      badgeLabel: 'Paid Plan',
      recommendedPlan: rec.plan,
      recommendedFee: rec.fee,
      recommendedLabel: rec.label
    }
  }

  const createdMs = landlord.created_at ? new Date(landlord.created_at).getTime() : NaN
  const nowMs = nowDate instanceof Date ? nowDate.getTime() : new Date(nowDate).getTime()
  if (!Number.isFinite(createdMs)) {
    return {
      isPilot: true,
      daysElapsed: 0,
      daysRemaining: PILOT_TRIAL_DAYS,
      trialEndsIso: null,
      isExpiringSoon: false,
      isExpired: false,
      urgency: 'active_trial',
      badgeLabel: '30d Free Trial',
      recommendedPlan: rec.plan,
      recommendedFee: rec.fee,
      recommendedLabel: rec.label
    }
  }

  const daysElapsed = Math.max(0, Math.floor((nowMs - createdMs) / MS_PER_DAY))
  const daysRemaining = PILOT_TRIAL_DAYS - daysElapsed
  const trialEndsIso = new Date(createdMs + PILOT_TRIAL_DAYS * MS_PER_DAY).toISOString().slice(0, 10)
  const isExpired = daysRemaining <= 0
  const isExpiringSoon = !isExpired && daysRemaining <= 7

  const urgency = isExpired ? 'expired' : isExpiringSoon ? 'expiring_soon' : 'active_trial'
  const badgeLabel = isExpired
    ? `Trial Ended (${Math.abs(daysRemaining)}d ago)`
    : `${daysRemaining}d left of Free Month`

  return {
    isPilot: true,
    daysElapsed,
    daysRemaining,
    trialEndsIso,
    isExpiringSoon,
    isExpired,
    urgency,
    badgeLabel,
    recommendedPlan: rec.plan,
    recommendedFee: rec.fee,
    recommendedLabel: rec.label,
    capacityText: rec.capacityText
  }
}

/**
 * Computes the 5-Step Landlord Onboarding Setup Health so Superadmin can spot stalled accounts.
 */
export function computeOnboardingHealth(landlord = {}) {
  const hasProperty = Number(landlord.properties_count || 0) > 0
  const hasInventory =
    Number(landlord.rooms_count || 0) > 0 || Number(landlord.bed_spaces_count || 0) > 0
  const hasPeople =
    Number(landlord.active_tenants_count || 0) > 0 ||
    Number(landlord.active_stays_count || 0) > 0 ||
    Number(landlord.staff_count || 0) > 0
  const hasFirstPayment = Number(landlord.student_gmv_total || 0) > 0

  const steps = [
    { id: 'account', label: 'Account Created', done: true },
    { id: 'property', label: 'Property Added', done: hasProperty },
    { id: 'inventory', label: 'Rooms / Units Added', done: hasInventory },
    { id: 'people', label: 'Tenants / Staff / Guests', done: hasPeople },
    { id: 'receipt', label: 'First Verified Receipt', done: hasFirstPayment }
  ]

  const completedSteps = steps.filter((s) => s.done).length
  const percent = Math.round((completedSteps / steps.length) * 100)
  const firstMissing = steps.find((s) => !s.done)

  return {
    steps,
    completedSteps,
    totalSteps: steps.length,
    percent,
    isComplete: completedSteps === steps.length,
    nextActionLabel: firstMissing ? `Next: ${firstMissing.label}` : 'Fully Active'
  }
}

/**
 * One-tap WhatsApp billing or trial-conversion nudge to a landlord.
 */
export function buildLandlordWhatsAppNudgeLink(landlord) {
  const waPhone = formatZambianWhatsAppPhone(landlord?.phone)
  if (!waPhone) return null

  const firstName = String(landlord?.name || 'Landlord').trim().split(/\s+/)[0]
  const isPilot = (landlord?.subscription_plan || '') === 'pilot_free'
  const isHeld = landlord?.account_status === 'on_hold' || landlord?.account_status === 'suspended'

  if (isPilot && !isHeld) {
    const trial = landlord.trial_status || computeTrialStatus(landlord)
    const propLabel = landlord.property_names?.[0] || 'your property'
    const timingLine = trial.isExpired
      ? `Your 30-day free first month on PandaStays for *${propLabel}* has wrapped up.`
      : `Hope PandaStays is helping run *${propLabel}* smoothly! You have *${trial.daysRemaining} day(s)* left on your free first month.`
    const planLine = `Based on your current setup (${trial.capacityText || 'your inventory'}), your recommended Month 2 plan is *${trial.recommendedLabel}*.`
    const text = [
      `Hello ${firstName},`,
      timingLine,
      `${planLine} Reply here when ready to activate your Month 2 plan via Mobile Money or Bank Transfer.`,
      'Thank you for partnering with PandaStays!'
    ].join('\n\n')
    return `https://wa.me/${waPhone}?text=${encodeURIComponent(text)}`
  }

  const fee = Number(landlord?.monthly_subscription_fee || 0).toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  })

  const bodyLine = isHeld
    ? `Your PandaStays landlord account is currently on hold (${landlord.hold_reason || 'monthly subscription pending'}). Please settle ZMW ${fee} so we can reactivate your dashboard immediately.`
    : `Friendly reminder from PandaStays: your monthly landlord subscription of ZMW ${fee} is due for this month. Once sent via Mobile Money or bank transfer, reply with your reference so we can update your account right away.`

  const text = [
    `Hello ${firstName},`,
    bodyLine,
    'Thank you for partnering with PandaStays!'
  ].join('\n\n')

  return `https://wa.me/${waPhone}?text=${encodeURIComponent(text)}`
}

/**
 * Computes a 6-month chronological Founder Revenue, Agent Cut & Net Profit series + hosting break-even.
 */
export function computeSixMonthFounderSeries({
  subPayments = [],
  landlords = [],
  agents = [],
  monthsCount = 6,
  serverMonthlyCostZmw = DEFAULT_MONTHLY_HOSTING_COST_ZMW,
  anchorMonthIso = ''
} = {}) {
  const now = anchorMonthIso ? new Date(`${anchorMonthIso.slice(0, 7)}-01T00:00:00Z`) : new Date()
  const baseYear = now.getUTCFullYear()
  const baseMonth = now.getUTCMonth() // 0-indexed

  // Map agent code -> rate & cap
  const agentCfg = new Map()
  for (const a of Array.isArray(agents) ? agents : []) {
    const code = normalizeReferralCode(a.code)
    if (code) {
      agentCfg.set(code, {
        rate: Number.isFinite(Number(a.commission_rate)) ? Number(a.commission_rate) : AGENT_COMMISSION_RATE,
        cap: Number.isFinite(Number(a.max_months)) ? Math.max(1, Math.round(Number(a.max_months))) : AGENT_COMMISSION_MONTH_CAP
      })
    }
  }

  const landlordRefMap = new Map()
  for (const l of Array.isArray(landlords) ? landlords : []) {
    const code = normalizeReferralCode(l.referred_by_code || l.referral_code || '')
    if (code) landlordRefMap.set(l.id, code)
  }

  // Sort all paid subscription payments chronologically per landlord to determine which ones fall in the 3-month commission window
  const paidSubs = (Array.isArray(subPayments) ? subPayments : [])
    .filter((p) => String(p?.status || '').toLowerCase() === 'paid' && Number(p?.amount || 0) > 0)
    .slice()
    .sort((a, b) =>
      String(a.billing_month || a.paid_at || '').localeCompare(String(b.billing_month || b.paid_at || ''))
    )

  const paidIndexByLandlord = new Map()
  const enrichedPaid = paidSubs.map((sp) => {
    const countSoFar = (paidIndexByLandlord.get(sp.landlord_id) || 0) + 1
    paidIndexByLandlord.set(sp.landlord_id, countSoFar)

    const refCode = landlordRefMap.get(sp.landlord_id) || ''
    let commission = 0
    if (refCode) {
      const cfg = agentCfg.get(refCode) || { rate: AGENT_COMMISSION_RATE, cap: AGENT_COMMISSION_MONTH_CAP }
      if (countSoFar <= cfg.cap) {
        commission = Number((Number(sp.amount) * cfg.rate).toFixed(2))
      }
    }
    const monthPrefix = String(sp.billing_month || sp.paid_at || '').slice(0, 7)
    return {
      ...sp,
      monthPrefix,
      gross: Number(sp.amount),
      commission,
      net: Number((Number(sp.amount) - commission).toFixed(2))
    }
  })

  const months = []
  for (let offset = monthsCount - 1; offset >= 0; offset--) {
    const d = new Date(Date.UTC(baseYear, baseMonth - offset, 1))
    const ym = d.toISOString().slice(0, 7)
    const label = d.toLocaleDateString('en-US', { month: 'short', year: '2-digit', timeZone: 'UTC' })
    const matching = enrichedPaid.filter((p) => p.monthPrefix === ym)
    const grossCollected = Number(matching.reduce((s, p) => s + p.gross, 0).toFixed(2))
    const agentCommission = Number(matching.reduce((s, p) => s + p.commission, 0).toFixed(2))
    const founderNet = Number((grossCollected - agentCommission).toFixed(2))
    const afterHostingProfit = Number((founderNet - serverMonthlyCostZmw).toFixed(2))

    months.push({
      monthKey: ym,
      label,
      paymentsCount: matching.length,
      grossCollected,
      agentCommission,
      founderNet,
      afterHostingProfit,
      hostingCoveredPct:
        serverMonthlyCostZmw > 0
          ? Math.min(100, Math.round((founderNet / serverMonthlyCostZmw) * 100))
          : 100
    })
  }

  const current = months[months.length - 1] || { grossCollected: 0, founderNet: 0, agentCommission: 0, hostingCoveredPct: 0 }
  const previous = months[months.length - 2] || { grossCollected: 0, founderNet: 0 }
  const momGrowthPct =
    previous.founderNet > 0
      ? Math.round(((current.founderNet - previous.founderNet) / previous.founderNet) * 100)
      : current.founderNet > 0
        ? 100
        : 0

  return {
    months,
    serverMonthlyCostZmw,
    currentMonthNet: current.founderNet,
    currentMonthGross: current.grossCollected,
    currentMonthAgentCut: current.agentCommission,
    currentHostingCoveredPct: current.hostingCoveredPct,
    isBreakEvenReached: current.founderNet >= serverMonthlyCostZmw,
    momGrowthPct
  }
}

/**
 * Export landlord subscription income ledger to CSV for personal accounting / ZRA.
 */
export function exportPaymentsToCsv(payments = []) {
  const escapeCsv = (val) => {
    const str = String(val ?? '')
    return /[",\n\r]/.test(str) ? `"${str.replace(/"/g, '""')}"` : str
  }

  const headers = ['Date Paid', 'Billing Month', 'Landlord Name', 'Landlord Email', 'Amount (ZMW)', 'Method', 'Reference', 'Status', 'Notes']
  const rows = payments.map(p => [
    p.paid_at ? String(p.paid_at).slice(0, 16).replace('T', ' ') : '',
    p.billing_month || '',
    p.landlord_name || '',
    p.landlord_email || '',
    Number(p.amount || 0).toFixed(2),
    p.method || '',
    p.reference || '',
    p.status || '',
    p.notes || ''
  ])

  return [headers, ...rows].map(row => row.map(escapeCsv).join(',')).join('\r\n')
}

function escapeReceiptHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

/**
 * Builds an official printable/PDF PandaStays SaaS Subscription Payment Receipt for landlords/lodges.
 */
export async function generateSubscriptionReceiptHtml(payment = {}, landlord = {}) {
  const ref = payment.reference || `SUB-${String(payment.id || '').slice(0, 8).toUpperCase()}`
  const amountFmt = Number(payment.amount || 0).toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  })
  const billingMonth = String(payment.billing_month || '').slice(0, 7) || 'Current Month'
  const paidDate = payment.paid_at
    ? String(payment.paid_at).slice(0, 16).replace('T', ' ')
    : new Date().toISOString().slice(0, 16).replace('T', ' ')
  const landlordName = payment.landlord_name || landlord.name || 'Landlord'
  const landlordEmail = payment.landlord_email || landlord.email || ''
  const planLabel = formatSubscriptionPlanLabel(landlord.subscription_plan || 'silver')
  const methodMap = {
    momo_mtn: 'MTN Mobile Money',
    momo_airtel: 'Airtel Money',
    momo_zamtel: 'Zamtel Kwacha',
    bank_transfer: 'Bank Transfer',
    cash: 'Cash',
    card: 'Card'
  }
  const methodLabel = methodMap[payment.method] || payment.method || 'Mobile Money'

  let qrDataUrl = ''
  try {
    qrDataUrl = await QRCode.toDataURL(`${CONTACT_INFO.websiteUrl}/?receipt=${encodeURIComponent(ref)}`, {
      width: 220,
      margin: 1,
      color: { dark: '#0B2818', light: '#FFFFFF' }
    })
  } catch {}

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>PandaStays SaaS Subscription Receipt — ${escapeReceiptHtml(ref)}</title>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    body { font-family: 'Segoe UI', -apple-system, sans-serif; background: #F2F5F3; color: #102016; padding: 28px 16px; display: flex; justify-content: center; }
    .card { width: 100%; max-width: 560px; background: #FFFFFF; border-radius: 18px; border: 1.5px solid #CFDCD4; overflow: hidden; }
    .hero { background: #0C2B1A; color: #FFFFFF; padding: 24px 26px; display: flex; justify-content: space-between; align-items: flex-start; gap: 12px; }
    .brand { display: flex; align-items: center; gap: 10px; }
    .logo { width: 38px; height: 38px; border-radius: 10px; background: #165232; border: 1px solid #358F5E; display: flex; align-items: center; justify-content: center; font-weight: 800; }
    .pill { padding: 5px 12px; border-radius: 999px; background: #164B2E; border: 1px solid #34A864; color: #86EFAC; font-size: 11px; font-weight: 700; text-transform: uppercase; }
    .strip { background: #E7F5EC; padding: 10px 26px; display: flex; justify-content: space-between; font-family: Consolas, monospace; font-size: 12px; font-weight: 700; color: #0F4C2A; border-bottom: 1px solid #CBE5D4; }
    .body { padding: 22px 26px; }
    .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; margin-bottom: 16px; }
    .box { background: #F7FAF8; border: 1px solid #E1EBE4; border-radius: 11px; padding: 11px 13px; }
    .lbl { font-size: 10px; text-transform: uppercase; letter-spacing: 0.06em; color: #5C6F63; font-weight: 700; }
    .val { font-size: 13.5px; font-weight: 700; color: #102016; margin-top: 3px; word-break: break-word; }
    .total { background: #0C2B1A; color: #FFFFFF; border-radius: 14px; padding: 18px 20px; display: flex; justify-content: space-between; align-items: center; margin-bottom: 16px; }
    .amt { font-family: Consolas, monospace; font-size: 26px; font-weight: 800; color: #F5B942; }
    .qr-row { display: flex; align-items: center; gap: 14px; background: #F7FAF8; border: 1px solid #E1EBE4; border-radius: 12px; padding: 12px 14px; }
    .qr-row img { width: 78px; height: 78px; border-radius: 8px; border: 1px solid #D1DFD6; background: #FFF; padding: 4px; }
    .foot { margin-top: 16px; padding-top: 12px; border-top: 1px solid #E5ECE7; text-align: center; font-size: 11px; color: #607367; line-height: 1.5; }
    @media print { body { background: #FFF; padding: 0; } .card { border: 1px solid #CCC; border-radius: 0; max-width: 100%; } }
  </style>
</head>
<body>
  <div class="card">
    <div class="hero">
      <div>
        <div class="brand">
          <div class="logo">PS</div>
          <div>
            <div style="font-size:11px;text-transform:uppercase;letter-spacing:0.08em;color:#A7D7B9;font-weight:700;">PandaStays SaaS Billing</div>
            <div style="font-size:19px;font-weight:800;margin-top:2px;">Official Subscription Receipt</div>
          </div>
        </div>
      </div>
      <span class="pill">PAID IN FULL</span>
    </div>
    <div class="strip">
      <span>RECEIPT #${escapeReceiptHtml(ref)}</span>
      <span>PAID: ${escapeReceiptHtml(paidDate)}</span>
    </div>
    <div class="body">
      <div class="grid">
        <div class="box">
          <div class="lbl">Billed Landlord / Property Owner</div>
          <div class="val">${escapeReceiptHtml(landlordName)}</div>
          <div style="font-size:11px;color:#5C6F63;margin-top:2px;">${escapeReceiptHtml(landlordEmail)}</div>
        </div>
        <div class="box">
          <div class="lbl">Billing Period &amp; Tier</div>
          <div class="val">${escapeReceiptHtml(billingMonth)} &bull; ${escapeReceiptHtml(planLabel)} Plan</div>
          <div style="font-size:11px;color:#145332;margin-top:2px;font-weight:600;">PandaStays Software Subscription</div>
        </div>
        <div class="box">
          <div class="lbl">Payment Channel</div>
          <div class="val">${escapeReceiptHtml(methodLabel)}</div>
        </div>
        <div class="box">
          <div class="lbl">Issued By</div>
          <div class="val">PandaStays (${escapeReceiptHtml(CONTACT_INFO.name)})</div>
          <div style="font-size:11px;color:#5C6F63;margin-top:2px;">${escapeReceiptHtml(CONTACT_INFO.supportEmail)}</div>
        </div>
      </div>

      <div class="total">
        <div>
          <div style="font-size:10.5px;text-transform:uppercase;letter-spacing:0.08em;color:#B2D6C0;font-weight:700;">Subscription Amount Settled</div>
          <div style="font-size:12px;color:#86EFAC;margin-top:2px;">Account Active &amp; Unlocked for ${escapeReceiptHtml(billingMonth)}</div>
        </div>
        <div class="amt">ZMW ${escapeReceiptHtml(amountFmt)}</div>
      </div>

      <div class="qr-row">
        ${qrDataUrl ? `<img src="${qrDataUrl}" alt="PandaStays Receipt QR" />` : ''}
        <div style="font-size:11.5px;color:#475B4F;line-height:1.45;">
          <strong style="color:#102016;display:block;margin-bottom:2px;">Verified PandaStays SaaS Subscription</strong>
          Reference <span style="font-family:Consolas,monospace;font-weight:700;color:#0F4C2A;">${escapeReceiptHtml(ref)}</span> logged in the PandaStays Superadmin Subscription Ledger.${payment.notes ? ` Note: ${escapeReceiptHtml(payment.notes)}` : ''}
        </div>
      </div>

      <div class="foot">
        PandaStays Property, Boarding House &amp; Lodge Management Software &bull; ${escapeReceiptHtml(CONTACT_INFO.phoneDisplay)} &bull; pandastays.net
      </div>
    </div>
  </div>
  <script>window.addEventListener('load', () => setTimeout(() => window.print(), 300));</script>
</body>
</html>`
}

export async function openSubscriptionReceiptPrint(payment = {}, landlord = {}) {
  const html = await generateSubscriptionReceiptHtml(payment, landlord)
  const blob = new Blob([html], { type: 'text/html;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const win = window.open(url, '_blank')
  if (!win) {
    const iframe = document.createElement('iframe')
    iframe.style.position = 'fixed'
    iframe.style.width = '0'
    iframe.style.height = '0'
    iframe.style.border = '0'
    document.body.appendChild(iframe)
    iframe.src = url
    setTimeout(() => iframe.contentWindow?.print(), 450)
  }
  setTimeout(() => URL.revokeObjectURL(url), 60000)
}

export function buildSubscriptionReceiptWhatsAppLink(payment = {}, landlord = {}) {
  const phone = payment.landlord_phone || landlord?.phone || ''
  const waPhone = formatZambianWhatsAppPhone(phone)
  const firstName = String(payment.landlord_name || landlord?.name || 'Partner').trim().split(/\s+/)[0]
  const amt = Number(payment.amount || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
  const month = String(payment.billing_month || '').slice(0, 7)
  const ref = payment.reference || 'SUB-PAID'

  const text = [
    `Hello ${firstName}, your PandaStays subscription payment has been received and confirmed!`,
    `*Receipt Ref:* ${ref}\n*Amount Paid:* ZMW ${amt}\n*Billing Period:* ${month}\n*Status:* Account Active & Unlocked`,
    `Thank you for running your property on PandaStays (${CONTACT_INFO.websiteUrl}).`
  ].join('\n\n')

  const encoded = encodeURIComponent(text)
  return waPhone ? `https://wa.me/${waPhone}?text=${encoded}` : `https://wa.me/?text=${encoded}`
}
