/**
 * Sales Agent & Referral Commission Engine
 * Standard PandaStays rep structure:
 *   - 15% commission per paid landlord subscription month
 *   - Capped at the first 3 paid months per onboarded landlord
 *   - Month 4+ is 100% retained by PandaStays
 */

export const AGENT_COMMISSION_RATE = 0.15
export const AGENT_COMMISSION_MONTH_CAP = 3

/**
 * Normalizes a referral / agent code to clean uppercase alphanumeric + hyphen/underscore (max 24 chars).
 */
export const normalizeReferralCode = (raw) => {
  if (!raw || typeof raw !== 'string') return ''
  return raw
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_-]/g, '')
    .slice(0, 24)
}

export const buildReferralShareUrl = (code, origin = 'https://pandastays.net') => {
  const clean = normalizeReferralCode(code)
  const base = String(origin || 'https://pandastays.net').replace(/\/$/, '')
  return clean ? `${base}/?ref=${encodeURIComponent(clean)}` : base
}

/**
 * Computes per-landlord and per-agent commission ledgers using 15% × first 3 paid subscription months,
 * plus actual recorded MoMo/Bank payouts vs. remaining balance owed per sales agent.
 */
export const computeAgentCommissions = ({
  agents = [],
  landlords = [],
  subPayments = [],
  agentPayouts = [],
  defaultRate = AGENT_COMMISSION_RATE,
  defaultMaxMonths = AGENT_COMMISSION_MONTH_CAP
} = {}) => {
  // Index registered agents by normalized code
  const agentMap = new Map()
  for (const a of Array.isArray(agents) ? agents : []) {
    const code = normalizeReferralCode(a.code)
    if (!code) continue
    agentMap.set(code, {
      id: a.id || code,
      code,
      name: a.name || code,
      phone: a.phone || '',
      email: a.email || '',
      status: a.status || 'active',
      commission_rate: Number.isFinite(Number(a.commission_rate)) ? Number(a.commission_rate) : defaultRate,
      max_months: Number.isFinite(Number(a.max_months)) ? Number(a.max_months) : defaultMaxMonths,
      notes: a.notes || '',
      registered: true,
      landlords: [],
      payouts: []
    })
  }

  // Group verified paid subscription payments chronologically per landlord
  const paidByLandlord = new Map()
  for (const sp of Array.isArray(subPayments) ? subPayments : []) {
    if (String(sp.status || '').toLowerCase() !== 'paid') continue
    const amount = Number(sp.amount || 0)
    if (amount <= 0) continue
    if (!paidByLandlord.has(sp.landlord_id)) paidByLandlord.set(sp.landlord_id, [])
    paidByLandlord.get(sp.landlord_id).push(sp)
  }
  for (const list of paidByLandlord.values()) {
    list.sort((a, b) =>
      String(a.billing_month || a.paid_at || '').localeCompare(String(b.billing_month || b.paid_at || ''))
    )
  }

  const referrals = []

  for (const l of Array.isArray(landlords) ? landlords : []) {
    const code = normalizeReferralCode(l.referred_by_code || l.referral_code)
    if (!code) continue

    if (!agentMap.has(code)) {
      agentMap.set(code, {
        id: `unregistered-${code}`,
        code,
        name: `Unregistered Code (${code})`,
        phone: '',
        email: '',
        status: 'unregistered',
        commission_rate: defaultRate,
        max_months: defaultMaxMonths,
        notes: 'Entered at landlord signup before agent was registered',
        registered: false,
        landlords: [],
        payouts: []
      })
    }

    const agent = agentMap.get(code)
    const rate = agent.commission_rate
    const cap = Math.max(1, Math.round(agent.max_months))
    const paidList = paidByLandlord.get(l.id) || []
    const eligiblePayments = paidList.slice(0, cap)

    const totalRevenue = paidList.reduce((s, p) => s + Number(p.amount || 0), 0)
    const eligibleRevenue = eligiblePayments.reduce((s, p) => s + Number(p.amount || 0), 0)
    const commissionEarned = Number((eligibleRevenue * rate).toFixed(2))
    const founderNet = Number((totalRevenue - commissionEarned).toFixed(2))
    const paidMonthsCount = paidList.length
    const commissionMonthsCount = eligiblePayments.length
    const capReached = paidMonthsCount >= cap

    const row = {
      landlord_id: l.id,
      landlord_name: l.name || 'Landlord',
      landlord_email: l.email || '',
      account_status: l.account_status || 'active',
      subscription_plan: l.subscription_plan || 'pilot_free',
      monthly_subscription_fee: Number(l.monthly_subscription_fee || 0),
      agent_code: code,
      agent_name: agent.name,
      commission_rate: rate,
      max_months: cap,
      paid_months_count: paidMonthsCount,
      commission_months_count: commissionMonthsCount,
      remaining_cap_months: Math.max(0, cap - commissionMonthsCount),
      cap_reached: capReached,
      total_revenue: Number(totalRevenue.toFixed(2)),
      commission_earned: commissionEarned,
      founder_net: founderNet,
      created_at: l.created_at || null
    }

    referrals.push(row)
    agent.landlords.push(row)
  }

  // Group recorded commission payouts by normalized agent_code
  const normalizedPayouts = []
  for (const po of Array.isArray(agentPayouts) ? agentPayouts : []) {
    const code = normalizeReferralCode(po?.agent_code)
    const amt = Number(po?.amount || 0)
    if (!code || !(amt > 0)) continue
    if (!agentMap.has(code)) {
      agentMap.set(code, {
        id: `unregistered-${code}`,
        code,
        name: `Unregistered Code (${code})`,
        phone: '',
        email: '',
        status: 'unregistered',
        commission_rate: defaultRate,
        max_months: defaultMaxMonths,
        notes: 'Payout recorded for unregistered code',
        registered: false,
        landlords: [],
        payouts: []
      })
    }
    const cleanPayout = {
      id: po.id || `${code}-${po.paid_at || ''}`,
      agent_code: code,
      agent_name: agentMap.get(code).name,
      amount: Number(amt.toFixed(2)),
      method: po.method || 'momo_mtn',
      reference: po.reference || '',
      notes: po.notes || '',
      paid_at: po.paid_at || po.created_at || null
    }
    agentMap.get(code).payouts.push(cleanPayout)
    normalizedPayouts.push(cleanPayout)
  }

  normalizedPayouts.sort((a, b) => String(b.paid_at || '').localeCompare(String(a.paid_at || '')))

  const agentSummaries = Array.from(agentMap.values())
    .map((a) => {
      const referredCount = a.landlords.length
      const payingCount = a.landlords.filter((r) => r.paid_months_count > 0).length
      const totalRevenue = Number(a.landlords.reduce((s, r) => s + r.total_revenue, 0).toFixed(2))
      const commissionEarned = Number(a.landlords.reduce((s, r) => s + r.commission_earned, 0).toFixed(2))
      const commissionPaidOut = Number(a.payouts.reduce((s, p) => s + Number(p.amount || 0), 0).toFixed(2))
      const commissionBalanceOwed = Math.max(0, Number((commissionEarned - commissionPaidOut).toFixed(2)))
      const founderNet = Number(a.landlords.reduce((s, r) => s + r.founder_net, 0).toFixed(2))

      a.payouts.sort((x, y) => String(y.paid_at || '').localeCompare(String(x.paid_at || '')))

      return {
        id: a.id,
        code: a.code,
        name: a.name,
        phone: a.phone,
        email: a.email,
        status: a.status,
        registered: a.registered,
        commission_rate: a.commission_rate,
        max_months: a.max_months,
        notes: a.notes,
        share_url: buildReferralShareUrl(a.code),
        referred_count: referredCount,
        paying_count: payingCount,
        total_revenue: totalRevenue,
        commission_earned: commissionEarned,
        commission_paid_out: commissionPaidOut,
        commission_balance_owed: commissionBalanceOwed,
        payouts_count: a.payouts.length,
        payouts: a.payouts,
        founder_net: founderNet
      }
    })
    .sort((a, b) => b.commission_earned - a.commission_earned || b.referred_count - a.referred_count)

  const totalCommissionEarned = Number(referrals.reduce((s, r) => s + r.commission_earned, 0).toFixed(2))
  const totalCommissionPaidOut = Number(
    agentSummaries.reduce((s, a) => s + a.commission_paid_out, 0).toFixed(2)
  )
  const totalCommissionBalanceOwed = Math.max(
    0,
    Number((totalCommissionEarned - totalCommissionPaidOut).toFixed(2))
  )

  const summary = {
    totalAgents: agentSummaries.filter((a) => a.registered).length,
    activeAgents: agentSummaries.filter((a) => a.status === 'active').length,
    totalReferredLandlords: referrals.length,
    payingReferredLandlords: referrals.filter((r) => r.paid_months_count > 0).length,
    totalReferredRevenue: Number(referrals.reduce((s, r) => s + r.total_revenue, 0).toFixed(2)),
    totalCommissionOwed: totalCommissionEarned,
    totalCommissionEarned,
    totalCommissionPaidOut,
    totalCommissionBalanceOwed,
    totalFounderNet: Number(referrals.reduce((s, r) => s + r.founder_net, 0).toFixed(2)),
    defaultRate,
    defaultMaxMonths
  }

  return { agents: agentSummaries, referrals, payouts: normalizedPayouts, summary }
}

/**
 * Generates a ready-to-send 1-click WhatsApp Marketing Kit message for a registered Sales Agent.
 */
export const buildAgentMarketingKitWhatsAppUrl = ({
  agent = {},
  origin = 'https://pandastays.net'
} = {}) => {
  const code = normalizeReferralCode(agent.code || '')
  const shareUrl = buildReferralShareUrl(code, origin)
  const firstName = String(agent.name || 'Partner').trim().split(/\s+/)[0] || 'Partner'
  const ratePct = Math.round((Number(agent.commission_rate) || AGENT_COMMISSION_RATE) * 100)
  const capMos = Number(agent.max_months) || AGENT_COMMISSION_MONTH_CAP

  const digits = String(agent.phone || '').replace(/\D/g, '')
  let waPhone = ''
  if (digits.startsWith('260') && digits.length >= 12) waPhone = digits
  else if (digits.startsWith('0') && digits.length === 10) waPhone = `260${digits.slice(1)}`
  else if (digits.length === 9 && /^[79]/.test(digits)) waPhone = `260${digits}`

  const text = [
    `Hello ${firstName}! Welcome to the PandaStays Sales Partner team.`,
    `*Your Official Referral Code:* ${code}\n*Your Tracking Link:* ${shareUrl}`,
    `*Your Commission:* You earn *${ratePct}%* of every paid monthly subscription for the first *${capMos} paid months* on every boarding house, rental property, or lodge that signs up with your link or code.`,
    `Landlords get their *First Month 100% FREE (K0)*, and plans start from just K120/mo (boarding houses) or K180/mo (rental flats). Share your link in landlord groups — every signup is tracked automatically!`
  ].join('\n\n')

  const encoded = encodeURIComponent(text)
  return waPhone ? `https://wa.me/${waPhone}?text=${encoded}` : `https://wa.me/?text=${encoded}`
}
