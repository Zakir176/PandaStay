<script setup>
import { ref, computed, onMounted } from 'vue'
import { adminService } from '../services/adminService'
import { BentoSkeleton } from '../components'
import {
  ADMIN_PLAN_PRESETS,
  LEGACY_PLAN_LABELS,
  formatSubscriptionPlanLabel,
  getDefaultFeeForPlan
} from '../lib/pricingPlans'

const isLoading = ref(true)
const errorMessage = ref('')
const toastMessage = ref('')
const landlords = ref([])
const searchQuery = ref('')
const statusFilter = ref('all')
const portfolioFilter = ref('all') // 'all' | 'boarding_house' | 'residential' | 'mixed'

// Hold Modal State
const holdTarget = ref(null)
const holdReason = ref('')
const holdType = ref('on_hold')
const isSavingHold = ref(false)

// Subscription & Sub-Account Modal State
const editTarget = ref(null)
const editForm = ref({
  subscription_plan: 'pilot_free',
  monthly_subscription_fee: 0,
  subscription_paid_until: '',
  lenco_subaccount_id: ''
})
const isSavingEdit = ref(false)

// Record Subscription Payment & Auto-Unlock Modal State
const payTarget = ref(null)
const payForm = ref({
  billing_month: new Date().toISOString().slice(0, 7),
  amount: 0,
  method: 'momo_mtn',
  reference: '',
  notes: '',
  auto_unlock: true
})
const isSavingPay = ref(false)

const showToast = (msg) => {
  toastMessage.value = msg
  setTimeout(() => { toastMessage.value = '' }, 4000)
}

const loadLandlords = async () => {
  isLoading.value = true
  errorMessage.value = ''
  try {
    const res = await adminService.getLandlords()
    landlords.value = res.landlords || []
  } catch (err) {
    errorMessage.value = err?.message || 'Failed to load landlords.'
  } finally {
    isLoading.value = false
  }
}

onMounted(loadLandlords)

const filteredLandlords = computed(() => {
  return landlords.value.filter(l => {
    if (statusFilter.value === 'active' && l.account_status !== 'active') return false
    if (statusFilter.value === 'on_hold' && l.account_status !== 'on_hold' && l.account_status !== 'suspended') return false
    if (statusFilter.value === 'pilot' && l.subscription_plan !== 'pilot_free') return false
    if (statusFilter.value === 'overdue' && !l.subscription_overdue) return false

    if (portfolioFilter.value !== 'all' && (l.portfolio_mode || 'none') !== portfolioFilter.value) {
      return false
    }

    if (searchQuery.value.trim()) {
      const q = searchQuery.value.toLowerCase()
      const hay = `${l.name} ${l.email} ${l.phone} ${(l.property_names || []).join(' ')}`.toLowerCase()
      if (!hay.includes(q)) return false
    }
    return true
  })
})

const openHoldModal = (landlord) => {
  holdTarget.value = landlord
  holdType.value = 'on_hold'
  holdReason.value = landlord.hold_reason || 'Monthly PandaStays subscription payment is pending.'
}

const confirmHold = async () => {
  if (!holdTarget.value) return
  isSavingHold.value = true
  try {
    await adminService.updateLandlordStatus(holdTarget.value.id, {
      account_status: holdType.value,
      hold_reason: holdReason.value
    })
    showToast(`${holdTarget.value.name}'s account has been placed ${holdType.value === 'suspended' ? 'suspended' : 'on hold'}.`)
    holdTarget.value = null
    await loadLandlords()
  } catch (err) {
    errorMessage.value = err?.message || 'Failed to update landlord account status.'
  } finally {
    isSavingHold.value = false
  }
}

const reactivateLandlord = async (landlord) => {
  try {
    await adminService.updateLandlordStatus(landlord.id, { account_status: 'active' })
    showToast(`${landlord.name}'s account is now active again.`)
    await loadLandlords()
  } catch (err) {
    errorMessage.value = err?.message || 'Could not reactivate account.'
  }
}

const openEditModal = (landlord) => {
  editTarget.value = landlord
  editForm.value = {
    subscription_plan: landlord.subscription_plan || 'pilot_free',
    monthly_subscription_fee: Number(landlord.monthly_subscription_fee || 0),
    subscription_paid_until: landlord.subscription_paid_until || '',
    lenco_subaccount_id: landlord.lenco_subaccount_id || ''
  }
}

const handlePlanPresetChange = () => {
  const mode = editTarget.value?.portfolio_mode === 'residential' ? 'residential' : 'boarding_house'
  const defaultFee = getDefaultFeeForPlan(editForm.value.subscription_plan, mode)
  if (defaultFee !== null) {
    editForm.value.monthly_subscription_fee = defaultFee
  }
}

const saveSubscriptionSettings = async () => {
  if (!editTarget.value) return
  isSavingEdit.value = true
  try {
    await adminService.updateLandlordSubscription(editTarget.value.id, {
      subscription_plan: editForm.value.subscription_plan,
      monthly_subscription_fee: Number(editForm.value.monthly_subscription_fee || 0),
      subscription_paid_until: editForm.value.subscription_paid_until || null,
      lenco_subaccount_id: editForm.value.lenco_subaccount_id || null
    })
    showToast(`Updated plan & payout config for ${editTarget.value.name}.`)
    editTarget.value = null
    await loadLandlords()
  } catch (err) {
    errorMessage.value = err?.message || 'Failed to save subscription settings.'
  } finally {
    isSavingEdit.value = false
  }
}

const openPayModal = (landlord) => {
  payTarget.value = landlord
  payForm.value = {
    billing_month: new Date().toISOString().slice(0, 7),
    amount: Number(landlord.monthly_subscription_fee || 500),
    method: 'momo_mtn',
    reference: '',
    notes: '',
    auto_unlock: true
  }
}

const submitLandlordPayment = async () => {
  if (!payTarget.value) return
  isSavingPay.value = true
  try {
    await adminService.recordSubscriptionPayment({
      landlord_id: payTarget.value.id,
      billing_month: `${payForm.value.billing_month}-01`,
      amount: Number(payForm.value.amount),
      method: payForm.value.method,
      reference: payForm.value.reference,
      notes: payForm.value.notes,
      auto_unlock: payForm.value.auto_unlock
    })
    showToast(
      `Recorded ZMW ${Number(payForm.value.amount).toLocaleString()} for ${payTarget.value.name}${payForm.value.auto_unlock ? ' & unlocked account!' : '.'}`
    )
    payTarget.value = null
    await loadLandlords()
  } catch (err) {
    errorMessage.value = err?.message || 'Failed to record landlord subscription payment.'
  } finally {
    isSavingPay.value = false
  }
}

const openWhatsAppNudge = (landlord) => {
  const url = adminService.buildLandlordWhatsAppNudgeLink(landlord)
  if (url) {
    window.open(url, '_blank', 'noopener,noreferrer')
  }
}

const presetReasons = [
  'Monthly PandaStays subscription payment is overdue.',
  'Account held pending Lenco KYC / payout verification.',
  'Temporary administrative hold — please contact PandaStays support.'
]
</script>

<template>
  <BentoSkeleton v-if="isLoading" variant="table" :rows="6" />
  <div v-else class="space-y-6">
    <!-- Toast -->
    <transition enter-active-class="transition duration-200 ease-out" enter-from-class="opacity-0 -translate-y-2" enter-to-class="opacity-100 translate-y-0" leave-active-class="transition duration-150 ease-in" leave-from-class="opacity-100 translate-y-0" leave-to-class="opacity-0 -translate-y-2">
      <div
        v-if="toastMessage"
        class="fixed top-20 right-6 z-50 flex items-center gap-2 px-4 py-3 bg-primary text-white rounded-full shadow-lg text-xs font-semibold"
      >
        <span class="material-symbols-outlined text-[18px]">check_circle</span>
        <span>{{ toastMessage }}</span>
      </div>
    </transition>

    <!-- Header -->
    <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-2">
      <div>
        <span class="text-xs font-semibold text-primary">Landlord Authority &amp; Access Control</span>
        <h1 class="text-2xl font-bold text-on-surface tracking-tight mt-0.5">Landlords Directory</h1>
        <p class="text-xs text-on-surface-variant mt-0.5">
          Approve, hold/block unpaid accounts, assign subscription plans, configure Lenco sub-accounts, and record monthly payments.
        </p>
      </div>
      <button @click="loadLandlords" class="btn-pill-outline text-xs py-2 px-3.5 cursor-pointer self-start sm:self-auto">
        <span class="material-symbols-outlined text-[16px]">refresh</span>
        <span>Refresh</span>
      </button>
    </div>

    <div v-if="errorMessage" class="p-3.5 rounded-xl bg-error-container/60 border border-error/30 text-error text-xs font-medium">
      {{ errorMessage }}
    </div>

    <!-- Search & Filter Bar -->
    <div class="card-bento p-4 bg-surface space-y-3">
      <div class="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div class="flex flex-wrap items-center gap-1.5">
          <button
            v-for="tab in [
              { id: 'all', label: 'All Landlords' },
              { id: 'active', label: 'Active' },
              { id: 'on_hold', label: 'On Hold / Blocked' },
              { id: 'overdue', label: 'Payment Due' },
              { id: 'pilot', label: 'Pilot Free' }
            ]"
            :key="tab.id"
            @click="statusFilter = tab.id"
            class="badge-pill py-1.5 px-3 text-xs cursor-pointer transition-colors"
            :class="statusFilter === tab.id ? 'bg-primary text-white font-bold' : 'bg-surface-dim text-on-surface-variant hover:bg-surface-dim/80'"
          >
            {{ tab.label }}
          </button>
        </div>

        <div class="relative w-full md:w-72">
          <span class="material-symbols-outlined absolute left-3 top-1/2 -translate-y-1/2 text-[17px] text-on-surface-muted">search</span>
          <input
            v-model="searchQuery"
            type="text"
            placeholder="Search landlord, email, property..."
            class="w-full pl-9 pr-3 py-1.5 rounded-full bg-surface-dim border border-border-card text-xs text-on-surface focus:outline-none focus:border-primary"
          />
        </div>
      </div>

      <!-- Portfolio Split Filter Pills (Boarding Houses vs Standalone Rental Units) -->
      <div class="flex flex-wrap items-center gap-1.5 pt-2.5 border-t border-border-card/60">
        <span class="text-[10px] font-bold uppercase tracking-wider text-on-surface-muted mr-1">Portfolio:</span>
        <button
          v-for="pf in [
            { id: 'all', label: 'All Segments', icon: 'apps' },
            { id: 'boarding_house', label: 'Boarding Houses', icon: 'bed' },
            { id: 'residential', label: 'Rental Houses & Flats', icon: 'home' },
            { id: 'mixed', label: 'Mixed Portfolio', icon: 'domain' }
          ]"
          :key="pf.id"
          @click="portfolioFilter = pf.id"
          class="badge-pill py-1 px-2.5 text-[11px] inline-flex items-center gap-1 cursor-pointer transition-colors"
          :class="portfolioFilter === pf.id ? 'bg-hero-dark text-white font-bold' : 'bg-surface-dim/70 text-on-surface-variant hover:bg-surface-dim'"
        >
          <span class="material-symbols-outlined text-[13px]">{{ pf.icon }}</span>
          <span>{{ pf.label }}</span>
        </button>
      </div>
    </div>

    <!-- Landlords Table -->
    <div class="card-bento p-5 bg-surface overflow-x-auto">
      <table class="w-full text-left text-xs">
        <thead>
          <tr class="border-b border-border-card text-on-surface-muted uppercase text-[10px] font-bold bg-surface-dim/50">
            <th class="py-3 px-3">Landlord &amp; Houses</th>
            <th class="py-3 px-3">Inventory</th>
            <th class="py-3 px-3">Plan &amp; Monthly Fee</th>
            <th class="py-3 px-3">Lenco Sub-Account</th>
            <th class="py-3 px-3">Access Status</th>
            <th class="py-3 px-3 text-right">Authority Actions</th>
          </tr>
        </thead>
        <tbody class="divide-y divide-border-card/60">
          <tr v-for="l in filteredLandlords" :key="l.id" class="hover:bg-surface-dim/30">
            <td class="py-3.5 px-3">
              <p class="font-bold text-sm text-on-surface">{{ l.name }}</p>
              <p class="font-data-mono text-[11px] text-on-surface-variant">{{ l.email }}</p>
              <p v-if="l.phone" class="font-data-mono text-[11px] text-on-surface-muted">{{ l.phone }}</p>
              <p v-if="l.property_names?.length" class="text-[11px] text-primary font-medium mt-0.5">
                {{ l.property_names.join(', ') }}
              </p>
            </td>

            <td class="py-3.5 px-3 font-data-mono">
              <div class="flex items-center gap-1.5 flex-wrap mb-1">
                <span
                  class="badge-pill text-[10px] font-bold uppercase"
                  :class="{
                    'bg-primary-container text-primary': l.portfolio_mode === 'boarding_house',
                    'bg-secondary-container text-secondary': l.portfolio_mode === 'residential',
                    'bg-tertiary-container text-tertiary': l.portfolio_mode === 'mixed',
                    'bg-surface-dim text-on-surface-muted': !l.portfolio_mode || l.portfolio_mode === 'none'
                  }"
                >
                  {{
                    l.portfolio_mode === 'residential'
                      ? 'Rental Units'
                      : l.portfolio_mode === 'mixed'
                        ? 'Mixed'
                        : l.portfolio_mode === 'boarding_house'
                          ? 'Boarding'
                          : 'No Property'
                  }}
                </span>
              </div>
              <p v-if="(l.boarding_properties_count || 0) > 0" class="text-[11px] text-on-surface-variant">
                {{ l.boarding_properties_count }} Boarding &bull; {{ l.boarding_beds_occupied || 0 }}/{{ l.boarding_beds_count || 0 }} beds
              </p>
              <p v-if="(l.residential_properties_count || 0) > 0" class="text-[11px] text-secondary font-semibold">
                {{ l.residential_properties_count }} Rental &bull; {{ l.residential_units_occupied || 0 }}/{{ l.residential_units_count || 0 }} units
              </p>
              <p class="text-[11px] text-on-surface-muted">{{ l.active_tenants_count }} active tenants</p>
            </td>

            <td class="py-3.5 px-3 font-data-mono">
              <span class="badge-pill bg-surface-dim text-on-surface text-[10px] font-bold">
                {{ formatSubscriptionPlanLabel(l.subscription_plan) }}
              </span>
              <p class="font-bold text-primary mt-1">
                ZMW {{ Number(l.monthly_subscription_fee || 0).toLocaleString() }}/mo
              </p>
              <p class="text-[10px] text-on-surface-variant mt-0.5">
                <template v-if="l.subscription_paid_until">Paid until {{ l.subscription_paid_until }}</template>
                <template v-else-if="l.subscription_plan === 'pilot_free'">First month free</template>
                <template v-else>Not paid yet</template>
              </p>
            </td>

            <td class="py-3.5 px-3 font-data-mono">
              <span
                v-if="l.lenco_subaccount_id"
                class="badge-pill bg-primary-container text-primary text-[10px] font-bold"
              >
                {{ l.lenco_subaccount_id }}
              </span>
              <span v-else class="text-[11px] text-on-surface-muted">Not configured</span>
            </td>

            <td class="py-3.5 px-3">
              <span
                class="badge-pill text-[10px] font-bold uppercase"
                :class="{
                  'bg-primary-container text-primary': l.account_status === 'active' && !l.subscription_overdue,
                  'bg-tertiary-container text-tertiary': l.account_status === 'active' && l.subscription_overdue,
                  'bg-error-container text-error': l.account_status === 'on_hold' || l.account_status === 'suspended',
                  'bg-surface-dim text-on-surface-variant': l.account_status === 'pending_approval'
                }"
              >
                {{
                  l.account_status === 'active' && l.subscription_overdue
                    ? 'Active • Due'
                    : l.account_status.replace('_', ' ')
                }}
              </span>
              <p v-if="l.hold_reason" class="text-[10px] text-error mt-1 max-w-[180px] leading-snug">
                {{ l.hold_reason }}
              </p>
            </td>

            <td class="py-3.5 px-3 text-right">
              <div class="inline-flex flex-wrap items-center justify-end gap-1.5">
                <button
                  @click="openPayModal(l)"
                  class="px-2.5 py-1.5 rounded-full bg-primary-container text-primary hover:bg-primary hover:text-white transition-colors font-semibold text-[11px] cursor-pointer"
                  title="Record monthly subscription payment & auto-unlock"
                >
                  Record Paid
                </button>

                <button
                  @click="openEditModal(l)"
                  class="px-2.5 py-1.5 rounded-full border border-border-card bg-surface hover:bg-surface-dim text-on-surface font-semibold text-[11px] cursor-pointer"
                  title="Edit plan, monthly fee, or Lenco sub-account"
                >
                  Plan / Sub-Acct
                </button>

                <button
                  v-if="l.phone"
                  @click="openWhatsAppNudge(l)"
                  class="p-1.5 rounded-full border border-border-card bg-surface hover:bg-primary-container hover:text-primary text-on-surface-variant transition-colors cursor-pointer"
                  title="Send WhatsApp billing nudge"
                >
                  <span class="material-symbols-outlined text-[15px]">chat</span>
                </button>

                <button
                  v-if="l.account_status === 'active'"
                  @click="openHoldModal(l)"
                  class="px-2.5 py-1.5 rounded-full bg-error-container/70 text-error hover:bg-error hover:text-white transition-colors font-semibold text-[11px] cursor-pointer"
                  title="Put landlord account on hold until paid"
                >
                  Hold
                </button>
                <button
                  v-else
                  @click="reactivateLandlord(l)"
                  class="px-2.5 py-1.5 rounded-full bg-primary text-white hover:bg-primary-hover transition-colors font-semibold text-[11px] cursor-pointer"
                  title="Reactivate landlord account"
                >
                  Unlock
                </button>
              </div>
            </td>
          </tr>

          <tr v-if="filteredLandlords.length === 0">
            <td colspan="6" class="py-10 text-center text-on-surface-variant">
              No landlords match the current filter.
            </td>
          </tr>
        </tbody>
      </table>
    </div>

    <!-- MODAL 1: HOLD / BLOCK LANDLORD ACCOUNT -->
    <div
      v-if="holdTarget"
      class="fixed inset-0 z-50 flex items-center justify-center p-4 bg-hero-dark/60 backdrop-blur-xs"
      @click.self="holdTarget = null"
    >
      <div class="w-full max-w-md bg-surface rounded-3xl border border-border-card shadow-2xl overflow-hidden">
        <div class="p-5 bg-error text-white">
          <p class="text-[11px] font-bold uppercase tracking-wider text-white/80">Account Authority</p>
          <h3 class="text-lg font-bold mt-0.5">Place {{ holdTarget.name }} On Hold</h3>
          <p class="text-xs text-white/85 mt-1">
            Immediately blocks their /app portal &amp; API writes until you unlock them. Student receipts stay safely verifiable.
          </p>
        </div>

        <form @submit.prevent="confirmHold" class="p-5 space-y-4 text-xs">
          <div class="space-y-1.5">
            <label class="font-bold uppercase tracking-wider text-on-surface-variant block">Restriction Level</label>
            <div class="grid grid-cols-2 gap-2">
              <button
                type="button"
                @click="holdType = 'on_hold'"
                class="p-2.5 rounded-xl border font-semibold cursor-pointer"
                :class="holdType === 'on_hold' ? 'border-error bg-error-container/50 text-error' : 'border-border-card bg-surface-dim text-on-surface-variant'"
              >
                On Hold (Unpaid)
              </button>
              <button
                type="button"
                @click="holdType = 'suspended'"
                class="p-2.5 rounded-xl border font-semibold cursor-pointer"
                :class="holdType === 'suspended' ? 'border-error bg-error-container/50 text-error' : 'border-border-card bg-surface-dim text-on-surface-variant'"
              >
                Suspended
              </button>
            </div>
          </div>

          <div class="space-y-1.5">
            <label class="font-bold uppercase tracking-wider text-on-surface-variant block">Reason Shown to Landlord</label>
            <div class="flex flex-wrap gap-1.5 mb-1.5">
              <button
                v-for="r in presetReasons"
                :key="r"
                type="button"
                @click="holdReason = r"
                class="px-2 py-1 rounded-lg bg-surface-dim hover:bg-primary-container text-[10px] text-on-surface-variant cursor-pointer"
              >
                {{ r.slice(0, 34) }}...
              </button>
            </div>
            <textarea
              v-model="holdReason"
              rows="3"
              required
              class="w-full p-3 rounded-xl bg-surface-dim border border-border-card text-sm text-on-surface focus:outline-none focus:border-error"
            ></textarea>
          </div>

          <div class="flex items-center justify-end gap-2 pt-2">
            <button type="button" @click="holdTarget = null" class="btn-pill-outline text-xs cursor-pointer">Cancel</button>
            <button
              type="submit"
              :disabled="isSavingHold"
              class="px-4 py-2 rounded-full bg-error text-white font-semibold text-xs hover:opacity-90 cursor-pointer disabled:opacity-60"
            >
              {{ isSavingHold ? 'Applying Hold...' : 'Confirm Hold' }}
            </button>
          </div>
        </form>
      </div>
    </div>

    <!-- MODAL 2: RECORD SUBSCRIPTION PAYMENT & AUTO-UNLOCK -->
    <div
      v-if="payTarget"
      class="fixed inset-0 z-50 flex items-center justify-center p-4 bg-hero-dark/60 backdrop-blur-xs"
      @click.self="payTarget = null"
    >
      <div class="w-full max-w-md bg-surface rounded-3xl border border-border-card shadow-2xl overflow-hidden">
        <div class="card-bento-hero bg-topo-dark p-5 text-white rounded-none border-0">
          <p class="text-[11px] font-bold uppercase tracking-wider text-primary-accent">Founder Income</p>
          <h3 class="text-lg font-bold mt-0.5">Record Subscription Payment</h3>
          <p class="text-xs text-white/75 mt-1">{{ payTarget.name }} ({{ payTarget.email }})</p>
        </div>

        <form @submit.prevent="submitLandlordPayment" class="p-5 space-y-3.5 text-xs">
          <div class="grid grid-cols-2 gap-3">
            <div class="space-y-1">
              <label class="font-bold uppercase text-on-surface-variant block">Billing Month</label>
              <input v-model="payForm.billing_month" type="month" required class="w-full px-3 py-2 rounded-xl bg-surface-dim border border-border-card text-sm font-data-mono" />
            </div>
            <div class="space-y-1">
              <label class="font-bold uppercase text-on-surface-variant block">Amount (ZMW)</label>
              <input v-model.number="payForm.amount" type="number" min="1" step="0.01" required class="w-full px-3 py-2 rounded-xl bg-surface-dim border border-border-card text-sm font-data-mono" />
            </div>
          </div>

          <div class="grid grid-cols-2 gap-3">
            <div class="space-y-1">
              <label class="font-bold uppercase text-on-surface-variant block">Method</label>
              <select v-model="payForm.method" class="w-full px-3 py-2 rounded-xl bg-surface-dim border border-border-card text-sm">
                <option value="momo_mtn">MTN MoMo</option>
                <option value="momo_airtel">Airtel Money</option>
                <option value="momo_zamtel">Zamtel Kwacha</option>
                <option value="bank_transfer">Bank Transfer</option>
                <option value="cash">Cash</option>
              </select>
            </div>
            <div class="space-y-1">
              <label class="font-bold uppercase text-on-surface-variant block">Reference (Optional)</label>
              <input v-model="payForm.reference" type="text" placeholder="e.g. TXN-98123" class="w-full px-3 py-2 rounded-xl bg-surface-dim border border-border-card text-sm font-data-mono" />
            </div>
          </div>

          <div class="space-y-1">
            <label class="font-bold uppercase text-on-surface-variant block">Notes</label>
            <input v-model="payForm.notes" type="text" placeholder="Optional note" class="w-full px-3 py-2 rounded-xl bg-surface-dim border border-border-card text-sm" />
          </div>

          <label class="flex items-center gap-2.5 p-3 rounded-xl bg-primary-container/40 border border-primary/15 cursor-pointer">
            <input v-model="payForm.auto_unlock" type="checkbox" class="accent-primary w-4 h-4" />
            <span class="text-xs font-semibold text-on-surface">
              Auto-unlock landlord account &amp; extend paid-until through end of month
            </span>
          </label>

          <div class="flex items-center justify-end gap-2 pt-2">
            <button type="button" @click="payTarget = null" class="btn-pill-outline text-xs cursor-pointer">Cancel</button>
            <button type="submit" :disabled="isSavingPay" class="btn-pill-primary text-xs cursor-pointer disabled:opacity-60">
              {{ isSavingPay ? 'Saving...' : 'Save Payment & Unlock' }}
            </button>
          </div>
        </form>
      </div>
    </div>

    <!-- MODAL 3: EDIT PLAN, FEE & LENCO SUB-ACCOUNT -->
    <div
      v-if="editTarget"
      class="fixed inset-0 z-50 flex items-center justify-center p-4 bg-hero-dark/60 backdrop-blur-xs"
      @click.self="editTarget = null"
    >
      <div class="w-full max-w-md bg-surface rounded-3xl border border-border-card shadow-2xl overflow-hidden">
        <div class="p-5 border-b border-border-card bg-surface-dim/50">
          <p class="text-[11px] font-bold uppercase tracking-wider text-primary">Plan &amp; Payout Configurator</p>
          <h3 class="text-lg font-bold text-on-surface mt-0.5">{{ editTarget.name }}</h3>
        </div>

        <form @submit.prevent="saveSubscriptionSettings" class="p-5 space-y-3.5 text-xs">
          <div class="grid grid-cols-2 gap-3">
            <div class="space-y-1">
              <label class="font-bold uppercase text-on-surface-variant block">Subscription Plan</label>
              <select
                v-model="editForm.subscription_plan"
                @change="handlePlanPresetChange"
                class="w-full px-3 py-2 rounded-xl bg-surface-dim border border-border-card text-sm"
              >
                <option v-for="preset in ADMIN_PLAN_PRESETS" :key="preset.id" :value="preset.id">
                  {{ preset.label }}
                </option>
                <option
                  v-if="LEGACY_PLAN_LABELS[editForm.subscription_plan]"
                  :value="editForm.subscription_plan"
                >
                  {{ LEGACY_PLAN_LABELS[editForm.subscription_plan] }}
                </option>
              </select>
            </div>
            <div class="space-y-1">
              <label class="font-bold uppercase text-on-surface-variant block">Monthly Fee (ZMW)</label>
              <input v-model.number="editForm.monthly_subscription_fee" type="number" min="0" step="1" class="w-full px-3 py-2 rounded-xl bg-surface-dim border border-border-card text-sm font-data-mono" />
            </div>
          </div>

          <div class="space-y-1">
            <label class="font-bold uppercase text-on-surface-variant block">Paid Until Date</label>
            <input v-model="editForm.subscription_paid_until" type="date" class="w-full px-3 py-2 rounded-xl bg-surface-dim border border-border-card text-sm font-data-mono" />
          </div>

          <div class="space-y-1">
            <label class="font-bold uppercase text-on-surface-variant block">Lenco Sub-Account ID (Verified)</label>
            <input
              v-model="editForm.lenco_subaccount_id"
              type="text"
              placeholder="e.g. sub_lnc_..."
              class="w-full px-3 py-2 rounded-xl bg-surface-dim border border-border-card text-sm font-data-mono"
            />
            <p class="text-[10px] text-on-surface-muted">
              Only Superadmin can assign verified Lenco settlement sub-accounts.
            </p>
          </div>

          <div class="flex items-center justify-end gap-2 pt-2">
            <button type="button" @click="editTarget = null" class="btn-pill-outline text-xs cursor-pointer">Cancel</button>
            <button type="submit" :disabled="isSavingEdit" class="btn-pill-primary text-xs cursor-pointer disabled:opacity-60">
              {{ isSavingEdit ? 'Saving...' : 'Save Changes' }}
            </button>
          </div>
        </form>
      </div>
    </div>
  </div>
</template>
