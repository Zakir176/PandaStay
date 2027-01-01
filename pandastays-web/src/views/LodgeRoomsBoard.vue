<script setup>
import { ref, computed, watch } from 'vue'
import { useRouter, useRoute } from 'vue-router'
import { useStore } from '../lib/store'
import { useAuth } from '../lib/auth'
import { ROOM_CATEGORIES, calculateNights, toIsoDateKey } from '../lib/hospitalityEngine'
import { formatCurrency } from '../utils/formatters'
import { BentoSkeleton } from '../components'
import LodgeCompoundMap from '../components/LodgeCompoundMap.vue'
import LodgeTapeChart from '../components/LodgeTapeChart.vue'

const router = useRouter()
const route = useRoute()
const { state, updateRoomHousekeeping, checkOutGuest, addLodgeRoom, updateLodgeRoom } = useStore()
const { currentRole, staffRole } = useAuth()

const isOwner = computed(() => currentRole.value === 'landlord')
const isHousekeeping = computed(
  () => currentRole.value === 'staff' && staffRole.value === 'housekeeping'
)

const initialView = ['map', 'tape', 'grid'].includes(String(route.query?.view || ''))
  ? (String(route.query.view) === 'tape' && currentRole.value === 'staff' && staffRole.value === 'housekeeping'
      ? 'map'
      : String(route.query.view))
  : 'map'
const viewMode = ref(initialView) // 'map' | 'tape' | 'grid'
const statusFilter = ref('all') // all | clean | occupied | checkout_today | dirty | maintenance
const selectedRoomId = ref('')
const todayKey = toIsoDateKey(new Date())
const boardToast = ref('')
const isRoomModalOpen = ref(false)
const editingRoom = ref(null)
const isSavingRoom = ref(false)
const roomFormError = ref('')

const roomForm = ref({
  room_number: '',
  room_category: 'Chalet',
  nightly_rate: 650,
  capacity: 2
})

const enrichedRooms = computed(() => {
  return state.rooms.map((room) => {
    const activeStay = state.stays.find(
      (s) =>
        s.room_id === room.id &&
        (s.status === 'checked_in' || s.status === 'reserved') &&
        toIsoDateKey(s.check_in_date) <= todayKey &&
        toIsoDateKey(s.check_out_date) > todayKey
    )
    const checkoutTodayStay = state.stays.find(
      (s) =>
        s.room_id === room.id &&
        s.status === 'checked_in' &&
        toIsoDateKey(s.check_out_date) === todayKey
    )
    const boardStatus = checkoutTodayStay
      ? 'checkout_today'
      : activeStay
        ? 'occupied'
        : room.housekeeping_status || 'clean'

    const stay = checkoutTodayStay || activeStay || null
    const stayPayments = stay
      ? state.payments
          .filter((p) => p.stay_id === stay.id && p.status === 'success')
          .reduce((sum, p) => sum + Number(p.amount || 0), 0)
      : 0

    return {
      ...room,
      activeStay: stay,
      stayPaid: stayPayments,
      stayBalance: stay ? Math.max(0, Number(stay.total_amount || 0) - stayPayments) : 0,
      boardStatus
    }
  })
})

// Automatically select the first meaningful room when rooms load
watch(
  enrichedRooms,
  (list) => {
    if (!list.length) {
      selectedRoomId.value = ''
      return
    }
    const stillExists = list.some((r) => r.id === selectedRoomId.value)
    if (!stillExists) {
      const priority =
        list.find((r) => r.boardStatus === 'checkout_today') ||
        list.find((r) => r.boardStatus === 'occupied') ||
        list[0]
      selectedRoomId.value = priority?.id || ''
    }
  },
  { immediate: true }
)

const selectedRoom = computed(() => {
  return enrichedRooms.value.find((r) => r.id === selectedRoomId.value) || null
})

const filteredRooms = computed(() => {
  if (statusFilter.value === 'all') return enrichedRooms.value
  return enrichedRooms.value.filter((r) => r.boardStatus === statusFilter.value)
})

const counts = computed(() => ({
  all: enrichedRooms.value.length,
  clean: enrichedRooms.value.filter((r) => r.boardStatus === 'clean').length,
  occupied: enrichedRooms.value.filter((r) => r.boardStatus === 'occupied').length,
  checkout_today: enrichedRooms.value.filter((r) => r.boardStatus === 'checkout_today').length,
  dirty: enrichedRooms.value.filter((r) => r.boardStatus === 'dirty').length,
  maintenance: enrichedRooms.value.filter((r) => r.boardStatus === 'maintenance').length
}))

const occupancyPct = computed(() => {
  if (!counts.value.all) return 0
  return Math.round(((counts.value.occupied + counts.value.checkout_today) / counts.value.all) * 100)
})

// 7-day rolling calendar strip (3 days before through 3 days after today)
const weekStrip = computed(() => {
  const days = []
  const now = new Date()
  for (let offset = -2; offset <= 4; offset++) {
    const d = new Date(now)
    d.setDate(now.getDate() + offset)
    const iso = toIsoDateKey(d)
    days.push({
      iso,
      dayNum: d.getDate(),
      weekday: d.toLocaleDateString('en-US', { weekday: 'short' }),
      isToday: iso === todayKey
    })
  }
  return days
})

// Live lodge activity feed (echoing the right-rail camp activity log)
const campActivities = computed(() => {
  const events = []
  for (const r of enrichedRooms.value) {
    if (r.boardStatus === 'checkout_today' && r.activeStay) {
      events.push({
        id: `out-${r.id}`,
        roomId: r.id,
        tone: 'amber',
        tag: 'DUE OUT TODAY',
        title: `${r.activeStay.guest_name} — ${r.room_number}`,
        detail: `Balance: ${formatCurrency(r.stayBalance)}`
      })
    } else if (r.boardStatus === 'dirty') {
      events.push({
        id: `dirty-${r.id}`,
        roomId: r.id,
        tone: 'yellow',
        tag: 'HOUSEKEEPING',
        title: `Room ${r.room_number} awaiting turnover`,
        detail: `${r.room_category} • Mark Clean once inspected`
      })
    } else if (r.boardStatus === 'occupied' && r.activeStay) {
      events.push({
        id: `in-${r.id}`,
        roomId: r.id,
        tone: 'emerald',
        tag: 'IN-HOUSE GUEST',
        title: `${r.activeStay.guest_name} — ${r.room_number}`,
        detail: `Check-out ${r.activeStay.check_out_date}`
      })
    } else if (r.boardStatus === 'maintenance') {
      events.push({
        id: `maint-${r.id}`,
        roomId: r.id,
        tone: 'red',
        tag: 'OUT OF ORDER',
        title: `Room ${r.room_number} under maintenance`,
        detail: `${r.room_category} • Blocked from POS check-in`
      })
    }
  }
  return events.slice(0, 6)
})

const inHouseGuests = computed(() => {
  return enrichedRooms.value
    .filter((r) => Boolean(r.activeStay))
    .map((r) => ({
      roomId: r.id,
      roomNumber: r.room_number,
      name: r.activeStay.guest_name || 'Guest',
      initials: String(r.activeStay.guest_name || 'G')
        .split(/\s+/)
        .filter(Boolean)
        .slice(0, 2)
        .map((w) => w[0].toUpperCase())
        .join('')
    }))
})

const statusLabel = (boardStatus) => {
  switch (boardStatus) {
    case 'clean':
      return 'Available'
    case 'occupied':
      return 'Checked-In'
    case 'checkout_today':
      return 'Checkout Today'
    case 'dirty':
      return 'Dirty / Cleaning'
    default:
      return 'Maintenance'
  }
}

const showToast = (msg) => {
  boardToast.value = msg
  setTimeout(() => {
    if (boardToast.value === msg) boardToast.value = ''
  }, 3600)
}

const handleSelectRoom = (room) => {
  selectedRoomId.value = room.id
}

const locateOnMap = (room) => {
  selectedRoomId.value = room.id
  viewMode.value = 'map'
}

const setHousekeeping = async (room, nextStatus) => {
  try {
    await updateRoomHousekeeping(room.id, nextStatus)
    showToast(`Room ${room.room_number} updated to ${nextStatus}.`)
  } catch (err) {
    showToast(err?.message || 'Could not update housekeeping status.')
  }
}

const handleCheckOut = async (room) => {
  if (!room.activeStay) return
  try {
    await checkOutGuest(room.activeStay.id)
    showToast(`Checked out ${room.activeStay.guest_name}. Room ${room.room_number} marked Dirty.`)
  } catch (err) {
    showToast(err?.message || 'Failed to check out stay.')
  }
}

const handleTapeBookRange = ({ room, checkIn, checkOut }) => {
  router.push({
    path: '/app/pos',
    query: {
      room: room.id,
      checkIn,
      checkOut
    }
  })
}

const handleTapeCheckoutStay = async (stay) => {
  if (!stay?.id) return
  try {
    await checkOutGuest(stay.id)
    showToast(`Checked out ${stay.guest_name}. Room marked Dirty for housekeeping.`)
  } catch (err) {
    showToast(err?.message || 'Failed to check out stay.')
  }
}

const openCreateRoom = () => {
  editingRoom.value = null
  roomFormError.value = ''
  roomForm.value = { room_number: '', room_category: 'Chalet', nightly_rate: 650, capacity: 2 }
  isRoomModalOpen.value = true
}

const openEditRoom = (room) => {
  editingRoom.value = room
  roomFormError.value = ''
  roomForm.value = {
    room_number: room.room_number,
    room_category: room.room_category || 'Standard',
    nightly_rate: Number(room.nightly_rate || 0),
    capacity: Number(room.capacity || 2)
  }
  isRoomModalOpen.value = true
}

const saveRoom = async () => {
  roomFormError.value = ''
  if (!String(roomForm.value.room_number || '').trim()) {
    roomFormError.value = 'Room number or name is required.'
    return
  }
  isSavingRoom.value = true
  try {
    if (editingRoom.value) {
      await updateLodgeRoom(editingRoom.value.id, roomForm.value)
      showToast(`Updated Room ${roomForm.value.room_number}.`)
    } else {
      await addLodgeRoom(roomForm.value)
      showToast(`Added Room ${roomForm.value.room_number} (${roomForm.value.room_category}).`)
    }
    isRoomModalOpen.value = false
  } catch (err) {
    roomFormError.value = err?.message || 'Failed to save room.'
  } finally {
    isSavingRoom.value = false
  }
}
</script>

<template>
  <BentoSkeleton v-if="state.isLoading" variant="grid" />
  <div v-else class="space-y-5">
    <!-- Top Executive Command Header -->
    <div class="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
      <div>
        <div class="flex flex-wrap items-center gap-2">
          <span class="badge-pill bg-primary-container text-primary text-[11px] font-bold uppercase tracking-wider">
            Executive Suite &bull; Lodge Command Map
          </span>
          <span class="badge-pill bg-surface-container border border-border-card text-on-surface-variant text-[11px] font-data-mono font-bold">
            {{ occupancyPct }}% Occupied ({{ counts.occupied + counts.checkout_today }}/{{ counts.all }})
          </span>
        </div>
        <h1 class="text-xl sm:text-2xl font-extrabold text-on-surface tracking-tight mt-1">
          Lodge Estate &amp; Room Status Board
        </h1>
      </div>

      <div class="flex flex-wrap items-center gap-2">
        <!-- Map View / Tape Chart / Grid View Switcher -->
        <div class="inline-flex items-center p-1 rounded-full bg-surface-dim border border-border-card">
          <button
            type="button"
            @click="viewMode = 'map'"
            class="px-3.5 py-1.5 rounded-full text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
            :class="viewMode === 'map' ? 'bg-hero-dark text-white shadow-xs' : 'text-on-surface-variant hover:text-on-surface'"
          >
            <span class="material-symbols-outlined text-[15px]">map</span>
            <span>Compound Map</span>
          </button>
          <button
            v-if="!isHousekeeping"
            type="button"
            @click="viewMode = 'tape'"
            class="px-3.5 py-1.5 rounded-full text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
            :class="viewMode === 'tape' ? 'bg-hero-dark text-white shadow-xs' : 'text-on-surface-variant hover:text-on-surface'"
          >
            <span class="material-symbols-outlined text-[15px]">calendar_view_week</span>
            <span>Tape Chart</span>
          </button>
          <button
            type="button"
            @click="viewMode = 'grid'"
            class="px-3.5 py-1.5 rounded-full text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
            :class="viewMode === 'grid' ? 'bg-hero-dark text-white shadow-xs' : 'text-on-surface-variant hover:text-on-surface'"
          >
            <span class="material-symbols-outlined text-[15px]">grid_view</span>
            <span>Card Grid</span>
          </button>
        </div>

        <button
          v-if="!isHousekeeping"
          type="button"
          @click="router.push('/app/pos')"
          class="px-4 py-2 rounded-full border border-border-card bg-surface hover:bg-surface-dim text-xs font-semibold text-on-surface inline-flex items-center gap-1.5 cursor-pointer"
        >
          <span class="material-symbols-outlined text-[16px] text-primary">point_of_sale</span>
          <span>POS Check-In</span>
        </button>

        <button
          v-if="isOwner"
          type="button"
          @click="openCreateRoom"
          class="btn-pill-primary px-4 py-2 text-xs font-bold cursor-pointer"
        >
          <span class="material-symbols-outlined text-[16px]">add</span>
          <span>Add Lodge Room</span>
        </button>
      </div>
    </div>

    <div
      v-if="boardToast"
      class="px-4 py-3 rounded-2xl bg-primary-container border border-primary/30 text-primary text-xs sm:text-sm font-semibold flex items-center justify-between"
    >
      <span>{{ boardToast }}</span>
      <button type="button" @click="boardToast = ''" class="cursor-pointer">
        <span class="material-symbols-outlined text-[16px]">close</span>
      </button>
    </div>

    <!-- Filter Pills (for Map & Card Grid tonight views) -->
    <div v-if="viewMode !== 'tape'" class="flex flex-wrap items-center gap-2">
      <button
        v-for="tab in [
          { id: 'all', label: `All Units (${counts.all})`, dot: '' },
          { id: 'clean', label: `Available (${counts.clean})`, dot: 'bg-[#34D399]' },
          { id: 'occupied', label: `Checked-In (${counts.occupied})`, dot: 'bg-[#F5B942]' },
          { id: 'checkout_today', label: `Checkout Today (${counts.checkout_today})`, dot: 'bg-[#FB923C]' },
          { id: 'dirty', label: `Dirty / Cleaning (${counts.dirty})`, dot: 'bg-[#EAB308]' },
          { id: 'maintenance', label: `Maintenance (${counts.maintenance})`, dot: 'bg-[#F87171]' }
        ]"
        :key="tab.id"
        type="button"
        @click="statusFilter = tab.id"
        class="px-3.5 py-1.5 rounded-full text-xs font-semibold border transition-colors inline-flex items-center gap-1.5 cursor-pointer"
        :class="
          statusFilter === tab.id
            ? 'bg-hero-dark text-white border-hero-dark'
            : 'bg-surface text-on-surface-variant border-border-card hover:border-primary/40'
        "
      >
        <span v-if="tab.dot" class="w-2 h-2 rounded-full shrink-0" :class="tab.dot"></span>
        <span>{{ tab.label }}</span>
      </button>
    </div>

    <!-- ============================================================
         MODE 1: INTERACTIVE ISOMETRIC COMPOUND MAP + LIVE INSPECTOR
         ============================================================ -->
    <div v-if="viewMode === 'map'" class="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
      <!-- Isometric Compound Map (8 cols on XL) -->
      <div class="xl:col-span-8">
        <LodgeCompoundMap
          :property-name="state.currentProperty?.name || 'Executive Lodge'"
          :property-location="state.currentProperty?.location || 'Zambia'"
          :rooms="enrichedRooms"
          :selected-room-id="selectedRoomId"
          :active-filter="statusFilter"
          :hide-financials="isHousekeeping"
          @select-room="handleSelectRoom"
          @add-room="openCreateRoom"
        />
      </div>

      <!-- Right-Hand Live Room Inspector & Lodge Operations Rail (4 cols on XL) -->
      <div class="xl:col-span-4 space-y-4">
        <!-- 1. Selected Building Inspector -->
        <div v-if="selectedRoom" class="card-bento p-5 space-y-4 border-primary/25">
          <div class="flex items-start justify-between gap-2">
            <div class="min-w-0">
              <span class="text-[10px] font-bold uppercase tracking-[0.14em] text-on-surface-muted">
                Selected Lodge Unit
              </span>
              <h2 class="text-lg font-extrabold text-on-surface truncate mt-0.5">
                {{ selectedRoom.room_number }}
              </h2>
              <p class="text-xs text-on-surface-variant">
                {{ selectedRoom.room_category || 'Standard' }} &bull; Max {{ selectedRoom.capacity }} guests
              </p>
            </div>
            <span
              class="badge-pill text-[10px] font-bold uppercase shrink-0"
              :class="{
                'bg-primary-container text-primary': selectedRoom.boardStatus === 'clean',
                'bg-hero-dark text-[#F5B942]': selectedRoom.boardStatus === 'occupied',
                'bg-tertiary-container text-tertiary': selectedRoom.boardStatus === 'dirty' || selectedRoom.boardStatus === 'checkout_today',
                'bg-error-container text-error': selectedRoom.boardStatus === 'maintenance'
              }"
            >
              {{ statusLabel(selectedRoom.boardStatus) }}
            </span>
          </div>

          <!-- Rate & Capacity Mini-Stats (Rack Rate hidden for Housekeeping) -->
          <div class="grid grid-cols-2 gap-2.5">
            <div v-if="!isHousekeeping" class="p-3 rounded-2xl bg-surface-dim border border-border-card/80">
              <span class="text-[10px] font-bold uppercase tracking-wider text-on-surface-muted block">Rack Rate</span>
              <span class="font-data-mono text-sm font-extrabold text-primary mt-0.5 block">
                {{ formatCurrency(selectedRoom.nightly_rate) }}<span class="text-[10px] font-normal text-on-surface-variant">/nt</span>
              </span>
            </div>
            <div v-else class="p-3 rounded-2xl bg-surface-dim border border-border-card/80">
              <span class="text-[10px] font-bold uppercase tracking-wider text-on-surface-muted block">Capacity</span>
              <span class="font-data-mono text-sm font-extrabold text-on-surface mt-0.5 block">
                Max {{ selectedRoom.capacity || 2 }}
              </span>
            </div>
            <div class="p-3 rounded-2xl bg-surface-dim border border-border-card/80">
              <span class="text-[10px] font-bold uppercase tracking-wider text-on-surface-muted block">Housekeeping</span>
              <span class="text-xs font-bold text-on-surface capitalize mt-1 block">
                {{ selectedRoom.housekeeping_status || 'clean' }}
              </span>
            </div>
          </div>

          <!-- Active Stay Details (hidden for Housekeeping to prevent PII & financial exposure) -->
          <div
            v-if="selectedRoom.activeStay && !isHousekeeping"
            class="p-3.5 rounded-2xl bg-hero-dark text-white space-y-2.5"
          >
            <div class="flex items-center gap-2.5">
              <div class="w-9 h-9 rounded-full bg-[#F5B942]/20 border border-[#F5B942]/50 text-[#F5B942] font-extrabold text-xs flex items-center justify-center shrink-0">
                {{
                  String(selectedRoom.activeStay.guest_name || 'G')
                    .split(/\s+/)
                    .filter(Boolean)
                    .slice(0, 2)
                    .map((w) => w[0].toUpperCase())
                    .join('')
                }}
              </div>
              <div class="min-w-0">
                <p class="text-sm font-bold truncate">{{ selectedRoom.activeStay.guest_name }}</p>
                <p class="text-[11px] text-white/70 font-data-mono truncate">
                  {{ selectedRoom.activeStay.guest_phone || 'Walk-In Guest' }}
                </p>
              </div>
            </div>

            <div class="grid grid-cols-2 gap-2 pt-2 border-t border-white/10 text-[11px]">
              <div>
                <span class="text-white/55 block">Stay Dates</span>
                <span class="font-data-mono font-semibold text-white">
                  {{ selectedRoom.activeStay.check_in_date }} &rarr; {{ selectedRoom.activeStay.check_out_date }}
                </span>
              </div>
              <div>
                <span class="text-white/55 block">Duration</span>
                <span class="font-data-mono font-semibold text-[#F5B942]">
                  {{ calculateNights(selectedRoom.activeStay.check_in_date, selectedRoom.activeStay.check_out_date) || selectedRoom.activeStay.nights || 1 }} night(s)
                </span>
              </div>
            </div>

            <div class="flex items-center justify-between pt-2 border-t border-white/10 text-xs">
              <span class="text-white/65">Paid / Balance</span>
              <span class="font-data-mono font-bold">
                <span class="text-[#34D399]">{{ formatCurrency(selectedRoom.stayPaid) }}</span>
                <span class="text-white/40 mx-1">/</span>
                <span :class="selectedRoom.stayBalance > 0 ? 'text-[#FB923C]' : 'text-white/75'">
                  {{ formatCurrency(selectedRoom.stayBalance) }} due
                </span>
              </span>
            </div>
          </div>

          <div
            v-else
            class="p-3.5 rounded-2xl bg-surface-dim border border-dashed border-border-card text-xs text-on-surface-variant flex items-center gap-2.5"
          >
            <span class="material-symbols-outlined text-[20px] text-primary">bed</span>
            <span>
              {{
                selectedRoom.boardStatus === 'clean'
                  ? 'Unit is freshly prepared and ready for an immediate walk-in check-in.'
                  : selectedRoom.boardStatus === 'dirty'
                    ? 'Unit requires housekeeping turnover before next guest arrival.'
                    : 'Unit is marked out of order for maintenance.'
              }}
            </span>
          </div>

          <!-- Primary Action Buttons for Selected House -->
          <div class="space-y-2 pt-1">
            <button
              v-if="selectedRoom.boardStatus === 'clean' && !isHousekeeping"
              type="button"
              @click="router.push({ path: '/app/pos', query: { room: selectedRoom.id } })"
              class="w-full py-2.5 px-4 rounded-full bg-primary text-white text-xs font-bold hover:opacity-90 inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <span class="material-symbols-outlined text-[16px]">login</span>
              <span>Check In Guest to {{ selectedRoom.room_number }}</span>
            </button>

            <button
              v-if="selectedRoom.activeStay && !isHousekeeping"
              type="button"
              @click="handleCheckOut(selectedRoom)"
              class="w-full py-2.5 px-4 rounded-full bg-hero-dark text-white text-xs font-bold hover:opacity-90 inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <span class="material-symbols-outlined text-[16px]">logout</span>
              <span>Check Out &amp; Trigger Housekeeping</span>
            </button>

            <button
              v-if="selectedRoom.boardStatus === 'dirty' || selectedRoom.boardStatus === 'maintenance'"
              type="button"
              @click="setHousekeeping(selectedRoom, 'clean')"
              class="w-full py-2.5 px-4 rounded-full bg-primary text-white text-xs font-bold hover:opacity-90 inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <span class="material-symbols-outlined text-[16px]">cleaning_services</span>
              <span>Mark Ready / Clean</span>
            </button>

            <!-- Secondary Housekeeping + Owner Edit Row -->
            <div class="grid grid-cols-3 gap-1.5">
              <button
                type="button"
                :disabled="selectedRoom.boardStatus === 'dirty' || Boolean(selectedRoom.activeStay)"
                @click="setHousekeeping(selectedRoom, 'dirty')"
                class="py-1.5 px-2 rounded-xl border border-border-card text-[11px] font-semibold text-on-surface-variant hover:bg-surface-dim disabled:opacity-40 cursor-pointer"
              >
                Mark Dirty
              </button>
              <button
                type="button"
                :disabled="selectedRoom.boardStatus === 'maintenance' || Boolean(selectedRoom.activeStay)"
                @click="setHousekeeping(selectedRoom, 'maintenance')"
                class="py-1.5 px-2 rounded-xl border border-border-card text-[11px] font-semibold text-on-surface-variant hover:text-error disabled:opacity-40 cursor-pointer"
              >
                Maint.
              </button>
              <button
                v-if="isOwner"
                type="button"
                @click="openEditRoom(selectedRoom)"
                class="py-1.5 px-2 rounded-xl border border-border-card text-[11px] font-semibold text-primary hover:bg-primary-container/40 cursor-pointer"
              >
                Edit Unit
              </button>
              <button
                v-else-if="isHousekeeping"
                type="button"
                @click="router.push('/app/maintenance')"
                class="py-1.5 px-2 rounded-xl border border-border-card text-[11px] font-semibold text-primary hover:bg-primary-container/40 cursor-pointer"
              >
                Log Repair
              </button>
              <button
                v-else
                type="button"
                @click="router.push('/app/pos')"
                class="py-1.5 px-2 rounded-xl border border-border-card text-[11px] font-semibold text-primary hover:bg-primary-container/40 cursor-pointer"
              >
                POS Desk
              </button>
            </div>
          </div>
        </div>

        <!-- 2. Guests in Camp Strip (Hidden for Housekeeping to protect Guest PII) -->
        <div v-if="!isHousekeeping" class="card-bento p-4 space-y-3">
          <div class="flex items-center justify-between">
            <div class="flex items-center gap-1.5">
              <span class="material-symbols-outlined text-[17px] text-primary">groups</span>
              <h3 class="text-xs font-extrabold uppercase tracking-wider text-on-surface">Guests in Lodge</h3>
            </div>
            <span class="text-[11px] font-data-mono font-bold text-on-surface-muted">
              {{ inHouseGuests.length }} active
            </span>
          </div>

          <div v-if="inHouseGuests.length === 0" class="text-xs text-on-surface-variant py-1">
            No guests currently checked in. Click any green unit on the map to start a check-in.
          </div>

          <div v-else class="flex flex-wrap items-center gap-2">
            <button
              v-for="guest in inHouseGuests.slice(0, 6)"
              :key="guest.roomId"
              type="button"
              @click="selectedRoomId = guest.roomId"
              class="inline-flex items-center gap-1.5 pl-1 pr-2.5 py-1 rounded-full border text-[11px] font-semibold transition-colors cursor-pointer"
              :class="
                selectedRoomId === guest.roomId
                  ? 'bg-hero-dark text-[#F5B942] border-hero-dark'
                  : 'bg-surface-dim text-on-surface border-border-card hover:border-primary/40'
              "
            >
              <span class="w-6 h-6 rounded-full bg-primary/15 text-primary text-[10px] font-extrabold flex items-center justify-center">
                {{ guest.initials }}
              </span>
              <span class="truncate max-w-[92px]">{{ guest.roomNumber }}</span>
            </button>
          </div>
        </div>

        <!-- 3. 7-Day Calendar Strip & Live Activity Feed -->
        <div class="card-bento p-4 space-y-3">
          <div class="flex items-center justify-between">
            <div class="flex items-center gap-1.5">
              <span class="material-symbols-outlined text-[17px] text-primary">calendar_month</span>
              <h3 class="text-xs font-extrabold uppercase tracking-wider text-on-surface">Live Operations</h3>
            </div>
            <span class="text-[11px] font-data-mono text-on-surface-muted">{{ todayKey }}</span>
          </div>

          <!-- 7-Day Rolling Strip -->
          <div class="grid grid-cols-7 gap-1 text-center">
            <div
              v-for="day in weekStrip"
              :key="day.iso"
              class="py-1.5 rounded-xl border text-[10px]"
              :class="
                day.isToday
                  ? 'bg-[#F5B942] text-[#141712] border-[#F5B942] font-extrabold'
                  : 'bg-surface-dim text-on-surface-variant border-border-card/60 font-semibold'
              "
            >
              <div class="text-xs leading-tight">{{ day.dayNum }}</div>
              <div class="opacity-80">{{ day.weekday }}</div>
            </div>
          </div>

          <!-- Live Movement Timeline -->
          <div v-if="campActivities.length === 0" class="text-xs text-on-surface-variant pt-1">
            All units are clean and ready for arrivals.
          </div>
          <div v-else class="space-y-2 pt-1">
            <button
              v-for="ev in campActivities"
              :key="ev.id"
              type="button"
              @click="selectedRoomId = ev.roomId"
              class="w-full text-left flex items-start gap-2.5 p-2.5 rounded-xl border transition-colors cursor-pointer"
              :class="
                selectedRoomId === ev.roomId
                  ? 'bg-primary-container/35 border-primary/40'
                  : 'bg-surface-dim/70 border-border-card/70 hover:border-primary/30'
              "
            >
              <span
                class="w-2 h-2 rounded-full mt-1.5 shrink-0"
                :class="{
                  'bg-[#FB923C]': ev.tone === 'amber',
                  'bg-[#EAB308]': ev.tone === 'yellow',
                  'bg-[#34D399]': ev.tone === 'emerald',
                  'bg-[#F87171]': ev.tone === 'red'
                }"
              ></span>
              <div class="min-w-0">
                <span class="text-[9px] font-extrabold uppercase tracking-wider text-on-surface-muted block">
                  {{ ev.tag }}
                </span>
                <p class="text-xs font-bold text-on-surface truncate">{{ ev.title }}</p>
                <p class="text-[11px] text-on-surface-variant truncate">{{ ev.detail }}</p>
              </div>
            </button>
          </div>
        </div>
      </div>
    </div>

    <!-- ============================================================
         MODE 2: MULTI-DAY BOOKING TAPE CHART (ROOMS x 7 / 14 DAYS)
         ============================================================ -->
    <LodgeTapeChart
      v-else-if="viewMode === 'tape'"
      :rooms="enrichedRooms"
      :stays="state.stays"
      :payments="state.payments"
      :is-owner="isOwner"
      @book-range="handleTapeBookRange"
      @checkout-stay="handleTapeCheckoutStay"
      @locate-room="locateOnMap"
      @add-room="openCreateRoom"
    />

    <!-- ============================================================
         MODE 3: CLASSIC CARD GRID VIEW (1-Click Toggle)
         ============================================================ -->
    <template v-else>
      <div v-if="filteredRooms.length === 0" class="card-bento p-10 text-center space-y-2">
        <span class="material-symbols-outlined text-4xl text-on-surface-muted">hotel</span>
        <p class="text-sm font-bold text-on-surface">No rooms match this status filter</p>
        <p class="text-xs text-on-surface-variant">
          {{ state.rooms.length === 0 ? 'Add your lodge rooms with category and nightly ZMW rate to get started.' : 'Switch filter tabs to view other rooms.' }}
        </p>
      </div>

      <div v-else class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        <div
          v-for="room in filteredRooms"
          :key="room.id"
          class="card-bento p-4 flex flex-col justify-between gap-4"
          :class="{
            'border-primary/35': room.boardStatus === 'clean',
            'border-tertiary/45 bg-tertiary-container/15': room.boardStatus === 'dirty' || room.boardStatus === 'checkout_today',
            'border-error/40 bg-error-container/10': room.boardStatus === 'maintenance'
          }"
        >
          <div class="space-y-2.5">
            <div class="flex items-start justify-between gap-2">
              <div>
                <h3 class="text-base font-extrabold text-on-surface">Room {{ room.room_number }}</h3>
                <p class="text-xs text-on-surface-variant">{{ room.room_category }} &bull; Max {{ room.capacity }} guests</p>
              </div>
              <span
                class="badge-pill text-[10px] font-bold uppercase shrink-0"
                :class="{
                  'bg-primary-container text-primary': room.boardStatus === 'clean',
                  'bg-hero-dark text-white': room.boardStatus === 'occupied',
                  'bg-tertiary-container text-tertiary': room.boardStatus === 'dirty' || room.boardStatus === 'checkout_today',
                  'bg-error-container text-error': room.boardStatus === 'maintenance'
                }"
              >
                {{ statusLabel(room.boardStatus) }}
              </span>
            </div>

            <div v-if="!isHousekeeping" class="flex items-center justify-between px-3 py-2 rounded-xl bg-surface-dim border border-border-card/80">
              <span class="text-[11px] font-semibold text-on-surface-variant">Rack Rate</span>
              <span class="font-data-mono text-sm font-extrabold text-primary">{{ formatCurrency(room.nightly_rate) }} / night</span>
            </div>

            <div v-if="room.activeStay && !isHousekeeping" class="p-3 rounded-xl bg-surface-dim border border-border-card text-xs space-y-0.5">
              <p class="font-bold text-on-surface">{{ room.activeStay.guest_name }}</p>
              <p class="font-data-mono text-[11px] text-on-surface-variant">
                {{ room.activeStay.check_in_date }} &rarr; {{ room.activeStay.check_out_date }}
              </p>
            </div>
          </div>

          <!-- Quick Actions -->
          <div class="flex flex-wrap items-center gap-1.5 pt-2 border-t border-border-card/70">
            <button
              v-if="room.boardStatus === 'clean' && !isHousekeeping"
              type="button"
              @click="router.push({ path: '/app/pos', query: { room: room.id } })"
              class="flex-1 px-3 py-1.5 rounded-full bg-primary text-white text-xs font-bold hover:opacity-90 cursor-pointer"
            >
              Check In Guest
            </button>

            <button
              v-if="room.activeStay && !isHousekeeping"
              type="button"
              @click="handleCheckOut(room)"
              class="flex-1 px-3 py-1.5 rounded-full bg-hero-dark text-white text-xs font-bold hover:opacity-90 cursor-pointer"
            >
              Check Out
            </button>

            <button
              v-if="room.boardStatus === 'dirty' || room.boardStatus === 'maintenance'"
              type="button"
              @click="setHousekeeping(room, 'clean')"
              class="flex-1 px-3 py-1.5 rounded-full bg-primary text-white text-xs font-bold hover:opacity-90 cursor-pointer"
            >
              Mark Clean
            </button>

            <button
              type="button"
              @click="locateOnMap(room)"
              class="w-7 h-7 rounded-full border border-border-card flex items-center justify-center text-on-surface-variant hover:text-primary cursor-pointer"
              title="Locate on Compound Map"
            >
              <span class="material-symbols-outlined text-[15px]">location_on</span>
            </button>

            <button
              v-if="isOwner"
              type="button"
              @click="openEditRoom(room)"
              class="w-7 h-7 rounded-full border border-border-card flex items-center justify-center text-on-surface-variant hover:text-primary cursor-pointer"
              title="Edit room rate & category"
            >
              <span class="material-symbols-outlined text-[15px]">edit</span>
            </button>
          </div>
        </div>
      </div>
    </template>

    <!-- Add / Edit Room Modal (Owner Only) -->
    <div
      v-if="isRoomModalOpen"
      class="fixed inset-0 z-50 flex items-center justify-center p-4 bg-hero-dark/60 backdrop-blur-xs"
      @click.self="isRoomModalOpen = false"
    >
      <form @submit.prevent="saveRoom" class="w-full max-w-md bg-surface rounded-3xl border border-border-card shadow-2xl p-6 space-y-4">
        <div class="flex items-center justify-between">
          <h3 class="text-base font-bold text-on-surface">
            {{ editingRoom ? `Edit Room ${editingRoom.room_number}` : 'Add Lodge Room' }}
          </h3>
          <button type="button" @click="isRoomModalOpen = false" class="cursor-pointer text-on-surface-muted">
            <span class="material-symbols-outlined text-[20px]">close</span>
          </button>
        </div>

        <div v-if="roomFormError" class="p-3 rounded-xl bg-error-container/50 text-error text-xs font-semibold">
          {{ roomFormError }}
        </div>

        <div class="space-y-3">
          <div>
            <label class="block text-[11px] font-bold uppercase tracking-wider text-on-surface-variant mb-1">
              Room Number / Name <span class="text-error">*</span>
            </label>
            <input
              v-model="roomForm.room_number"
              type="text"
              required
              placeholder="e.g. Chalet 1, Suite A, or Room 101"
              class="w-full px-3.5 py-2.5 rounded-xl bg-surface-dim border border-border-card text-sm"
            />
          </div>

          <div class="grid grid-cols-2 gap-3">
            <div>
              <label class="block text-[11px] font-bold uppercase tracking-wider text-on-surface-variant mb-1">
                Category
              </label>
              <select
                v-model="roomForm.room_category"
                class="w-full px-3.5 py-2.5 rounded-xl bg-surface-dim border border-border-card text-sm"
              >
                <option v-for="cat in ROOM_CATEGORIES" :key="cat" :value="cat">{{ cat }}</option>
              </select>
            </div>
            <div>
              <label class="block text-[11px] font-bold uppercase tracking-wider text-on-surface-variant mb-1">
                Max Guests
              </label>
              <input
                v-model.number="roomForm.capacity"
                type="number"
                min="1"
                max="12"
                class="w-full px-3.5 py-2.5 rounded-xl bg-surface-dim border border-border-card text-sm font-data-mono"
              />
            </div>
          </div>

          <div>
            <label class="block text-[11px] font-bold uppercase tracking-wider text-on-surface-variant mb-1">
              Nightly Rack Rate (ZMW)
            </label>
            <input
              v-model="roomForm.nightly_rate"
              type="number"
              min="0"
              step="any"
              class="w-full px-3.5 py-2.5 rounded-xl bg-surface-dim border border-border-card text-sm font-data-mono"
            />
          </div>
        </div>

        <div class="flex justify-end gap-2 pt-2">
          <button
            type="button"
            @click="isRoomModalOpen = false"
            class="px-4 py-2 rounded-full border border-border-card text-xs font-semibold cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="submit"
            :disabled="isSavingRoom"
            class="btn-pill-primary px-5 py-2 text-xs font-bold cursor-pointer disabled:opacity-50"
          >
            {{ isSavingRoom ? 'Saving...' : (editingRoom ? 'Save Changes' : 'Add Room') }}
          </button>
        </div>
      </form>
    </div>
  </div>
</template>
