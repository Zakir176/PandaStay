<script setup>
import { ref, computed } from 'vue'
import { computeLodgeCompoundLayout } from '../lib/lodgeMapLayout'
import { formatCurrency } from '../utils/formatters'

const props = defineProps({
  propertyName: {
    type: String,
    default: 'Executive Lodge'
  },
  propertyLocation: {
    type: String,
    default: 'Zambia'
  },
  rooms: {
    type: Array,
    default: () => []
  },
  selectedRoomId: {
    type: String,
    default: ''
  },
  activeFilter: {
    type: String,
    default: 'all'
  },
  hideFinancials: {
    type: Boolean,
    default: false
  }
})

const emit = defineEmits(['select-room', 'quick-checkin', 'add-room'])

// Atmospheric Night Glow (like Kanzi Reserve reference) or crisp Daylight Botanical mode
const mapTheme = ref('night') // 'night' | 'day'
const showAllLabels = ref(true)
const zoom = ref(1)
const pan = ref({ x: 0, y: 0 })
const hoveredRoomId = ref('')
const isPanning = ref(false)
const panStart = ref({ x: 0, y: 0, origX: 0, origY: 0 })

const layout = computed(() => computeLodgeCompoundLayout(props.rooms))

const activeNode = computed(() => {
  const targetId = hoveredRoomId.value || props.selectedRoomId
  if (!targetId) return null
  return layout.value.nodes.find((n) => n.id === targetId) || null
})

const isRoomMatched = (room) => {
  if (props.activeFilter === 'all') return true
  return room.boardStatus === props.activeFilter
}

const statusMeta = (status) => {
  switch (status) {
    case 'occupied':
      return {
        label: 'Checked-In',
        short: 'OCCUPIED',
        dot: '#F5B942',
        glow: 'rgba(245, 185, 66, 0.42)',
        ring: '#F5B942',
        windowFill: '#FFE299',
        roofTop: '#4A3E2D',
        roofLeft: '#352B1E',
        roofRight: '#2A2218',
        pillBg: '#2A2112',
        pillText: '#FCD34D'
      }
    case 'checkout_today':
      return {
        label: 'Checkout Today',
        short: 'DUE OUT',
        dot: '#FB923C',
        glow: 'rgba(251, 146, 60, 0.48)',
        ring: '#FB923C',
        windowFill: '#FED7AA',
        roofTop: '#563924',
        roofLeft: '#3D2718',
        roofRight: '#2F1D12',
        pillBg: '#321B0D',
        pillText: '#FDBA74'
      }
    case 'dirty':
      return {
        label: 'Dirty / Cleaning',
        short: 'CLEANING',
        dot: '#EAB308',
        glow: 'rgba(234, 179, 8, 0.36)',
        ring: '#EAB308',
        windowFill: '#64748B',
        roofTop: '#47402A',
        roofLeft: '#332E1E',
        roofRight: '#262216',
        pillBg: '#2B240E',
        pillText: '#FDE047'
      }
    case 'maintenance':
      return {
        label: 'Maintenance',
        short: 'OUT OF ORDER',
        dot: '#F87171',
        glow: 'rgba(248, 113, 113, 0.35)',
        ring: '#F87171',
        windowFill: '#334155',
        roofTop: '#45282A',
        roofLeft: '#301C1D',
        roofRight: '#231415',
        pillBg: '#2F1315',
        pillText: '#FCA5A5'
      }
    default:
      return {
        label: 'Available',
        short: 'READY',
        dot: '#34D399',
        glow: 'rgba(52, 211, 153, 0.35)',
        ring: '#34D399',
        windowFill: '#A7F3D0',
        roofTop: '#244638',
        roofLeft: '#1A3429',
        roofRight: '#13271E',
        pillBg: '#0E2B20',
        pillText: '#6EE7B7'
      }
  }
}

const formatShortDate = (iso) => {
  if (!iso) return ''
  const dt = new Date(`${String(iso).slice(0, 10)}T00:00:00`)
  if (Number.isNaN(dt.getTime())) return iso
  return dt.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }).toUpperCase()
}

const calloutHeadline = (room) => {
  if (room.activeStay && !props.hideFinancials) {
    const first = String(room.activeStay.guest_name || 'Guest').split(' ')[0]
    return `${room.room_number} • ${first}`
  }
  return `${room.room_number} • ${room.room_category || 'Room'}`
}

const calloutSubline = (room) => {
  if (props.hideFinancials) {
    return `${statusMeta(room.boardStatus).short} • MAX ${room.capacity || 2}`
  }
  if (room.activeStay) {
    return `CHECK-OUT ${formatShortDate(room.activeStay.check_out_date)}`
  }
  return `${statusMeta(room.boardStatus).short} • ${formatCurrency(room.nightly_rate)}/NT`
}

const zoomIn = () => {
  zoom.value = Math.min(1.65, Number((zoom.value + 0.18).toFixed(2)))
}
const zoomOut = () => {
  zoom.value = Math.max(0.82, Number((zoom.value - 0.18).toFixed(2)))
  if (zoom.value <= 1) pan.value = { x: 0, y: 0 }
}
const resetView = () => {
  zoom.value = 1
  pan.value = { x: 0, y: 0 }
}

const onPointerDown = (e) => {
  if (e.target.closest('[data-room-node]')) return
  isPanning.value = true
  panStart.value = { x: e.clientX, y: e.clientY, origX: pan.value.x, origY: pan.value.y }
}

const onPointerMove = (e) => {
  if (!isPanning.value) return
  pan.value = {
    x: panStart.value.origX + (e.clientX - panStart.value.x),
    y: panStart.value.origY + (e.clientY - panStart.value.y)
  }
}

const onPointerUp = () => {
  isPanning.value = false
}

const activeGuestsCount = computed(() => props.rooms.filter((r) => Boolean(r.activeStay)).length)
const readyCount = computed(() => props.rooms.filter((r) => r.boardStatus === 'clean').length)
</script>

<template>
  <div
    class="relative rounded-[28px] overflow-hidden border shadow-xl select-none transition-colors duration-300"
    :class="
      mapTheme === 'night'
        ? 'bg-[#0C1614] border-[#253A33] text-[#F1EFE7]'
        : 'bg-[#E7EFEA] border-[#C5D8CD] text-[#11241C]'
    "
  >
    <!-- Top HUD Overlay (Kanzi Reserve Inspired Header Strip) -->
    <div
      class="relative z-10 flex flex-wrap items-center justify-between gap-3 px-4 sm:px-6 pt-4 pb-3 border-b"
      :class="mapTheme === 'night' ? 'border-white/8 bg-[#0E1B18]/85' : 'border-black/8 bg-white/75'"
    >
      <div class="min-w-0">
        <div class="flex items-center gap-2">
          <span
            class="w-2 h-2 rounded-full animate-pulse"
            :class="mapTheme === 'night' ? 'bg-[#F5B942]' : 'bg-primary'"
          ></span>
          <span
            class="text-[10px] font-bold uppercase tracking-[0.18em]"
            :class="mapTheme === 'night' ? 'text-[#E3C57E]' : 'text-primary'"
          >
            Live Estate Overview
          </span>
        </div>
        <h2 class="text-lg sm:text-xl font-extrabold tracking-tight truncate mt-0.5">
          {{ propertyName }}
        </h2>
        <p
          class="text-[11px] truncate"
          :class="mapTheme === 'night' ? 'text-[#9BB0A7]' : 'text-[#486357]'"
        >
          {{ propertyLocation }} &bull; Click any chalet or room to inspect status &amp; guest details
        </p>
      </div>

      <!-- Quick Compound Telemetry + Night/Day Toggle -->
      <div class="flex flex-wrap items-center gap-2">
        <div
          class="hidden sm:flex items-center gap-3 px-3.5 py-1.5 rounded-full text-[11px] font-data-mono font-semibold border"
          :class="
            mapTheme === 'night'
              ? 'bg-[#14231F] border-white/10 text-[#DCE7E1]'
              : 'bg-white border-black/10 text-[#133024]'
          "
        >
          <span class="inline-flex items-center gap-1.5">
            <span class="w-2 h-2 rounded-full bg-[#F5B942]"></span>
            {{ activeGuestsCount }} Occupied
          </span>
          <span class="opacity-30">|</span>
          <span class="inline-flex items-center gap-1.5">
            <span class="w-2 h-2 rounded-full bg-[#34D399]"></span>
            {{ readyCount }} Ready
          </span>
        </div>

        <!-- Night / Day Theme Switcher (echoing the Sun/Moon toggle in the reference video) -->
        <div
          class="inline-flex items-center p-0.5 rounded-full border"
          :class="mapTheme === 'night' ? 'bg-[#13221E] border-white/12' : 'bg-white border-black/10'"
        >
          <button
            type="button"
            @click="mapTheme = 'day'"
            class="w-7 h-7 rounded-full flex items-center justify-center transition-colors cursor-pointer"
            :class="mapTheme === 'day' ? 'bg-[#F5B942] text-[#1A160C]' : 'text-[#8CA39A] hover:text-white'"
            title="Daylight Estate View"
          >
            <span class="material-symbols-outlined text-[15px]">light_mode</span>
          </button>
          <button
            type="button"
            @click="mapTheme = 'night'"
            class="w-7 h-7 rounded-full flex items-center justify-center transition-colors cursor-pointer"
            :class="mapTheme === 'night' ? 'bg-[#F5B942] text-[#1A160C]' : 'text-[#4F685D] hover:text-black'"
            title="Atmospheric Lodge Night Glow"
          >
            <span class="material-symbols-outlined text-[15px]">dark_mode</span>
          </button>
        </div>
      </div>
    </div>

    <!-- Empty Lodge State -->
    <div
      v-if="rooms.length === 0"
      class="min-h-[460px] flex flex-col items-center justify-center p-8 text-center space-y-3"
    >
      <div class="w-16 h-16 rounded-2xl bg-[#F5B942]/15 border border-[#F5B942]/40 flex items-center justify-center text-[#F5B942]">
        <span class="material-symbols-outlined text-3xl">bungalow</span>
      </div>
      <h3 class="text-base font-bold">Your Lodge Compound Map is Ready</h3>
      <p class="text-xs max-w-sm opacity-75">
        Add your first chalet, suite, or standard room and PandaStays will automatically plot it onto your interactive compound overview.
      </p>
      <button
        type="button"
        @click="emit('add-room')"
        class="mt-1 px-5 py-2.5 rounded-full bg-[#F5B942] text-[#141712] text-xs font-extrabold hover:opacity-90 cursor-pointer"
      >
        + Add First Lodge Room
      </button>
    </div>

    <!-- Interactive 2.5D Isometric Estate Canvas -->
    <div
      v-else
      class="relative w-full h-[460px] sm:h-[540px] lg:h-[600px] overflow-hidden"
      :class="isPanning ? 'cursor-grabbing' : 'cursor-grab'"
      @pointerdown="onPointerDown"
      @pointermove="onPointerMove"
      @pointerup="onPointerUp"
      @pointerleave="onPointerUp"
    >
      <svg
        :viewBox="`0 0 ${layout.viewBox.width} ${layout.viewBox.height}`"
        class="w-full h-full transition-transform duration-150 ease-out"
        :style="{
          transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
          transformOrigin: 'center center'
        }"
        preserveAspectRatio="xMidYMid meet"
      >
        <defs>
          <!-- Ambient Estate Radial Vignette -->
          <radialGradient id="estateBgNight" cx="50%" cy="46%" r="62%">
            <stop offset="0%" stop-color="#192D27" />
            <stop offset="55%" stop-color="#101E1B" />
            <stop offset="100%" stop-color="#091210" />
          </radialGradient>
          <radialGradient id="estateBgDay" cx="50%" cy="46%" r="62%">
            <stop offset="0%" stop-color="#F1F6F1" />
            <stop offset="58%" stop-color="#DFEBE2" />
            <stop offset="100%" stop-color="#CBE0D2" />
          </radialGradient>

          <!-- Warm Lantern / Torchlight Ground Aura -->
          <radialGradient id="lanternGlow" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stop-color="#F5B942" stop-opacity="0.45" />
            <stop offset="55%" stop-color="#F5B942" stop-opacity="0.14" />
            <stop offset="100%" stop-color="#F5B942" stop-opacity="0" />
          </radialGradient>

          <!-- Emerald Ready Ground Aura -->
          <radialGradient id="readyGlow" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stop-color="#34D399" stop-opacity="0.34" />
            <stop offset="60%" stop-color="#34D399" stop-opacity="0.08" />
            <stop offset="100%" stop-color="#34D399" stop-opacity="0" />
          </radialGradient>

          <!-- Soft Building Drop Shadow -->
          <filter id="buildingShadow" x="-30%" y="-30%" width="160%" height="170%">
            <feDropShadow dx="0" dy="10" stdDeviation="7" flood-color="#000000" flood-opacity="0.45" />
          </filter>
        </defs>

        <!-- 1. Terrain Base -->
        <rect
          x="0"
          y="0"
          :width="layout.viewBox.width"
          :height="layout.viewBox.height"
          :fill="mapTheme === 'night' ? 'url(#estateBgNight)' : 'url(#estateBgDay)'"
        />

        <!-- 2. Topographic Contour Lines (subtle Kanzi Reserve map lines) -->
        <g
          fill="none"
          :stroke="mapTheme === 'night' ? '#335247' : '#96B5A3'"
          stroke-width="1"
          :opacity="mapTheme === 'night' ? 0.28 : 0.35"
        >
          <ellipse :cx="layout.viewBox.width * 0.5" :cy="layout.viewBox.height * 0.5" rx="520" ry="315" />
          <ellipse :cx="layout.viewBox.width * 0.5" :cy="layout.viewBox.height * 0.5" rx="430" ry="255" />
          <ellipse :cx="layout.viewBox.width * 0.5" :cy="layout.viewBox.height * 0.5" rx="330" ry="192" />
          <ellipse :cx="layout.viewBox.width * 0.5" :cy="layout.viewBox.height * 0.5" rx="220" ry="125" />
        </g>

        <!-- 3. Compound Perimeter Diamond Grounds -->
        <polygon
          :points="`${layout.viewBox.width / 2},44 ${layout.viewBox.width - 70},${layout.viewBox.height * 0.48} ${layout.viewBox.width / 2},${layout.viewBox.height - 36} 70,${layout.viewBox.height * 0.48}`"
          :fill="mapTheme === 'night' ? '#14241F' : '#D5E5D9'"
          :stroke="mapTheme === 'night' ? '#2A453B' : '#9CBCA8'"
          stroke-width="1.5"
          stroke-dasharray="6 6"
          opacity="0.72"
        />

        <!-- 4. Landscaped Gravel / Stone Courtyard Pathways -->
        <g fill="none" stroke-linecap="round" stroke-linejoin="round">
          <path
            v-for="(d, i) in layout.paths"
            :key="`path-base-${i}`"
            :d="d"
            :stroke="mapTheme === 'night' ? '#233830' : '#C3D6C7'"
            stroke-width="16"
          />
          <path
            v-for="(d, i) in layout.paths"
            :key="`path-center-${i}`"
            :d="d"
            :stroke="mapTheme === 'night' ? '#365246' : '#EBF3EC'"
            stroke-width="2"
            stroke-dasharray="4 8"
            opacity="0.65"
          />
        </g>

        <!-- 5. Perimeter Acacia / Botanical Trees -->
        <g v-for="(tree, idx) in layout.trees" :key="`tree-${idx}`" :transform="`translate(${tree.x}, ${tree.y}) scale(${tree.scale})`">
          <ellipse cx="4" cy="18" rx="22" ry="10" fill="#000000" opacity="0.28" />
          <rect x="-2.5" y="2" width="5" height="16" rx="2" :fill="mapTheme === 'night' ? '#3D3124' : '#6A523B'" />
          <ellipse
            cx="-10"
            cy="-2"
            rx="16"
            ry="10"
            :fill="mapTheme === 'night' ? '#1E3A2F' : '#4D8768'"
          />
          <ellipse
            cx="11"
            cy="0"
            rx="14"
            ry="9"
            :fill="mapTheme === 'night' ? '#254738' : '#5E9C7B'"
          />
          <ellipse
            cx="0"
            cy="-10"
            rx="18"
            ry="11"
            :fill="mapTheme === 'night' ? '#2E5644' : '#70B08D'"
          />
        </g>

        <!-- 6. Main Lodge & Reception Pavilion (Top Center Anchor) -->
        <g :transform="`translate(${layout.reception.x}, ${layout.reception.y})`" filter="url(#buildingShadow)">
          <!-- Warm reception courtyard glow -->
          <ellipse v-if="mapTheme === 'night'" cx="0" cy="18" rx="110" ry="52" fill="url(#lanternGlow)" />
          <!-- Stone terrace base -->
          <polygon points="0,-24 88,16 0,56 -88,16" :fill="mapTheme === 'night' ? '#26342F' : '#B7C9BD'" />
          <polygon points="-88,16 0,56 0,66 -88,26" :fill="mapTheme === 'night' ? '#192420' : '#96AE9E'" />
          <polygon points="88,16 0,56 0,66 88,26" :fill="mapTheme === 'night' ? '#111A17' : '#7D9886'" />
          <!-- Main lodge walls -->
          <polygon points="-64,12 0,42 0,14 -64,-16" :fill="mapTheme === 'night' ? '#3E3326' : '#C9B396'" />
          <polygon points="64,12 0,42 0,14 64,-16" :fill="mapTheme === 'night' ? '#2D241B' : '#AF9779'" />
          <!-- Illuminated Lobby Windows -->
          <polygon points="-46,12 -30,19 -30,8 -46,1" fill="#FCD34D" opacity="0.92" />
          <polygon points="-22,23 -6,30 -6,19 -22,12" fill="#FDE68A" opacity="0.92" />
          <polygon points="10,28 28,20 28,9 10,17" fill="#FCD34D" opacity="0.88" />
          <polygon points="36,16 50,10 50,-1 36,5" fill="#FDE68A" opacity="0.88" />
          <!-- Pitched Lodge Thatch / Slate Hip Roof -->
          <polygon points="0,-54 78,-14 0,24 -78,-14" :fill="mapTheme === 'night' ? '#5A4A36' : '#7A6247'" />
          <polygon points="0,-54 -78,-14 0,24" :fill="mapTheme === 'night' ? '#6D5A42' : '#8C7152'" />
          <polygon points="0,-54 78,-14 0,24" :fill="mapTheme === 'night' ? '#493B2A' : '#655039'" />
          <line x1="-26" y1="-41" x2="26" y2="-41" stroke="#E5C07B" stroke-width="2" opacity="0.7" />
          <!-- Corner Courtyard Lanterns -->
          <circle cx="-72" cy="18" r="3.5" fill="#FDE047" />
          <circle cx="72" cy="18" r="3.5" fill="#FDE047" />
          <circle cx="0" cy="52" r="4" fill="#FDE047" />

          <!-- Technical Leader-Line Tag for Reception (Kanzi Reserve signature detail) -->
          <g transform="translate(-145, -62)">
            <polyline points="82,22 104,22 122,38" fill="none" stroke="#E5C07B" stroke-width="1.2" opacity="0.75" />
            <circle cx="122" cy="38" r="2.8" fill="#F5B942" />
            <rect
              x="-52"
              y="0"
              width="136"
              height="36"
              rx="8"
              :fill="mapTheme === 'night' ? '#101D1A' : '#FFFFFF'"
              stroke="#F5B942"
              stroke-opacity="0.55"
              stroke-width="1.2"
            />
            <text
              x="16"
              y="15"
              text-anchor="middle"
              :fill="mapTheme === 'night' ? '#F8F4E8' : '#13271E'"
              font-size="9.5"
              font-weight="800"
              letter-spacing="1"
            >
              MAIN LODGE
            </text>
            <text
              x="16"
              y="28"
              text-anchor="middle"
              fill="#F5B942"
              font-size="8.5"
              font-weight="700"
              letter-spacing="0.8"
            >
              RECEPTION • POS
            </text>
          </g>
        </g>

        <!-- 7. Estate Gate Marker (Bottom Center) -->
        <g :transform="`translate(${layout.gate.x}, ${layout.gate.y})`">
          <rect x="-52" y="-9" width="104" height="22" rx="11" :fill="mapTheme === 'night' ? '#12211D' : '#FFFFFF'" :stroke="mapTheme === 'night' ? '#365549' : '#A4C2AF'" stroke-width="1.2" />
          <circle cx="-38" cy="2" r="3" fill="#34D399" />
          <text x="6" y="5.5" text-anchor="middle" :fill="mapTheme === 'night' ? '#C7DBD2' : '#264436'" font-size="9" font-weight="800" letter-spacing="1.2">
            LODGE GATE
          </text>
        </g>

        <!-- 8. Interactive Isometric Room / Chalet / Suite Buildings -->
        <g
          v-for="node in layout.nodes"
          :key="node.id"
          data-room-node="true"
          :transform="`translate(${node.x}, ${node.y + (selectedRoomId === node.id || hoveredRoomId === node.id ? -5 : 0)})`"
          class="cursor-pointer transition-all duration-200"
          :opacity="isRoomMatched(node.room) ? 1 : 0.28"
          @mouseenter="hoveredRoomId = node.id"
          @mouseleave="hoveredRoomId = ''"
          @click.stop="emit('select-room', node.room)"
        >
          <!-- Ambient Status Ground Glow -->
          <ellipse
            v-if="mapTheme === 'night' && (node.room.boardStatus === 'occupied' || node.room.boardStatus === 'checkout_today')"
            cx="0"
            cy="14"
            rx="72"
            ry="34"
            fill="url(#lanternGlow)"
          />
          <ellipse
            v-else-if="mapTheme === 'night' && node.room.boardStatus === 'clean'"
            cx="0"
            cy="14"
            rx="62"
            ry="29"
            fill="url(#readyGlow)"
          />

          <!-- Selected / Hovered Illuminated Perimeter Ring -->
          <polygon
            v-if="selectedRoomId === node.id || hoveredRoomId === node.id"
            points="0,-24 68,10 0,44 -68,10"
            fill="none"
            :stroke="statusMeta(node.room.boardStatus).ring"
            stroke-width="2.6"
            stroke-dasharray="6 4"
          />

          <!-- Building Shadow Wrapper -->
          <g filter="url(#buildingShadow)">
            <!-- Wooden Deck / Foundation Base -->
            <polygon
              points="0,-16 56,11 0,38 -56,11"
              :fill="mapTheme === 'night' ? '#2A2F2C' : '#C9D6CC'"
            />
            <polygon
              points="-56,11 0,38 0,45 -56,18"
              :fill="mapTheme === 'night' ? '#1A1F1D' : '#A6B9AC'"
            />
            <polygon
              points="56,11 0,38 0,45 56,18"
              :fill="mapTheme === 'night' ? '#121615' : '#8BA493'"
            />

            <!-- STYLE A: CHALET (Pitched Safari Tent / Timber Lodge Chalet) -->
            <template v-if="node.style === 'chalet'">
              <polygon points="-40,8 0,27 0,3 -40,-16" :fill="mapTheme === 'night' ? '#4C4132' : '#D5C3A5'" />
              <polygon points="40,8 0,27 0,3 40,-16" :fill="mapTheme === 'night' ? '#382F23' : '#BCA685'" />
              <!-- Warm lit windows / canvas glow -->
              <polygon points="-28,9 -12,17 -12,6 -28,-2" :fill="statusMeta(node.room.boardStatus).windowFill" opacity="0.92" />
              <polygon points="10,18 26,10 26,-1 10,7" :fill="statusMeta(node.room.boardStatus).windowFill" opacity="0.88" />
              <!-- Pitched A-frame Lodge Roof -->
              <polygon points="0,-42 52,-12 0,14 -52,-12" :fill="statusMeta(node.room.boardStatus).roofTop" />
              <polygon points="0,-42 -52,-12 0,14" :fill="statusMeta(node.room.boardStatus).roofLeft" />
              <polygon points="0,-42 52,-12 0,14" :fill="statusMeta(node.room.boardStatus).roofRight" />
              <line x1="0" y1="-42" x2="0" y2="14" stroke="#F5D08A" stroke-width="1.4" opacity="0.45" />
            </template>

            <!-- STYLE B: SUITE / EXECUTIVE VILLA (Wider Double-Tiered Roof) -->
            <template v-else-if="node.style === 'suite'">
              <polygon points="-46,8 0,30 0,2 -46,-20" :fill="mapTheme === 'night' ? '#3C4742' : '#D2DDD6'" />
              <polygon points="46,8 0,30 0,2 46,-20" :fill="mapTheme === 'night' ? '#2A332F' : '#B5C7BC'" />
              <!-- Panoramic Villa Windows -->
              <polygon points="-36,6 -20,14 -20,3 -36,-5" :fill="statusMeta(node.room.boardStatus).windowFill" opacity="0.95" />
              <polygon points="-14,17 -4,22 -4,11 -14,6" :fill="statusMeta(node.room.boardStatus).windowFill" opacity="0.9" />
              <polygon points="8,21 28,11 28,0 8,10" :fill="statusMeta(node.room.boardStatus).windowFill" opacity="0.9" />
              <!-- Lower Roof -->
              <polygon points="0,-34 56,-6 0,20 -56,-6" :fill="statusMeta(node.room.boardStatus).roofLeft" />
              <!-- Raised Clerestory Upper Pavilion -->
              <polygon points="0,-48 30,-32 0,-18 -30,-32" :fill="statusMeta(node.room.boardStatus).roofTop" stroke="#F5B942" stroke-opacity="0.45" stroke-width="1" />
            </template>

            <!-- STYLE C: APARTMENT (Two-Storey Serviced Residence) -->
            <template v-else-if="node.style === 'apartment'">
              <polygon points="-38,8 0,27 0,-14 -38,-33" :fill="mapTheme === 'night' ? '#364540' : '#CFDCD4'" />
              <polygon points="38,8 0,27 0,-14 38,-33" :fill="mapTheme === 'night' ? '#26322E' : '#B0C4B8'" />
              <!-- Ground & Upper Floor Windows -->
              <polygon points="-28,7 -12,15 -12,6 -28,-2" :fill="statusMeta(node.room.boardStatus).windowFill" opacity="0.9" />
              <polygon points="-28,-10 -12,-2 -12,-11 -28,-19" :fill="statusMeta(node.room.boardStatus).windowFill" opacity="0.88" />
              <polygon points="10,16 26,8 26,-1 10,7" :fill="statusMeta(node.room.boardStatus).windowFill" opacity="0.86" />
              <polygon points="10,-1 26,-9 26,-18 10,-10" :fill="statusMeta(node.room.boardStatus).windowFill" opacity="0.84" />
              <!-- Flat Architectural Roof Deck -->
              <polygon points="0,-52 44,-31 0,-10 -44,-31" :fill="statusMeta(node.room.boardStatus).roofTop" stroke="#34D399" stroke-opacity="0.35" stroke-width="1" />
            </template>

            <!-- STYLE D: STANDARD / DELUXE COTTAGE -->
            <template v-else>
              <polygon points="-40,8 0,28 0,4 -40,-16" :fill="mapTheme === 'night' ? '#3E4641' : '#D5E0D8'" />
              <polygon points="40,8 0,28 0,4 40,-16" :fill="mapTheme === 'night' ? '#2B322E' : '#B6C7BC'" />
              <polygon points="-28,8 -12,16 -12,6 -28,-2" :fill="statusMeta(node.room.boardStatus).windowFill" opacity="0.92" />
              <polygon points="10,17 26,9 26,-1 10,7" :fill="statusMeta(node.room.boardStatus).windowFill" opacity="0.88" />
              <polygon points="0,-36 50,-11 0,14 -50,-11" :fill="statusMeta(node.room.boardStatus).roofTop" />
              <polygon points="0,-36 -50,-11 0,14" :fill="statusMeta(node.room.boardStatus).roofLeft" />
              <polygon points="0,-36 50,-11 0,14" :fill="statusMeta(node.room.boardStatus).roofRight" />
            </template>

            <!-- Front Porch Beacon Light -->
            <circle
              cx="0"
              cy="34"
              r="4.2"
              :fill="statusMeta(node.room.boardStatus).dot"
              stroke="#0B1412"
              stroke-width="1.2"
            />
          </g>

          <!-- Compact Room Plate Badge (always readable when labels toggled on) -->
          <g v-if="showAllLabels" transform="translate(0, 48)">
            <rect
              x="-54"
              y="-10"
              width="108"
              height="21"
              rx="10.5"
              :fill="selectedRoomId === node.id ? '#F5B942' : statusMeta(node.room.boardStatus).pillBg"
              :stroke="statusMeta(node.room.boardStatus).ring"
              :stroke-opacity="selectedRoomId === node.id ? 1 : 0.55"
              stroke-width="1.1"
            />
            <circle
              cx="-42"
              cy="0.5"
              r="3.2"
              :fill="selectedRoomId === node.id ? '#111812' : statusMeta(node.room.boardStatus).dot"
            />
            <text
              x="5"
              y="3.8"
              text-anchor="middle"
              :fill="selectedRoomId === node.id ? '#111812' : statusMeta(node.room.boardStatus).pillText"
              font-size="9.5"
              font-weight="800"
              letter-spacing="0.3"
            >
              {{ String(node.room.room_number).length > 13 ? `${String(node.room.room_number).slice(0, 12)}…` : node.room.room_number }}
            </text>
          </g>
        </g>

        <!-- 9. Active / Hovered Leader-Line Callout HUD (Rendered On Top of All Roofs!) -->
        <g v-if="activeNode" :transform="`translate(${activeNode.x}, ${activeNode.y - 44})`" style="pointer-events: none;">
          <polyline
            :points="
              activeNode.wing === 'central'
                ? '0,8 0,-18'
                : activeNode.x > layout.viewBox.width * 0.62
                  ? '0,8 -18,-16 -36,-16'
                  : '0,8 18,-16 36,-16'
            "
            fill="none"
            :stroke="statusMeta(activeNode.room.boardStatus).ring"
            stroke-width="1.8"
          />
          <circle cx="0" cy="8" r="3.8" :fill="statusMeta(activeNode.room.boardStatus).ring" />
          <g
            :transform="
              activeNode.wing === 'central'
                ? 'translate(-94, -64)'
                : activeNode.x > layout.viewBox.width * 0.62
                  ? 'translate(-224, -40)'
                  : 'translate(36, -40)'
            "
          >
            <rect
              x="0"
              y="0"
              width="188"
              height="46"
              rx="10"
              fill="#0D1916"
              fill-opacity="0.96"
              :stroke="statusMeta(activeNode.room.boardStatus).ring"
              stroke-width="1.4"
            />
            <circle cx="15" cy="17" r="4" :fill="statusMeta(activeNode.room.boardStatus).dot" />
            <text x="26" y="20" fill="#FFFFFF" font-size="10.8" font-weight="800" letter-spacing="0.3">
              {{ calloutHeadline(activeNode.room).slice(0, 23) }}
            </text>
            <text
              x="15"
              y="36"
              :fill="statusMeta(activeNode.room.boardStatus).pillText"
              font-size="9.5"
              font-weight="700"
              letter-spacing="0.5"
            >
              {{ calloutSubline(activeNode.room).slice(0, 29) }}
            </text>
          </g>
        </g>
      </svg>

      <!-- Bottom-Left Compass Rose & Legend -->
      <div class="absolute bottom-3.5 left-4 z-10 flex items-end gap-3 pointer-events-none">
        <div
          class="hidden sm:flex w-12 h-12 rounded-full border items-center justify-center relative"
          :class="mapTheme === 'night' ? 'bg-[#0E1B18]/85 border-white/12 text-[#A7BDB3]' : 'bg-white/85 border-black/10 text-[#2E4D3E]'"
        >
          <span class="absolute top-1 text-[8px] font-extrabold text-[#F5B942]">N</span>
          <span class="absolute bottom-1 text-[8px] font-bold opacity-60">S</span>
          <span class="absolute left-1.5 text-[8px] font-bold opacity-60">W</span>
          <span class="absolute right-1.5 text-[8px] font-bold opacity-60">E</span>
          <span class="w-1.5 h-1.5 rounded-full bg-[#F5B942]"></span>
        </div>

        <div
          class="flex flex-wrap items-center gap-2.5 px-3 py-1.5 rounded-xl border text-[10px] font-semibold backdrop-blur-xs"
          :class="mapTheme === 'night' ? 'bg-[#0E1B18]/88 border-white/10 text-[#CBE0D6]' : 'bg-white/90 border-black/10 text-[#1F3A2E]'"
        >
          <span class="inline-flex items-center gap-1"><span class="w-2 h-2 rounded-full bg-[#34D399]"></span>Available</span>
          <span class="inline-flex items-center gap-1"><span class="w-2 h-2 rounded-full bg-[#F5B942]"></span>Occupied</span>
          <span class="inline-flex items-center gap-1"><span class="w-2 h-2 rounded-full bg-[#FB923C]"></span>Due Out</span>
          <span class="inline-flex items-center gap-1"><span class="w-2 h-2 rounded-full bg-[#EAB308]"></span>Cleaning</span>
          <span class="inline-flex items-center gap-1"><span class="w-2 h-2 rounded-full bg-[#F87171]"></span>Maint.</span>
        </div>
      </div>

      <!-- Bottom-Right Zoom & Layer Controls (matching reference video controls) -->
      <div class="absolute bottom-3.5 right-4 z-10 flex flex-col gap-1.5">
        <button
          type="button"
          @click="zoomIn"
          class="w-8 h-8 rounded-xl border flex items-center justify-center transition-colors cursor-pointer"
          :class="mapTheme === 'night' ? 'bg-[#101E1B]/92 border-white/15 text-white hover:border-[#F5B942]' : 'bg-white/92 border-black/12 text-[#12271E] hover:border-primary'"
          title="Zoom In"
        >
          <span class="material-symbols-outlined text-[18px]">add</span>
        </button>
        <button
          type="button"
          @click="zoomOut"
          class="w-8 h-8 rounded-xl border flex items-center justify-center transition-colors cursor-pointer"
          :class="mapTheme === 'night' ? 'bg-[#101E1B]/92 border-white/15 text-white hover:border-[#F5B942]' : 'bg-white/92 border-black/12 text-[#12271E] hover:border-primary'"
          title="Zoom Out"
        >
          <span class="material-symbols-outlined text-[18px]">remove</span>
        </button>
        <button
          type="button"
          @click="resetView"
          class="w-8 h-8 rounded-xl border flex items-center justify-center transition-colors cursor-pointer"
          :class="mapTheme === 'night' ? 'bg-[#101E1B]/92 border-white/15 text-white hover:border-[#F5B942]' : 'bg-white/92 border-black/12 text-[#12271E] hover:border-primary'"
          title="Reset Estate View"
        >
          <span class="material-symbols-outlined text-[17px]">center_focus_strong</span>
        </button>
        <button
          type="button"
          @click="showAllLabels = !showAllLabels"
          class="w-8 h-8 rounded-xl border flex items-center justify-center transition-colors cursor-pointer"
          :class="
            showAllLabels
              ? 'bg-[#F5B942] border-[#F5B942] text-[#111812]'
              : (mapTheme === 'night' ? 'bg-[#101E1B]/92 border-white/15 text-white' : 'bg-white/92 border-black/12 text-[#12271E]')
          "
          title="Toggle Room Labels"
        >
          <span class="material-symbols-outlined text-[17px]">layers</span>
        </button>
      </div>
    </div>
  </div>
</template>
