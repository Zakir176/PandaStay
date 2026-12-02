<script setup>
import { ref, computed } from 'vue'
import { useStore, occupancyStats } from '../lib/store'
import RecordPaymentModal from '../components/RecordPaymentModal.vue'
import ReceiptVoucherModal from '../components/ReceiptVoucherModal.vue'
import AnimatedNumber from '../components/AnimatedNumber.vue'
import BentoSkeleton from '../components/BentoSkeleton.vue'
import { paymentStatusLabel } from '../utils/formatters'

const { state } = useStore()

const methodFilter = ref('All')
const isPaymentModalOpen = ref(false)
const selectedReceipt = ref(null)

const filteredPayments = computed(() => {
  if (methodFilter.value === 'All') return state.payments
  return state.payments.filter(p => p.method?.includes(methodFilter.value.toLowerCase()))
})

const viewReceipt = (payment) => {
  selectedReceipt.value = payment
}
</script>

<template>
  <BentoSkeleton v-if="state.isLoading" variant="table" :rows="6" />
  <div v-else class="space-y-6">
    <!-- Payment Modal Component -->
    <RecordPaymentModal 
      :is-open="isPaymentModalOpen" 
      @close="isPaymentModalOpen = false" 
    />

    <!-- Header -->
    <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-2 animate-bento-in">
      <div>
        <div class="flex items-center gap-2 text-sm text-on-surface-variant mb-1 font-medium">
          <span>{{ state.currentProperty?.name || 'Your Property' }}</span>
          <span>&bull;</span>
          <span class="text-primary font-semibold">Lenco Sub-Account: {{ state.currentLandlord?.lenco_subaccount_id || 'Pending server setup' }}</span>
        </div>
        <h2 class="text-2xl sm:text-3xl font-bold text-on-surface tracking-tight">Financial Ledger & Receipts</h2>
        <p class="text-sm text-on-surface-variant mt-1">
          Audited payment records with automatic receipt issuance and gateway reconciliation.
        </p>
      </div>

      <div class="flex items-center gap-3">
        <button 
          @click="isPaymentModalOpen = true"
          class="btn-pill-primary text-xs sm:text-sm transition-all duration-200 hover:scale-[1.02] active:scale-[0.98]"
        >
          <span class="material-symbols-outlined text-[18px]">add_card</span>
          <span>Record New Payment</span>
        </button>
      </div>
    </div>

    <!-- Summary Metrics Cards (Bento 3-Column Row with Inverted Hero) -->
    <div class="grid grid-cols-1 sm:grid-cols-3 gap-4">
      <div class="card-bento-hero p-5 flex flex-col justify-between group animate-bento-in animate-delay-1">
        <div>
          <div class="flex items-center justify-between text-white/80">
            <span class="text-xs font-bold uppercase tracking-wider text-white/70">Total Rent Collected</span>
            <span class="badge-pill bg-white/10 text-white border border-white/15 text-xs font-semibold">Active Term</span>
          </div>
          <div class="mt-2.5">
            <span class="text-3xl font-bold font-data-mono text-white tracking-tight">
              <AnimatedNumber :value="occupancyStats.totalRentCollected" prefix="ZMW " :duration="1400" />
            </span>
          </div>
        </div>
        <div class="text-xs text-white/70 mt-3 pt-2 border-t border-white/15 flex items-center justify-between">
          <span class="flex items-center gap-1.5">
            <span class="w-1.5 h-1.5 rounded-full bg-primary-accent animate-pulse"></span>
            Reconciled via Lenco Gateway
          </span>
          <span class="text-white/60 font-data-mono text-[11px]">{{ state.payments.length }} txns</span>
        </div>
      </div>

      <div class="card-bento p-5 bg-surface border-t-3 border-t-error flex flex-col justify-between animate-bento-in animate-delay-2">
        <div>
          <div class="flex items-center justify-between text-on-surface-variant">
            <span class="text-xs font-bold uppercase tracking-wider text-error">Outstanding Balance</span>
            <span class="badge-pill bg-error-container text-error text-xs font-semibold">Overdue/Partial</span>
          </div>
          <div class="mt-2.5">
            <span class="text-3xl font-bold font-data-mono text-error">
              <AnimatedNumber :value="occupancyStats.overdueRent" prefix="ZMW " :duration="1300" />
            </span>
          </div>
        </div>
        <p class="text-xs text-on-surface-variant mt-3 pt-2 border-t border-border-card">
          Nudge reminders queued via WhatsApp
        </p>
      </div>

      <div class="card-bento p-5 bg-surface flex flex-col justify-between animate-bento-in animate-delay-3">
        <div>
          <div class="flex items-center justify-between text-on-surface-variant">
            <span class="text-xs font-bold uppercase tracking-wider text-on-surface-muted">Total Transactions</span>
            <span class="badge-pill bg-surface-dim text-on-surface-variant text-xs font-semibold">Audit Trail</span>
          </div>
          <div class="mt-2.5">
            <span class="text-3xl font-bold font-data-mono text-on-surface">
              <AnimatedNumber :value="state.payments.length" suffix=" Receipts" :duration="1000" />
            </span>
          </div>
        </div>
        <p class="text-xs text-on-surface-variant mt-3 pt-2 border-t border-border-card">
          100% digital ledger records
        </p>
      </div>
    </div>

    <!-- Filter Bar (Bento Capsule Strip) -->
    <div class="flex flex-wrap items-center justify-between gap-3 bg-surface p-3.5 card-bento animate-bento-in animate-delay-4">
      <div class="flex items-center gap-2">
        <span class="text-xs font-bold text-on-surface-muted uppercase tracking-wider mr-1">Method:</span>
        <button 
          v-for="m in ['All', 'MTN', 'Airtel', 'Zamtel']" 
          :key="m"
          @click="methodFilter = m"
          class="badge-pill text-xs py-1.5 px-3.5 transition-colors cursor-pointer"
          :class="methodFilter === m ? 'bg-primary text-white font-bold' : 'bg-surface-dim text-on-surface-variant hover:bg-surface-dim/80'"
        >
          {{ m }}
        </button>
      </div>

      <div class="text-xs sm:text-sm text-on-surface-variant font-data-mono">
        Showing {{ filteredPayments.length }} entries
      </div>
    </div>

    <!-- The Ledger Bento Container -->
    <div class="card-bento p-5.5 bg-surface space-y-4">
      <div class="flex items-center justify-between border-b border-border-card pb-3">
        <div>
          <h3 class="font-bold text-base text-on-surface font-data-mono tracking-wide uppercase">
            PandaStays Central Rent Register — 2026
          </h3>
          <p class="text-xs sm:text-sm text-on-surface-variant mt-0.5">
            Property: {{ state.currentProperty?.name || 'Your Property' }}<template v-if="state.currentProperty?.address"> &bull; {{ state.currentProperty.address }}</template>
          </p>
        </div>
        <span class="badge-pill bg-primary-container text-primary font-data-mono text-xs border border-primary/20">
          STK PUSH ROUTED
        </span>
      </div>

      <!-- Desktop Table View -->
      <div class="hidden md:block overflow-x-auto">
        <table class="w-full text-left text-sm font-data-mono">
          <thead>
            <tr class="border-b border-border-card text-on-surface-muted uppercase text-xs font-bold bg-surface-dim/50">
              <th class="py-3.5 px-3.5 rounded-l-xl">Receipt No.</th>
              <th class="py-3.5 px-3.5">Date & Time</th>
              <th class="py-3.5 px-3.5">Tenant Name</th>
              <th class="py-3.5 px-3.5">Bed Allocation</th>
              <th class="py-3.5 px-3.5">Gateway Ref</th>
              <th class="py-3.5 px-3.5">Payment Channel</th>
              <th class="py-3.5 px-3.5 text-right">Amount (ZMW)</th>
              <th class="py-3.5 px-3.5 text-right rounded-r-xl">Action</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-border-card/60">
            <tr 
              v-for="p in filteredPayments" 
              :key="p.id"
              class="hover:bg-surface-dim/40 transition-colors"
            >
              <td class="py-3.5 px-3.5 font-bold text-primary">
                {{ p.receipt_number }}
              </td>
              <td class="py-3.5 px-3.5 text-on-surface-variant text-xs">
                {{ p.paid_at }}
              </td>
              <td class="py-3.5 px-3.5 font-semibold text-on-surface">
                {{ p.tenant_name }}
              </td>
              <td class="py-3.5 px-3.5 text-on-surface-variant">
                {{ p.bed_label }}
              </td>
              <td class="py-3.5 px-3.5 text-on-surface-variant text-xs">
                {{ p.gateway_reference }}
              </td>
              <td class="py-3.5 px-3.5">
                <span class="badge-pill bg-surface-dim text-on-surface-variant text-xs border border-border-card">
                  {{ p.method_label || 'Mobile Money' }}
                </span>
                <span
                  v-if="p.status && p.status !== 'success'"
                  class="badge-pill ml-1.5 text-xs border"
                  :class="p.status === 'needs_review' ? 'bg-tertiary/15 text-tertiary border-tertiary/30' : 'bg-surface-dim text-on-surface-variant border-border-card'"
                >{{ paymentStatusLabel(p.status) }}</span>
              </td>
              <td class="py-3.5 px-3.5 font-bold text-right text-on-surface text-base">
                K{{ Number(p.amount).toLocaleString() }}
              </td>
              <td class="py-3.5 px-3.5 text-right">
                <button 
                  @click="viewReceipt(p)"
                  class="btn-pill-primary py-1.5 px-3 text-xs inline-flex items-center gap-1.5 shadow-2xs cursor-pointer"
                >
                  <span class="material-symbols-outlined text-[16px]">qr_code_2</span>
                  <span>QR Voucher</span>
                </button>
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      <!-- Mobile Cards View (< 768px) -->
      <div class="block md:hidden space-y-3 font-data-mono">
        <div 
          v-for="p in filteredPayments" 
          :key="p.id"
          class="p-4 rounded-xl bg-surface-container-low border border-border-card space-y-3 shadow-2xs"
        >
          <div class="flex items-center justify-between gap-2">
            <span class="font-bold text-sm text-primary">#{{ p.receipt_number }}</span>
            <span class="badge-pill bg-surface-dim text-on-surface-variant text-xs border border-border-card">
              {{ p.method_label || 'Mobile Money' }}
            </span>
            <span
              v-if="p.status && p.status !== 'success'"
              class="badge-pill text-xs border"
              :class="p.status === 'needs_review' ? 'bg-tertiary/15 text-tertiary border-tertiary/30' : 'bg-surface-dim text-on-surface-variant border-border-card'"
            >{{ paymentStatusLabel(p.status) }}</span>
          </div>

          <div class="flex items-baseline justify-between gap-2">
            <div>
              <span class="text-xs uppercase font-bold text-on-surface-muted block">Resident Tenant</span>
              <span class="text-sm font-semibold text-on-surface block truncate max-w-42.5 mt-0.5">
                {{ p.tenant_name }}
              </span>
              <span class="text-xs text-on-surface-variant">{{ p.bed_label }}</span>
            </div>
            <div class="text-right">
              <span class="text-xs uppercase font-bold text-on-surface-muted block">Amount</span>
              <span class="text-base font-bold text-on-surface mt-0.5">
                K{{ Number(p.amount).toLocaleString() }}
              </span>
            </div>
          </div>

          <div class="flex items-center justify-between text-xs text-on-surface-variant border-t border-border-card/60 pt-2">
            <span>{{ p.paid_at }}</span>
            <span class="truncate max-w-32.5">{{ p.gateway_reference }}</span>
          </div>

          <button 
            @click="viewReceipt(p)"
            class="w-full btn-pill-primary py-2.5 px-4 text-xs flex items-center justify-center gap-1.5 cursor-pointer shadow-2xs"
          >
            <span class="material-symbols-outlined text-[16px]">qr_code_2</span>
            <span>View Official QR Voucher</span>
          </button>
        </div>
      </div>
    </div>

    <!-- Official Paper Receipt Modal (Highest-Trust Moment) -->
    <ReceiptVoucherModal
      :is-open="!!selectedReceipt"
      :receipt="selectedReceipt"
      :property-name="state.currentProperty?.name || 'Boarding House'"
      @close="selectedReceipt = null"
    />
  </div>
</template>
