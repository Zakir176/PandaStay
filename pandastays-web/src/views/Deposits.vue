<script setup>
import { ref, computed } from 'vue'
import { useStore } from '../lib/store'
import { computeDepositSummary, formatLeaseDate } from '../lib/leaseDepositEngine.js'
import BentoSkeleton from '../components/BentoSkeleton.vue'

const { state, recordTenancyDeposit, refundTenancyDeposit } = useStore()

const statusFilter = ref('all') // 'all' | 'held' | 'refunded' | 'none'
const toastMessage = ref('')
const errorMessage = ref('')
const isSaving = ref(false)

// Record Deposit Modal State
const recordTarget = ref(null)
const recordAmount = ref('')

// Process Refund & Deduction Modal State
const refundTarget = ref(null)
const refundForm = ref({
  deductionAmount: '0',
  deductionNotes: '',
  refundMethod: 'momo_mtn',
  refundReference: ''
})

const summary = computed(() => computeDepositSummary(state.tenancies))

const filteredTenancies = computed(() => {
  if (statusFilter.value === 'all') return state.tenancies
  if (statusFilter.value === 'held') {
    return state.tenancies.filter(t => t.deposit_status === 'held' && Number(t.deposit_amount) > 0)
  }
  if (statusFilter.value === 'refunded') {
    return state.tenancies.filter(t => t.deposit_status === 'refunded' || t.deposit_status === 'partially_refunded')
  }
  return state.tenancies.filter(t => t.deposit_status === 'none' || Number(t.deposit_amount) === 0)
})

const previewNetRefund = computed(() => {
  if (!refundTarget.value) return 0
  const held = Number(refundTarget.value.deposit_amount || 0)
  const ded = Math.max(0, Number(refundForm.value.deductionAmount || 0))
  return Math.max(0, Number((held - ded).toFixed(2)))
})

const showToast = (msg) => {
  toastMessage.value = msg
  setTimeout(() => {
    toastMessage.value = ''
  }, 4000)
}

const openRecordModal = (tenancy) => {
  errorMessage.value = ''
  recordTarget.value = tenancy
  const existing = Number(tenancy.deposit_amount || 0)
  const suggestedHalf = Math.round(Number(tenancy.rent_amount || 0) * 0.5)
  recordAmount.value = existing > 0 ? String(existing) : (suggestedHalf > 0 ? String(suggestedHalf) : '')
}

const confirmRecordDeposit = async () => {
  if (!recordTarget.value) return
  isSaving.value = true
  errorMessage.value = ''
  try {
    const target = recordTarget.value
    const amt = Number(recordAmount.value)
    await recordTenancyDeposit(target.id, { depositAmount: amt })
    recordTarget.value = null
    showToast(`Security deposit of ZMW ${amt.toLocaleString()} recorded in escrow for ${target.tenant_name}.`)
  } catch (err) {
    errorMessage.value = err?.message || 'Could not save deposit to Supabase.'
  } finally {
    isSaving.value = false
  }
}

const openRefundModal = (tenancy) => {
  errorMessage.value = ''
  refundTarget.value = tenancy
  refundForm.value = {
    deductionAmount: '0',
    deductionNotes: '',
    refundMethod: 'momo_mtn',
    refundReference: ''
  }
}

const confirmRefundDeposit = async () => {
  if (!refundTarget.value) return
  isSaving.value = true
  errorMessage.value = ''
  try {
    const target = refundTarget.value
    const result = await refundTenancyDeposit(target.id, {
      depositAmount: target.deposit_amount,
      deductionAmount: Number(refundForm.value.deductionAmount || 0),
      deductionNotes: refundForm.value.deductionNotes,
      refundMethod: refundForm.value.refundMethod,
      refundReference: refundForm.value.refundReference
    })
    refundTarget.value = null
    showToast(
      result.deductionAmount > 0
        ? `Refund of ZMW ${result.netRefund.toLocaleString()} logged for ${target.tenant_name} (after ZMW ${result.deductionAmount.toLocaleString()} deduction).`
        : `Full deposit refund of ZMW ${result.netRefund.toLocaleString()} logged for ${target.tenant_name}.`
    )
  } catch (err) {
    errorMessage.value = err?.message || 'Could not process deposit refund in Supabase.'
  } finally {
    isSaving.value = false
  }
}

const statusBadgeLabel = (status) => {
  if (status === 'held') return 'Held in Escrow'
  if (status === 'partially_refunded') return 'Partially Refunded'
  if (status === 'refunded') return 'Refunded'
  return 'Not Recorded'
}

const statusBadgeClass = (status) => {
  if (status === 'held') return 'bg-primary-container text-primary font-semibold'
  if (status === 'partially_refunded') return 'bg-tertiary-container text-tertiary font-semibold'
  if (status === 'refunded') return 'bg-surface-container text-on-surface-variant'
  return 'bg-surface-container-low text-on-surface-muted border border-border-card'
}
</script>

<template>
  <BentoSkeleton v-if="state.isLoading" variant="table" :rows="5" />
  <div v-else class="space-y-6">
    <!-- Live Toast -->
    <transition enter-active-class="transition duration-200 ease-out" enter-from-class="opacity-0 -translate-y-2" enter-to-class="opacity-100 translate-y-0" leave-active-class="transition duration-150 ease-in" leave-from-class="opacity-100 translate-y-0" leave-to-class="opacity-0 -translate-y-2">
      <div
        v-if="toastMessage"
        class="fixed top-20 right-6 z-50 flex items-center gap-3 px-4 py-3 bg-primary text-on-primary rounded-full shadow-lg text-xs font-semibold"
      >
        <span class="material-symbols-outlined text-[18px]">verified</span>
        <span>{{ toastMessage }}</span>
      </div>
    </transition>

    <!-- Header -->
    <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-outline-variant pb-4">
      <div>
        <div class="flex items-center gap-2 text-xs text-on-surface-variant mb-1 font-medium">
          <span>{{ state.currentProperty?.name || 'Your Property' }}</span>
          <span>&bull;</span>
          <span class="text-primary font-semibold">Security Escrow</span>
        </div>
        <h2 class="text-2xl font-bold text-on-surface tracking-tight">Security Deposit Escrow</h2>
        <p class="text-xs text-on-surface-variant mt-0.5">
          Track actual tenant security deposits held in escrow, log move-out damage deductions, and record refunds in Supabase.
        </p>
      </div>

      <div class="flex items-center gap-3">
        <span class="badge-pill bg-primary-container text-primary text-xs font-data-mono font-semibold">
          {{ summary.heldCount }} Held &bull; {{ summary.refundedCount }} Settled
        </span>
      </div>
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

    <!-- Summary Metrics (Real Escrow Totals) -->
    <div class="grid grid-cols-1 sm:grid-cols-3 gap-4">
      <div class="card-bento-hero p-5 flex flex-col justify-between group animate-bento-in animate-delay-1">
        <div>
          <div class="flex items-center justify-between text-white/80">
            <span class="text-xs font-bold uppercase tracking-wider text-white/75">Total Escrow Held</span>
            <span class="badge-pill bg-white/10 text-white border border-white/15 text-xs font-semibold">
              {{ summary.heldCount }} Active
            </span>
          </div>
          <p class="text-2xl font-bold font-data-mono text-white mt-2 tracking-tight">
            ZMW {{ summary.totalHeld.toLocaleString() }}
          </p>
        </div>
        <p class="text-[11px] text-white/70 mt-3 pt-2 border-t border-white/15">
          {{ summary.unrecordedCount }} {{ summary.unrecordedCount === 1 ? 'tenancy has' : 'tenancies have' }} no deposit recorded yet
        </p>
      </div>

      <div class="card-bento p-5 bg-surface flex flex-col justify-between border-t-3 border-t-primary animate-bento-in animate-delay-2">
        <div>
          <div class="flex items-center justify-between text-on-surface-variant">
            <span class="text-xs font-bold uppercase tracking-wider text-on-surface-muted">Refunded on Move-Out</span>
            <span class="badge-pill bg-primary-container text-primary text-xs font-semibold">
              {{ summary.refundedCount }} Cleared
            </span>
          </div>
          <p class="text-2xl font-bold font-data-mono text-primary mt-2">
            ZMW {{ summary.totalRefunded.toLocaleString() }}
          </p>
        </div>
        <p class="text-[11px] text-on-surface-variant mt-3 pt-2 border-t border-border-card">
          Net funds returned to students after inspection
        </p>
      </div>

      <div class="card-bento p-5 bg-surface flex flex-col justify-between border-t-3 border-t-tertiary animate-bento-in animate-delay-3">
        <div>
          <div class="flex items-center justify-between text-on-surface-variant">
            <span class="text-xs font-bold uppercase tracking-wider text-on-surface-muted">Inspection Deductions</span>
            <span class="badge-pill bg-tertiary-container text-tertiary text-xs font-semibold">
              {{ summary.withDeductionsCount }} Logged
            </span>
          </div>
          <p class="text-2xl font-bold font-data-mono text-on-surface mt-2">
            ZMW {{ summary.totalDeductions.toLocaleString() }}
          </p>
        </div>
        <p class="text-[11px] text-on-surface-variant mt-3 pt-2 border-t border-border-card">
          {{ summary.withDeductionsCount > 0 ? 'Retained against documented damages / key fees' : 'No damage deductions recorded' }}
        </p>
      </div>
    </div>

    <!-- Escrow Ledger Table -->
    <div class="card-bento p-5.5 bg-surface space-y-4">
      <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-outline-variant pb-3">
        <div>
          <h3 class="font-bold text-sm text-on-surface font-data-mono uppercase">
            {{ state.currentProperty?.name || 'Property' }} &mdash; Security Deposit Escrow Register
          </h3>
          <p class="text-xs text-on-surface-variant">
            Log deposits received on move-in and settle refunds or damage deductions on move-out.
          </p>
        </div>

        <div class="flex items-center gap-1.5 bg-surface-container-low p-1 rounded-full border border-border-card self-start sm:self-auto flex-wrap">
          <button
            v-for="tab in [
              { id: 'all', label: `All (${state.tenancies.length})` },
              { id: 'held', label: `Held (${summary.heldCount})` },
              { id: 'refunded', label: `Refunded (${summary.refundedCount})` },
              { id: 'none', label: `Unrecorded (${summary.unrecordedCount})` }
            ]"
            :key="tab.id"
            @click="statusFilter = tab.id"
            class="px-3 py-1 rounded-full text-xs font-semibold transition-colors cursor-pointer"
            :class="statusFilter === tab.id ? 'bg-primary text-white shadow-2xs' : 'text-on-surface-variant hover:text-on-surface'"
          >
            {{ tab.label }}
          </button>
        </div>
      </div>

      <!-- Empty State -->
      <div v-if="filteredTenancies.length === 0" class="py-10 text-center bg-hatch-diagonal rounded-2xl border border-border-card/60 space-y-2">
        <div class="w-11 h-11 rounded-2xl bg-primary-container text-primary flex items-center justify-center mx-auto">
          <span class="material-symbols-outlined text-[22px]">account_balance_wallet</span>
        </div>
        <p class="text-sm font-bold text-on-surface">No deposit records in this filter</p>
        <p class="text-xs text-on-surface-variant">
          Onboard a tenant or click "Record Deposit" on an existing tenancy to track escrow funds.
        </p>
      </div>

      <!-- Desktop Table -->
      <div v-else class="hidden md:block overflow-x-auto">
        <table class="w-full text-left text-xs font-data-mono">
          <thead>
            <tr class="border-b border-outline text-on-surface-variant uppercase text-[10px] font-bold bg-surface-container-low/70">
              <th class="py-2.5 px-3">Tenant Name</th>
              <th class="py-2.5 px-3">Bed Allocation</th>
              <th class="py-2.5 px-3">NRC ID</th>
              <th class="py-2.5 px-3 text-right">Deposit</th>
              <th class="py-2.5 px-3 text-right">Deduction</th>
              <th class="py-2.5 px-3">Escrow Status</th>
              <th class="py-2.5 px-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-outline-variant/60">
            <tr
              v-for="t in filteredTenancies"
              :key="t.id"
              class="hover:bg-surface-container-low/40 transition-colors"
            >
              <td class="py-3 px-3 font-sans">
                <p class="font-semibold text-on-surface">{{ t.tenant_name }}</p>
                <p v-if="t.deposit_deduction_notes" class="text-[11px] text-tertiary mt-0.5">
                  Note: {{ t.deposit_deduction_notes }}
                </p>
              </td>
              <td class="py-3 px-3 text-on-surface-variant font-sans">
                {{ t.bed_label }}<template v-if="t.room_number"> (Room {{ t.room_number }})</template>
              </td>
              <td class="py-3 px-3 text-on-surface-variant">
                {{ t.id_number || '—' }}
              </td>
              <td class="py-3 px-3 font-bold text-right text-on-surface">
                {{ Number(t.deposit_amount) > 0 ? `ZMW ${Number(t.deposit_amount).toLocaleString()}` : '—' }}
              </td>
              <td class="py-3 px-3 text-right" :class="Number(t.deposit_deduction) > 0 ? 'text-error font-semibold' : 'text-on-surface-muted'">
                {{ Number(t.deposit_deduction) > 0 ? `-ZMW ${Number(t.deposit_deduction).toLocaleString()}` : '—' }}
              </td>
              <td class="py-3 px-3 font-sans">
                <span class="badge-pill text-[10px]" :class="statusBadgeClass(t.deposit_status)">
                  <span>{{ statusBadgeLabel(t.deposit_status) }}</span>
                </span>
                <p v-if="t.deposit_refunded_at" class="text-[10px] text-on-surface-muted mt-0.5 font-data-mono">
                  {{ formatLeaseDate(t.deposit_refunded_at) }}
                </p>
              </td>
              <td class="py-3 px-3 text-right font-sans whitespace-nowrap space-x-1.5">
                <button
                  v-if="t.deposit_status === 'none' || Number(t.deposit_amount) === 0"
                  @click="openRecordModal(t)"
                  class="px-2.5 py-1 text-xs text-primary bg-primary-container hover:bg-primary hover:text-on-primary rounded-sm transition-colors font-medium cursor-pointer"
                >
                  Record Deposit
                </button>
                <template v-else-if="t.deposit_status === 'held'">
                  <button
                    @click="openRecordModal(t)"
                    class="px-2.5 py-1 text-xs text-on-surface bg-surface-container hover:bg-surface-container-high border border-border-card rounded-sm transition-colors font-medium cursor-pointer"
                  >
                    Edit
                  </button>
                  <button
                    @click="openRefundModal(t)"
                    class="px-2.5 py-1 text-xs text-primary bg-primary-container hover:bg-primary hover:text-on-primary rounded-sm transition-colors font-medium cursor-pointer"
                  >
                    Process Refund
                  </button>
                </template>
                <span v-else class="text-on-surface-variant text-[11px] italic">
                  Net ZMW {{ Number(t.net_refundable || 0).toLocaleString() }} returned
                </span>
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      <!-- Mobile Cards View (< 768px) -->
      <div v-if="filteredTenancies.length > 0" class="block md:hidden space-y-3">
        <div
          v-for="t in filteredTenancies"
          :key="t.id"
          class="p-4 rounded-xl bg-surface-container-low border border-border-card space-y-3 shadow-2xs"
        >
          <div class="flex items-center justify-between gap-2">
            <span class="font-bold text-xs text-on-surface">{{ t.tenant_name }}</span>
            <span class="badge-pill text-[10px]" :class="statusBadgeClass(t.deposit_status)">
              {{ statusBadgeLabel(t.deposit_status) }}
            </span>
          </div>

          <div class="grid grid-cols-2 gap-2 text-xs">
            <div>
              <span class="text-[9px] uppercase font-bold text-on-surface-muted block">Allocation</span>
              <span class="font-medium text-on-surface">{{ t.bed_label }}</span>
            </div>
            <div class="text-right">
              <span class="text-[9px] uppercase font-bold text-on-surface-muted block">Deposit</span>
              <span class="font-data-mono font-bold text-on-surface">
                {{ Number(t.deposit_amount) > 0 ? `ZMW ${Number(t.deposit_amount).toLocaleString()}` : 'Not recorded' }}
              </span>
            </div>
            <div v-if="t.deposit_deduction_notes" class="col-span-2 text-[11px] text-tertiary">
              Deduction (ZMW {{ Number(t.deposit_deduction).toLocaleString() }}): {{ t.deposit_deduction_notes }}
            </div>
          </div>

          <div class="pt-2 border-t border-border-card/60 flex items-center gap-2">
            <button
              v-if="t.deposit_status === 'none' || Number(t.deposit_amount) === 0"
              @click="openRecordModal(t)"
              class="w-full py-1.5 px-3 text-xs text-primary bg-primary-container hover:bg-primary hover:text-on-primary rounded-full font-semibold cursor-pointer"
            >
              Record Deposit
            </button>
            <template v-else-if="t.deposit_status === 'held'">
              <button
                @click="openRecordModal(t)"
                class="py-1.5 px-3 text-xs text-on-surface bg-surface border border-border-card rounded-full font-medium cursor-pointer"
              >
                Edit
              </button>
              <button
                @click="openRefundModal(t)"
                class="flex-1 py-1.5 px-3 text-xs text-primary bg-primary-container hover:bg-primary hover:text-on-primary rounded-full font-semibold cursor-pointer"
              >
                Process Refund
              </button>
            </template>
            <span v-else class="text-xs text-on-surface-variant italic">
              Net ZMW {{ Number(t.net_refundable || 0).toLocaleString() }} returned
            </span>
          </div>
        </div>
      </div>
    </div>

    <!-- Record / Edit Deposit Modal -->
    <div v-if="recordTarget" class="fixed inset-0 z-50 flex items-center justify-center p-4 bg-hero-dark/55 backdrop-blur-xs">
      <div class="card-bento bg-surface w-full max-w-md p-6 space-y-4 shadow-2xl border border-outline">
        <div class="flex items-center justify-between border-b border-border-card pb-3">
          <div>
            <h3 class="text-base font-bold text-on-surface">Record Security Deposit</h3>
            <p class="text-xs text-on-surface-variant">{{ recordTarget.tenant_name }} &bull; {{ recordTarget.bed_label }}</p>
          </div>
          <button @click="recordTarget = null" class="text-on-surface-variant hover:text-on-surface cursor-pointer">
            <span class="material-symbols-outlined text-[20px]">close</span>
          </button>
        </div>

        <div class="space-y-3 text-xs">
          <div>
            <label class="block text-[11px] font-bold uppercase text-on-surface-muted mb-1">Deposit Amount Held (ZMW)</label>
            <input
              v-model="recordAmount"
              type="number"
              min="1"
              step="50"
              placeholder="e.g. 1250"
              class="w-full px-3 py-2 rounded-lg border border-outline bg-surface-container-low text-on-surface font-data-mono text-xs focus:outline-none focus:border-primary"
            />
          </div>
          <div v-if="Number(recordTarget.rent_amount) > 0" class="flex items-center gap-2">
            <button
              type="button"
              @click="recordAmount = String(Math.round(Number(recordTarget.rent_amount) * 0.5))"
              class="px-2.5 py-1 rounded-full bg-surface-container hover:bg-primary-container hover:text-primary text-[11px] font-semibold border border-border-card cursor-pointer"
            >
              50% Rent (ZMW {{ Math.round(Number(recordTarget.rent_amount) * 0.5).toLocaleString() }})
            </button>
            <button
              type="button"
              @click="recordAmount = String(Number(recordTarget.rent_amount))"
              class="px-2.5 py-1 rounded-full bg-surface-container hover:bg-primary-container hover:text-primary text-[11px] font-semibold border border-border-card cursor-pointer"
            >
              100% Rent (ZMW {{ Number(recordTarget.rent_amount).toLocaleString() }})
            </button>
          </div>
        </div>

        <div class="flex items-center justify-end gap-2 pt-2 border-t border-border-card">
          <button @click="recordTarget = null" :disabled="isSaving" class="btn-pill-outline text-xs py-2 px-4 cursor-pointer">
            Cancel
          </button>
          <button
            @click="confirmRecordDeposit"
            :disabled="isSaving || !(Number(recordAmount) > 0)"
            class="btn-pill-primary text-xs py-2 px-5 cursor-pointer disabled:opacity-60"
          >
            {{ isSaving ? 'Saving...' : 'Save to Escrow' }}
          </button>
        </div>
      </div>
    </div>

    <!-- Process Refund & Move-Out Deduction Modal -->
    <div v-if="refundTarget" class="fixed inset-0 z-50 flex items-center justify-center p-4 bg-hero-dark/55 backdrop-blur-xs">
      <div class="card-bento bg-surface w-full max-w-md p-6 space-y-4 shadow-2xl border border-outline">
        <div class="flex items-center justify-between border-b border-border-card pb-3">
          <div>
            <h3 class="text-base font-bold text-on-surface">Process Escrow Refund</h3>
            <p class="text-xs text-on-surface-variant">{{ refundTarget.tenant_name }} &bull; {{ refundTarget.bed_label }}</p>
          </div>
          <button @click="refundTarget = null" class="text-on-surface-variant hover:text-on-surface cursor-pointer">
            <span class="material-symbols-outlined text-[20px]">close</span>
          </button>
        </div>

        <div class="p-3.5 rounded-xl bg-surface-container-low border border-border-card font-data-mono text-xs space-y-1.5">
          <div class="flex justify-between">
            <span class="text-on-surface-variant">Deposit Held:</span>
            <span class="font-bold text-on-surface">ZMW {{ Number(refundTarget.deposit_amount).toLocaleString() }}</span>
          </div>
          <div class="flex justify-between">
            <span class="text-on-surface-variant">Inspection Deduction:</span>
            <span class="text-error font-semibold">-ZMW {{ Math.max(0, Number(refundForm.deductionAmount || 0)).toLocaleString() }}</span>
          </div>
          <div class="flex justify-between pt-1.5 border-t border-border-card text-sm font-bold text-primary">
            <span>Net Refundable:</span>
            <span>ZMW {{ previewNetRefund.toLocaleString() }}</span>
          </div>
        </div>

        <div class="space-y-3 text-xs">
          <div>
            <label class="block text-[11px] font-bold uppercase text-on-surface-muted mb-1">Damage / Key Deduction (ZMW)</label>
            <input
              v-model="refundForm.deductionAmount"
              type="number"
              min="0"
              :max="refundTarget.deposit_amount"
              step="10"
              class="w-full px-3 py-2 rounded-lg border border-outline bg-surface-container-low text-on-surface font-data-mono text-xs focus:outline-none focus:border-primary"
            />
          </div>

          <div v-if="Number(refundForm.deductionAmount) > 0">
            <label class="block text-[11px] font-bold uppercase text-on-surface-muted mb-1">Inspection Deduction Reason *</label>
            <textarea
              v-model="refundForm.deductionNotes"
              rows="2"
              placeholder="e.g., Replacement room key & broken desk lamp"
              class="w-full px-3 py-2 rounded-lg border border-outline bg-surface-container-low text-on-surface text-xs focus:outline-none focus:border-primary"
            ></textarea>
          </div>

          <div class="grid grid-cols-2 gap-2.5">
            <div>
              <label class="block text-[11px] font-bold uppercase text-on-surface-muted mb-1">Refund Method</label>
              <select
                v-model="refundForm.refundMethod"
                class="w-full px-3 py-2 rounded-lg border border-outline bg-surface-container-low text-on-surface text-xs focus:outline-none focus:border-primary"
              >
                <option value="momo_mtn">MTN MoMo</option>
                <option value="momo_airtel">Airtel Money</option>
                <option value="momo_zamtel">Zamtel Kwacha</option>
                <option value="cash">Cash</option>
                <option value="bank_transfer">Bank Transfer</option>
              </select>
            </div>
            <div>
              <label class="block text-[11px] font-bold uppercase text-on-surface-muted mb-1">Reference (Optional)</label>
              <input
                v-model="refundForm.refundReference"
                type="text"
                placeholder="TXN-..."
                class="w-full px-3 py-2 rounded-lg border border-outline bg-surface-container-low text-on-surface font-data-mono text-xs focus:outline-none focus:border-primary"
              />
            </div>
          </div>
        </div>

        <div class="flex items-center justify-end gap-2 pt-2 border-t border-border-card">
          <button @click="refundTarget = null" :disabled="isSaving" class="btn-pill-outline text-xs py-2 px-4 cursor-pointer">
            Cancel
          </button>
          <button
            @click="confirmRefundDeposit"
            :disabled="isSaving"
            class="btn-pill-primary text-xs py-2 px-5 cursor-pointer disabled:opacity-60"
          >
            {{ isSaving ? 'Processing...' : 'Confirm Refund' }}
          </button>
        </div>
      </div>
    </div>
  </div>
</template>
