<script setup>
import { ref, computed } from 'vue'
import { useRouter } from 'vue-router'
import { useStore } from '../lib/store'
import { useAuth } from '../lib/auth'
import { ROOM_CATEGORIES, toIsoDateKey } from '../lib/hospitalityEngine'
import { formatCurrency } from '../utils/formatters'
import { BentoSkeleton } from '../components'

const router = useRouter()
const { state, updateRoomHousekeeping, checkOutGuest, addLodgeRoom, updateLodgeRoom } = useStore()
const { currentRole } = useAuth()

const statusFilter = ref('all') // all | clean | occupied | checkout_today | dirty | maintenance
const todayKey = toIsoDateKey(new Date())
const boardToast = ref('')
const isRoomModalOpen = ref(false)
const editingRoom = ref(null)
const isSavingRoom = ref(false)
const roomFormError = ref('')

const roomForm = ref({
  room_number: '',
  room_category: 'Standard',
  nightly_rate: 650,
  capacity: 2
})

const isOwner = computed(() => currentRole.value === 'landlord')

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

    return {
      ...room,
      activeStay: checkoutTodayStay || activeStay || null,
      boardStatus
    }
  })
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

const showToast = (msg) => {
  boardToast.value = msg
  setTimeout(() => {
    if (boardToast.value === msg) boardToast.value = ''
  }, 3600)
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

const openCreateRoom = () => {
  editingRoom.value = null
  roomFormError.value = ''
  roomForm.value = { room_number: '', room_category: 'Standard', nightly_rate: 650, capacity: 2 }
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
    <!-- Header -->
    <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
      <div>
        <span class="badge-pill bg-primary-container text-primary text-[11px] font-bold uppercase tracking-wider">
          Executive Suite • Housekeeping & Inventory
        </span>
        <h1 class="text-xl sm:text-2xl font-extrabold text-on-surface tracking-tight mt-1">
          Live Room Status Board
        </h1>
      </div>
      <div class="flex flex-wrap items-center gap-2">
        <button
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

    <!-- Filter Pills -->
    <div class="flex flex-wrap items-center gap-2">
      <button
        v-for="tab in [
          { id: 'all', label: `All Rooms (${counts.all})` },
          { id: 'clean', label: `Available (${counts.clean})` },
          { id: 'occupied', label: `Checked-In (${counts.occupied})` },
          { id: 'checkout_today', label: `Checkout Today (${counts.checkout_today})` },
          { id: 'dirty', label: `Dirty / Cleaning (${counts.dirty})` },
          { id: 'maintenance', label: `Maintenance (${counts.maintenance})` }
        ]"
        :key="tab.id"
        type="button"
        @click="statusFilter = tab.id"
        class="px-3.5 py-1.5 rounded-full text-xs font-semibold border transition-colors cursor-pointer"
        :class="
          statusFilter === tab.id
            ? 'bg-hero-dark text-white border-hero-dark'
            : 'bg-surface text-on-surface-variant border-border-card hover:border-primary/40'
        "
      >
        {{ tab.label }}
      </button>
    </div>

    <!-- Room Cards Grid -->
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
              <p class="text-xs text-on-surface-variant">{{ room.room_category }} • Max {{ room.capacity }} guests</p>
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
              {{
                room.boardStatus === 'clean'
                  ? 'Available'
                  : room.boardStatus === 'occupied'
                    ? 'Checked-In'
                    : room.boardStatus === 'checkout_today'
                      ? 'Checkout Today'
                      : room.boardStatus === 'dirty'
                        ? 'Dirty / Cleaning'
                        : 'Maintenance'
              }}
            </span>
          </div>

          <div class="flex items-center justify-between px-3 py-2 rounded-xl bg-surface-dim border border-border-card/80">
            <span class="text-[11px] font-semibold text-on-surface-variant">Rack Rate</span>
            <span class="font-data-mono text-sm font-extrabold text-primary">{{ formatCurrency(room.nightly_rate) }} / night</span>
          </div>

          <div v-if="room.activeStay" class="p-3 rounded-xl bg-surface-dim border border-border-card text-xs space-y-0.5">
            <p class="font-bold text-on-surface">{{ room.activeStay.guest_name }}</p>
            <p class="font-data-mono text-[11px] text-on-surface-variant">
              {{ room.activeStay.check_in_date }} &rarr; {{ room.activeStay.check_out_date }}
            </p>
          </div>
        </div>

        <!-- Quick Actions -->
        <div class="flex flex-wrap items-center gap-1.5 pt-2 border-t border-border-card/70">
          <button
            v-if="room.boardStatus === 'clean'"
            type="button"
            @click="router.push({ path: '/app/pos', query: { room: room.id } })"
            class="flex-1 px-3 py-1.5 rounded-full bg-primary text-white text-xs font-bold hover:opacity-90 cursor-pointer"
          >
            Check In Guest
          </button>

          <button
            v-if="room.activeStay"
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
            v-if="room.boardStatus === 'clean'"
            type="button"
            @click="setHousekeeping(room, 'dirty')"
            class="px-2.5 py-1.5 rounded-full border border-border-card text-[11px] font-semibold text-on-surface-variant hover:bg-surface-dim cursor-pointer"
            title="Mark Dirty"
          >
            Dirty
          </button>

          <button
            v-if="room.boardStatus !== 'maintenance' && !room.activeStay"
            type="button"
            @click="setHousekeeping(room, 'maintenance')"
            class="px-2.5 py-1.5 rounded-full border border-border-card text-[11px] font-semibold text-on-surface-variant hover:text-error cursor-pointer"
            title="Mark Maintenance"
          >
            Maint.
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
              placeholder="e.g. 101, Chalet 3, or Suite A"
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
                class="w-full px-3 py-2.5 rounded-xl bg-surface-dim border border-border-card text-sm"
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
