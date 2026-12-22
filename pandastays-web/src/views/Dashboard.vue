<script setup>
import { ref, computed, onMounted, onUnmounted, defineAsyncComponent } from 'vue'
import { useRouter } from 'vue-router'
import { useStore, roomsWithBeds, occupancyStats, topPriorityReport, termProgress } from '../lib/store'
import { useAuth } from '../lib/auth'
import { getPropertyTerms } from '../lib/propertyTerminology'
import { BedGrid, RecordPaymentModal, AssignTenantModal, AnimatedNumber, BentoSkeleton } from '../components'
import { formatCurrency, getInitials, formatNRC } from '../utils/formatters'

const HospitalityDashboard = defineAsyncComponent(() => import('./HospitalityDashboard.vue'))
const StaffHospitalityDashboard = defineAsyncComponent(() => import('./StaffHospitalityDashboard.vue'))

const router = useRouter()
const { state, triggerWhatsAppReminder } = useStore()
const { currentRole } = useAuth()
const propertyTerms = computed(() => getPropertyTerms(state.currentProperty))

const isPaymentModalOpen = ref(false)
const selectedBed = ref(null)
const selectedRoom = ref(null)
const isAssignModalOpen = ref(false)
const reminderNotification = ref(null)

const detectedTimeZone = ref(
  typeof Intl !== 'undefined' ? Intl.DateTimeFormat().resolvedOptions().timeZone || 'Africa/Lusaka' : 'Africa/Lusaka'
)

const locationLabel = computed(() => {
  try {
    const tz = detectedTimeZone.value
    const city = tz.split('/').pop()?.replace(/_/g, ' ') || 'Local'
    const parts = new Intl.DateTimeFormat('en-US', { timeZoneName: 'short' }).formatToParts(new Date())
    const tzAbbr = parts.find(p => p.type === 'timeZoneName')?.value || ''
    return `${city} Local Time ${tzAbbr ? `(${tzAbbr})` : ''}`.trim()
  } catch (e) {
    return 'Local Time'
  }
})

const getFormattedTime = () => {
  return new Date().toLocaleTimeString(undefined, { 
    hour: '2-digit', 
    minute: '2-digit', 
    second: '2-digit',
    hour12: false
  })
}

const currentTime = ref(getFormattedTime())

let timerInterval = null
onMounted(() => {
  currentTime.value = getFormattedTime()
  timerInterval = setInterval(() => {
    currentTime.value = getFormattedTime()
  }, 1000)
})

onUnmounted(() => {
  if (timerInterval) clearInterval(timerInterval)
})

const openPaymentModal = () => {
  isPaymentModalOpen.value = true
}

const closePaymentModal = () => {
  isPaymentModalOpen.value = false
}

const handleSelectBed = ({ bed, room }) => {
  if (bed.status === 'vacant' || bed.status === 'reserved') {
    selectedBed.value = bed
    selectedRoom.value = room
    isAssignModalOpen.value = true
  } else if (bed.tenantId) {
    router.push(`/app/tenants/${bed.tenantId}`)
  } else {
    router.push('/app/rooms')
  }
}

const sendReminder = async (tenant) => {
  await triggerWhatsAppReminder(tenant)
  reminderNotification.value = `WhatsApp reminder opened & logged for ${tenant.name} (${tenant.phone || 'registered phone'})`
  setTimeout(() => {
    reminderNotification.value = null
  }, 4000)
}

// Critical Overdue Tenant for Reminders Spotlight Card (highest overdue days / balance first)
const primaryOverdueTenant = computed(() => {
  const overdueBeds = state.bedSpaces
    .filter(b => b.status === 'occupied' && (b.paymentStatus === 'overdue' || (b.balanceDue || 0) > 0) && b.tenantName)
    .sort((a, b) => (b.daysOverdue || 0) - (a.daysOverdue || 0) || (b.balanceDue || 0) - (a.balanceDue || 0))

  const overdueBed = overdueBeds[0]
  if (!overdueBed) return null
  const tenant = state.tenants.find(t => t.id === overdueBed.tenantId || t.name === overdueBed.tenantName)
  return {
    id: tenant?.id || overdueBed.tenantId,
    tenancy_id: tenant?.tenancy_id || null,
    name: overdueBed.tenantName,
    phone: tenant?.phone || '',
    bedLabel: overdueBed.label,
    bed_label: overdueBed.label,
    balanceDue: Number(overdueBed.balanceDue || overdueBed.overdueAmount || 0),
    daysOverdue: Number(overdueBed.daysOverdue || 0),
    nextDueDate: overdueBed.nextDueDate || null
  }
})

// Recent collections stream (max 5)
const recentPayments = computed(() => {
  return state.payments.slice(0, 5)
})

// Active roster tenants (strictly allocated tenants with active leases)
const activeRosterTenants = computed(() => {
  return state.tenants.filter(t => t.tenancy_id || t.bed_id || t.status === 'active').slice(0, 4)
})
</script>

<template>
  <StaffHospitalityDashboard v-if="!state.isLoading && propertyTerms.isHospitality && currentRole === 'staff'" />
  <HospitalityDashboard v-else-if="!state.isLoading && propertyTerms.isHospitality" />
  <BentoSkeleton v-else-if="state.isLoading" variant="dashboard" />
  <div v-else class="space-y-6">
    <!-- Live Toast Alert for WhatsApp Reminders -->
    <transition enter-active-class="transition duration-200 ease-out" enter-from-class="opacity-0 -translate-y-2" enter-to-class="opacity-100 translate-y-0" leave-active-class="transition duration-150 ease-in" leave-from-class="opacity-100 translate-y-0" leave-to-class="opacity-0 -translate-y-2">
      <div 
        v-if="reminderNotification" 
        class="fixed top-20 left-4 right-4 sm:left-auto sm:right-6 z-50 flex items-center gap-3 px-4 py-3 bg-primary text-white rounded-2xl sm:rounded-full shadow-lg text-xs font-semibold border border-white/20"
      >
        <span class="material-symbols-outlined text-[18px]">chat</span>
        <span>{{ reminderNotification }}</span>
      </div>
    </transition>

    <!-- Payment Modal Component -->
    <RecordPaymentModal 
      :is-open="isPaymentModalOpen" 
      @close="closePaymentModal" 
    />

    <!-- Assign / Reserve Bed Modal -->
    <AssignTenantModal
      :is-open="isAssignModalOpen"
      :bed="selectedBed"
      :room="selectedRoom"
      @close="isAssignModalOpen = false"
    />

    <!-- Dashboard Property Banner -->
    <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-2 animate-bento-in">
      <div>
        <div class="flex items-center gap-2 text-xs text-on-surface-variant font-medium mb-1">
          <span class="font-semibold text-primary">Property Overview</span>
          <span>&bull;</span>
          <span>Monthly Operations</span>
        </div>
        <h1 class="text-2xl font-bold text-on-surface tracking-tight">
          {{ state.currentProperty?.name || 'Your Boarding House' }}
        </h1>
        <p class="text-xs text-on-surface-variant mt-0.5">
          {{ state.currentProperty?.address || 'Create your property to start managing rooms and bed-spaces' }} &bull; Student Boarding House
        </p>
      </div>

      <div class="flex items-center gap-2.5">
        <button 
          @click="openPaymentModal"
          class="btn-pill-primary transition-all duration-200 hover:scale-[1.02] active:scale-[0.98]"
        >
          <span class="material-symbols-outlined text-[16px]">add_card</span>
          <span>Record Payment</span>
        </button>
      </div>
    </div>

    <!-- ==================================================================== -->
    <!-- TIER 1: 4-COLUMN BENTO KPI ROW (WITH INVERTED HERO CARD)              -->
    <!-- ==================================================================== -->
    <div class="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
      <!-- 1. Hero Inverted Card: Total Rent Collected -->
      <div
        @click="router.push('/app/financials')"
        role="button"
        tabindex="0"
        @keydown.enter="router.push('/app/financials')"
        class="card-bento-hero p-5 flex flex-col justify-between group animate-bento-in cursor-pointer hover:-translate-y-0.5 transition-all"
      >
        <div>
          <div class="flex items-center justify-between text-white/80">
            <span class="text-xs font-bold uppercase tracking-wider">Total Revenue</span>
            <router-link to="/app/financials" class="btn-circle-action" title="View Financial Ledger">
              <span class="material-symbols-outlined text-[18px]">north_east</span>
            </router-link>
          </div>
          <div class="mt-3">
            <span class="text-3xl font-bold font-data-mono text-white tracking-tight">
              <AnimatedNumber :value="occupancyStats.totalRentCollected" prefix="K" :duration="1400" />
            </span>
          </div>
        </div>
        <div class="mt-4 pt-3 border-t border-white/15 flex items-center justify-between text-xs text-white/80">
          <span class="flex items-center gap-1.5 text-xs font-medium">
            <span class="w-1.5 h-1.5 rounded-full bg-primary-accent animate-pulse"></span>
            {{ state.payments.length }} Collections recorded
          </span>
        </div>
      </div>

      <!-- 2. Standard Bento Card: Occupancy Rate -->
      <div
        @click="router.push('/app/rooms')"
        role="button"
        tabindex="0"
        @keydown.enter="router.push('/app/rooms')"
        class="card-bento p-5 flex flex-col justify-between group animate-bento-in animate-delay-1 cursor-pointer hover:-translate-y-0.5"
      >
        <div>
          <div class="flex items-center justify-between text-on-surface-variant">
            <span class="text-xs font-bold uppercase tracking-wider text-on-surface-muted">Occupancy Rate</span>
            <router-link to="/app/rooms" class="btn-circle-action-light" title="Manage Rooms & Beds">
              <span class="material-symbols-outlined text-[18px]">north_east</span>
            </router-link>
          </div>
          <div class="flex flex-wrap items-baseline gap-2 mt-3">
            <span class="text-2xl sm:text-3xl font-bold font-data-mono text-on-surface">
              <AnimatedNumber :value="occupancyStats.percentage" suffix="%" :duration="1200" />
            </span>
            <span class="badge-pill bg-primary-container text-primary text-xs font-semibold">
              <AnimatedNumber :value="occupancyStats.occupiedBeds" :duration="1000" />/{{ occupancyStats.totalBeds }} Beds
            </span>
          </div>
        </div>
        <div class="mt-4 pt-3 border-t border-border-card flex items-center justify-between text-xs text-on-surface-variant">
          <span>
            <AnimatedNumber :value="occupancyStats.vacantBeds" :duration="900" /> vacant bed space available
          </span>
          <router-link to="/app/rooms" class="text-primary hover:underline text-xs font-semibold">Assign &rarr;</router-link>
        </div>
      </div>

      <!-- 3. Standard Bento Card: Overdue Rent -->
      <div
        @click="router.push('/app/financials')"
        role="button"
        tabindex="0"
        @keydown.enter="router.push('/app/financials')"
        class="card-bento p-5 flex flex-col justify-between group animate-bento-in animate-delay-2 cursor-pointer hover:-translate-y-0.5"
      >
        <div>
          <div class="flex items-center justify-between text-on-surface-variant">
            <span class="text-xs font-bold uppercase tracking-wider text-error">Overdue Balance</span>
            <router-link to="/app/financials" class="btn-circle-action-light" title="View Overdue Accounts">
              <span class="material-symbols-outlined text-[18px]">north_east</span>
            </router-link>
          </div>
          <div class="flex flex-wrap items-baseline gap-2 mt-3">
            <span class="text-2xl sm:text-3xl font-bold font-data-mono text-error">
              <AnimatedNumber :value="occupancyStats.overdueRent" prefix="K" :duration="1300" />
            </span>
            <span class="badge-pill bg-error-container text-error text-xs font-semibold">
              <AnimatedNumber :value="occupancyStats.overdueTenantCount" :duration="800" /> {{ occupancyStats.overdueTenantCount === 1 ? 'Tenant' : 'Tenants' }} Overdue
            </span>
          </div>
        </div>
        <div class="mt-4 pt-3 border-t border-border-card flex items-center justify-between text-xs text-on-surface-variant">
          <span class="text-on-surface-variant font-medium">Automated reminders not active yet</span>
          <button 
            disabled
            class="text-on-surface-variant/40 cursor-not-allowed text-xs font-bold"
            title="Automated dispatch requires background reminder service"
          >
            Dispatch &rarr;
          </button>
        </div>
      </div>

      <!-- 4. Standard Bento Card: Maintenance Reports -->
      <div
        @click="router.push('/app/maintenance')"
        role="button"
        tabindex="0"
        @keydown.enter="router.push('/app/maintenance')"
        class="card-bento p-5 flex flex-col justify-between group animate-bento-in animate-delay-3 cursor-pointer hover:-translate-y-0.5"
      >
        <div>
          <div class="flex items-center justify-between text-on-surface-variant">
            <span class="text-xs font-bold uppercase tracking-wider text-on-surface-muted">Active Repairs</span>
            <router-link to="/app/maintenance" class="btn-circle-action-light" title="View Tickets">
              <span class="material-symbols-outlined text-[18px]">north_east</span>
            </router-link>
          </div>
          <div class="flex flex-wrap items-baseline gap-2 mt-3">
            <span class="text-2xl sm:text-3xl font-bold font-data-mono text-on-surface">
              <AnimatedNumber :value="state.reports.filter(r => r.status !== 'resolved').length" :duration="900" />
            </span>
            <span class="badge-pill bg-tertiary-container text-tertiary text-xs font-semibold">
              Priority Queue
            </span>
          </div>
        </div>
        <div class="mt-4 pt-3 border-t border-border-card flex items-center justify-between text-xs text-on-surface-variant">
          <span class="truncate">
            {{ topPriorityReport ? `Priority #1: ${topPriorityReport.category}` : 'No open tickets' }}
          </span>
          <router-link to="/app/maintenance" class="text-primary hover:underline text-xs font-semibold">Tickets &rarr;</router-link>
        </div>
      </div>
    </div>

    <!-- ==================================================================== -->
    <!-- TIER 2: ASYMMETRIC 2 : 1 : 1 BENTO GRID                              -->
    <!-- ==================================================================== -->
    <div class="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
      <!-- Col 1 (Span 2): Centerpiece Architectural Bed-Grid Floorplan -->
      <div class="card-bento overflow-visible! p-4 sm:p-5 md:col-span-2 flex flex-col justify-between animate-bento-in animate-delay-4">
        <BedGrid 
          :rooms="roomsWithBeds" 
          title="Architectural Bed-Space Floorplan" 
          :compact="true"
          @select-bed="handleSelectBed"
        />
      </div>

      <!-- Col 2 (Span 1): Overdue Rent Chaser Spotlight -->
      <div class="card-bento p-5 flex flex-col justify-between animate-bento-in animate-delay-5">
        <template v-if="primaryOverdueTenant">
          <div>
            <div class="flex items-center justify-between pb-3 border-b border-border-card">
              <span class="text-xs font-bold uppercase tracking-wider text-on-surface-muted">Overdue Chaser</span>
              <span class="badge-pill bg-error-container text-error text-xs font-semibold">
                Urgent Alert
              </span>
            </div>

            <div class="mt-4 space-y-3">
              <div>
                <p class="text-sm font-bold text-on-surface">{{ primaryOverdueTenant.name }}</p>
                <p class="text-xs text-on-surface-variant mt-0.5">
                  {{ primaryOverdueTenant.bedLabel }} &bull; {{ state.currentProperty?.name || 'Boarding House' }}
                </p>
              </div>

              <div class="p-3 bg-surface-dim rounded-xl border border-border-card space-y-1.5">
                <div class="flex items-center justify-between text-xs">
                  <span class="text-on-surface-variant font-medium">Outstanding Rent:</span>
                  <span class="font-data-mono font-bold text-error">
                    <AnimatedNumber :value="primaryOverdueTenant.balanceDue" prefix="K" :duration="1200" />
                  </span>
                </div>
                <div v-if="primaryOverdueTenant.daysOverdue > 0" class="flex items-center justify-between text-xs text-on-surface-muted">
                  <span>Grace Period Expired:</span>
                  <span class="font-semibold text-error">{{ primaryOverdueTenant.daysOverdue }} days ago</span>
                </div>
              </div>

              <p class="text-xs text-on-surface-variant leading-relaxed">
                Send a rent reminder with payment details to <span class="font-mono font-medium">{{ primaryOverdueTenant.phone || 'registered phone' }}</span>.
              </p>
            </div>
          </div>

          <div class="pt-4 mt-4 border-t border-border-card">
            <button 
              @click="sendReminder(primaryOverdueTenant)"
              class="btn-pill-primary w-full justify-center text-xs sm:text-sm transition-all duration-200 hover:scale-[1.01] active:scale-[0.99]"
            >
              <span class="material-symbols-outlined text-[16px]">send</span>
              <span>Send WhatsApp Chaser</span>
            </button>
          </div>
        </template>

        <template v-else>
          <div class="flex flex-col h-full justify-between">
            <div class="flex items-center justify-between pb-3 border-b border-border-card">
              <span class="text-xs font-bold uppercase tracking-wider text-on-surface-muted">Overdue Chaser</span>
              <span class="badge-pill bg-primary-container text-primary text-xs font-semibold">
                All Clear
              </span>
            </div>

            <div class="my-auto py-6 text-center space-y-2">
              <div class="w-11 h-11 rounded-2xl bg-primary-container/60 text-primary flex items-center justify-center mx-auto">
                <span class="material-symbols-outlined text-[22px]">verified</span>
              </div>
              <p class="text-sm font-bold text-on-surface">No overdue balances</p>
              <p class="text-xs text-on-surface-variant leading-relaxed">
                Overdue tenants will appear here automatically once rent charges pass their due date.
              </p>
            </div>

            <div class="pt-3 border-t border-border-card text-center">
              <router-link to="/app/financials" class="text-xs font-semibold text-primary hover:underline">
                View Financial Ledger &rarr;
              </router-link>
            </div>
          </div>
        </template>
      </div>

      <!-- Col 3 (Span 1): Recent Lenco MoMo Collections Feed (Modeled on Fernly Project List) -->
      <div class="card-bento p-5 flex flex-col justify-between animate-bento-in animate-delay-6">
        <div>
          <div class="flex items-center justify-between pb-3 border-b border-border-card">
            <span class="text-xs font-bold uppercase tracking-wider text-on-surface-muted">Recent Collections</span>
            <router-link to="/app/financials" class="text-primary hover:underline text-xs font-semibold">Ledger &rarr;</router-link>
          </div>

          <div class="mt-3.5 space-y-2.5">
            <div 
              v-for="payment in recentPayments" 
              :key="payment.id"
              class="flex items-center justify-between p-2 rounded-xl hover:bg-surface-dim transition-colors border border-transparent hover:border-border-card"
            >
              <div class="flex items-center gap-2.5 min-w-0">
                <div 
                  class="w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold shrink-0"
                  :class="{
                    'bg-yellow-400/20 text-yellow-700': payment.method === 'momo_mtn',
                    'bg-red-500/20 text-red-600': payment.method === 'momo_airtel',
                    'bg-green-500/20 text-green-700': payment.method === 'momo_zamtel',
                    'bg-primary-container text-primary': !payment.method?.startsWith('momo')
                  }"
                >
                  <span class="material-symbols-outlined text-[15px]">
                    {{ payment.method === 'cash' ? 'payments' : 'smartphone' }}
                  </span>
                </div>
                <div class="min-w-0">
                  <p class="text-xs font-semibold text-on-surface truncate leading-tight">{{ payment.tenant_name }}</p>
                  <p class="text-xs text-on-surface-variant truncate mt-0.5">{{ payment.bed_label }} &bull; {{ payment.method_label || 'MoMo' }}</p>
                </div>
              </div>
              <div class="text-right shrink-0 pl-2">
                <p class="font-data-mono font-bold text-xs text-primary leading-tight">K{{ payment.amount?.toLocaleString() }}</p>
                <p class="text-xs text-on-surface-muted font-mono">{{ payment.receipt_number }}</p>
              </div>
            </div>
          </div>
        </div>

        <div class="pt-3 border-t border-border-card mt-2 text-center">
          <p class="text-xs text-on-surface-muted font-medium">All collections reconciled against Lenco API</p>
        </div>
      </div>
    </div>

    <!-- ==================================================================== -->
    <!-- TIER 3: ASYMMETRIC 2 : 1 : 1 BENTO GRID                              -->
    <!-- ==================================================================== -->
    <div class="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
      <!-- Col 1 (Span 2): Tenants & Bed Occupants Table (Modeled on Fernly Team Card) -->
      <div class="card-bento p-4 sm:p-5 md:col-span-2 flex flex-col justify-between animate-bento-in animate-delay-5">
        <div>
          <div class="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-border-card">
            <div>
              <h3 class="font-bold text-base text-on-surface">Active Tenant Roster</h3>
              <p class="text-xs text-on-surface-variant">Allocated bed spaces and verification status</p>
            </div>
            <router-link to="/app/rooms" class="btn-pill-outline text-xs py-1.5 px-3 shrink-0">
              <span class="material-symbols-outlined text-[15px]">person_add</span>
              <span>Onboard Tenant</span>
            </router-link>
          </div>

          <div class="divide-y divide-border-card/60 mt-2">
            <div 
              v-for="tenant in activeRosterTenants" 
              :key="tenant.id"
              class="py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 sm:gap-3 hover:bg-surface-dim/40 px-2 rounded-xl transition-colors"
            >
              <div class="flex items-center gap-3 min-w-0">
                <div class="w-8 h-8 rounded-full bg-primary-container text-primary font-bold text-xs flex items-center justify-center shrink-0 shadow-xs">
                  {{ getInitials(tenant.name) }}
                </div>
                <div class="min-w-0">
                  <p class="text-sm font-bold text-on-surface leading-tight truncate">{{ tenant.name }}</p>
                  <p class="text-xs text-on-surface-variant truncate mt-0.5">{{ tenant.phone }} &bull; ID: {{ formatNRC(tenant.id_number) }}</p>
                </div>
              </div>

              <div class="flex flex-wrap items-center gap-1.5 sm:gap-2 shrink-0 pl-11 sm:pl-0">
                <span class="badge-pill bg-surface-dim text-on-surface-variant border border-border-card text-xs">
                  {{ tenant.bed_label || 'Assigned' }}
                </span>
                <span 
                  class="badge-pill text-xs"
                  :class="{
                    'bg-primary-container text-primary border border-primary/20': tenant.status === 'active',
                    'bg-error-container text-error border border-error/20': tenant.status === 'overdue',
                    'bg-tertiary-container text-tertiary border border-tertiary/20': tenant.status !== 'active' && tenant.status !== 'overdue'
                  }"
                >
                  {{ tenant.status === 'active' ? 'Active Lease' : tenant.status }}
                </span>
              </div>
            </div>
          </div>
        </div>

        <div class="pt-3 border-t border-border-card mt-3 flex items-center justify-between text-xs text-on-surface-variant">
          <span>Showing {{ Math.min(4, state.tenants.length) }} of {{ state.tenants.length }} tenants</span>
          <router-link to="/app/tenants" class="text-primary hover:underline font-semibold text-xs">View All Tenants &rarr;</router-link>
        </div>
      </div>

      <!-- Col 2 (Span 1): Semester Term Progress Radial Half-Donut Gauge (Modeled on Fernly Gauge) -->
      <div class="card-bento p-5 flex flex-col justify-between animate-bento-in animate-delay-6">
        <div>
          <div class="flex items-center justify-between pb-3 border-b border-border-card">
            <span class="text-xs font-bold uppercase tracking-wider text-on-surface-muted">Semester 1 Progress</span>
            <span class="badge-pill bg-primary-container text-primary text-xs font-semibold">Term 2026</span>
          </div>

          <!-- Half-Donut SVG Gauge Visual -->
          <div class="flex flex-col items-center justify-center my-4">
            <div class="relative w-40 h-24 flex items-end justify-center">
              <svg viewBox="0 0 100 55" class="w-full h-full overflow-visible">
                <!-- Background Arc -->
                <path
                  d="M 10 50 A 40 40 0 0 1 90 50"
                  fill="none"
                  stroke="var(--color-border-card)"
                  stroke-width="12"
                  stroke-linecap="round"
                />
                <!-- Progress Arc -->
                <path
                  d="M 10 50 A 40 40 0 0 1 90 50"
                  fill="none"
                  stroke="var(--color-primary)"
                  stroke-width="12"
                  stroke-linecap="round"
                  stroke-dasharray="125.66"
                  class="gauge-progress-arc"
                  :stroke-dashoffset="125.66 * (1 - termProgress.percentage / 100)"
                />
              </svg>
              <!-- Center Display Percentage -->
              <div class="absolute bottom-0 flex flex-col items-center text-center">
                <span class="text-2xl font-bold font-data-mono text-on-surface leading-none">
                  <AnimatedNumber v-if="termProgress.hasData" :value="termProgress.percentage" suffix="%" :duration="1400" />
                  <span v-else>—</span>
                </span>
                <span class="text-xs text-on-surface-variant font-medium mt-0.5">
                  {{ termProgress.hasData ? 'Term Elapsed' : 'No Active Term' }}
                </span>
              </div>
            </div>
            <p class="text-xs text-on-surface-variant mt-2 font-medium">
              <span v-if="termProgress.hasData">
                <AnimatedNumber :value="termProgress.daysElapsed" :duration="1200" /> of {{ termProgress.totalDays }} Days Completed
              </span>
              <span v-else>No active tenancies with lease dates</span>
            </p>
          </div>
        </div>

        <div class="pt-3 border-t border-border-card text-xs flex items-center justify-center gap-4 text-on-surface-variant">
          <span class="flex items-center gap-1.5 font-medium">
            <span class="w-2.5 h-2.5 rounded-full bg-primary"></span>
            Active Lease Term
          </span>
          <span class="flex items-center gap-1.5 font-medium">
            <span class="w-2.5 h-2.5 rounded-full bg-hatch-diagonal border border-primary/30"></span>
            Upcoming Term (▨)
          </span>
        </div>
      </div>

      <!-- Col 3 (Span 1): Lenco Terminal & Real-time Clock (Modeled on Fernly Time Tracker) -->
      <div class="card-bento-hero bg-topo-dark p-5 flex flex-col justify-between text-white animate-bento-in animate-delay-7">
        <div>
          <div class="flex items-center justify-between pb-3 border-b border-white/15">
            <span class="text-xs font-bold uppercase tracking-wider text-white/80">Lenco Terminal</span>
            <span class="badge-pill bg-white/15 text-white text-xs border border-white/20">
              <span class="w-1.5 h-1.5 rounded-full bg-primary-accent animate-pulse"></span>
              Synchronized
            </span>
          </div>

          <!-- Digital Clock Display in Monospace -->
          <div class="my-5 text-center">
            <p class="text-xs uppercase tracking-widest text-white/70 mb-1 font-semibold">{{ locationLabel }}</p>
            <div class="text-3xl font-extrabold font-data-mono tracking-wider text-white drop-shadow-sm">
              {{ currentTime }}
            </div>
            <p class="text-xs text-white/70 mt-1.5">Next WhatsApp Sweep: 08:00 AM</p>
          </div>
        </div>

        <!-- Terminal Quick Action Triggers -->
        <div class="pt-3 border-t border-white/15 flex items-center gap-2">
          <button 
            @click="openPaymentModal"
            class="flex-1 py-2 rounded-full bg-white text-hero-dark text-xs sm:text-sm font-bold hover:bg-white/90 transition-colors shadow-sm flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <span class="material-symbols-outlined text-[16px]">add_card</span>
            <span>Record Cash</span>
          </button>
          <router-link 
            to="/app/financials"
            class="w-8 h-8 rounded-full border border-white/20 bg-white/10 hover:bg-white/20 flex items-center justify-center transition-colors text-white"
            title="Lenco Ledger"
          >
            <span class="material-symbols-outlined text-[16px]">receipt_long</span>
          </router-link>
        </div>
      </div>
    </div>
  </div>
</template>
