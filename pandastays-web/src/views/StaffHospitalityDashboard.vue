<script setup>
import { ref, computed, onMounted, onUnmounted } from 'vue'
import { useRouter } from 'vue-router'
import { useStore } from '../lib/store'
import { useAuth } from '../lib/auth'
import { computeHospitalityKPIs, toIsoDateKey } from '../lib/hospitalityEngine'
import { AnimatedNumber, BentoSkeleton } from '../components'

const router = useRouter()
const { state, checkOutGuest, updateRoomHousekeeping } = useStore()
const { user, userProfile, staffRole } = useAuth()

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

// Staff only sees THEIR OWN shift receipt count — never total lodge revenue, ADR, RevPAR, or other staff totals
const myShiftReceiptsCount = computed(() => {
  const uid = user.value?.id
  if (!uid) return 0
  return (state.payments || []).filter((p) => {
    if (p.status !== 'success') return false
    if (p.recorded_by !== uid) return false
    return toIsoDateKey(p.paid_at || p.created_at) === todayKey.value
  }).length
})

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

    <!-- Front-Desk Shift Hero Banner -->
    <div class="card-bento-hero bg-topo-dark p-5 sm:p-6 text-white">
      <div class="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div class="space-y-1.5">
          <div class="flex flex-wrap items-center gap-2">
            <span class="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-primary-accent/20 text-primary-accent text-[11px] font-bold uppercase tracking-wider">
              <span class="w-1.5 h-1.5 rounded-full bg-primary-accent animate-pulse"></span>
              Front-Desk Shift Workspace • {{ staffRole || 'Receptionist' }}
            </span>
            <span class="font-data-mono text-xs text-white/70">{{ todayKey }} • {{ currentTime }}</span>
          </div>
          <h1 class="text-xl sm:text-2xl font-extrabold tracking-tight">
            {{ state.currentProperty?.name || 'Lodge Front Desk' }} — Active Shift
          </h1>
          <p class="text-xs sm:text-sm text-white/75 max-w-2xl">
            Signed in as <strong class="text-white">{{ userProfile?.name || 'Front-Desk Staff' }}</strong>. Manage check-ins, check-outs, and room readiness for your shift.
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
        </div>
      </div>

      <!-- 4 Operational Front-Desk Clickable Cards (No Owner Financials / ADR / RevPAR) -->
      <div class="grid grid-cols-2 lg:grid-cols-4 gap-3 mt-5 pt-5 border-t border-white/12">
        <button
          type="button"
          @click="router.push('/app/pos')"
          class="group text-left p-3.5 rounded-2xl bg-white/8 hover:bg-white/14 border border-white/10 hover:border-white/25 transition-all hover:-translate-y-0.5 cursor-pointer"
        >
          <div class="flex items-center justify-between gap-2">
            <p class="text-[11px] font-bold uppercase tracking-wider text-white/65">Available Rooms</p>
            <span class="material-symbols-outlined text-[15px] text-white/50 group-hover:text-primary-accent transition-colors">north_east</span>
          </div>
          <p class="text-2xl sm:text-3xl font-extrabold font-data-mono text-primary-accent mt-1">
            <AnimatedNumber :value="kpis.availableRooms" />
          </p>
          <p class="text-[11px] text-white/65 mt-0.5">Clean &amp; ready for check-in</p>
        </button>

        <button
          type="button"
          @click="router.push('/app/rooms')"
          class="group text-left p-3.5 rounded-2xl bg-white/8 hover:bg-white/14 border border-white/10 hover:border-white/25 transition-all hover:-translate-y-0.5 cursor-pointer"
        >
          <div class="flex items-center justify-between gap-2">
            <p class="text-[11px] font-bold uppercase tracking-wider text-white/65">Occupied Tonight</p>
            <span class="material-symbols-outlined text-[15px] text-white/50 group-hover:text-primary-accent transition-colors">north_east</span>
          </div>
          <div class="flex items-baseline gap-2 mt-1">
            <span class="text-2xl sm:text-3xl font-extrabold font-data-mono text-white">
              <AnimatedNumber :value="kpis.occupiedRooms" />
            </span>
            <span class="text-xs text-white/70 font-data-mono">/ {{ kpis.totalRooms }}</span>
          </div>
          <p class="text-[11px] text-white/65 mt-0.5">Active guest stays</p>
        </button>

        <button
          type="button"
          @click="router.push('/app/rooms')"
          class="group text-left p-3.5 rounded-2xl bg-white/8 hover:bg-white/14 border border-white/10 hover:border-white/25 transition-all hover:-translate-y-0.5 cursor-pointer"
        >
          <div class="flex items-center justify-between gap-2">
            <p class="text-[11px] font-bold uppercase tracking-wider text-white/65">Dirty Rooms</p>
            <span class="material-symbols-outlined text-[15px] text-white/50 group-hover:text-amber-300 transition-colors">north_east</span>
          </div>
          <p class="text-2xl sm:text-3xl font-extrabold font-data-mono text-amber-300 mt-1">
            <AnimatedNumber :value="kpis.dirtyRooms" />
          </p>
          <p class="text-[11px] text-white/65 mt-0.5">Waiting for housekeeping</p>
        </button>

        <button
          type="button"
          @click="router.push('/app/pos')"
          class="group text-left p-3.5 rounded-2xl bg-white/8 hover:bg-white/14 border border-white/10 hover:border-white/25 transition-all hover:-translate-y-0.5 cursor-pointer"
        >
          <div class="flex items-center justify-between gap-2">
            <p class="text-[11px] font-bold uppercase tracking-wider text-white/65">My Shift Receipts</p>
            <span class="material-symbols-outlined text-[15px] text-white/50 group-hover:text-primary-accent transition-colors">north_east</span>
          </div>
          <p class="text-2xl sm:text-3xl font-extrabold font-data-mono text-white mt-1">
            <AnimatedNumber :value="myShiftReceiptsCount" />
          </p>
          <p class="text-[11px] text-white/65 mt-0.5">Issued by you today</p>
        </button>
      </div>
    </div>

    <!-- Main Operational Grid: Departures, Arrivals & Housekeeping -->
    <div class="grid grid-cols-1 lg:grid-cols-12 gap-5">
      <!-- Left 7 Cols: Departures & Housekeeping -->
      <div class="lg:col-span-7 space-y-5">
        <!-- Departures / Checkout Today -->
        <div class="card-bento p-5">
          <div class="flex items-center justify-between mb-3">
            <h2 class="text-sm font-bold text-on-surface flex items-center gap-2">
              <span class="material-symbols-outlined text-error text-[19px]">logout</span>
              Departures Today ({{ departuresToday.length }})
            </h2>
            <span class="badge-pill bg-surface-dim text-on-surface-variant text-[10px] font-bold uppercase">
              Manual Check-Out
            </span>
          </div>

          <div v-if="departuresToday.length === 0" class="py-6 text-center text-xs text-on-surface-variant bg-surface-dim/50 rounded-2xl border border-dashed border-border-card">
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

      <!-- Right 5 Cols: Arrivals Today + Quick Actions -->
      <div class="lg:col-span-5 space-y-5">
        <div class="card-bento p-5">
          <div class="flex items-center justify-between mb-3">
            <h2 class="text-sm font-bold text-on-surface flex items-center gap-2">
              <span class="material-symbols-outlined text-primary text-[19px]">login</span>
              Arrivals &amp; Check-Ins Today ({{ arrivalsToday.length }})
            </h2>
            <button
              type="button"
              @click="router.push('/app/pos')"
              class="text-xs font-semibold text-primary hover:underline cursor-pointer"
            >
              + Walk-In
            </button>
          </div>

          <div v-if="arrivalsToday.length === 0" class="py-6 text-center text-xs text-on-surface-variant bg-surface-dim/50 rounded-2xl border border-dashed border-border-card">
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

        <!-- Quick Front-Desk Navigation Card -->
        <div class="card-bento p-5 space-y-3">
          <h2 class="text-sm font-bold text-on-surface flex items-center gap-2">
            <span class="material-symbols-outlined text-primary text-[18px]">bolt</span>
            Front-Desk Quick Actions
          </h2>
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <button
              type="button"
              @click="router.push('/app/pos')"
              class="p-3 rounded-2xl bg-surface-dim hover:bg-primary-container/40 border border-border-card hover:border-primary/40 text-left transition-all cursor-pointer"
            >
              <span class="material-symbols-outlined text-primary text-[20px]">point_of_sale</span>
              <p class="text-xs font-bold text-on-surface mt-1">New Walk-In</p>
              <p class="text-[11px] text-on-surface-variant">Check in &amp; print QR receipt</p>
            </button>
            <button
              type="button"
              @click="router.push('/app/maintenance')"
              class="p-3 rounded-2xl bg-surface-dim hover:bg-primary-container/40 border border-border-card hover:border-primary/40 text-left transition-all cursor-pointer"
            >
              <span class="material-symbols-outlined text-tertiary text-[20px]">handyman</span>
              <p class="text-xs font-bold text-on-surface mt-1">Log Repair</p>
              <p class="text-[11px] text-on-surface-variant">Report room maintenance issue</p>
            </button>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>
