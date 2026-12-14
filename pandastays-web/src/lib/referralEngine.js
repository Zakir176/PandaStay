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
 * Computes per-landlord and per-agent commission ledgers using 15% × first 3 paid subscription months.
 */
export const computeAgentCommissions = ({
  agents = [],
  landlords = [],
  subPayments = [],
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
      landlords: []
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
        landlords: []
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

  const agentSummaries = Array.from(agentMap.values())
    .map((a) => {
      const referredCount = a.landlords.length
      const payingCount = a.landlords.filter((r) => r.paid_months_count > 0).length
      const totalRevenue = Number(a.landlords.reduce((s, r) => s + r.total_revenue, 0).toFixed(2))
      const commissionEarned = Number(a.landlords.reduce((s, r) => s + r.commission_earned, 0).toFixed(2))
      const founderNet = Number(a.landlords.reduce((s, r) => s + r.founder_net, 0).toFixed(2))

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
        founder_net: founderNet
      }
    })
    .sort((a, b) => b.commission_earned - a.commission_earned || b.referred_count - a.referred_count)

  const summary = {
    totalAgents: agentSummaries.filter((a) => a.registered).length,
    activeAgents: agentSummaries.filter((a) => a.status === 'active').length,
    totalReferredLandlords: referrals.length,
    payingReferredLandlords: referrals.filter((r) => r.paid_months_count > 0).length,
    totalReferredRevenue: Number(referrals.reduce((s, r) => s + r.total_revenue, 0).toFixed(2)),
    totalCommissionOwed: Number(referrals.reduce((s, r) => s + r.commission_earned, 0).toFixed(2)),
    totalFounderNet: Number(referrals.reduce((s, r) => s + r.founder_net, 0).toFixed(2)),
    defaultRate,
    defaultMaxMonths
  }

  return { agents: agentSummaries, referrals, summary }
}
