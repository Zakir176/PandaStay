<script setup>
import { ref, computed, onMounted } from 'vue'
import { adminService } from '../services/adminService'
import { AnimatedNumber, BentoSkeleton } from '../components'

const isLoading = ref(true)
const errorMessage = ref('')
const toastMessage = ref('')
const payments = ref([])
const landlords = ref([])
const revenueSeries = ref(null)
const monthFilter = ref('all')

const isRecordModalOpen = ref(false)
const isSubmitting = ref(false)
const form = ref({
  landlord_id: '',
  billing_month: new Date().toISOString().slice(0, 7),
  amount: 500,
  method: 'momo_mtn',
  reference: '',
  notes: '',
  auto_unlock: true
})

const currentMonthPrefix = new Date().toISOString().slice(0, 7)

const loadData = async () => {
  isLoading.value = true
  errorMessage.value = ''
  try {
    const [payRes, landRes] = await Promise.all([
      adminService.getSubscriptionPayments(),
      adminService.getLandlords()
    ])
    payments.value = payRes.payments || []
    revenueSeries.value = payRes.revenueSeries || null
    landlords.value = landRes.landlords || []
    if (!form.value.landlord_id && landlords.value.length > 0) {
      form.value.landlord_id = landlords.value[0].id
      form.value.amount = Number(landlords.value[0].monthly_subscription_fee || 500)
    }
  } catch (err) {
    errorMessage.value = err?.message || 'Failed to load subscription income ledger.'
  } finally {
    isLoading.value = false
  }
}

onMounted(loadData)

const onLandlordSelect = () => {
  const match = landlords.value.find(l => l.id === form.value.landlord_id)
  if (match && Number(match.monthly_subscription_fee) > 0) {
    form.value.amount = Number(match.monthly_subscription_fee)
  }
}

const collectedThisMonth = computed(() =>
  payments.value
    .filter(p => p.status === 'paid' && String(p.billing_month || p.paid_at || '').startsWith(currentMonthPrefix))
    .reduce((sum, p) => sum + Number(p.amount || 0), 0)
)

const totalAllTime = computed(() =>
  payments.value
    .filter(p => p.status === 'paid')
    .reduce((sum, p) => sum + Number(p.amount || 0), 0)
)

const filteredPayments = computed(() => {
  if (monthFilter.value === 'this_month') {
    return payments.value.filter(p => String(p.billing_month || p.paid_at || '').startsWith(currentMonthPrefix))
  }
  return payments.value
})

const handleRecordPayment = async () => {
  isSubmitting.value = true
  errorMessage.value = ''
  try {
    await adminService.recordSubscriptionPayment({
      landlord_id: form.value.landlord_id,
      billing_month: `${form.value.billing_month}-01`,
      amount: Number(form.value.amount),
      method: form.value.method,
      reference: form.value.reference,
      notes: form.value.notes,
      auto_unlock: form.value.auto_unlock
    })
    isRecordModalOpen.value = false
    form.value.reference = ''
    form.value.notes = ''
    toastMessage.value = 'Landlord subscription payment recorded!'
    setTimeout(() => { toastMessage.value = '' }, 4000)
    await loadData()
  } catch (err) {
    errorMessage.value = err?.message || 'Could not save subscription payment.'
  } finally {
    isSubmitting.value = false
  }
}

const handleExportCsv = () => {
  const csv = adminService.exportPaymentsToCsv(filteredPayments.value)
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = `pandastays-subscription-income-${new Date().toISOString().slice(0, 10)}.csv`
  document.body.appendChild(link)
  link.click()
  document.body.removeChild(link)
  URL.revokeObjectURL(url)
}

const findLandlordForPayment = (payment) =>
  landlords.value.find((l) => l.id === payment.landlord_id) || {
    name: payment.landlord_name,
    email: payment.landlord_email,
    phone: payment.landlord_phone,
    subscription_plan: payment.landlord_subscription_plan || 'silver'
  }

const handlePrintSubscriptionReceipt = async (payment) => {
  await adminService.openSubscriptionReceiptPrint(payment, findLandlordForPayment(payment))
}

const getWhatsAppSubscriptionReceiptHref = (payment) =>
  adminService.buildSubscriptionReceiptWhatsAppLink(payment, findLandlordForPayment(payment))
</script>

<template>
  <BentoSkeleton v-if="isLoading" variant="table" :rows="5" />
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
        <span class="text-xs font-semibold text-primary">Platform SaaS Revenue</span>
        <h1 class="text-2xl font-bold text-on-surface tracking-tight mt-0.5">My Income &amp; Landlord Subscriptions</h1>
        <p class="text-xs text-on-surface-variant mt-0.5">
          Track monthly subscription fees paid by boarding house landlords and export your ledger for accounting.
        </p>
      </div>

      <div class="flex items-center gap-2.5">
        <button
          @click="handleExportCsv"
          class="btn-pill-outline text-xs py-2 px-3.5 cursor-pointer"
        >
          <span class="material-symbols-outlined text-[16px]">download</span>
          <span>Export CSV</span>
        </button>
        <button
          @click="isRecordModalOpen = true"
          class="btn-pill-primary text-xs py-2 px-4 cursor-pointer"
        >
          <span class="material-symbols-outlined text-[16px]">add_card</span>
          <span>Record Payment</span>
        </button>
      </div>
    </div>

    <div v-if="errorMessage" class="p-3.5 rounded-xl bg-error-container/60 border border-error/30 text-error text-xs font-medium">
      {{ errorMessage }}
    </div>

    <!-- Summary KPIs -->
    <div class="grid grid-cols-1 sm:grid-cols-3 gap-4">
      <div class="card-bento-hero bg-topo-dark p-5">
        <p class="text-xs font-bold uppercase tracking-wider text-white/75">Collected This Month ({{ currentMonthPrefix }})</p>
        <p class="text-3xl font-bold font-data-mono text-white mt-2">
          <AnimatedNumber :value="collectedThisMonth" prefix="ZMW " :duration="1000" />
        </p>
        <p class="text-xs text-primary-accent mt-2 font-medium">Verified landlord subscription receipts</p>
      </div>

      <div class="card-bento p-5 bg-surface border-t-3 border-t-primary">
        <p class="text-xs font-bold uppercase tracking-wider text-on-surface-muted">All-Time SaaS Income</p>
        <p class="text-3xl font-bold font-data-mono text-on-surface mt-2">
          <AnimatedNumber :value="totalAllTime" prefix="ZMW " :duration="1100" />
        </p>
        <p class="text-xs text-on-surface-variant mt-2">Across all subscription billing periods</p>
      </div>

      <div class="card-bento p-5 bg-surface">
        <p class="text-xs font-bold uppercase tracking-wider text-on-surface-muted">Total Receipts Logged</p>
        <p class="text-3xl font-bold font-data-mono text-on-surface mt-2">
          <AnimatedNumber :value="payments.length" :duration="800" />
        </p>
        <p class="text-xs text-on-surface-variant mt-2">Audited in landlord_subscription_payments</p>
      </div>
    </div>

    <!-- 6-Month Net Founder Take-Home Strip -->
    <div v-if="revenueSeries" class="card-bento p-4 bg-surface space-y-2.5">
      <div class="flex flex-wrap items-center justify-between gap-2 text-xs">
        <span class="font-bold text-on-surface uppercase tracking-wider font-data-mono">
          6-Month Net Profit Breakdown (After 15% Agent Commission Cap)
        </span>
        <span class="font-data-mono text-primary font-bold">
          This Month Net: ZMW {{ Number(revenueSeries.currentMonthNet || 0).toLocaleString() }}
        </span>
      </div>
      <div class="grid grid-cols-2 sm:grid-cols-6 gap-2 text-xs font-data-mono">
        <div
          v-for="m in revenueSeries.months"
          :key="m.monthKey"
          class="p-2.5 rounded-xl bg-surface-dim border border-border-card"
        >
          <span class="text-[10px] text-on-surface-muted block">{{ m.label }}</span>
          <span class="font-bold text-on-surface block mt-0.5">K{{ Math.round(m.founderNet).toLocaleString() }} net</span>
          <span class="text-[10px] text-on-surface-variant block">
            Gross K{{ Math.round(m.grossCollected).toLocaleString() }}
          </span>
        </div>
      </div>
    </div>

    <!-- Filter & Table -->
    <div class="card-bento p-5 bg-surface space-y-4">
      <div class="flex items-center justify-between border-b border-border-card pb-3">
        <div class="flex items-center gap-2">
          <button
            @click="monthFilter = 'all'"
            class="badge-pill py-1.5 px-3 text-xs cursor-pointer"
            :class="monthFilter === 'all' ? 'bg-primary text-white font-bold' : 'bg-surface-dim text-on-surface-variant'"
          >
            All Periods
          </button>
          <button
            @click="monthFilter = 'this_month'"
            class="badge-pill py-1.5 px-3 text-xs cursor-pointer"
            :class="monthFilter === 'this_month' ? 'bg-primary text-white font-bold' : 'bg-surface-dim text-on-surface-variant'"
          >
            This Month ({{ currentMonthPrefix }})
          </button>
        </div>
        <span class="text-xs font-data-mono text-on-surface-variant">{{ filteredPayments.length }} record(s)</span>
      </div>

      <div class="overflow-x-auto">
        <table class="w-full text-left text-xs font-data-mono">
          <thead>
            <tr class="border-b border-border-card text-on-surface-muted uppercase text-[10px] font-bold bg-surface-dim/50">
              <th class="py-2.5 px-3">Date Paid</th>
              <th class="py-2.5 px-3">Landlord</th>
              <th class="py-2.5 px-3">Billing Month</th>
              <th class="py-2.5 px-3">Method &amp; Ref</th>
              <th class="py-2.5 px-3 text-right">Amount</th>
              <th class="py-2.5 px-3">Status</th>
              <th class="py-2.5 px-3 text-right">Official Receipt</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-border-card/60">
            <tr v-for="p in filteredPayments" :key="p.id" class="hover:bg-surface-dim/30">
              <td class="py-3 px-3 text-on-surface-variant">{{ String(p.paid_at || '').slice(0, 16).replace('T', ' ') }}</td>
              <td class="py-3 px-3 font-sans">
                <p class="font-semibold text-on-surface">{{ p.landlord_name }}</p>
                <p class="text-[11px] text-on-surface-muted font-data-mono">{{ p.landlord_email }}</p>
              </td>
              <td class="py-3 px-3 text-on-surface">{{ String(p.billing_month || '').slice(0, 7) }}</td>
              <td class="py-3 px-3">
                <span class="uppercase text-[10px] font-bold text-on-surface">{{ p.method.replace('_', ' ') }}</span>
                <p class="text-[11px] text-on-surface-muted">{{ p.reference }}</p>
              </td>
              <td class="py-3 px-3 text-right font-bold text-primary">ZMW {{ Number(p.amount).toLocaleString() }}</td>
              <td class="py-3 px-3">
                <span class="badge-pill bg-primary-container text-primary text-[10px] font-bold uppercase">
                  {{ p.status }}
                </span>
              </td>
              <td class="py-3 px-3 text-right font-sans whitespace-nowrap space-x-1.5">
                <button
                  type="button"
                  data-print-sub-receipt="true"
                  @click="handlePrintSubscriptionReceipt(p)"
                  class="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-hero-dark text-white hover:opacity-90 text-[11px] font-bold cursor-pointer"
                  title="Print or Download Official PandaStays SaaS Subscription PDF Receipt"
                >
                  <span class="material-symbols-outlined text-[13px]">receipt_long</span>
                  <span>PDF Receipt</span>
                </button>
                <a
                  :href="getWhatsAppSubscriptionReceiptHref(p)"
                  target="_blank"
                  rel="noopener noreferrer"
                  class="inline-flex items-center gap-1 px-2.5 py-1 rounded-full border border-[#16A34A]/40 text-[#15803D] hover:bg-[#16A34A]/10 text-[11px] font-bold"
                  title="Send subscription payment confirmation on WhatsApp"
                >
                  <span class="material-symbols-outlined text-[13px]">chat</span>
                  <span>WhatsApp</span>
                </a>
              </td>
            </tr>
            <tr v-if="filteredPayments.length === 0">
              <td colspan="7" class="py-10 text-center font-sans text-on-surface-variant">
                No landlord subscription payments recorded yet for this period.
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>

    <!-- Record Payment Modal -->
    <div
      v-if="isRecordModalOpen"
      class="fixed inset-0 z-50 flex items-center justify-center p-4 bg-hero-dark/60 backdrop-blur-xs"
      @click.self="isRecordModalOpen = false"
    >
      <div class="w-full max-w-md bg-surface rounded-3xl border border-border-card shadow-2xl overflow-hidden">
        <div class="card-bento-hero bg-topo-dark p-5 text-white rounded-none border-0">
          <p class="text-[11px] font-bold uppercase tracking-wider text-primary-accent">Record SaaS Income</p>
          <h3 class="text-lg font-bold mt-0.5">Log Landlord Subscription Payment</h3>
        </div>

        <form @submit.prevent="handleRecordPayment" class="p-5 space-y-3.5 text-xs">
          <div class="space-y-1">
            <label class="font-bold uppercase text-on-surface-variant block">Landlord</label>
            <select v-model="form.landlord_id" @change="onLandlordSelect" required class="w-full px-3 py-2 rounded-xl bg-surface-dim border border-border-card text-sm">
              <option v-for="l in landlords" :key="l.id" :value="l.id">
                {{ l.name }} ({{ l.email }})
              </option>
            </select>
          </div>

          <div class="grid grid-cols-2 gap-3">
            <div class="space-y-1">
              <label class="font-bold uppercase text-on-surface-variant block">Billing Month</label>
              <input v-model="form.billing_month" type="month" required class="w-full px-3 py-2 rounded-xl bg-surface-dim border border-border-card text-sm font-data-mono" />
            </div>
            <div class="space-y-1">
              <label class="font-bold uppercase text-on-surface-variant block">Amount (ZMW)</label>
              <input v-model.number="form.amount" type="number" min="1" step="0.01" required class="w-full px-3 py-2 rounded-xl bg-surface-dim border border-border-card text-sm font-data-mono" />
            </div>
          </div>

          <div class="grid grid-cols-2 gap-3">
            <div class="space-y-1">
              <label class="font-bold uppercase text-on-surface-variant block">Method</label>
              <select v-model="form.method" class="w-full px-3 py-2 rounded-xl bg-surface-dim border border-border-card text-sm">
                <option value="momo_mtn">MTN MoMo</option>
                <option value="momo_airtel">Airtel Money</option>
                <option value="momo_zamtel">Zamtel Kwacha</option>
                <option value="bank_transfer">Bank Transfer</option>
                <option value="cash">Cash</option>
              </select>
            </div>
            <div class="space-y-1">
              <label class="font-bold uppercase text-on-surface-variant block">Reference</label>
              <input v-model="form.reference" type="text" placeholder="Optional" class="w-full px-3 py-2 rounded-xl bg-surface-dim border border-border-card text-sm font-data-mono" />
            </div>
          </div>

          <label class="flex items-center gap-2.5 p-3 rounded-xl bg-primary-container/40 border border-primary/15 cursor-pointer">
            <input v-model="form.auto_unlock" type="checkbox" class="accent-primary w-4 h-4" />
            <span class="text-xs font-semibold text-on-surface">Auto-unlock landlord &amp; mark paid through end of month</span>
          </label>

          <div class="flex items-center justify-end gap-2 pt-2">
            <button type="button" @click="isRecordModalOpen = false" class="btn-pill-outline text-xs cursor-pointer">Cancel</button>
            <button type="submit" :disabled="isSubmitting" class="btn-pill-primary text-xs cursor-pointer disabled:opacity-60">
              {{ isSubmitting ? 'Saving...' : 'Save Payment' }}
            </button>
          </div>
        </form>
      </div>
    </div>
  </div>
</template>
