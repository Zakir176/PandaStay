<script setup>
import { ref, computed, onMounted, onUnmounted } from 'vue'
import { ROOM_CATEGORIES, toIsoDateKey } from '../lib/hospitalityEngine'
import {
  addDaysIso,
  buildDateWindow,
  computeRoomTimelineBars,
  computeDailyOccupancySummary,
  resolveDragBookingRange
} from '../lib/lodgeTapeChart'
import { formatCurrency } from '../utils/formatters'

const props = defineProps({
  rooms: {
    type: Array,
    default: () => []
  },
  stays: {
    type: Array,
    default: () => []
  },
  payments: {
    type: Array,
    default: () => []
  },
  isOwner: {
    type: Boolean,
    default: false
  }
})

const emit = defineEmits(['book-range', 'checkout-stay', 'locate-room', 'add-room'])

const todayKey = toIsoDateKey(new Date())
// Start 1 day before today so reception sees yesterday's carryovers + today + upcoming fortnight
const windowStart = ref(addDaysIso(todayKey, -1))
const spanDays = ref(14) // 7 | 14
const categoryFilter = ref('all')
const searchText = ref('')
const inspectedBar = ref(null)

// Interactive click-and-drag multi-night booking selection state
const dragState = ref({
  active: false,
  room: null,
  anchorIso: '',
  hoverIso: ''
})

const dateWindow = computed(() => buildDateWindow(windowStart.value, spanDays.value, todayKey))

const rangeLabel = computed(() => {
  const cols = dateWindow.value
  if (!cols.length) return ''
  const first = cols[0]
  const last = cols[cols.length - 1]
  return `${first.monthShort} ${first.dayNum} – ${last.monthShort} ${last.dayNum}`
})

const paidByStayMap = computed(() => {
  const map = new Map()
  for (const p of props.payments || []) {
    if (p.stay_id && p.status === 'success') {
      map.set(p.stay_id, (map.get(p.stay_id) || 0) + Number(p.amount || 0))
    }
  }
  return map
})

const filteredRooms = computed(() => {
  const q = searchText.value.trim().toLowerCase()
  return (props.rooms || []).filter((room) => {
    if (categoryFilter.value !== 'all' && (room.room_category || 'Standard') !== categoryFilter.value) {
      return false
    }
    if (!q) return true
    const matchesRoom =
      String(room.room_number || '').toLowerCase().includes(q) ||
      String(room.room_category || '').toLowerCase().includes(q)
    if (matchesRoom) return true
    // Also match any guest staying in this room
    return (props.stays || []).some(
      (s) =>
        s.room_id === room.id &&
        s.status !== 'cancelled' &&
        s.status !== 'no_show' &&
        String(s.guest_name || '').toLowerCase().includes(q)
    )
  })
})

const rowsWithBars = computed(() => {
  return filteredRooms.value.map((room) => ({
    room,
    isMaintenance: room.housekeeping_status === 'maintenance',
    bars: computeRoomTimelineBars(room.id, props.stays, dateWindow.value, paidByStayMap.value)
  }))
})

const dailySummary = computed(() =>
  computeDailyOccupancySummary(filteredRooms.value, props.stays, dateWindow.value)
)

const activeDragPreview = computed(() => {
  if (!dragState.value.active || !dragState.value.room) return null
  return resolveDragBookingRange(
    dragState.value.room.id,
    props.stays,
    dragState.value.anchorIso,
    dragState.value.hoverIso
  )
})

const isCellInDragSelection = (roomId, colIso) => {
  if (!dragState.value.active || dragState.value.room?.id !== roomId || !activeDragPreview.value) {
    return false
  }
  const { checkIn, checkOut } = activeDragPreview.value
  return Boolean(checkIn && checkOut && colIso >= checkIn && colIso < checkOut)
}

const shiftWindow = (deltaDays) => {
  windowStart.value = addDaysIso(windowStart.value, deltaDays)
}

const jumpToToday = () => {
  windowStart.value = addDaysIso(todayKey, -1)
}

const onCellPointerDown = (room, col) => {
  if (room.housekeeping_status === 'maintenance') return
  inspectedBar.value = null
  dragState.value = {
    active: true,
    room,
    anchorIso: col.iso,
    hoverIso: col.iso
  }
}

const onCellPointerEnter = (room, col) => {
  if (!dragState.value.active || dragState.value.room?.id !== room.id) return
  dragState.value.hoverIso = col.iso
}

const finalizeDragSelection = () => {
  if (!dragState.value.active) return
  const room = dragState.value.room
  const preview = activeDragPreview.value
  dragState.value = { active: false, room: null, anchorIso: '', hoverIso: '' }

  if (room && preview?.valid) {
    emit('book-range', {
      room,
      checkIn: preview.checkIn,
      checkOut: preview.checkOut,
      nights: preview.nights
    })
  }
}

const openBarInspector = (bar, room) => {
  inspectedBar.value = { ...bar, room }
}

const triggerCheckoutFromInspector = () => {
  if (!inspectedBar.value) return
  emit('checkout-stay', inspectedBar.value.stay)
  inspectedBar.value = null
}

const handleGlobalPointerUp = () => {
  if (dragState.value.active) {
    finalizeDragSelection()
  }
}

onMounted(() => {
  window.addEventListener('pointerup', handleGlobalPointerUp)
})
onUnmounted(() => {
  window.removeEventListener('pointerup', handleGlobalPointerUp)
})

const barToneClass = (status) => {
  if (status === 'checked_in') {
    return 'bg-hero-dark text-white border-[#F5B942]/60 shadow-sm'
  }
  if (status === 'reserved') {
    return 'bg-[#FEF3C7] text-[#78350F] border-[#F59E0B]/70'
  }
  return 'bg-surface-dim text-on-surface-variant border-border-card opacity-75'
}
</script>

<template>
  <div class="space-y-4 select-none">
    <!-- Top Calendar Toolbar -->
    <div class="card-bento p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
      <!-- Left: Window Navigation + Range Label -->
      <div class="flex flex-wrap items-center gap-2">
        <div class="inline-flex items-center rounded-full border border-border-card bg-surface-dim p-0.5">
          <button
            type="button"
            @click="shiftWindow(-7)"
            class="px-2.5 py-1.5 rounded-full text-xs font-bold text-on-surface-variant hover:text-on-surface hover:bg-surface inline-flex items-center gap-0.5 transition-colors cursor-pointer"
            title="Previous 7 days"
          >
            <span class="material-symbols-outlined text-[16px]">chevron_left</span>
            <span class="hidden sm:inline">Prev</span>
          </button>
          <button
            type="button"
            @click="jumpToToday"
            class="px-3 py-1.5 rounded-full text-xs font-extrabold text-primary hover:bg-primary-container/60 transition-colors cursor-pointer"
          >
            Today
          </button>
          <button
            type="button"
            @click="shiftWindow(7)"
            class="px-2.5 py-1.5 rounded-full text-xs font-bold text-on-surface-variant hover:text-on-surface hover:bg-surface inline-flex items-center gap-0.5 transition-colors cursor-pointer"
            title="Next 7 days"
          >
            <span class="hidden sm:inline">Next</span>
            <span class="material-symbols-outlined text-[16px]">chevron_right</span>
          </button>
        </div>

        <span class="badge-pill bg-primary-container text-primary font-data-mono text-xs font-bold">
          {{ rangeLabel }}
        </span>

        <!-- 7d / 14d Span Switcher -->
        <div class="inline-flex items-center rounded-full border border-border-card bg-surface-dim p-0.5">
          <button
            v-for="d in [7, 14]"
            :key="d"
            type="button"
            @click="spanDays = d"
            class="px-3 py-1 rounded-full text-[11px] font-bold transition-colors cursor-pointer"
            :class="spanDays === d ? 'bg-hero-dark text-white' : 'text-on-surface-variant hover:text-on-surface'"
          >
            {{ d }} Days
          </button>
        </div>
      </div>

      <!-- Right: Room/Guest Search + Category Filter -->
      <div class="flex flex-wrap items-center gap-2">
        <div class="relative flex-1 sm:flex-none sm:w-52">
          <span class="material-symbols-outlined text-[16px] text-on-surface-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none">
            search
          </span>
          <input
            v-model="searchText"
            type="text"
            placeholder="Filter room or guest..."
            class="w-full pl-8 pr-3 py-1.5 rounded-full bg-surface-dim border border-border-card text-xs text-on-surface placeholder:text-on-surface-muted focus:outline-none focus:border-primary"
          />
        </div>

        <select
          v-model="categoryFilter"
          class="px-3 py-1.5 rounded-full bg-surface-dim border border-border-card text-xs font-semibold text-on-surface focus:outline-none focus:border-primary cursor-pointer"
        >
          <option value="all">All Categories</option>
          <option v-for="cat in ROOM_CATEGORIES" :key="cat" :value="cat">{{ cat }}</option>
        </select>
      </div>
    </div>

    <!-- Drag-to-Book Live Helper Strip + Legend -->
    <div class="flex flex-wrap items-center justify-between gap-2 px-1 text-[11px] text-on-surface-variant">
      <div class="flex flex-wrap items-center gap-3">
        <span class="inline-flex items-center gap-1.5 font-semibold">
          <span class="w-3 h-3 rounded-sm bg-hero-dark border border-[#F5B942]/70"></span>
          Checked-In
        </span>
        <span class="inline-flex items-center gap-1.5 font-semibold">
          <span class="w-3 h-3 rounded-sm bg-[#FEF3C7] border border-[#F59E0B]"></span>
          Reserved
        </span>
        <span class="inline-flex items-center gap-1.5 font-semibold">
          <span class="w-3 h-3 rounded-sm bg-surface-dim border border-border-card"></span>
          Checked-Out
        </span>
        <span class="inline-flex items-center gap-1.5 font-semibold">
          <span class="w-3 h-3 rounded-sm bg-primary/15 border border-primary/50"></span>
          Click or drag open dates to book
        </span>
      </div>

      <div
        v-if="activeDragPreview"
        class="px-3 py-1 rounded-full text-xs font-bold font-data-mono"
        :class="
          activeDragPreview.valid
            ? 'bg-primary text-white shadow-xs'
            : 'bg-error-container text-error'
        "
      >
        <template v-if="activeDragPreview.valid">
          {{ dragState.room?.room_number }} &bull; {{ activeDragPreview.nights }} night(s):
          {{ activeDragPreview.checkIn }} &rarr; {{ activeDragPreview.checkOut }}
        </template>
        <template v-else>
          Overlap detected on selected dates
        </template>
      </div>
    </div>

    <!-- Empty Lodge State -->
    <div v-if="rooms.length === 0" class="card-bento p-10 text-center space-y-3">
      <span class="material-symbols-outlined text-4xl text-on-surface-muted">calendar_month</span>
      <p class="text-sm font-bold text-on-surface">No lodge rooms registered yet</p>
      <p class="text-xs text-on-surface-variant max-w-md mx-auto">
        Add your chalets, suites, or rooms to unlock the interactive 14-day booking tape chart.
      </p>
      <button
        v-if="isOwner"
        type="button"
        @click="emit('add-room')"
        class="btn-pill-primary px-5 py-2 text-xs font-bold cursor-pointer"
      >
        + Add First Lodge Room
      </button>
    </div>

    <!-- Main Scrollable Tape Chart Grid -->
    <div v-else class="card-bento overflow-hidden border border-border-card">
      <div class="overflow-x-auto">
        <div
          class="min-w-[820px]"
          :style="{
            '--days': dateWindow.length
          }"
        >
          <!-- 1. Sticky Header Row (Room Label + Date Columns) -->
          <div
            class="grid border-b border-border-card bg-surface-dim/80"
            :style="{ gridTemplateColumns: `204px repeat(${dateWindow.length}, minmax(56px, 1fr))` }"
          >
            <div class="sticky left-0 z-20 bg-surface-dim px-4 py-3 border-r border-border-card flex flex-col justify-center">
              <span class="text-[10px] font-extrabold uppercase tracking-wider text-on-surface-muted">
                Rooms &amp; Rates
              </span>
              <span class="text-xs font-bold text-on-surface mt-0.5">
                {{ filteredRooms.length }} Unit{{ filteredRooms.length === 1 ? '' : 's' }}
              </span>
            </div>

            <div
              v-for="(col, idx) in dateWindow"
              :key="col.iso"
              class="px-1 py-2 text-center border-r border-border-card/60 last:border-r-0 flex flex-col items-center justify-center relative"
              :class="[
                col.isToday ? 'bg-primary/12' : (col.isWeekend ? 'bg-surface-container/60' : '')
              ]"
            >
              <span
                class="text-[9px] font-bold uppercase tracking-wider"
                :class="col.isToday ? 'text-primary' : 'text-on-surface-muted'"
              >
                {{ col.isMonthStart ? col.monthShort : col.weekday }}
              </span>
              <span
                class="w-7 h-7 rounded-full flex items-center justify-center text-xs font-extrabold font-data-mono mt-0.5"
                :class="col.isToday ? 'bg-primary text-white shadow-xs' : 'text-on-surface'"
              >
                {{ col.dayNum }}
              </span>
              <span
                class="text-[9px] font-data-mono font-semibold mt-0.5"
                :class="dailySummary[idx]?.free === 0 ? 'text-error' : 'text-primary'"
              >
                {{ dailySummary[idx]?.free ?? 0 }} free
              </span>
            </div>
          </div>

          <!-- 2. Room Rows -->
          <div
            v-if="rowsWithBars.length === 0"
            class="p-8 text-center text-xs text-on-surface-variant"
          >
            No rooms or guests match "{{ searchText }}".
          </div>

          <div v-else class="divide-y divide-border-card/70">
            <div
              v-for="row in rowsWithBars"
              :key="row.room.id"
              class="grid relative group"
              :style="{ gridTemplateColumns: `204px repeat(${dateWindow.length}, minmax(56px, 1fr))` }"
            >
              <!-- Sticky Room Identity Cell -->
              <div class="sticky left-0 z-10 bg-surface group-hover:bg-surface-dim/70 transition-colors px-3.5 py-3 border-r border-border-card flex items-center justify-between gap-2">
                <div class="min-w-0">
                  <div class="flex items-center gap-1.5">
                    <span
                      class="w-2 h-2 rounded-full shrink-0"
                      :class="{
                        'bg-[#34D399]': row.room.boardStatus === 'clean',
                        'bg-[#F5B942]': row.room.boardStatus === 'occupied',
                        'bg-[#FB923C]': row.room.boardStatus === 'checkout_today',
                        'bg-[#EAB308]': row.room.boardStatus === 'dirty',
                        'bg-[#F87171]': row.room.boardStatus === 'maintenance'
                      }"
                    ></span>
                    <span class="text-xs font-extrabold text-on-surface truncate">
                      {{ row.room.room_number }}
                    </span>
                  </div>
                  <p class="text-[10px] text-on-surface-variant truncate mt-0.5">
                    {{ row.room.room_category || 'Standard' }} &bull;
                    <span class="font-data-mono font-semibold text-primary">{{ formatCurrency(row.room.nightly_rate) }}</span>
                  </p>
                </div>
                <button
                  type="button"
                  @click="emit('locate-room', row.room)"
                  class="w-6 h-6 rounded-lg border border-border-card/80 flex items-center justify-center text-on-surface-muted hover:text-primary hover:border-primary/40 shrink-0 cursor-pointer"
                  title="Locate on Compound Map"
                >
                  <span class="material-symbols-outlined text-[14px]">location_on</span>
                </button>
              </div>

              <!-- Interactive Day Cells + Overlaid Stay Bars -->
              <div
                class="relative grid"
                :style="{
                  gridColumn: `2 / span ${dateWindow.length}`,
                  gridTemplateColumns: `repeat(${dateWindow.length}, minmax(56px, 1fr))`
                }"
              >
                <!-- Underlying Clickable / Draggable Open Date Cells -->
                <div
                  v-for="col in dateWindow"
                  :key="`${row.room.id}-${col.iso}`"
                  :data-tape-cell="`${row.room.id}:${col.iso}`"
                  @pointerdown="onCellPointerDown(row.room, col)"
                  @pointerenter="onCellPointerEnter(row.room, col)"
                  class="h-14 border-r border-border-card/50 last:border-r-0 flex items-center justify-center transition-colors relative"
                  :class="[
                    row.isMaintenance
                      ? 'bg-error-container/15 cursor-not-allowed'
                      : isCellInDragSelection(row.room.id, col.iso)
                        ? (activeDragPreview?.valid ? 'bg-primary/25 ring-1 ring-inset ring-primary' : 'bg-error/20 ring-1 ring-inset ring-error')
                        : col.isToday
                          ? 'bg-primary/5 hover:bg-primary/14 cursor-crosshair'
                          : col.isWeekend
                            ? 'bg-surface-container/35 hover:bg-primary/10 cursor-crosshair'
                            : 'hover:bg-primary/10 cursor-crosshair'
                  ]"
                >
                  <span
                    v-if="!row.isMaintenance"
                    class="material-symbols-outlined text-[15px] text-primary/45 opacity-0 hover:opacity-100 transition-opacity pointer-events-none"
                  >
                    add
                  </span>
                </div>

                <!-- Floating Booked Stay Bars Positioned Exactly Over Nights -->
                <button
                  v-for="bar in row.bars"
                  :key="bar.id"
                  type="button"
                  data-tape-bar="true"
                  @pointerdown.stop
                  @click.stop="openBarInspector(bar, row.room)"
                  class="absolute top-2 bottom-2 z-10 px-2.5 flex items-center justify-between gap-1.5 text-left border transition-transform hover:scale-[1.01] hover:z-20 cursor-pointer overflow-hidden"
                  :class="[
                    barToneClass(bar.status),
                    bar.startsBeforeWindow ? 'rounded-l-none border-l-0' : 'rounded-l-xl',
                    bar.endsAfterWindow ? 'rounded-r-none border-r-0' : 'rounded-r-xl'
                  ]"
                  :style="{
                    left: `calc(${(bar.startCol / dateWindow.length) * 100}% + ${bar.startsBeforeWindow ? '0px' : '4px'})`,
                    width: `calc(${(bar.spanCols / dateWindow.length) * 100}% - ${(bar.startsBeforeWindow ? 0 : 4) + (bar.endsAfterWindow ? 0 : 4)}px)`
                  }"
                  :title="`${bar.guestName} (${bar.stay.check_in_date} → ${bar.stay.check_out_date})`"
                >
                  <div class="flex items-center gap-1.5 min-w-0">
                    <span
                      class="w-5 h-5 rounded-full text-[9px] font-extrabold flex items-center justify-center shrink-0"
                      :class="bar.status === 'checked_in' ? 'bg-[#F5B942]/25 text-[#F5B942]' : 'bg-black/10 text-current'"
                    >
                      {{ bar.guestInitials }}
                    </span>
                    <span class="text-[11px] font-bold truncate">
                      {{ bar.guestName }}
                    </span>
                  </div>
                  <span
                    v-if="bar.balanceDue > 0 && bar.spanCols >= 2"
                    class="px-1.5 py-0.5 rounded-md text-[9px] font-extrabold uppercase shrink-0"
                    :class="bar.status === 'checked_in' ? 'bg-[#FB923C]/25 text-[#FDBA74]' : 'bg-error/15 text-error'"
                  >
                    Due
                  </span>
                </button>
              </div>
            </div>
          </div>

          <!-- 3. Bottom Daily Occupancy Forecast Strip -->
          <div
            class="grid border-t border-border-card bg-surface-dim/90"
            :style="{ gridTemplateColumns: `204px repeat(${dateWindow.length}, minmax(56px, 1fr))` }"
          >
            <div class="sticky left-0 z-20 bg-surface-dim px-4 py-2.5 border-r border-border-card flex items-center gap-1.5">
              <span class="material-symbols-outlined text-[15px] text-primary">analytics</span>
              <span class="text-[10px] font-extrabold uppercase tracking-wider text-on-surface-variant">
                Occupancy %
              </span>
            </div>

            <div
              v-for="stat in dailySummary"
              :key="`occ-${stat.iso}`"
              class="px-1.5 py-2 border-r border-border-card/50 last:border-r-0 flex flex-col items-center justify-center gap-1"
            >
              <span
                class="text-[10px] font-data-mono font-extrabold"
                :class="
                  stat.occupancyPct >= 80
                    ? 'text-primary'
                    : stat.occupancyPct >= 40
                      ? 'text-on-surface'
                      : 'text-on-surface-muted'
                "
              >
                {{ stat.occupancyPct }}%
              </span>
              <div class="w-full h-1.5 rounded-full bg-border-card/80 overflow-hidden">
                <div
                  class="h-full rounded-full transition-all"
                  :class="stat.occupancyPct >= 80 ? 'bg-primary' : 'bg-[#F5B942]'"
                  :style="{ width: `${stat.occupancyPct}%` }"
                ></div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>

    <!-- Selected Stay Inspection Popover Modal -->
    <div
      v-if="inspectedBar"
      class="fixed inset-0 z-50 flex items-center justify-center p-4 bg-hero-dark/55 backdrop-blur-xs"
      @click.self="inspectedBar = null"
    >
      <div class="w-full max-w-md bg-surface rounded-3xl border border-border-card shadow-2xl p-5 space-y-4">
        <div class="flex items-start justify-between gap-2">
          <div>
            <span class="badge-pill bg-primary-container text-primary text-[10px] font-bold uppercase tracking-wider">
              {{ inspectedBar.room?.room_number }} &bull; {{ inspectedBar.room?.room_category || 'Standard' }}
            </span>
            <h3 class="text-lg font-extrabold text-on-surface mt-1">
              {{ inspectedBar.guestName }}
            </h3>
            <p class="text-xs font-data-mono text-on-surface-variant">
              {{ inspectedBar.stay.guest_phone || 'Walk-In Guest' }}
              <template v-if="inspectedBar.stay.guest_id_number">
                &bull; ID: {{ inspectedBar.stay.guest_id_number }}
              </template>
            </p>
          </div>
          <button type="button" @click="inspectedBar = null" class="text-on-surface-muted hover:text-on-surface cursor-pointer">
            <span class="material-symbols-outlined text-[20px]">close</span>
          </button>
        </div>

        <div class="grid grid-cols-2 gap-2.5 text-xs">
          <div class="p-3 rounded-2xl bg-surface-dim border border-border-card">
            <span class="text-[10px] font-bold uppercase tracking-wider text-on-surface-muted block">Stay Dates</span>
            <span class="font-data-mono font-bold text-on-surface mt-0.5 block">
              {{ inspectedBar.stay.check_in_date }} &rarr; {{ inspectedBar.stay.check_out_date }}
            </span>
            <span class="text-[11px] text-on-surface-variant">{{ inspectedBar.nights }} night(s)</span>
          </div>
          <div class="p-3 rounded-2xl bg-surface-dim border border-border-card">
            <span class="text-[10px] font-bold uppercase tracking-wider text-on-surface-muted block">Folio Status</span>
            <span class="font-data-mono font-bold text-primary mt-0.5 block">
              Paid {{ formatCurrency(inspectedBar.paidAmount) }}
            </span>
            <span
              class="text-[11px] font-data-mono font-semibold"
              :class="inspectedBar.balanceDue > 0 ? 'text-error' : 'text-on-surface-variant'"
            >
              {{ inspectedBar.balanceDue > 0 ? `${formatCurrency(inspectedBar.balanceDue)} balance due` : 'Settled in full' }}
            </span>
          </div>
        </div>

        <div class="flex flex-wrap items-center gap-2 pt-1">
          <button
            v-if="inspectedBar.status === 'checked_in'"
            type="button"
            @click="triggerCheckoutFromInspector"
            class="flex-1 py-2.5 px-4 rounded-full bg-hero-dark text-white text-xs font-bold hover:opacity-90 cursor-pointer"
          >
            Check Out Guest
          </button>
          <button
            type="button"
            @click="emit('locate-room', inspectedBar.room); inspectedBar = null"
            class="flex-1 py-2.5 px-4 rounded-full border border-border-card text-xs font-bold text-on-surface hover:bg-surface-dim cursor-pointer"
          >
            View on Map
          </button>
        </div>
      </div>
    </div>
  </div>
</template>
