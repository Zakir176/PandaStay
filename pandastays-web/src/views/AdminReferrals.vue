<script setup>
import { ref, onMounted } from 'vue'
import { adminService } from '../services/adminService.js'
import {
  AGENT_COMMISSION_RATE,
  AGENT_COMMISSION_MONTH_CAP,
  normalizeReferralCode,
  buildAgentMarketingKitWhatsAppUrl
} from '../lib/referralEngine.js'
import { formatSubscriptionPlanLabel } from '../lib/pricingPlans.js'
import BentoSkeleton from '../components/BentoSkeleton.vue'

const isLoading = ref(true)
const errorMessage = ref('')
const toastMessage = ref('')
const agents = ref([])
const referrals = ref([])
const payouts = ref([])
const summary = ref({
  totalAgents: 0,
  activeAgents: 0,
  totalReferredLandlords: 0,
  payingReferredLandlords: 0,
  totalReferredRevenue: 0,
  totalCommissionOwed: 0,
  totalCommissionEarned: 0,
  totalCommissionPaidOut: 0,
  totalCommissionBalanceOwed: 0,
  totalFounderNet: 0,
  defaultRate: AGENT_COMMISSION_RATE,
  defaultMaxMonths: AGENT_COMMISSION_MONTH_CAP
})

const payoutTarget = ref(null)
const isSavingPayout = ref(false)
const payoutForm = ref({
  amount: 0,
  method: 'momo_mtn',
  reference: '',
  notes: ''
})

const showAddAgentForm = ref(false)
const isSaving = ref(false)
const newAgent = ref({
  name: '',
  code: '',
  phone: '',
  email: '',
  notes: ''
})

const showToast = (msg) => {
  toastMessage.value = msg
  setTimeout(() => {
    if (toastMessage.value === msg) toastMessage.value = ''
  }, 3800)
}

const loadData = async () => {
  isLoading.value = true
  errorMessage.value = ''
  try {
    const data = await adminService.getReferrals()
    agents.value = data.agents || []
    referrals.value = data.referrals || []
    payouts.value = data.payouts || []
    summary.value = data.summary || summary.value
  } catch (err) {
    errorMessage.value = err?.message || 'Failed to load sales agents and referrals.'
  } finally {
    isLoading.value = false
  }
}

const handleCreateAgent = async () => {
  const cleanCode = normalizeReferralCode(newAgent.value.code)
  if (!newAgent.value.name.trim() || cleanCode.length < 3) {
    errorMessage.value = 'Enter an agent name and a referral code (at least 3 letters/numbers).'
    return
  }

  isSaving.value = true
  errorMessage.value = ''
  try {
    await adminService.createSalesAgent({
      name: newAgent.value.name.trim(),
      code: cleanCode,
      phone: newAgent.value.phone.trim(),
      email: newAgent.value.email.trim(),
      notes: newAgent.value.notes.trim(),
      commission_rate: AGENT_COMMISSION_RATE,
      max_months: AGENT_COMMISSION_MONTH_CAP
    })
    newAgent.value = { name: '', code: '', phone: '', email: '', notes: '' }
    showAddAgentForm.value = false
    showToast(`Sales agent registered with code ${cleanCode}`)
    await loadData()
  } catch (err) {
    errorMessage.value = err?.message || 'Could not register sales agent. Apply migrations/20261212_production_baseline.sql in Supabase first.'
  } finally {
    isSaving.value = false
  }
}

const toggleAgentStatus = async (agent) => {
  if (!agent.registered) return
  const nextStatus = agent.status === 'active' ? 'paused' : 'active'
  try {
    await adminService.updateSalesAgent(agent.id, { status: nextStatus })
    showToast(`${agent.name} marked as ${nextStatus}`)
    await loadData()
  } catch (err) {
    errorMessage.value = err?.message || 'Failed to update agent status.'
  }
}

const copyShareLink = async (agent) => {
  try {
    await navigator.clipboard.writeText(agent.share_url)
    showToast(`Copied referral link for ${agent.code}`)
  } catch {
    showToast(agent.share_url)
  }
}

const getAgentMarketingKitHref = (agent) =>
  buildAgentMarketingKitWhatsAppUrl({ agent })

const openPayoutModal = (agent) => {
  payoutTarget.value = agent
  payoutForm.value = {
    amount: Number(agent.commission_balance_owed || agent.commission_earned || 50),
    method: 'momo_mtn',
    reference: '',
    notes: ''
  }
}

const submitAgentPayout = async () => {
  if (!payoutTarget.value) return
  isSavingPayout.value = true
  errorMessage.value = ''
  try {
    await adminService.recordAgentPayout({
      agent_code: payoutTarget.value.code,
      agent_id: payoutTarget.value.registered ? payoutTarget.value.id : null,
      amount: Number(payoutForm.value.amount),
      method: payoutForm.value.method,
      reference: payoutForm.value.reference,
      notes: payoutForm.value.notes
    })
    showToast(`Recorded ZMW ${Number(payoutForm.value.amount).toLocaleString()} commission payout to ${payoutTarget.value.name}!`)
    payoutTarget.value = null
    await loadData()
  } catch (err) {
    errorMessage.value = err?.message || 'Could not record agent payout.'
  } finally {
    isSavingPayout.value = false
  }
}

onMounted(loadData)
</script>

<template>
  <BentoSkeleton v-if="isLoading" variant="table" :rows="5" />
  <div v-else class="space-y-6">
    <!-- Toast -->
    <transition enter-active-class="transition duration-200 ease-out" enter-from-class="opacity-0 -translate-y-2" enter-to-class="opacity-100 translate-y-0" leave-active-class="transition duration-150 ease-in" leave-from-class="opacity-100 translate-y-0" leave-to-class="opacity-0 -translate-y-2">
      <div
        v-if="toastMessage"
        class="fixed top-20 right-6 z-50 flex items-center gap-2.5 px-4 py-3 bg-primary text-white rounded-full shadow-lg text-xs font-semibold border border-white/20"
      >
        <span class="material-symbols-outlined text-[18px]">campaign</span>
        <span>{{ toastMessage }}</span>
      </div>
    </transition>

    <!-- Header -->
    <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
      <div>
        <div class="flex items-center gap-2 text-xs text-on-surface-variant font-medium mb-1">
          <span class="text-primary font-semibold">Growth &amp; Distribution</span>
          <span>&bull;</span>
          <span>15% Commission &times; First 3 Paid Months</span>
        </div>
        <h2 class="text-2xl font-bold text-on-surface tracking-tight">Sales Agents &amp; Referral Commissions</h2>
        <p class="text-xs text-on-surface-variant mt-0.5">
          Issue unique referral links (<code class="font-data-mono">pandastays.net/?ref=CODE</code>), track onboarded landlords, and auto-cap commissions after Month 3.
        </p>
      </div>

      <button
        @click="showAddAgentForm = !showAddAgentForm"
        class="btn-pill-primary text-xs sm:text-sm cursor-pointer"
      >
        <span class="material-symbols-outlined text-[18px]">{{ showAddAgentForm ? 'close' : 'person_add' }}</span>
        <span>{{ showAddAgentForm ? 'Close Form' : 'Register Sales Agent' }}</span>
      </button>
    </div>

    <!-- Error Alert -->
    <div v-if="errorMessage" class="p-3.5 rounded-xl bg-error-container/60 border border-error/30 text-error text-xs font-medium flex items-center justify-between gap-3">
      <div class="flex items-center gap-2">
        <span class="material-symbols-outlined text-[18px]">error</span>
        <span>{{ errorMessage }}</span>
      </div>
      <button @click="errorMessage = ''" class="text-error/80 hover:text-error cursor-pointer">
        <span class="material-symbols-outlined text-[16px]">close</span>
      </button>
    </div>

    <!-- Add Sales Agent Form -->
    <form
      v-if="showAddAgentForm"
      @submit.prevent="handleCreateAgent"
      class="card-bento p-5 bg-surface border border-primary/30 space-y-4"
    >
      <div class="flex items-center justify-between border-b border-border-card pb-3">
        <div>
          <h3 class="font-bold text-sm text-on-surface">Register New Sales Agent</h3>
          <p class="text-xs text-on-surface-variant">Default structure: 15% of each paid landlord invoice for the first 3 paid months (Month 4+ is 100% yours).</p>
        </div>
        <span class="badge-pill bg-primary-container text-primary text-xs font-data-mono font-bold">15% &bull; 3-Mo Cap</span>
      </div>

      <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
        <div>
          <label class="block font-bold uppercase text-on-surface-variant mb-1">Agent Name *</label>
          <input
            v-model="newAgent.name"
            type="text"
            required
            placeholder="e.g. Chanda Mulenga"
            class="w-full px-3 py-2 rounded-xl bg-surface-dim border border-border-card text-on-surface focus:outline-none focus:border-primary"
          />
        </div>
        <div>
          <label class="block font-bold uppercase text-on-surface-variant mb-1">Referral Code *</label>
          <input
            v-model="newAgent.code"
            type="text"
            required
            maxlength="24"
            placeholder="e.g. CHANDA01"
            class="w-full px-3 py-2 rounded-xl bg-surface-dim border border-border-card text-on-surface font-data-mono uppercase focus:outline-none focus:border-primary"
          />
        </div>
        <div>
          <label class="block font-bold uppercase text-on-surface-variant mb-1">WhatsApp Phone</label>
          <input
            v-model="newAgent.phone"
            type="text"
            placeholder="+260 97 123 4567"
            class="w-full px-3 py-2 rounded-xl bg-surface-dim border border-border-card text-on-surface font-data-mono focus:outline-none focus:border-primary"
          />
        </div>
        <div>
          <label class="block font-bold uppercase text-on-surface-variant mb-1">Email (Optional)</label>
          <input
            v-model="newAgent.email"
            type="email"
            placeholder="agent@example.com"
            class="w-full px-3 py-2 rounded-xl bg-surface-dim border border-border-card text-on-surface focus:outline-none focus:border-primary"
          />
        </div>
      </div>

      <div class="flex items-center justify-end gap-2 pt-2">
        <button type="button" @click="showAddAgentForm = false" class="btn-pill-outline text-xs cursor-pointer">Cancel</button>
        <button type="submit" :disabled="isSaving" class="btn-pill-primary text-xs cursor-pointer disabled:opacity-60">
          <span class="material-symbols-outlined text-[16px]">check_circle</span>
          <span>{{ isSaving ? 'Saving...' : 'Create Agent & Generate Link' }}</span>
        </button>
      </div>
    </form>

    <!-- Top 4 KPI Cards -->
    <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
      <div class="card-bento-hero p-5 flex flex-col justify-between">
        <div>
          <span class="text-xs font-bold uppercase tracking-wider text-white/70">Founder Net Retained</span>
          <p class="text-2xl font-bold font-data-mono text-white mt-2">
            ZMW {{ Number(summary.totalFounderNet || 0).toLocaleString() }}
          </p>
        </div>
        <p class="text-[11px] text-white/70 mt-3 pt-2 border-t border-white/15">
          85% in Mos 1–3 &rarr; 100% from Month 4+
        </p>
      </div>

      <div class="card-bento p-5 bg-surface flex flex-col justify-between">
        <div>
          <span class="text-xs font-bold uppercase tracking-wider text-on-surface-muted">Agent Balance Owed</span>
          <p class="text-2xl font-bold font-data-mono text-tertiary mt-2">
            ZMW {{ Number(summary.totalCommissionBalanceOwed ?? summary.totalCommissionOwed ?? 0).toLocaleString() }}
          </p>
        </div>
        <p class="text-[11px] text-on-surface-variant mt-3 pt-2 border-t border-border-card font-data-mono">
          Earned K{{ Number(summary.totalCommissionEarned ?? summary.totalCommissionOwed ?? 0).toLocaleString() }} &bull; Paid K{{ Number(summary.totalCommissionPaidOut || 0).toLocaleString() }}
        </p>
      </div>

      <div class="card-bento p-5 bg-surface flex flex-col justify-between">
        <div>
          <span class="text-xs font-bold uppercase tracking-wider text-on-surface-muted">Referred Landlords</span>
          <p class="text-2xl font-bold font-data-mono text-on-surface mt-2">
            {{ summary.totalReferredLandlords }}
          </p>
        </div>
        <p class="text-[11px] text-on-surface-variant mt-3 pt-2 border-t border-border-card">
          Attributed via <code class="font-data-mono">?ref=CODE</code> or signup
        </p>
      </div>

      <div class="card-bento p-5 bg-surface flex flex-col justify-between">
        <div>
          <span class="text-xs font-bold uppercase tracking-wider text-on-surface-muted">Active Sales Agents</span>
          <p class="text-2xl font-bold font-data-mono text-on-surface mt-2">
            {{ summary.activeAgents }}
          </p>
        </div>
        <p class="text-[11px] text-on-surface-variant mt-3 pt-2 border-t border-border-card">
          {{ summary.totalAgents }} registered rep(s) total
        </p>
      </div>
    </div>

    <!-- Sales Agents Leaderboard Table -->
    <div class="card-bento p-5 bg-surface space-y-4">
      <div class="flex items-center justify-between border-b border-border-card pb-3">
        <div>
          <h3 class="font-bold text-sm text-on-surface uppercase tracking-wide font-data-mono">Sales Agents &amp; Payout Summary</h3>
          <p class="text-xs text-on-surface-variant mt-0.5">Copy any agent's personal link to share on WhatsApp — referrals attribute automatically on signup.</p>
        </div>
        <span class="badge-pill bg-surface-dim text-on-surface-variant font-data-mono text-xs">{{ agents.length }} Agent(s)</span>
      </div>

      <div v-if="agents.length === 0" class="py-10 text-center text-xs text-on-surface-variant space-y-1.5">
        <span class="material-symbols-outlined text-[28px] text-on-surface-muted">campaign</span>
        <p class="font-semibold text-on-surface">No sales agents registered yet</p>
        <p>Click <strong>Register Sales Agent</strong> above to issue your first 15% referral link.</p>
      </div>

      <div v-else class="overflow-x-auto">
        <table class="w-full text-left text-xs font-data-mono">
          <thead>
            <tr class="border-b border-border-card text-on-surface-muted uppercase text-[10px] font-bold bg-surface-dim/50">
              <th class="py-2.5 px-3">Agent</th>
              <th class="py-2.5 px-3">Code</th>
              <th class="py-2.5 px-3 text-center">Landlords</th>
              <th class="py-2.5 px-3 text-right">15% Earned</th>
              <th class="py-2.5 px-3 text-right">Paid Out</th>
              <th class="py-2.5 px-3 text-right">Balance Owed</th>
              <th class="py-2.5 px-3 text-right">Founder Net</th>
              <th class="py-2.5 px-3">Status</th>
              <th class="py-2.5 px-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-border-card/60">
            <tr v-for="a in agents" :key="a.id" class="hover:bg-surface-dim/30">
              <td class="py-2.5 px-3 font-sans">
                <p class="font-semibold text-on-surface">{{ a.name }}</p>
                <p class="text-[11px] text-on-surface-variant">{{ a.phone || a.email || '—' }}</p>
              </td>
              <td class="py-2.5 px-3 font-bold text-primary">{{ a.code }}</td>
              <td class="py-2.5 px-3 text-center">{{ a.referred_count }} ({{ a.paying_count }} paying)</td>
              <td class="py-2.5 px-3 text-right font-bold text-primary">ZMW {{ Number(a.commission_earned || 0).toLocaleString() }}</td>
              <td class="py-2.5 px-3 text-right text-on-surface-variant">ZMW {{ Number(a.commission_paid_out || 0).toLocaleString() }}</td>
              <td class="py-2.5 px-3 text-right font-bold" :class="(a.commission_balance_owed || 0) > 0 ? 'text-tertiary' : 'text-primary'">
                ZMW {{ Number(a.commission_balance_owed || 0).toLocaleString() }}
              </td>
              <td class="py-2.5 px-3 text-right font-bold text-on-surface">ZMW {{ Number(a.founder_net).toLocaleString() }}</td>
              <td class="py-2.5 px-3">
                <span
                  class="badge-pill text-[10px] font-bold uppercase"
                  :class="a.status === 'active' ? 'bg-primary-container text-primary' : 'bg-surface-dim text-on-surface-variant'"
                >
                  {{ a.status }}
                </span>
              </td>
              <td class="py-2.5 px-3 text-right space-x-1.5 whitespace-nowrap font-sans">
                <button
                  type="button"
                  data-pay-agent="true"
                  @click="openPayoutModal(a)"
                  class="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-hero-dark text-white hover:opacity-90 text-[11px] font-bold cursor-pointer"
                  title="Record MoMo/Bank commission payout sent to this agent"
                >
                  <span class="material-symbols-outlined text-[13px]">payments</span>
                  <span>Pay Agent</span>
                </button>
                <a
                  :href="getAgentMarketingKitHref(a)"
                  target="_blank"
                  rel="noopener noreferrer"
                  class="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#16A34A] text-white hover:bg-[#15803D] text-[11px] font-bold"
                  title="Send personal referral link & WhatsApp pitch kit to agent"
                >
                  <span class="material-symbols-outlined text-[13px]">chat</span>
                  <span>Pitch Kit</span>
                </a>
                <button
                  @click="copyShareLink(a)"
                  class="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-primary-container text-primary hover:bg-primary hover:text-white transition-colors text-[11px] font-semibold cursor-pointer"
                >
                  <span class="material-symbols-outlined text-[13px]">link</span>
                  <span>Copy Link</span>
                </button>
                <button
                  v-if="a.registered"
                  @click="toggleAgentStatus(a)"
                  class="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-surface-dim text-on-surface-variant hover:text-on-surface transition-colors text-[11px] font-semibold cursor-pointer"
                >
                  {{ a.status === 'active' ? 'Pause' : 'Resume' }}
                </button>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>

    <!-- Per-Landlord Commission Progress -->
    <div v-if="referrals.length > 0" class="card-bento p-5 bg-surface space-y-4">
      <div class="border-b border-border-card pb-3">
        <h3 class="font-bold text-sm text-on-surface uppercase tracking-wide font-data-mono">Referred Landlord Commission Window</h3>
        <p class="text-xs text-on-surface-variant mt-0.5">Shows exact paid-month progress toward the 3-month commission cap per referred landlord.</p>
      </div>

      <div class="overflow-x-auto">
        <table class="w-full text-left text-xs font-data-mono">
          <thead>
            <tr class="border-b border-border-card text-on-surface-muted uppercase text-[10px] font-bold bg-surface-dim/50">
              <th class="py-2.5 px-3">Landlord</th>
              <th class="py-2.5 px-3">Agent Code</th>
              <th class="py-2.5 px-3">Plan</th>
              <th class="py-2.5 px-3 text-center">Cap Window</th>
              <th class="py-2.5 px-3 text-right">Agent Cut</th>
              <th class="py-2.5 px-3 text-right">Founder Net</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-border-card/60">
            <tr v-for="r in referrals" :key="r.landlord_id" class="hover:bg-surface-dim/30">
              <td class="py-2.5 px-3 font-sans">
                <p class="font-semibold text-on-surface">{{ r.landlord_name }}</p>
                <p class="text-[11px] text-on-surface-variant">{{ r.landlord_email }}</p>
              </td>
              <td class="py-2.5 px-3 font-bold text-primary">{{ r.agent_code }}</td>
              <td class="py-2.5 px-3">{{ formatSubscriptionPlanLabel(r.subscription_plan) }}</td>
              <td class="py-2.5 px-3 text-center">
                <span
                  class="badge-pill text-[10px] font-bold"
                  :class="r.cap_reached ? 'bg-primary-container text-primary' : 'bg-tertiary-container text-tertiary'"
                >
                  {{ r.cap_reached ? `${r.max_months}/${r.max_months} Capped (100% Yours)` : `${r.commission_months_count}/${r.max_months} Paid Mos` }}
                </span>
              </td>
              <td class="py-2.5 px-3 text-right font-bold text-primary">ZMW {{ Number(r.commission_earned).toLocaleString() }}</td>
              <td class="py-2.5 px-3 text-right font-bold text-on-surface">ZMW {{ Number(r.founder_net).toLocaleString() }}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>

    <!-- Recorded Agent Commission Payouts Ledger -->
    <div v-if="payouts.length > 0" class="card-bento p-5 bg-surface space-y-4">
      <div class="border-b border-border-card pb-3 flex items-center justify-between">
        <div>
          <h3 class="font-bold text-sm text-on-surface uppercase tracking-wide font-data-mono">Recorded Agent Payout History</h3>
          <p class="text-xs text-on-surface-variant mt-0.5">Immutable MoMo &amp; Bank commission disbursements sent to sales agents.</p>
        </div>
        <span class="badge-pill bg-primary-container text-primary text-xs font-data-mono font-bold">
          {{ payouts.length }} Payout(s)
        </span>
      </div>
      <div class="overflow-x-auto">
        <table class="w-full text-left text-xs font-data-mono">
          <thead>
            <tr class="border-b border-border-card text-on-surface-muted uppercase text-[10px] font-bold bg-surface-dim/50">
              <th class="py-2 px-3">Date</th>
              <th class="py-2 px-3">Agent</th>
              <th class="py-2 px-3">Method &amp; Reference</th>
              <th class="py-2 px-3 text-right">Amount Paid</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-border-card/60">
            <tr v-for="po in payouts" :key="po.id">
              <td class="py-2.5 px-3 text-on-surface-variant">{{ String(po.paid_at || '').slice(0, 16).replace('T', ' ') }}</td>
              <td class="py-2.5 px-3 font-sans">
                <span class="font-bold text-on-surface">{{ po.agent_name }}</span>
                <span class="text-primary font-data-mono ml-1.5 text-[11px]">({{ po.agent_code }})</span>
              </td>
              <td class="py-2.5 px-3">
                <span class="uppercase font-bold text-on-surface">{{ po.method.replace('_', ' ') }}</span>
                <span class="text-on-surface-muted ml-1.5">{{ po.reference }}</span>
              </td>
              <td class="py-2.5 px-3 text-right font-bold text-primary">ZMW {{ Number(po.amount).toLocaleString() }}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>

    <!-- Record Agent Commission Payout Modal -->
    <div
      v-if="payoutTarget"
      data-agent-payout-modal="true"
      class="fixed inset-0 z-50 flex items-center justify-center p-4 bg-hero-dark/60 backdrop-blur-xs"
      @click.self="payoutTarget = null"
    >
      <div class="w-full max-w-md bg-surface rounded-3xl border border-border-card shadow-2xl overflow-hidden">
        <div class="card-bento-hero bg-topo-dark p-5 text-white rounded-none border-0">
          <p class="text-[11px] font-bold uppercase tracking-wider text-primary-accent">Sales Rep Commission Disbursement</p>
          <h3 class="text-lg font-bold mt-0.5">Pay {{ payoutTarget.name }} ({{ payoutTarget.code }})</h3>
          <p class="text-xs text-white/75 mt-1 font-data-mono">
            Earned: K{{ Number(payoutTarget.commission_earned || 0).toLocaleString() }} &bull;
            Balance Owed: K{{ Number(payoutTarget.commission_balance_owed || 0).toLocaleString() }}
          </p>
        </div>

        <form @submit.prevent="submitAgentPayout" class="p-5 space-y-3.5 text-xs">
          <div class="grid grid-cols-2 gap-3">
            <div class="space-y-1">
              <label class="font-bold uppercase text-on-surface-variant block">Payout Amount (ZMW)</label>
              <input v-model.number="payoutForm.amount" type="number" min="1" step="0.01" required class="w-full px-3 py-2 rounded-xl bg-surface-dim border border-border-card text-sm font-data-mono" />
            </div>
            <div class="space-y-1">
              <label class="font-bold uppercase text-on-surface-variant block">Channel</label>
              <select v-model="payoutForm.method" class="w-full px-3 py-2 rounded-xl bg-surface-dim border border-border-card text-sm">
                <option value="momo_mtn">MTN MoMo</option>
                <option value="momo_airtel">Airtel Money</option>
                <option value="momo_zamtel">Zamtel Kwacha</option>
                <option value="bank_transfer">Bank Transfer</option>
                <option value="cash">Cash</option>
              </select>
            </div>
          </div>

          <div class="space-y-1">
            <label class="font-bold uppercase text-on-surface-variant block">MoMo / Bank Reference</label>
            <input v-model="payoutForm.reference" type="text" placeholder="e.g. MOMO-882910" class="w-full px-3 py-2 rounded-xl bg-surface-dim border border-border-card text-sm font-data-mono" />
          </div>

          <div class="space-y-1">
            <label class="font-bold uppercase text-on-surface-variant block">Notes (Optional)</label>
            <input v-model="payoutForm.notes" type="text" placeholder="e.g. Paid Month 2 commission for Silver house" class="w-full px-3 py-2 rounded-xl bg-surface-dim border border-border-card text-sm" />
          </div>

          <div class="flex items-center justify-end gap-2 pt-2">
            <button type="button" @click="payoutTarget = null" class="btn-pill-outline text-xs cursor-pointer">Cancel</button>
            <button type="submit" :disabled="isSavingPayout" class="btn-pill-primary text-xs cursor-pointer disabled:opacity-60">
              {{ isSavingPayout ? 'Recording...' : 'Record Payout' }}
            </button>
          </div>
        </form>
      </div>
    </div>
  </div>
</template>
