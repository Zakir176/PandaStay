<script setup>
import { ref, computed, onMounted, onUnmounted } from 'vue'
import { useRouter } from 'vue-router'
import { useStore } from '../lib/store'
import { useAuth } from '../lib/auth'
import {
  computeHospitalityKPIs,
  buildDailyCashUpByStaff,
  toIsoDateKey
} from '../lib/hospitalityEngine'
import { formatCurrency } from '../utils/formatters'
import { AnimatedNumber, BentoSkeleton } from '../components'

const router = useRouter()
const { state, checkOutGuest, updateRoomHousekeeping } = useStore()
const { currentRole } = useAuth()

const todayKey = ref(toIsoDateKey(new Date()))
const busyStayId = ref(null)
const actionToast = ref('')
const currentTime = ref(
  new Date().toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false })
)

let timerId = null
onMounted(() => {
  timerId = setInterval(() => {
    currentTime.value = new Date().toLocaleTimeString(undefined, {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false
    })
  }, 1000)
})
onUnmounted(() => {
  if (timerId) clearInterval(timerId)
})

const kpis = computed(() =>
  computeHospitalityKPIs(state.rooms, state.stays, state.payments, todayKey.value)
)

const cashUp = computed(() =>
  buildDailyCashUpByStaff(state.payments, state.propertyStaff, todayKey.value, state.currentLandlord)
)

const arrivalsToday = computed(() =>
  state.stays.filter(
    (s) =>
      toIsoDateKey(s.check_in_date) === todayKey.value &&
      s.status !== 'cancelled' &&
      s.status !== 'no_show'
  )
)

const departuresToday = computed(() =>
  state.stays.filter(
    (s) =>
      toIsoDateKey(s.check_out_date) === todayKey.value &&
      (s.status === 'checked_in' || s.status === 'reserved')
  )
)

const dirtyRoomsList = computed(() =>
  state.rooms.filter((r) => r.housekeeping_status === 'dirty')
)

const showToast = (msg) => {
  actionToast.value = msg
  setTimeout(() => {
    if (actionToast.value === msg) actionToast.value = ''
  }, 3600)
}

const handleQuickCheckout = async (stay) => {
  busyStayId.value = stay.id
  try {
    await checkOutGuest(stay.id)
    showToast(`Checked out ${stay.guest_name} from Room ${stay.room_number || ''}. Room marked Dirty for housekeeping.`)
  } catch (err) {
    showToast(err?.message || 'Could not complete check-out.')
  } finally {
    busyStayId.value = null
  }
}

const handleMarkClean = async (room) => {
  try {
    await updateRoomHousekeeping(room.id, 'clean')
    showToast(`Room ${room.room_number} marked Clean & Ready.`)
  } catch (err) {
    showToast(err?.message || 'Failed to update housekeeping status.')
  }
}
</script>

<template>
  <BentoSkeleton v-if="state.isLoading" variant="dashboard" />
  <div v-else class="space-y-5">
    <!-- Toast Banner -->
    <div
      v-if="actionToast"
      class="px-4 py-3 rounded-2xl bg-primary-container border border-primary/30 text-primary text-xs sm:text-sm font-semibold flex items-center justify-between gap-3"
    >
      <div class="flex items-center gap-2">
        <span class="material-symbols-outlined text-[18px]">check_circle</span>
        <span>{{ actionToast }}</span>
      </div>
      <button type="button" @click="actionToast = ''" class="text-primary/70 hover:text-primary cursor-pointer">
        <span class="material-symbols-outlined text-[16px]">close</span>
      </button>
    </div>

    <!-- Top Dark Inverted Bento Hero Banner -->
    <div class="card-bento-hero bg-topo-dark p-5 sm:p-6 text-white">
      <div class="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div class="space-y-1.5">
          <div class="flex flex-wrap items-center gap-2">
            <span class="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-primary-accent/20 text-primary-accent text-[11px] font-bold uppercase tracking-wider">
              <span class="w-1.5 h-1.5 rounded-full bg-primary-accent animate-pulse"></span>
              Owner Executive Dashboard • Lodge Admin
            </span>
            <span class="font-data-mono text-xs text-white/70">{{ todayKey }} • {{ currentTime }}</span>
          </div>
          <h1 class="text-xl sm:text-2xl font-extrabold tracking-tight">
            {{ state.currentProperty?.name || 'Lodge Operations' }} — Executive Overview
          </h1>
          <p class="text-xs sm:text-sm text-white/75 max-w-2xl">
            Private owner command center: live occupancy, ADR, RevPAR, arrivals/departures, and anti-leakage receptionist shift cash-up.
          </p>
        </div>

        <div class="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            @click="router.push('/app/pos')"
            class="btn-pill-accent px-4 py-2.5 text-xs sm:text-sm font-bold cursor-pointer"
          >
            <span class="material-symbols-outlined text-[18px]">point_of_sale</span>
            <span>Walk-In Check-In POS</span>
          </button>
          <button
            type="button"
            @click="router.push('/app/rooms')"
            class="px-4 py-2.5 rounded-full bg-white/12 hover:bg-white/20 text-white border border-white/20 text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
          >
            <span class="material-symbols-outlined text-[17px]">meeting_room</span>
            <span>Room Board</span>
          </button>
          <button
            type="button"
            @click="router.push({ path: '/app/rooms', query: { view: 'tape' } })"
            class="px-4 py-2.5 rounded-full bg-white/12 hover:bg-white/20 text-white border border-white/20 text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
          >
            <span class="material-symbols-outlined text-[17px]">calendar_view_week</span>
            <span>14-Day Tape Chart</span>
          </button>
          <button
            v-if="currentRole === 'landlord'"
            type="button"
            @click="router.push('/app/staff')"
            class="px-4 py-2.5 rounded-full bg-white/12 hover:bg-white/20 text-white border border-white/20 text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
          >
            <span class="material-symbols-outlined text-[17px]">badge</span>
            <span>Staff</span>
          </button>
        </div>
      </div>

      <!-- 4 Core Hospitality Clickable KPIs inside Hero -->
      <div class="grid grid-cols-2 lg:grid-cols-4 gap-3 mt-5 pt-5 border-t border-white/12">
        <button
          type="button"
          @click="router.push('/app/rooms')"
          class="group text-left p-3.5 rounded-2xl bg-white/8 hover:bg-white/15 border border-white/10 hover:border-white/25 transition-all hover:-translate-y-0.5 cursor-pointer"
          title="Open 2.5D Room Status Board"
        >
          <div class="flex items-center justify-between gap-2">
            <p class="text-[11px] font-bold uppercase tracking-wider text-white/65">Occupancy Tonight</p>
            <span class="material-symbols-outlined text-[15px] text-white/45 group-hover:text-primary-accent transition-colors">north_east</span>
          </div>
          <div class="flex items-baseline gap-2 mt-1">
            <span class="text-2xl sm:text-3xl font-extrabold font-data-mono text-primary-accent">
              <AnimatedNumber :value="kpis.occupancyRate" suffix="%" />
            </span>
            <span class="text-xs text-white/70 font-data-mono">
              {{ kpis.occupiedRooms }}/{{ kpis.totalRooms }} rooms
            </span>
          </div>
        </button>

        <button
          type="button"
          @click="router.push('/app/pos')"
          class="group text-left p-3.5 rounded-2xl bg-white/8 hover:bg-white/15 border border-white/10 hover:border-white/25 transition-all hover:-translate-y-0.5 cursor-pointer"
          title="Open Front Office POS Desk"
        >
          <div class="flex items-center justify-between gap-2">
            <p class="text-[11px] font-bold uppercase tracking-wider text-white/65">ADR (Avg Daily Rate)</p>
            <span class="material-symbols-outlined text-[15px] text-white/45 group-hover:text-primary-accent transition-colors">north_east</span>
          </div>
          <p class="text-2xl sm:text-3xl font-extrabold font-data-mono mt-1">
            {{ formatCurrency(kpis.adr) }}
          </p>
          <p class="text-[11px] text-white/60 mt-0.5">Per occupied room tonight</p>
        </button>

        <button
          type="button"
          @click="router.push('/app/financials')"
          class="group text-left p-3.5 rounded-2xl bg-white/8 hover:bg-white/15 border border-white/10 hover:border-white/25 transition-all hover:-translate-y-0.5 cursor-pointer"
          title="View Revenue & Daily Cash-Up Ledger"
        >
          <div class="flex items-center justify-between gap-2">
            <p class="text-[11px] font-bold uppercase tracking-wider text-white/65">RevPAR</p>
            <span class="material-symbols-outlined text-[15px] text-white/45 group-hover:text-primary-accent transition-colors">north_east</span>
          </div>
          <p class="text-2xl sm:text-3xl font-extrabold font-data-mono mt-1">
            {{ formatCurrency(kpis.revpar) }}
          </p>
          <p class="text-[11px] text-white/60 mt-0.5">Per available room</p>
        </button>

        <button
          type="button"
          @click="router.push('/app/financials')"
          class="group text-left p-3.5 rounded-2xl bg-white/8 hover:bg-white/15 border border-white/10 hover:border-white/25 transition-all hover:-translate-y-0.5 cursor-pointer"
          title="Open Daily Cash-Up & Financial Ledger"
        >
          <div class="flex items-center justify-between gap-2">
            <p class="text-[11px] font-bold uppercase tracking-wider text-white/65">Collected Today</p>
            <span class="material-symbols-outlined text-[15px] text-white/45 group-hover:text-primary-accent transition-colors">north_east</span>
          </div>
          <p class="text-2xl sm:text-3xl font-extrabold font-data-mono text-primary-accent mt-1">
            {{ formatCurrency(kpis.totalRevenueToday) }}
          </p>
          <p class="text-[11px] text-white/70 mt-0.5">
            Cash {{ formatCurrency(kpis.cashToday) }} • MoMo {{ formatCurrency(kpis.momoToday) }}
          </p>
        </button>
      </div>
    </div>

    <!-- Empty Rooms Setup Prompt -->
    <div
      v-if="state.rooms.length === 0"
      class="card-bento p-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 border-primary/30 bg-primary-container/25"
    >
      <div class="flex items-start gap-3">
        <div class="w-11 h-11 rounded-2xl bg-primary text-white flex items-center justify-center shrink-0">
          <span class="material-symbols-outlined text-[24px]">hotel</span>
        </div>
        <div>
          <h2 class="text-base font-bold text-on-surface">Add your lodge rooms to start checking in guests</h2>
          <p class="text-xs sm:text-sm text-on-surface-variant mt-0.5">
            Register your Standard, Deluxe, Suite, or Chalet rooms with nightly ZMW rates on the Room Status Board.
          </p>
        </div>
      </div>
      <button
        type="button"
        @click="router.push('/app/rooms')"
        class="btn-pill-primary px-5 py-2.5 text-xs sm:text-sm shrink-0 cursor-pointer"
      >
        <span class="material-symbols-outlined text-[17px]">add</span>
        <span>Add Lodge Rooms</span>
      </button>
    </div>

    <!-- Main Asymmetric Bento Grid -->
    <div class="grid grid-cols-1 lg:grid-cols-12 gap-5">
      <!-- Left 7 Cols: Live Cash-Up by Receptionist + Payment Method Split -->
      <div class="lg:col-span-7 space-y-5">
        <div class="card-bento p-5">
          <div class="flex flex-wrap items-center justify-between gap-2 mb-4">
            <div>
              <h2 class="text-base font-bold text-on-surface flex items-center gap-2">
                <span class="material-symbols-outlined text-primary text-[20px]">point_of_sale</span>
                Live Shift Cash-Up by Staff
              </h2>
              <p class="text-xs text-on-surface-variant mt-0.5">
                Every Kwacha collected today is tied to the exact staff login that issued the QR receipt.
              </p>
            </div>
            <router-link
              to="/app/financials"
              class="text-xs font-semibold text-primary hover:underline flex items-center gap-1"
            >
              <span>Full Cash-Up Report</span>
              <span class="material-symbols-outlined text-[15px]">arrow_forward</span>
            </router-link>
          </div>

          <!-- Method Summary Clickable Cards -->
          <div class="grid grid-cols-3 gap-2.5 mb-4">
            <button
              type="button"
              @click="router.push('/app/financials')"
              class="group text-left p-3 rounded-2xl bg-surface-dim hover:bg-primary-container/30 border border-border-card hover:border-primary/40 transition-all hover:-translate-y-0.5 cursor-pointer"
            >
              <div class="flex items-center justify-between gap-1">
                <p class="text-[10px] font-bold uppercase tracking-wider text-on-surface-muted">Cash Drawer</p>
                <span class="material-symbols-outlined text-[13px] text-on-surface-muted group-hover:text-primary transition-colors">north_east</span>
              </div>
              <p class="text-sm sm:text-base font-extrabold font-data-mono text-on-surface mt-1">
                {{ formatCurrency(kpis.cashToday) }}
              </p>
            </button>
            <button
              type="button"
              @click="router.push('/app/financials')"
              class="group text-left p-3 rounded-2xl bg-surface-dim hover:bg-primary-container/30 border border-border-card hover:border-primary/40 transition-all hover:-translate-y-0.5 cursor-pointer"
            >
              <div class="flex items-center justify-between gap-1">
                <p class="text-[10px] font-bold uppercase tracking-wider text-on-surface-muted">Mobile Money</p>
                <span class="material-symbols-outlined text-[13px] text-on-surface-muted group-hover:text-primary transition-colors">north_east</span>
              </div>
              <p class="text-sm sm:text-base font-extrabold font-data-mono text-primary mt-1">
                {{ formatCurrency(kpis.momoToday) }}
              </p>
            </button>
            <button
              type="button"
              @click="router.push('/app/financials')"
              class="group text-left p-3 rounded-2xl bg-surface-dim hover:bg-primary-container/30 border border-border-card hover:border-primary/40 transition-all hover:-translate-y-0.5 cursor-pointer"
            >
              <div class="flex items-center justify-between gap-1">
                <p class="text-[10px] font-bold uppercase tracking-wider text-on-surface-muted">Bank / Card</p>
                <span class="material-symbols-outlined text-[13px] text-on-surface-muted group-hover:text-primary transition-colors">north_east</span>
              </div>
              <p class="text-sm sm:text-base font-extrabold font-data-mono text-on-surface mt-1">
                {{ formatCurrency(kpis.bankCardToday) }}
              </p>
            </button>
          </div>

          <!-- Staff Breakdown Table -->
          <div v-if="cashUp.byStaff.length === 0" class="py-8 text-center text-xs text-on-surface-variant bg-surface-dim/60 rounded-2xl border border-dashed border-border-card">
            <span class="material-symbols-outlined text-[28px] text-on-surface-muted block mb-1">receipt_long</span>
            No stay payments recorded yet for {{ todayKey }}.
          </div>

          <div v-else class="overflow-x-auto">
            <table class="w-full text-left text-xs">
              <thead>
                <tr class="border-b border-border-card text-[10px] uppercase tracking-wider text-on-surface-muted">
                  <th class="py-2 pr-3 font-bold">Staff Member</th>
                  <th class="py-2 px-2 font-bold text-right">Receipts</th>
                  <th class="py-2 px-2 font-bold text-right">Cash</th>
                  <th class="py-2 px-2 font-bold text-right">MoMo</th>
                  <th class="py-2 pl-2 font-bold text-right">Total</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-border-card/60">
                <tr v-for="row in cashUp.byStaff" :key="row.user_id">
                  <td class="py-2.5 pr-3">
                    <p class="font-bold text-on-surface">{{ row.name }}</p>
                    <span class="text-[10px] uppercase tracking-wider font-semibold text-on-surface-muted">{{ row.role }}</span>
                  </td>
                  <td class="py-2.5 px-2 text-right font-data-mono text-on-surface-variant">{{ row.count }}</td>
                  <td class="py-2.5 px-2 text-right font-data-mono text-on-surface">{{ formatCurrency(row.cash) }}</td>
                  <td class="py-2.5 px-2 text-right font-data-mono text-primary">{{ formatCurrency(row.momo) }}</td>
                  <td class="py-2.5 pl-2 text-right font-data-mono font-extrabold text-on-surface">{{ formatCurrency(row.total) }}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>

        <!-- Dirty Rooms Requiring Housekeeping -->
        <div class="card-bento p-5">
          <div class="flex items-center justify-between gap-2 mb-3">
            <h2 class="text-sm font-bold text-on-surface flex items-center gap-2">
              <span class="material-symbols-outlined text-tertiary text-[19px]">cleaning_services</span>
              Housekeeping Queue ({{ dirtyRoomsList.length }} Dirty)
            </h2>
            <router-link to="/app/rooms" class="text-xs font-semibold text-primary hover:underline">
              Open Room Board &rarr;
            </router-link>
          </div>
          <div v-if="dirtyRoomsList.length === 0" class="text-xs text-on-surface-variant py-3 flex items-center gap-2">
            <span class="material-symbols-outlined text-primary text-[18px]">verified</span>
            All vacant rooms are clean and ready for check-in.
          </div>
          <div v-else class="flex flex-wrap gap-2">
            <div
              v-for="room in dirtyRoomsList"
              :key="room.id"
              class="inline-flex items-center gap-2 px-3 py-2 rounded-xl bg-tertiary-container/40 border border-tertiary/30 text-xs"
            >
              <span class="font-bold text-on-surface">Room {{ room.room_number }}</span>
              <span class="text-on-surface-variant">({{ room.room_category }})</span>
              <button
                type="button"
                @click="handleMarkClean(room)"
                class="px-2 py-0.5 rounded-full bg-primary text-white text-[11px] font-bold hover:opacity-90 cursor-pointer"
              >
                Mark Clean
              </button>
            </div>
          </div>
        </div>
      </div>

      <!-- Right 5 Cols: Today's Arrivals & Departures -->
      <div class="lg:col-span-5 space-y-5">
        <!-- Departures / Checkout Today -->
        <div class="card-bento p-5">
          <div class="flex items-center justify-between mb-3">
            <h2 class="text-sm font-bold text-on-surface flex items-center gap-2">
              <span class="material-symbols-outlined text-error text-[19px]">logout</span>
              Departures Today ({{ departuresToday.length }})
            </h2>
            <span class="badge-pill bg-surface-dim text-on-surface-variant text-[10px] font-bold uppercase">
              Checkout Due
            </span>
          </div>

          <div v-if="departuresToday.length === 0" class="py-5 text-center text-xs text-on-surface-variant">
            No pending check-outs due today.
          </div>

          <div v-else class="space-y-2.5">
            <div
              v-for="stay in departuresToday"
              :key="stay.id"
              class="p-3 rounded-2xl bg-surface-dim border border-border-card flex items-center justify-between gap-3"
            >
              <div class="min-w-0">
                <p class="text-xs font-bold text-on-surface truncate">{{ stay.guest_name }}</p>
                <p class="text-[11px] text-on-surface-variant font-data-mono">
                  Room {{ stay.room_number }} • {{ stay.nights }} night{{ stay.nights === 1 ? '' : 's' }}
                </p>
              </div>
              <button
                type="button"
                :disabled="busyStayId === stay.id"
                @click="handleQuickCheckout(stay)"
                class="px-3 py-1.5 rounded-full bg-hero-dark text-white text-[11px] font-bold hover:opacity-90 disabled:opacity-50 shrink-0 cursor-pointer"
              >
                {{ busyStayId === stay.id ? 'Checking out...' : 'Check Out' }}
              </button>
            </div>
          </div>
        </div>

        <!-- Arrivals Today -->
        <div class="card-bento p-5">
          <div class="flex items-center justify-between mb-3">
            <h2 class="text-sm font-bold text-on-surface flex items-center gap-2">
              <span class="material-symbols-outlined text-primary text-[19px]">login</span>
              Arrivals & Check-Ins Today ({{ arrivalsToday.length }})
            </h2>
            <button
              type="button"
              @click="router.push('/app/pos')"
              class="text-xs font-semibold text-primary hover:underline cursor-pointer"
            >
              + Walk-In
            </button>
          </div>

          <div v-if="arrivalsToday.length === 0" class="py-5 text-center text-xs text-on-surface-variant">
            No arrivals logged yet today.
          </div>

          <div v-else class="space-y-2.5">
            <button
              v-for="stay in arrivalsToday"
              :key="stay.id"
              type="button"
              @click="router.push('/app/pos')"
              class="w-full text-left p-3 rounded-2xl bg-surface-dim hover:bg-primary-container/30 border border-border-card hover:border-primary/40 flex items-center justify-between gap-2 transition-colors cursor-pointer"
            >
              <div class="min-w-0">
                <p class="text-xs font-bold text-on-surface truncate">{{ stay.guest_name }}</p>
                <p class="text-[11px] text-on-surface-variant font-data-mono">
                  Room {{ stay.room_number }} • Out {{ stay.check_out_date }}
                </p>
              </div>
              <span
                class="badge-pill text-[10px] font-bold uppercase shrink-0"
                :class="stay.status === 'checked_in' ? 'bg-primary-container text-primary' : 'bg-tertiary-container text-tertiary'"
              >
                {{ stay.status.replace('_', ' ') }}
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>
