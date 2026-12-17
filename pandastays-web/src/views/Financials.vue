<script setup>
import { ref, computed } from 'vue'
import { useStore, occupancyStats } from '../lib/store'
import RecordPaymentModal from '../components/RecordPaymentModal.vue'
import AddUtilityChargeModal from '../components/AddUtilityChargeModal.vue'
import ReceiptVoucherModal from '../components/ReceiptVoucherModal.vue'
import AnimatedNumber from '../components/AnimatedNumber.vue'
import BentoSkeleton from '../components/BentoSkeleton.vue'
import { paymentStatusLabel, formatCurrency } from '../utils/formatters'
import { downloadLedgerCsv, printLedgerPdf } from '../lib/ledgerExporter'
import { formatChargeCategoryBadge } from '../lib/utilityCharges'
import { getPropertyTerms } from '../lib/propertyTerminology'
import { buildDailyCashUpByStaff, toIsoDateKey } from '../lib/hospitalityEngine'

const { state, generateMonthlyBills, triggerWhatsAppReminder } = useStore()
const terms = computed(() => getPropertyTerms(state.currentProperty))
const cashUpDate = ref(toIsoDateKey(new Date()))
const dailyCashUp = computed(() =>
  buildDailyCashUpByStaff(state.payments, state.propertyStaff, cashUpDate.value, state.currentLandlord)
)

const methodFilter = ref('All')
const isPaymentModalOpen = ref(false)
const isUtilityModalOpen = ref(false)
const selectedReceipt = ref(null)
const isGeneratingBills = ref(false)
const billingToast = ref('')

const filteredPayments = computed(() => {
  if (methodFilter.value === 'All') return state.payments
  const key = methodFilter.value.toLowerCase()
  return state.payments.filter((p) => {
    const m = String(p.method || '').toLowerCase()
    const lbl = String(p.method_label || '').toLowerCase()
    return m.includes(key) || lbl.includes(key)
  })
})

const monthlyChargesRows = computed(() => {
  return state.rentCharges
    .filter(c => c.charge_status !== 'voided')
    .map(charge => {
      const tenancy = state.tenancies.find(tc => tc.id === charge.tenancy_id)
      const tenant = state.tenants.find(t => t.id === tenancy?.tenant_id)
      const bed = state.bedSpaces.find(b => b.id === tenancy?.bed_space_id)
      return {
        ...charge,
        tenant_id: tenant?.id || null,
        tenant_name: tenant?.name || 'Resident',
        tenant_phone: tenant?.phone || '',
        bed_label: bed?.label || 'Bed Space'
      }
    })
    .sort((a, b) => (b.days_overdue || 0) - (a.days_overdue || 0) || String(b.due_date || '').localeCompare(String(a.due_date || '')))
})

const handleGenerateMonthlyBills = async () => {
  isGeneratingBills.value = true
  billingToast.value = ''
  try {
    const inserted = await generateMonthlyBills({ billingMonth: new Date(), dueDay: 5 })
    billingToast.value = inserted > 0
      ? `Generated ${inserted} monthly rent bill${inserted === 1 ? '' : 's'} for this month.`
      : 'All active tenancies already have bills for this month.'
  } catch (err) {
    billingToast.value = err?.message?.includes('generate_monthly_rent_charges')
      ? 'Apply migration 20261202_billing_monthly.sql in Supabase to save monthly bills.'
      : (err?.message || 'Could not generate monthly bills.')
  } finally {
    isGeneratingBills.value = false
    setTimeout(() => { billingToast.value = '' }, 4500)
  }
}

const sendChargeReminder = async (charge) => {
  await triggerWhatsAppReminder({
    id: charge.tenant_id,
    tenancy_id: charge.tenancy_id,
    name: charge.tenant_name,
    phone: charge.tenant_phone,
    bed_label: charge.bed_label,
    balanceDue: charge.balance_due,
    daysOverdue: charge.days_overdue,
    nextDueDate: charge.due_date
  })
  billingToast.value = `WhatsApp reminder opened & logged for ${charge.tenant_name}`
  setTimeout(() => { billingToast.value = '' }, 3500)
}

const viewReceipt = (payment) => {
  selectedReceipt.value = payment
}

const showToast = (msg, durationMs = 3800) => {
  billingToast.value = msg
  setTimeout(() => {
    if (billingToast.value === msg) billingToast.value = ''
  }, durationMs)
}

const handleExportCsv = () => {
  const filename = downloadLedgerCsv(filteredPayments.value, {
    propertyName: state.currentProperty?.name || 'PandaStays Property',
    filterLabel: methodFilter.value === 'All' ? 'All Channels' : methodFilter.value
  })
  showToast(`Exported ${filteredPayments.value.length} ledger entries to ${filename}`)
}

const handleExportPdf = () => {
  const opened = printLedgerPdf(filteredPayments.value, {
    propertyName: state.currentProperty?.name || 'PandaStays Property',
    propertyAddress: state.currentProperty?.address || '',
    filterLabel: methodFilter.value === 'All' ? 'All Channels' : methodFilter.value,
    totalCollected: occupancyStats.value.totalRentCollected,
    outstandingBalance: occupancyStats.value.overdueRent
  })
  if (opened) {
    showToast('Opened print-ready PDF financial statement.')
  } else {
    showToast('Please allow pop-ups in your browser to print or save the PDF statement.')
  }
}
</script>

<template>
  <BentoSkeleton v-if="state.isLoading" variant="table" :rows="6" />
  <div v-else class="space-y-6">
    <!-- Billing Toast Notification -->
    <transition enter-active-class="transition duration-200 ease-out" enter-from-class="opacity-0 -translate-y-2" enter-to-class="opacity-100 translate-y-0" leave-active-class="transition duration-150 ease-in" leave-from-class="opacity-100 translate-y-0" leave-to-class="opacity-0 -translate-y-2">
      <div
        v-if="billingToast"
        class="fixed top-20 right-6 z-50 flex items-center gap-2.5 px-4 py-3 bg-primary text-white rounded-full shadow-lg text-xs font-semibold border border-white/20"
      >
        <span class="material-symbols-outlined text-[18px]">receipt_long</span>
        <span>{{ billingToast }}</span>
      </div>
    </transition>

    <!-- Payment Modal Component -->
    <RecordPaymentModal 
      :is-open="isPaymentModalOpen" 
      @close="isPaymentModalOpen = false" 
    />

    <!-- Utility / Extra Charge Modal -->
    <AddUtilityChargeModal
      :is-open="isUtilityModalOpen"
      @close="isUtilityModalOpen = false"
      @created="showToast('Utility charge added to tenant FIFO billing ledger.')"
    />

    <!-- Executive Suite: Daily Shift Cash-Up Breakdown by Staff & Payment Channel -->
    <div v-if="terms.isHospitality" class="card-bento p-5 space-y-4">
      <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <span class="badge-pill bg-primary-container text-primary text-[10px] font-bold uppercase tracking-wider">
            Anti-Leakage Shift Reconciliation
          </span>
          <h3 class="text-base font-bold text-on-surface mt-1">Daily Cash-Up by Staff &amp; Channel</h3>
        </div>
        <div class="flex items-center gap-2">
          <label class="text-xs font-semibold text-on-surface-variant">Shift Date:</label>
          <input
            v-model="cashUpDate"
            type="date"
            class="px-3 py-1.5 rounded-xl bg-surface-dim border border-border-card text-xs font-data-mono text-on-surface"
          />
        </div>
      </div>

      <div class="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div class="p-3 rounded-2xl bg-hero-dark text-white">
          <p class="text-[10px] font-bold uppercase tracking-wider text-white/65">Total Shift</p>
          <p class="text-lg font-extrabold font-data-mono text-primary-accent mt-1">
            {{ formatCurrency(dailyCashUp.totalCollected) }}
          </p>
          <p class="text-[11px] text-white/70">{{ dailyCashUp.paymentCount }} receipts</p>
        </div>
        <div class="p-3 rounded-2xl bg-surface-dim border border-border-card">
          <p class="text-[10px] font-bold uppercase tracking-wider text-on-surface-muted">Cash Drawer</p>
          <p class="text-base font-extrabold font-data-mono text-on-surface mt-1">
            {{ formatCurrency(dailyCashUp.byMethod.cash) }}
          </p>
        </div>
        <div class="p-3 rounded-2xl bg-surface-dim border border-border-card">
          <p class="text-[10px] font-bold uppercase tracking-wider text-on-surface-muted">MTN / Airtel / Zamtel</p>
          <p class="text-base font-extrabold font-data-mono text-primary mt-1">
            {{ formatCurrency(dailyCashUp.byMethod.momo_mtn + dailyCashUp.byMethod.momo_airtel + dailyCashUp.byMethod.momo_zamtel) }}
          </p>
        </div>
        <div class="p-3 rounded-2xl bg-surface-dim border border-border-card">
          <p class="text-[10px] font-bold uppercase tracking-wider text-on-surface-muted">Bank / Card</p>
          <p class="text-base font-extrabold font-data-mono text-on-surface mt-1">
            {{ formatCurrency(dailyCashUp.byMethod.bank_transfer + dailyCashUp.byMethod.card) }}
          </p>
        </div>
      </div>

      <div v-if="dailyCashUp.byStaff.length === 0" class="py-5 text-center text-xs text-on-surface-variant bg-surface-dim/50 rounded-2xl">
        No cleared stay payments recorded on {{ cashUpDate }}.
      </div>
      <div v-else class="overflow-x-auto">
        <table class="w-full text-left text-xs">
          <thead>
            <tr class="border-b border-border-card text-[10px] uppercase tracking-wider text-on-surface-muted">
              <th class="py-2 pr-3 font-bold">Staff Member</th>
              <th class="py-2 px-2 font-bold text-right">Receipts</th>
              <th class="py-2 px-2 font-bold text-right">Cash</th>
              <th class="py-2 px-2 font-bold text-right">MoMo</th>
              <th class="py-2 px-2 font-bold text-right">Bank/Card</th>
              <th class="py-2 pl-2 font-bold text-right">Shift Total</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-border-card/60">
            <tr v-for="s in dailyCashUp.byStaff" :key="s.user_id">
              <td class="py-2.5 pr-3">
                <span class="font-bold text-on-surface">{{ s.name }}</span>
                <span class="ml-1.5 text-[10px] uppercase font-semibold text-on-surface-muted">({{ s.role }})</span>
              </td>
              <td class="py-2.5 px-2 text-right font-data-mono">{{ s.count }}</td>
              <td class="py-2.5 px-2 text-right font-data-mono">{{ formatCurrency(s.cash) }}</td>
              <td class="py-2.5 px-2 text-right font-data-mono text-primary">{{ formatCurrency(s.momo) }}</td>
              <td class="py-2.5 px-2 text-right font-data-mono">{{ formatCurrency(s.bank_card) }}</td>
              <td class="py-2.5 pl-2 text-right font-data-mono font-extrabold text-on-surface">{{ formatCurrency(s.total) }}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>

    <!-- Header -->
    <div class="flex flex-col gap-4 pb-2 animate-bento-in">
      <div class="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div class="min-w-0">
          <div class="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs sm:text-sm text-on-surface-variant mb-1 font-medium">
            <span class="truncate">{{ state.currentProperty?.name || 'Your Property' }}</span>
            <span>&bull;</span>
            <span class="text-primary font-semibold truncate">Lenco Sub-Account: {{ state.currentLandlord?.lenco_subaccount_id || 'Pending server setup' }}</span>
          </div>
          <h2 class="text-2xl sm:text-3xl font-bold text-on-surface tracking-tight">
            {{ terms.isHospitality ? 'Daily Cash-Up &amp; Stay Ledger' : 'Financial Ledger &amp; Receipts' }}
          </h2>
          <p class="text-xs sm:text-sm text-on-surface-variant mt-1">
            {{
              terms.isHospitality
                ? 'Shift cash-up reconciliation by receptionist &amp; payment channel, plus audited QR receipts.'
                : 'Monthly rent charges with FIFO payment allocation, overdue tracking, and audited receipts.'
            }}
          </p>
        </div>

        <div class="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2">
          <button
            @click="handleExportCsv"
            :disabled="filteredPayments.length === 0"
            class="btn-pill-outline text-xs sm:text-sm justify-center disabled:opacity-50 cursor-pointer"
            title="Download filtered ledger as CSV for Excel"
          >
            <span class="material-symbols-outlined text-[16px]">download</span>
            <span>Export CSV</span>
          </button>

          <button
            @click="handleExportPdf"
            :disabled="filteredPayments.length === 0"
            class="btn-pill-outline text-xs sm:text-sm justify-center disabled:opacity-50 cursor-pointer"
            title="Open branded print / Save-as-PDF financial statement"
          >
            <span class="material-symbols-outlined text-[16px]">picture_as_pdf</span>
            <span>Export PDF</span>
          </button>

          <button
            @click="isUtilityModalOpen = true"
            class="btn-pill-outline text-xs sm:text-sm justify-center cursor-pointer"
            title="Add Water, ZESCO, Garbage, or Security charge to a tenant's bill"
          >
            <span class="material-symbols-outlined text-[16px]">bolt</span>
            <span>Add Utility</span>
          </button>

          <button
            @click="handleGenerateMonthlyBills"
            :disabled="isGeneratingBills"
            class="btn-pill-outline text-xs sm:text-sm justify-center disabled:opacity-60 cursor-pointer"
            title="Creates this month's rent invoice for every active tenant who doesn't have one yet. Safe to click anytime — never creates duplicate bills."
          >
            <span class="material-symbols-outlined text-[16px]" :class="{ 'animate-spin': isGeneratingBills }">
              {{ isGeneratingBills ? 'progress_activity' : 'calendar_add_on' }}
            </span>
            <span>{{ isGeneratingBills ? 'Generating...' : 'Generate Monthly Bills' }}</span>
          </button>

          <button 
            @click="isPaymentModalOpen = true"
            class="col-span-2 sm:col-span-1 btn-pill-primary text-xs sm:text-sm justify-center transition-all duration-200 hover:scale-[1.02] active:scale-[0.98] cursor-pointer"
          >
            <span class="material-symbols-outlined text-[18px]">add_card</span>
            <span>Record New Payment</span>
          </button>
        </div>
      </div>

      <!-- Quick Helper Explanation for Generate Monthly Bills -->
      <div class="px-3.5 py-2.5 rounded-xl bg-surface-container-low border border-border-card/80 text-xs text-on-surface-variant flex items-start gap-2">
        <span class="material-symbols-outlined text-[16px] text-primary shrink-0 mt-0.5">info</span>
        <p class="leading-relaxed">
          <strong class="text-on-surface">What does "Generate Monthly Bills" do?</strong>
          Click it once at the start of each month to automatically post rent invoices for every active tenant (due on the 5th). It skips anyone already billed that month, so it never creates duplicates, and automatically flags unpaid balances as overdue after the due date.
        </p>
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

    <!-- Monthly Rent Charges & FIFO Balances -->
    <div v-if="monthlyChargesRows.length > 0" class="card-bento p-5 bg-surface space-y-4">
      <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-border-card pb-3">
        <div>
          <h3 class="font-bold text-sm text-on-surface uppercase tracking-wide font-data-mono">
            Monthly Rent Charges (FIFO Allocated)
          </h3>
          <p class="text-xs text-on-surface-variant mt-0.5">
            Only verified payments (<code class="font-data-mono">status = success</code>) reduce balances. Due dates determine overdue status automatically.
          </p>
        </div>
        <span class="badge-pill bg-surface-dim text-on-surface-variant font-data-mono text-xs">
          {{ monthlyChargesRows.length }} charge{{ monthlyChargesRows.length === 1 ? '' : 's' }}
        </span>
      </div>

      <!-- Desktop Monthly Charges Table -->
      <div class="hidden md:block overflow-x-auto">
        <table class="w-full text-left text-xs font-data-mono">
          <thead>
            <tr class="border-b border-border-card text-on-surface-muted uppercase text-[10px] font-bold bg-surface-dim/50">
              <th class="py-2.5 px-3">Tenant &amp; Space</th>
              <th class="py-2.5 px-3">Billing Period</th>
              <th class="py-2.5 px-3">Due Date</th>
              <th class="py-2.5 px-3 text-right">Due</th>
              <th class="py-2.5 px-3 text-right">Paid</th>
              <th class="py-2.5 px-3 text-right">Balance</th>
              <th class="py-2.5 px-3">Status</th>
              <th class="py-2.5 px-3 text-right">Action</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-border-card/60">
            <tr v-for="c in monthlyChargesRows" :key="c.id" class="hover:bg-surface-dim/30">
              <td class="py-2.5 px-3 font-sans">
                <p class="font-semibold text-on-surface">{{ c.tenant_name }}</p>
                <p class="text-[11px] text-on-surface-variant">{{ c.bed_label }}</p>
              </td>
              <td class="py-2.5 px-3 text-on-surface">
                <div class="flex items-center gap-1.5 flex-wrap">
                  <span
                    class="badge-pill text-[10px] font-bold uppercase"
                    :class="formatChargeCategoryBadge(c.charge_type).isUtility ? 'bg-secondary-container text-secondary' : 'bg-surface-dim text-on-surface-variant'"
                  >
                    {{ formatChargeCategoryBadge(c.charge_type).label }}
                  </span>
                  <span>{{ c.description || c.billing_month }}</span>
                </div>
              </td>
              <td class="py-2.5 px-3 text-on-surface-variant">{{ c.due_date }}</td>
              <td class="py-2.5 px-3 text-right text-on-surface">ZMW {{ Number(c.amount_due).toLocaleString() }}</td>
              <td class="py-2.5 px-3 text-right text-primary font-semibold">ZMW {{ Number(c.amount_paid).toLocaleString() }}</td>
              <td class="py-2.5 px-3 text-right font-bold" :class="c.balance_due > 0 ? 'text-error' : 'text-primary'">
                ZMW {{ Number(c.balance_due).toLocaleString() }}
              </td>
              <td class="py-2.5 px-3">
                <span
                  class="badge-pill text-[10px] font-bold uppercase"
                  :class="{
                    'bg-primary-container text-primary': c.charge_status === 'paid',
                    'bg-error-container text-error': c.charge_status === 'overdue',
                    'bg-tertiary-container text-tertiary': c.charge_status === 'partial',
                    'bg-surface-dim text-on-surface-variant': c.charge_status === 'unpaid'
                  }"
                >
                  {{ c.charge_status === 'overdue' ? `Overdue (${c.days_overdue}d)` : c.charge_status }}
                </span>
              </td>
              <td class="py-2.5 px-3 text-right">
                <button
                  v-if="c.balance_due > 0 && c.tenant_phone"
                  @click="sendChargeReminder(c)"
                  class="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-primary-container text-primary hover:bg-primary hover:text-white transition-colors font-sans text-[11px] font-semibold cursor-pointer"
                  title="Open pre-filled WhatsApp reminder"
                >
                  <span class="material-symbols-outlined text-[13px]">chat</span>
                  <span>WhatsApp</span>
                </button>
                <span v-else class="text-on-surface-muted text-[11px]">&mdash;</span>
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      <!-- Mobile Monthly Charges Cards (< 768px) -->
      <div class="block md:hidden space-y-3">
        <div
          v-for="c in monthlyChargesRows"
          :key="`mob-${c.id}`"
          class="p-3.5 rounded-xl bg-surface-container-low border border-border-card space-y-2.5"
        >
          <div class="flex items-start justify-between gap-2">
            <div class="min-w-0">
              <p class="font-bold text-sm text-on-surface truncate">{{ c.tenant_name }}</p>
              <p class="text-xs text-on-surface-variant truncate">{{ c.bed_label }}</p>
            </div>
            <span
              class="badge-pill text-[10px] font-bold uppercase shrink-0"
              :class="{
                'bg-primary-container text-primary': c.charge_status === 'paid',
                'bg-error-container text-error': c.charge_status === 'overdue',
                'bg-tertiary-container text-tertiary': c.charge_status === 'partial',
                'bg-surface-dim text-on-surface-variant': c.charge_status === 'unpaid'
              }"
            >
              {{ c.charge_status === 'overdue' ? `Overdue ${c.days_overdue}d` : c.charge_status }}
            </span>
          </div>

          <div class="flex flex-wrap items-center gap-1.5 text-xs">
            <span
              class="badge-pill text-[10px] font-bold uppercase"
              :class="formatChargeCategoryBadge(c.charge_type).isUtility ? 'bg-secondary-container text-secondary' : 'bg-surface-dim text-on-surface-variant'"
            >
              {{ formatChargeCategoryBadge(c.charge_type).label }}
            </span>
            <span class="text-on-surface-variant truncate">{{ c.description || c.billing_month }}</span>
            <span class="text-on-surface-muted font-data-mono text-[11px] ml-auto">Due {{ c.due_date }}</span>
          </div>

          <div class="grid grid-cols-3 gap-2 pt-2 border-t border-border-card/60 font-data-mono text-xs">
            <div>
              <span class="block text-[10px] uppercase text-on-surface-muted">Due</span>
              <span class="font-semibold text-on-surface">K{{ Number(c.amount_due).toLocaleString() }}</span>
            </div>
            <div>
              <span class="block text-[10px] uppercase text-on-surface-muted">Paid</span>
              <span class="font-semibold text-primary">K{{ Number(c.amount_paid).toLocaleString() }}</span>
            </div>
            <div class="text-right">
              <span class="block text-[10px] uppercase text-on-surface-muted">Balance</span>
              <span class="font-bold" :class="c.balance_due > 0 ? 'text-error' : 'text-primary'">
                K{{ Number(c.balance_due).toLocaleString() }}
              </span>
            </div>
          </div>

          <button
            v-if="c.balance_due > 0 && c.tenant_phone"
            @click="sendChargeReminder(c)"
            class="w-full py-2 px-3 rounded-full bg-primary-container text-primary hover:bg-primary hover:text-white transition-colors text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <span class="material-symbols-outlined text-[15px]">chat</span>
            <span>Send WhatsApp Reminder</span>
          </button>
        </div>
      </div>
    </div>

    <!-- Filter Bar (Bento Capsule Strip) -->
    <div class="flex flex-wrap items-center justify-between gap-3 bg-surface p-3.5 card-bento animate-bento-in animate-delay-4">
      <div class="flex flex-wrap items-center gap-1.5">
        <span class="text-xs font-bold text-on-surface-muted uppercase tracking-wider mr-1">Method:</span>
        <button 
          v-for="m in ['All', 'Cash', 'Bank', 'MTN', 'Airtel', 'Zamtel']" 
          :key="m"
          @click="methodFilter = m"
          class="badge-pill text-xs py-1.5 px-3 transition-colors cursor-pointer"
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
    <div class="card-bento p-4 sm:p-5.5 bg-surface space-y-4">
      <div class="flex flex-wrap items-center justify-between gap-2 border-b border-border-card pb-3">
        <div class="min-w-0">
          <h3 class="font-bold text-sm sm:text-base text-on-surface font-data-mono tracking-wide uppercase">
            PandaStays Central Rent Register — 2026
          </h3>
          <p class="text-xs sm:text-sm text-on-surface-variant mt-0.5 truncate">
            Property: {{ state.currentProperty?.name || 'Your Property' }}<template v-if="state.currentProperty?.address"> &bull; {{ state.currentProperty.address }}</template>
          </p>
        </div>
        <span class="badge-pill bg-primary-container text-primary font-data-mono text-xs border border-primary/20 shrink-0">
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
      :property-name="state.currentProperty?.name || 'Property'"
      :property-city="state.currentProperty?.city ? `${state.currentProperty.city}, Zambia` : 'Republic of Zambia'"
      @close="selectedReceipt = null"
    />
  </div>
</template>
