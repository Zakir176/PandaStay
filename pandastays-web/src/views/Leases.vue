<script setup>
import { ref, computed } from 'vue'
import { useStore } from '../lib/store'
import { getPropertyTerms } from '../lib/propertyTerminology'
import { openPrintReceipt } from '../lib/receiptPrinter.js'
import {
  formatLeaseDate,
  computeRenewalEndDate,
  getCurrentAcademicTermLabel,
  computeLeaseSummary,
  buildLeaseRenewalWhatsAppLink
} from '../lib/leaseDepositEngine.js'
import BentoSkeleton from '../components/BentoSkeleton.vue'

const { state, renewLeaseTenancy, endLeaseTenancy } = useStore()
const terms = computed(() => getPropertyTerms(state.currentProperty))

const statusFilter = ref('all') // 'all' | 'active' | 'ended'
const toastMessage = ref('')
const errorMessage = ref('')
const isSaving = ref(false)

// Renew Modal State
const renewTarget = ref(null)
const renewForm = ref({
  newEndDate: '',
  newRentAmount: ''
})

// End Tenancy Confirmation Modal State
const endTarget = ref(null)
const endDateInput = ref(new Date().toISOString().slice(0, 10))

const currentTermLabel = computed(() => getCurrentAcademicTermLabel())
const summary = computed(() => computeLeaseSummary(state.tenancies))

const filteredTenancies = computed(() => {
  if (statusFilter.value === 'active') {
    return state.tenancies.filter(t => t.status === 'active')
  }
  if (statusFilter.value === 'ended') {
    return state.tenancies.filter(t => t.status === 'ended')
  }
  return state.tenancies
})

const showToast = (msg) => {
  toastMessage.value = msg
  setTimeout(() => {
    toastMessage.value = ''
  }, 4000)
}

const printLeaseVoucher = (tenancy) => {
  openPrintReceipt({
    receipt_number: `LSE-${String(tenancy.id || '000000').slice(0, 8).toUpperCase()}`,
    tenant_name: tenancy.tenant_name,
    bed_label: tenancy.bed_label,
    amount: Number(tenancy.rent_amount || 0),
    paid_at: formatLeaseDate(tenancy.start_date),
    gateway_reference: tenancy.status === 'active' ? 'LEASE-CONTRACT-ACTIVE' : 'LEASE-CONTRACT-ENDED',
    method_label: `${tenancy.billing_cycle === 'semester' ? 'Semester' : 'Monthly'} Tenancy Agreement`,
    status: tenancy.status === 'active' ? 'ACTIVE LEASE' : 'ENDED LEASE'
  }, {
    type: 'LEASE',
    propertyName: state.currentProperty?.name || 'Boarding House'
  })
}

const sendRenewalWhatsApp = (tenancy) => {
  const url = buildLeaseRenewalWhatsAppLink({
    phone: tenancy.tenant_phone,
    tenantName: tenancy.tenant_name,
    propertyName: state.currentProperty?.name || 'our boarding house',
    bedLabel: tenancy.bed_label,
    currentEndDate: tenancy.end_date,
    monthlyRent: tenancy.rent_amount
  })
  if (url) {
    window.open(url, '_blank', 'noopener,noreferrer')
  }
}

const openRenewModal = (tenancy) => {
  errorMessage.value = ''
  renewTarget.value = tenancy
  renewForm.value = {
    newEndDate: computeRenewalEndDate({
      currentEndDate: tenancy.end_date,
      startDate: tenancy.start_date,
      months: 6
    }),
    newRentAmount: String(Number(tenancy.rent_amount || 0))
  }
}

const applyQuickMonths = (months) => {
  if (!renewTarget.value) return
  renewForm.value.newEndDate = computeRenewalEndDate({
    currentEndDate: renewTarget.value.end_date,
    startDate: renewTarget.value.start_date,
    months
  })
}

const confirmRenewLease = async () => {
  if (!renewTarget.value) return
  isSaving.value = true
  errorMessage.value = ''
  try {
    const target = renewTarget.value
    await renewLeaseTenancy(target.id, {
      newEndDate: renewForm.value.newEndDate,
      newRentAmount: Number(renewForm.value.newRentAmount)
    })
    renewTarget.value = null
    showToast(`Lease renewed for ${target.tenant_name} through ${formatLeaseDate(renewForm.value.newEndDate)}.`)
  } catch (err) {
    errorMessage.value = err?.message || 'Could not renew lease in Supabase.'
  } finally {
    isSaving.value = false
  }
}

const openEndModal = (tenancy) => {
  errorMessage.value = ''
  endTarget.value = tenancy
  endDateInput.value = new Date().toISOString().slice(0, 10)
}

const confirmEndLease = async () => {
  if (!endTarget.value) return
  isSaving.value = true
  errorMessage.value = ''
  try {
    const target = endTarget.value
    await endLeaseTenancy(target.id, target.bed_space_id, {
      endDate: endDateInput.value
    })
    endTarget.value = null
    showToast(`Tenancy ended for ${target.tenant_name}. ${target.bed_label} is now Vacant.`)
  } catch (err) {
    errorMessage.value = err?.message || 'Could not end tenancy in Supabase.'
  } finally {
    isSaving.value = false
  }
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
        <span class="material-symbols-outlined text-[18px]">event_repeat</span>
        <span>{{ toastMessage }}</span>
      </div>
    </transition>

    <!-- Header -->
    <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-outline-variant pb-4">
      <div>
        <div class="flex items-center gap-2 text-xs text-on-surface-variant mb-1 font-medium">
          <span>{{ state.currentProperty?.name || 'Your Property' }}</span>
          <span>&bull;</span>
          <span class="text-primary font-semibold">Lease Lifecycle Management</span>
        </div>
        <h2 class="text-2xl font-bold text-on-surface tracking-tight">
          {{ terms.isResidential ? 'Leases & Tenancy Renewals' : 'Semester & Lease Transitions' }}
        </h2>
        <p class="text-xs text-on-surface-variant mt-0.5">
          {{
            terms.isResidential
              ? 'Renew monthly, 6-month, or 12-month leases, record move-out dates, and release units back to Vacant in real time.'
              : 'Renew active leases, record move-out dates, and release bed-spaces back to Vacant in real time.'
          }}
        </p>
      </div>

      <div class="flex items-center gap-2.5 flex-wrap">
        <span class="badge-pill bg-primary-container text-primary text-xs font-data-mono font-semibold">
          {{ terms.isResidential ? 'Monthly / Annual Leases' : currentTermLabel }}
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

    <!-- Summary KPI Row -->
    <div class="grid grid-cols-1 sm:grid-cols-3 gap-4">
      <div class="card-bento-hero p-5 flex flex-col justify-between animate-bento-in animate-delay-1">
        <div>
          <div class="flex items-center justify-between text-white/80">
            <span class="text-xs font-bold uppercase tracking-wider text-white/75">Active Monthly Rent Roll</span>
            <span class="badge-pill bg-white/10 text-white border border-white/15 text-xs font-semibold">
              {{ summary.activeCount }} Active
            </span>
          </div>
          <p class="text-2xl font-bold font-data-mono text-white mt-2 tracking-tight">
            ZMW {{ summary.monthlyRentRoll.toLocaleString() }}
          </p>
        </div>
        <p class="text-[11px] text-white/70 mt-3 pt-2 border-t border-white/15">
          Contracted monthly rent across active {{ terms.unitPlural.toLowerCase() }}
        </p>
      </div>

      <div class="card-bento p-5 bg-surface flex flex-col justify-between border-t-3 border-t-tertiary animate-bento-in animate-delay-2">
        <div>
          <div class="flex items-center justify-between text-on-surface-variant">
            <span class="text-xs font-bold uppercase tracking-wider text-on-surface-muted">Expiring Within 30 Days</span>
            <span class="badge-pill bg-tertiary-container text-tertiary text-xs font-semibold">Renewal Queue</span>
          </div>
          <p class="text-2xl font-bold font-data-mono text-tertiary mt-2">
            {{ summary.expiringSoonCount }} {{ summary.expiringSoonCount === 1 ? 'Lease' : 'Leases' }}
          </p>
        </div>
        <p class="text-[11px] text-on-surface-variant mt-3 pt-2 border-t border-border-card">
          Use Renew or WhatsApp to confirm next-term stays
        </p>
      </div>

      <div class="card-bento p-5 bg-surface flex flex-col justify-between border-t-3 border-t-primary animate-bento-in animate-delay-3">
        <div>
          <div class="flex items-center justify-between text-on-surface-variant">
            <span class="text-xs font-bold uppercase tracking-wider text-on-surface-muted">Completed / Ended Leases</span>
            <span class="badge-pill bg-primary-container text-primary text-xs font-semibold">Archived</span>
          </div>
          <p class="text-2xl font-bold font-data-mono text-on-surface mt-2">
            {{ summary.endedCount }} {{ summary.endedCount === 1 ? 'Tenancy' : 'Tenancies' }}
          </p>
        </div>
        <p class="text-[11px] text-on-surface-variant mt-3 pt-2 border-t border-border-card">
          Historical move-outs retained for audit &amp; deposit tracking
        </p>
      </div>
    </div>

    <!-- Active & Historical Leases Table -->
    <div class="card-bento p-5.5 bg-surface border-border-card space-y-4 animate-bento-in animate-delay-2">
      <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-outline-variant pb-3">
        <div>
          <h3 class="font-bold text-sm text-on-surface">Student Leases &amp; Bed Allocations</h3>
          <p class="text-xs text-on-surface-variant">
            Ending a tenancy persists to Supabase and immediately marks the bed-space Vacant on the floorplan.
          </p>
        </div>

        <div class="flex items-center gap-1.5 bg-surface-container-low p-1 rounded-full border border-border-card self-start sm:self-auto">
          <button
            v-for="tab in [
              { id: 'all', label: `All (${summary.totalCount})` },
              { id: 'active', label: `Active (${summary.activeCount})` },
              { id: 'ended', label: `Ended (${summary.endedCount})` }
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
          <span class="material-symbols-outlined text-[22px]">description</span>
        </div>
        <p class="text-sm font-bold text-on-surface">No leases match this view yet</p>
        <p class="text-xs text-on-surface-variant">
          Assign a student to a bed-space on the Rooms floorplan to create their live tenancy record.
        </p>
      </div>

      <!-- Desktop Table View -->
      <div v-else class="hidden md:block overflow-x-auto">
        <table class="w-full text-left text-xs border-collapse">
          <thead>
            <tr class="border-b border-outline-variant text-[10px] uppercase font-bold text-on-surface-variant bg-surface-container-low/60">
              <th class="py-2.5 px-3">Student Tenant</th>
              <th class="py-2.5 px-3">Bed Allocation</th>
              <th class="py-2.5 px-3">Start Date</th>
              <th class="py-2.5 px-3">End Date</th>
              <th class="py-2.5 px-3">Rent / Month</th>
              <th class="py-2.5 px-3">Tenancy Status</th>
              <th class="py-2.5 px-3 text-right">Lease Actions</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-outline-variant/60">
            <tr
              v-for="tenancy in filteredTenancies"
              :key="tenancy.id"
              class="hover:bg-surface-container-low/40 transition-colors"
            >
              <td class="py-3 px-3">
                <p class="font-semibold text-on-surface">{{ tenancy.tenant_name }}</p>
                <p v-if="tenancy.tenant_phone" class="text-[11px] font-data-mono text-on-surface-variant">
                  {{ tenancy.tenant_phone }}
                </p>
              </td>
              <td class="py-3 px-3 text-on-surface font-medium">
                {{ tenancy.bed_label }}
              </td>
              <td class="py-3 px-3 font-data-mono text-on-surface-variant">
                {{ formatLeaseDate(tenancy.start_date) }}
              </td>
              <td class="py-3 px-3 font-data-mono text-on-surface-variant">
                {{ formatLeaseDate(tenancy.end_date) }}
              </td>
              <td class="py-3 px-3 font-data-mono font-bold text-on-surface">
                ZMW {{ Number(tenancy.rent_amount || 0).toLocaleString() }}
              </td>
              <td class="py-3 px-3">
                <span
                  class="badge-pill text-[10px]"
                  :class="tenancy.status === 'active' ? 'bg-primary-container text-primary font-semibold' : 'bg-surface-container text-on-surface-variant'"
                >
                  <span class="w-1.5 h-1.5 rounded-full" :class="tenancy.status === 'active' ? 'bg-primary' : 'bg-outline'"></span>
                  <span>{{ tenancy.status === 'active' ? 'Active Lease' : 'Ended (Vacated)' }}</span>
                </span>
              </td>
              <td class="py-3 px-3 text-right whitespace-nowrap space-x-1.5">
                <button
                  @click="printLeaseVoucher(tenancy)"
                  class="px-2.5 py-1 text-xs text-on-surface bg-surface-container hover:bg-surface-container-high border border-border-card rounded-sm transition-colors font-medium inline-flex items-center gap-1 cursor-pointer"
                  title="Print / Save Official Lease PDF"
                >
                  <span class="material-symbols-outlined text-[14px] text-primary">download</span>
                  <span>PDF</span>
                </button>
                <button
                  v-if="tenancy.status === 'active' && tenancy.tenant_phone"
                  @click="sendRenewalWhatsApp(tenancy)"
                  class="px-2.5 py-1 text-xs text-primary bg-surface border border-primary/30 hover:bg-primary-container rounded-sm transition-colors font-medium inline-flex items-center gap-1 cursor-pointer"
                  title="Send Renewal Notice via WhatsApp"
                >
                  <span class="material-symbols-outlined text-[14px]">chat</span>
                  <span>WhatsApp</span>
                </button>
                <button
                  v-if="tenancy.status === 'active'"
                  @click="openRenewModal(tenancy)"
                  class="px-2.5 py-1 text-xs text-primary bg-primary-container hover:bg-primary hover:text-on-primary rounded-sm transition-colors font-medium cursor-pointer"
                >
                  Renew
                </button>
                <button
                  v-if="tenancy.status === 'active'"
                  @click="openEndModal(tenancy)"
                  class="px-2.5 py-1 text-xs text-error bg-error-container hover:bg-error hover:text-on-error rounded-sm transition-colors font-medium cursor-pointer"
                >
                  End Tenancy
                </button>
                <span v-else class="text-on-surface-variant text-[11px] italic ml-1">
                  Bed Released
                </span>
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      <!-- Mobile Lease Cards View (< 768px) -->
      <div v-if="filteredTenancies.length > 0" class="block md:hidden space-y-3">
        <div
          v-for="tenancy in filteredTenancies"
          :key="tenancy.id"
          class="p-4 rounded-xl bg-surface-container-low border border-border-card space-y-3 shadow-2xs"
        >
          <div class="flex items-center justify-between gap-2">
            <span class="font-bold text-xs text-on-surface">{{ tenancy.tenant_name }}</span>
            <span
              class="badge-pill text-[10px]"
              :class="tenancy.status === 'active' ? 'bg-primary-container text-primary font-semibold' : 'bg-surface-container text-on-surface-variant'"
            >
              <span class="w-1.5 h-1.5 rounded-full" :class="tenancy.status === 'active' ? 'bg-primary' : 'bg-outline'"></span>
              <span>{{ tenancy.status === 'active' ? 'Active' : 'Ended' }}</span>
            </span>
          </div>

          <div class="grid grid-cols-2 gap-2 text-xs">
            <div>
              <span class="text-[9px] uppercase font-bold text-on-surface-muted block">Allocation</span>
              <span class="font-medium text-on-surface">{{ tenancy.bed_label }}</span>
            </div>
            <div class="text-right">
              <span class="text-[9px] uppercase font-bold text-on-surface-muted block">Monthly Rent</span>
              <span class="font-data-mono font-bold text-on-surface">
                ZMW {{ Number(tenancy.rent_amount || 0).toLocaleString() }}
              </span>
            </div>
            <div class="col-span-2 text-[11px] text-on-surface-variant font-data-mono">
              Term: {{ formatLeaseDate(tenancy.start_date) }} &ndash; {{ formatLeaseDate(tenancy.end_date) }}
            </div>
          </div>

          <div class="pt-2 border-t border-border-card/60 flex flex-wrap items-center gap-2">
            <button
              @click="printLeaseVoucher(tenancy)"
              class="flex-1 py-1.5 px-3 text-xs text-on-surface bg-surface-container hover:bg-surface-container-high border border-border-card rounded-full font-medium inline-flex items-center justify-center gap-1 cursor-pointer"
            >
              <span class="material-symbols-outlined text-[14px] text-primary">download</span>
              <span>Lease PDF</span>
            </button>
            <button
              v-if="tenancy.status === 'active' && tenancy.tenant_phone"
              @click="sendRenewalWhatsApp(tenancy)"
              class="py-1.5 px-3 text-xs text-primary bg-surface border border-primary/30 rounded-full font-medium cursor-pointer"
            >
              WhatsApp
            </button>
            <button
              v-if="tenancy.status === 'active'"
              @click="openRenewModal(tenancy)"
              class="py-1.5 px-3 text-xs text-primary bg-primary-container hover:bg-primary hover:text-on-primary rounded-full font-medium cursor-pointer"
            >
              Renew
            </button>
            <button
              v-if="tenancy.status === 'active'"
              @click="openEndModal(tenancy)"
              class="py-1.5 px-3 text-xs text-error bg-error-container hover:bg-error hover:text-on-error rounded-full font-medium cursor-pointer"
            >
              End
            </button>
          </div>
        </div>
      </div>
    </div>

    <!-- Renew Lease Modal -->
    <div v-if="renewTarget" class="fixed inset-0 z-50 flex items-center justify-center p-4 bg-hero-dark/55 backdrop-blur-xs">
      <div class="card-bento bg-surface w-full max-w-md p-6 space-y-4 shadow-2xl border border-outline">
        <div class="flex items-center justify-between border-b border-border-card pb-3">
          <div>
            <h3 class="text-base font-bold text-on-surface">Renew Student Lease</h3>
            <p class="text-xs text-on-surface-variant">{{ renewTarget.tenant_name }} &bull; {{ renewTarget.bed_label }}</p>
          </div>
          <button @click="renewTarget = null" class="text-on-surface-variant hover:text-on-surface cursor-pointer">
            <span class="material-symbols-outlined text-[20px]">close</span>
          </button>
        </div>

        <div class="space-y-3 text-xs">
          <div>
            <span class="block text-[11px] font-bold uppercase text-on-surface-muted mb-1.5">Quick Extension</span>
            <div class="grid grid-cols-3 gap-2">
              <button @click="applyQuickMonths(4)" type="button" class="py-1.5 px-2.5 rounded-lg bg-surface-container hover:bg-primary-container hover:text-primary font-semibold border border-border-card cursor-pointer">+4 Months</button>
              <button @click="applyQuickMonths(6)" type="button" class="py-1.5 px-2.5 rounded-lg bg-surface-container hover:bg-primary-container hover:text-primary font-semibold border border-border-card cursor-pointer">+6 Months</button>
              <button @click="applyQuickMonths(12)" type="button" class="py-1.5 px-2.5 rounded-lg bg-surface-container hover:bg-primary-container hover:text-primary font-semibold border border-border-card cursor-pointer">+12 Months</button>
            </div>
          </div>

          <div>
            <label class="block text-[11px] font-bold uppercase text-on-surface-muted mb-1">New Lease End Date</label>
            <input
              v-model="renewForm.newEndDate"
              type="date"
              class="w-full px-3 py-2 rounded-lg border border-outline bg-surface-container-low text-on-surface font-data-mono text-xs focus:outline-none focus:border-primary"
            />
          </div>

          <div>
            <label class="block text-[11px] font-bold uppercase text-on-surface-muted mb-1">Monthly Rent (ZMW)</label>
            <input
              v-model="renewForm.newRentAmount"
              type="number"
              min="1"
              step="50"
              class="w-full px-3 py-2 rounded-lg border border-outline bg-surface-container-low text-on-surface font-data-mono text-xs focus:outline-none focus:border-primary"
            />
          </div>
        </div>

        <div class="flex items-center justify-end gap-2 pt-2 border-t border-border-card">
          <button @click="renewTarget = null" :disabled="isSaving" class="btn-pill-outline text-xs py-2 px-4 cursor-pointer">
            Cancel
          </button>
          <button @click="confirmRenewLease" :disabled="isSaving || !renewForm.newEndDate" class="btn-pill-primary text-xs py-2 px-5 cursor-pointer disabled:opacity-60">
            {{ isSaving ? 'Saving...' : 'Save Renewal' }}
          </button>
        </div>
      </div>
    </div>

    <!-- End Tenancy Confirmation Modal -->
    <div v-if="endTarget" class="fixed inset-0 z-50 flex items-center justify-center p-4 bg-hero-dark/55 backdrop-blur-xs">
      <div class="card-bento bg-surface w-full max-w-md p-6 space-y-4 shadow-2xl border border-error/30">
        <div class="flex items-center justify-between border-b border-border-card pb-3">
          <div>
            <h3 class="text-base font-bold text-error">End Tenancy &amp; Release Bed</h3>
            <p class="text-xs text-on-surface-variant">{{ endTarget.tenant_name }} &bull; {{ endTarget.bed_label }}</p>
          </div>
          <button @click="endTarget = null" class="text-on-surface-variant hover:text-on-surface cursor-pointer">
            <span class="material-symbols-outlined text-[20px]">close</span>
          </button>
        </div>

        <div class="p-3 rounded-xl bg-error-container/40 border border-error/20 text-xs text-on-surface leading-relaxed">
          Ending this tenancy marks the lease as <strong>Ended</strong> in Supabase and immediately releases
          <strong>{{ endTarget.bed_label }}</strong> back to <strong>Vacant</strong> on your floorplan. Existing payment and deposit history are preserved.
        </div>

        <div>
          <label class="block text-[11px] font-bold uppercase text-on-surface-muted mb-1">Move-Out Date</label>
          <input
            v-model="endDateInput"
            type="date"
            class="w-full px-3 py-2 rounded-lg border border-outline bg-surface-container-low text-on-surface font-data-mono text-xs focus:outline-none focus:border-primary"
          />
        </div>

        <div class="flex items-center justify-end gap-2 pt-2 border-t border-border-card">
          <button @click="endTarget = null" :disabled="isSaving" class="btn-pill-outline text-xs py-2 px-4 cursor-pointer">
            Keep Active
          </button>
          <button
            @click="confirmEndLease"
            :disabled="isSaving"
            class="px-5 py-2 rounded-full bg-error text-white text-xs font-semibold hover:opacity-90 transition-opacity cursor-pointer disabled:opacity-60"
          >
            {{ isSaving ? 'Ending...' : 'Confirm Move-Out' }}
          </button>
        </div>
      </div>
    </div>
  </div>
</template>
