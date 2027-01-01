<script setup>
import { computed, ref, watch, onMounted, onUnmounted, nextTick } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { tourState, stopOnboardingTour } from '../lib/tourGuide'

const route = useRoute()
const router = useRouter()

// Layout constants (reproduced faithfully from AgriSense-AI TourGuide.vue)
const MARGIN = 12       // min gap between card and viewport edge
const GAP = 14          // gap between spotlight cutout and tour card
const SPOT_PAD = 8      // spotlight breathing padding around target element
const MOBILE_BP = 640   // card switches to thumb-friendly top/bottom sheet below this
const SIDEBAR_BP = 768  // matches AppLayout md breakpoint (sidebar is off-canvas below)

const cardRef = ref(null)
const nextBtnRef = ref(null)
const spot = ref(null)  // { top, left, width, height } or null for centered modal step
const cardPos = ref({ top: 0, left: 0, width: 360, sheet: false, anchor: 'bottom' })
const isCentered = ref(true)

let runId = 0           // invalidates stale async locate() runs
let targetEl = null
let measureRaf = 0
let settleTimers = []

const currentStepObj = computed(() => tourState.steps[tourState.currentStep] || null)
const isLastStep = computed(
  () => tourState.steps.length > 0 && tourState.currentStep === tourState.steps.length - 1
)
const progressPct = computed(() => {
  if (!tourState.steps.length) return 0
  return ((tourState.currentStep + 1) / tourState.steps.length) * 100
})
const stepIcon = computed(() => currentStepObj.value?.icon || 'help_outline')

// ── Styles ────────────────────────────────────────────────────────────────────
const spotStyle = computed(() => {
  const s = spot.value
  if (!s) {
    // Centered modal step: zero-size box at center whose huge box-shadow dims viewport
    return {
      position: 'fixed',
      top: '50%',
      left: '50%',
      width: '0px',
      height: '0px',
      borderRadius: '18px',
      boxShadow: '0 0 0 9999px rgba(7, 16, 12, 0.72)',
      zIndex: 99998,
      pointerEvents: 'none'
    }
  }
  return {
    position: 'fixed',
    top: `${s.top - SPOT_PAD}px`,
    left: `${s.left - SPOT_PAD}px`,
    width: `${s.width + SPOT_PAD * 2}px`,
    height: `${s.height + SPOT_PAD * 2}px`,
    borderRadius: '18px',
    boxShadow:
      '0 0 0 9999px rgba(7, 16, 12, 0.72), 0 0 0 2px var(--color-primary, #10B981), 0 0 26px 4px rgba(16, 185, 129, 0.42)',
    zIndex: 99998,
    pointerEvents: 'none'
  }
})

const cardStyle = computed(() => {
  const p = cardPos.value
  if (p.sheet) {
    const base = {
      position: 'fixed',
      left: `${MARGIN}px`,
      right: `${MARGIN}px`,
      maxHeight: '56vh',
      zIndex: 99999
    }
    return p.anchor === 'top'
      ? { ...base, top: `calc(${MARGIN}px + env(safe-area-inset-top, 0px))` }
      : { ...base, bottom: `calc(${MARGIN}px + env(safe-area-inset-bottom, 0px))` }
  }
  return {
    position: 'fixed',
    top: `${p.top}px`,
    left: `${p.left}px`,
    width: `${p.width}px`,
    maxHeight: `calc(100vh - ${MARGIN * 2}px)`,
    zIndex: 99999
  }
})

// ── Responsive Card Positioning ──────────────────────────────────────────────
const positionCard = () => {
  const vw = window.innerWidth
  const vh = window.innerHeight
  const s = spot.value
  const card = cardRef.value
  const height = card ? card.offsetHeight : 230

  // Mobile (<640px): bottom sheet, or top sheet if the spotlight lives in the lower half
  if (vw < MOBILE_BP) {
    if (!s) {
      cardPos.value = { sheet: true, anchor: 'bottom' }
    } else {
      const centerY = s.top + s.height / 2
      cardPos.value = { sheet: true, anchor: centerY > vh / 2 ? 'top' : 'bottom' }
    }
    isCentered.value = !s
    return
  }

  const width = Math.min(vw >= 1024 ? 390 : 348, vw - MARGIN * 2)

  if (!s) {
    cardPos.value = {
      sheet: false,
      width,
      top: Math.max(MARGIN, (vh - height) / 2),
      left: Math.max(MARGIN, (vw - width) / 2)
    }
    isCentered.value = true
    return
  }
  isCentered.value = false

  const r = {
    top: s.top - SPOT_PAD,
    left: s.left - SPOT_PAD,
    right: s.left + s.width + SPOT_PAD,
    bottom: s.top + s.height + SPOT_PAD
  }
  const cx = (r.left + r.right) / 2
  const cy = (r.top + r.bottom) / 2
  const clampX = (x) => Math.max(MARGIN, Math.min(vw - width - MARGIN, x))
  const clampY = (y) => Math.max(MARGIN, Math.min(vh - height - MARGIN, y))

  const candidates = {
    bottom: { fits: r.bottom + GAP + height <= vh - MARGIN, top: r.bottom + GAP, left: clampX(cx - width / 2) },
    top:    { fits: r.top - GAP - height >= MARGIN,         top: r.top - GAP - height, left: clampX(cx - width / 2) },
    right:  { fits: r.right + GAP + width <= vw - MARGIN,   top: clampY(cy - height / 2), left: r.right + GAP },
    left:   { fits: r.left - GAP - width >= MARGIN,         top: clampY(cy - height / 2), left: r.left - GAP - width }
  }
  const opposite = { top: 'bottom', bottom: 'top', left: 'right', right: 'left' }
  const preferred = currentStepObj.value?.placement || 'bottom'
  const order = [preferred, opposite[preferred], 'bottom', 'top', 'right', 'left']
  const pick = order.find((k) => candidates[k].fits)

  if (pick) {
    cardPos.value = { sheet: false, width, top: candidates[pick].top, left: candidates[pick].left }
  } else {
    // Huge spotlight target (e.g. main view area): float card cleanly near bottom-right/center
    cardPos.value = {
      sheet: false,
      width,
      top: clampY(vh - height - MARGIN - 10),
      left: clampX(vw - width - MARGIN - 10)
    }
  }
}

const schedulePosition = async () => {
  await nextTick()
  requestAnimationFrame(positionCard)
}

// ── Target Resolution & Measurement ──────────────────────────────────────────
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

const waitForElement = (selector, timeout = 2600) =>
  new Promise((resolve) => {
    const existing = document.querySelector(selector)
    if (existing) return resolve(existing)
    const start = Date.now()
    const timer = setInterval(() => {
      const found = document.querySelector(selector)
      if (found || Date.now() - start > timeout) {
        clearInterval(timer)
        resolve(found || null)
      }
    }, 50)
  })

const resolveTarget = (step, el) => {
  if (!el) return null
  return step.closest ? (el.closest(step.closest) || el) : el
}

const measure = () => {
  cancelAnimationFrame(measureRaf)
  measureRaf = requestAnimationFrame(() => {
    if (!tourState.active) return
    const step = currentStepObj.value
    if (!step || !step.targetSelector) return

    if (!targetEl || !targetEl.isConnected) {
      targetEl = resolveTarget(step, document.querySelector(step.targetSelector))
    }
    if (!targetEl) {
      spot.value = null
      positionCard()
      return
    }

    const b = targetEl.getBoundingClientRect()
    const vw = window.innerWidth
    const vh = window.innerHeight
    const top = Math.max(b.top, SPOT_PAD)
    const left = Math.max(b.left, SPOT_PAD)
    const bottom = Math.min(b.bottom, vh - SPOT_PAD)
    const right = Math.min(b.right, vw - SPOT_PAD)

    if (right - left < 6 || bottom - top < 6) {
      spot.value = null
    } else {
      spot.value = { top, left, width: right - left, height: bottom - top }
    }
    positionCard()
  })
}

const clearSettleTimers = () => {
  settleTimers.forEach(clearTimeout)
  settleTimers = []
}

const focusNext = async () => {
  await nextTick()
  nextBtnRef.value?.focus({ preventScroll: true })
}

const locate = async () => {
  const id = ++runId
  clearSettleTimers()
  if (!tourState.active) return

  const step = currentStepObj.value
  if (!step) return

  // Sync mobile drawer / sidebar expansion state for sidebar-targeted steps
  const wasOpen = tourState.sidebarOpen
  const wantOpen = !!step.needsSidebar
  tourState.sidebarOpen = wantOpen
  const drawerMoving = window.innerWidth < SIDEBAR_BP && wasOpen !== wantOpen

  if (step.route && route.path !== step.route) {
    try {
      await router.push(step.route)
    } catch {
      // ignore duplicate navigation
    }
    await nextTick()
    await sleep(340)
  } else if (drawerMoving) {
    await sleep(320)
  } else if (wantOpen) {
    await sleep(140)
  }
  if (id !== runId) return

  targetEl = null
  if (!step.targetSelector) {
    spot.value = null
    isCentered.value = true
    schedulePosition()
    focusNext()
    return
  }

  const found = await waitForElement(step.targetSelector)
  if (id !== runId) return

  targetEl = resolveTarget(step, found)
  if (!targetEl) {
    // Graceful fallback: show centered card instead of locking up
    spot.value = null
    isCentered.value = true
    schedulePosition()
    focusNext()
    return
  }

  targetEl.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'auto' })
  measure()
  focusNext()

  // Re-measure as animations, charts, or async views settle
  settleTimers = [250, 600, 1100].map((ms) =>
    setTimeout(() => {
      if (id === runId) measure()
    }, ms)
  )
}

// ── Navigation Controls ──────────────────────────────────────────────────────
const nextStep = () => {
  if (isLastStep.value) {
    endTour(true)
  } else {
    tourState.currentStep += 1
  }
}

const prevStep = () => {
  if (tourState.currentStep > 0) {
    tourState.currentStep -= 1
  }
}

const skipTour = () => endTour(false)

const endTour = (completed) => {
  runId++
  clearSettleTimers()
  spot.value = null
  targetEl = null
  stopOnboardingTour(completed)
}

const onKeydown = (e) => {
  if (!tourState.active) return
  if (e.key === 'Escape') {
    e.preventDefault()
    skipTour()
  } else if (e.key === 'ArrowRight') {
    e.preventDefault()
    nextStep()
  } else if (e.key === 'ArrowLeft') {
    e.preventDefault()
    prevStep()
  }
}

// ── Watchers & Lifecycle ─────────────────────────────────────────────────────
watch(
  () => tourState.active,
  (active) => {
    if (active) {
      spot.value = null
      isCentered.value = true
      schedulePosition()
      locate()
    } else {
      spot.value = null
      targetEl = null
    }
  }
)

watch(
  () => tourState.currentStep,
  () => {
    if (tourState.active) locate()
  }
)

onMounted(() => {
  window.addEventListener('resize', measure)
  window.addEventListener('orientationchange', measure)
  window.addEventListener('scroll', measure, true)
  window.addEventListener('keydown', onKeydown)
  if (tourState.active) locate()
})

onUnmounted(() => {
  window.removeEventListener('resize', measure)
  window.removeEventListener('orientationchange', measure)
  window.removeEventListener('scroll', measure, true)
  window.removeEventListener('keydown', onKeydown)
  cancelAnimationFrame(measureRaf)
  clearSettleTimers()
})
</script>

<template>
  <!-- Completion Toast Notification -->
  <Transition name="tour-toast">
    <div
      v-if="tourState.toastMessage"
      class="fixed bottom-5 right-5 z-[99995] max-w-sm px-4 py-3 rounded-2xl bg-hero-dark text-white border border-primary/40 shadow-2xl flex items-center gap-2.5 text-xs font-semibold"
      role="status"
      aria-live="polite"
    >
      <span class="w-6 h-6 rounded-full bg-primary/25 text-primary-accent flex items-center justify-center shrink-0">
        <span class="material-symbols-outlined text-[16px]">check_circle</span>
      </span>
      <span class="leading-snug">{{ tourState.toastMessage }}</span>
      <button
        type="button"
        @click="tourState.toastMessage = ''"
        class="ml-1 text-white/60 hover:text-white cursor-pointer"
        aria-label="Dismiss notification"
      >
        <span class="material-symbols-outlined text-[15px]">close</span>
      </button>
    </div>
  </Transition>

  <!-- Interactive Spotlight Onboarding Overlay -->
  <div
    v-if="tourState.active && currentStepObj"
    class="fixed inset-0 z-[99990] overflow-hidden pointer-events-none"
    role="presentation"
  >
    <!-- Input blocker: stops accidental clicks, wheel & touch scroll so spotlight never drifts -->
    <div
      class="fixed inset-0 bg-transparent pointer-events-auto touch-none"
      @click.stop
      @wheel.prevent
      @touchmove.prevent
    ></div>

    <!-- Animated Spotlight Cutout -->
    <div class="tour-spot" :style="spotStyle" aria-hidden="true"></div>

    <!-- Floating Responsive Tour Card / Mobile Sheet -->
    <div
      ref="cardRef"
      :style="cardStyle"
      class="tour-card pointer-events-auto flex flex-col bg-surface/96 backdrop-blur-md border border-border-card rounded-2xl shadow-2xl overflow-hidden text-on-surface"
      role="dialog"
      aria-modal="true"
      aria-live="polite"
      aria-label="PandaStays interactive user guide"
    >
      <!-- Top Progress Bar -->
      <div class="h-1.5 w-full bg-surface-dim shrink-0">
        <div
          class="h-full bg-gradient-to-r from-primary to-primary-accent transition-all duration-300 ease-out"
          :style="{ width: progressPct + '%' }"
        ></div>
      </div>

      <!-- Step Content -->
      <div :key="tourState.currentStep" class="tour-content flex-1 min-h-0 overflow-y-auto p-4 sm:p-5">
        <!-- Meta Row -->
        <div class="flex items-center justify-between gap-3 mb-3">
          <span class="text-[10px] font-extrabold text-primary uppercase tracking-[0.14em] font-data-mono">
            Step {{ tourState.currentStep + 1 }} of {{ tourState.steps.length }}
          </span>
          <button
            v-if="!isLastStep"
            type="button"
            @click="skipTour"
            class="min-h-[30px] px-2 -mr-2 text-[11px] text-on-surface-muted hover:text-on-surface transition uppercase font-bold cursor-pointer rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          >
            Skip Tour
          </button>
        </div>

        <!-- Title & Gradient Icon -->
        <div class="flex gap-3" :class="isCentered ? 'flex-col items-center text-center' : 'items-start'">
          <div
            class="shrink-0 flex items-center justify-center rounded-xl bg-gradient-to-br from-primary to-hero-dark text-white shadow-md"
            :class="isCentered ? 'h-14 w-14 rounded-2xl' : 'h-9 w-9'"
          >
            <span class="material-symbols-outlined" :class="isCentered ? 'text-[30px]' : 'text-[20px]'">
              {{ stepIcon }}
            </span>
          </div>

          <div class="min-w-0">
            <h3
              class="font-extrabold text-on-surface leading-tight tracking-tight"
              :class="isCentered ? 'text-lg' : 'text-sm sm:text-[15px]'"
            >
              {{ currentStepObj.title }}
            </h3>
            <p class="mt-1.5 text-xs sm:text-[13px] text-on-surface-variant leading-relaxed font-medium">
              {{ currentStepObj.content }}
            </p>
          </div>
        </div>

        <!-- Step Dot Indicators (compact progress cue) -->
        <div
          class="flex items-center gap-1 mt-4"
          :class="isCentered ? 'justify-center' : 'justify-start'"
          aria-hidden="true"
        >
          <span
            v-for="(s, idx) in tourState.steps"
            :key="s.id"
            class="h-1.5 rounded-full transition-all duration-200"
            :class="
              idx === tourState.currentStep
                ? 'w-5 bg-primary'
                : idx < tourState.currentStep
                  ? 'w-1.5 bg-primary/50'
                  : 'w-1.5 bg-border-card'
            "
          ></span>
        </div>
      </div>

      <!-- Footer Action Bar -->
      <div class="flex items-center justify-between gap-3 px-4 sm:px-5 py-3 border-t border-border-card bg-surface-dim/40 shrink-0">
        <button
          v-if="tourState.currentStep > 0"
          type="button"
          @click="prevStep"
          class="flex items-center gap-1 min-h-[38px] px-3 rounded-xl border border-border-card bg-surface hover:bg-surface-dim text-xs font-bold text-on-surface-variant hover:text-on-surface transition cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
        >
          <span class="material-symbols-outlined text-[16px]">chevron_left</span>
          <span>Back</span>
        </button>
        <div v-else class="text-[10px] font-data-mono text-on-surface-muted hidden sm:block">
          Use &larr; &rarr; or Esc
        </div>

        <button
          ref="nextBtnRef"
          type="button"
          @click="nextStep"
          class="flex items-center gap-1 min-h-[38px] px-5 rounded-xl bg-primary hover:opacity-95 text-white text-xs font-extrabold transition cursor-pointer shadow-md focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-primary"
        >
          <span>{{ isLastStep ? 'Finish' : (tourState.currentStep === 0 ? 'Start Tour' : 'Next') }}</span>
          <span class="material-symbols-outlined text-[16px]">{{ isLastStep ? 'done' : 'chevron_right' }}</span>
        </button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.tour-spot {
  transition:
    top 280ms cubic-bezier(0.4, 0, 0.2, 1),
    left 280ms cubic-bezier(0.4, 0, 0.2, 1),
    width 280ms cubic-bezier(0.4, 0, 0.2, 1),
    height 280ms cubic-bezier(0.4, 0, 0.2, 1),
    box-shadow 280ms ease;
}

.tour-card {
  transition:
    top 280ms cubic-bezier(0.4, 0, 0.2, 1),
    left 280ms cubic-bezier(0.4, 0, 0.2, 1);
  animation: tour-pop 260ms cubic-bezier(0.2, 0.8, 0.2, 1);
}

.tour-content {
  animation: tour-fade 240ms ease-out;
}

.tour-toast-enter-active,
.tour-toast-leave-active {
  transition: opacity 220ms ease, transform 220ms ease;
}
.tour-toast-enter-from,
.tour-toast-leave-to {
  opacity: 0;
  transform: translateY(10px);
}

@keyframes tour-pop {
  from {
    opacity: 0;
    transform: translateY(8px) scale(0.98);
  }
  to {
    opacity: 1;
    transform: none;
  }
}

@keyframes tour-fade {
  from {
    opacity: 0;
    transform: translateY(4px);
  }
  to {
    opacity: 1;
    transform: none;
  }
}

@media (prefers-reduced-motion: reduce) {
  .tour-spot,
  .tour-card,
  .tour-content {
    transition: none;
    animation: none;
  }
}
</style>
