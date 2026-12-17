<script setup>
import { ref, computed, watch, onMounted, onUnmounted } from 'vue'

const props = defineProps({
  isOpen: {
    type: Boolean,
    default: false
  },
  isReplay: {
    type: Boolean,
    default: false
  }
})

const emit = defineEmits(['close', 'step-change', 'preview-preset'])

const steps = [
  {
    id: 'welcome',
    badge: 'Step 1 of 5 • Safe Sandbox',
    title: 'Welcome to Your Live Playground',
    description:
      'Explore PandaStays freely with realistic demo properties, rooms, tenants, and payments. Nothing you do here touches your real database or live tenants.',
    tip: 'Use "Reset Demo Data" in the sidebar anytime to restore the sandbox.'
  },
  {
    id: 'perspective',
    badge: 'Step 2 of 5 • Dual Portals',
    title: 'Flip Between Landlord & Tenant Views',
    description:
      'Use the top switcher to jump between the Landlord Operations Portal and the Tenant Portal. You can also switch between Boarding House and Residential House layouts.',
    tip: 'Click the mini preview toggle above to try switching perspectives right now!'
  },
  {
    id: 'workflows',
    badge: 'Step 3 of 5 • Real Workflows',
    title: 'Test Rooms, Payments & QR Receipts',
    description:
      'Add new rooms or houses, move tenants in or out, record Cash or Mobile Money payments to issue instant QR receipts, and log repairs that sync across both portals.',
    tip: 'Every button works live — try recording a payment to preview the official QR receipt.'
  },
  {
    id: 'studio',
    badge: 'Step 4 of 5 • Live Theme Studio',
    title: 'Customize Colors, Dark Mode & Shapes',
    description:
      'Open the Theme Studio panel on the right to test curated presets, fine-tune individual colors with live accessibility checks, and adjust button or card corners.',
    tip: 'Tap any color chip above to preview it live on your playground right now!'
  },
  {
    id: 'apply',
    badge: 'Step 5 of 5 • Ready to Start',
    title: 'Apply to Your Workspace — Replay Anytime',
    description:
      'When you love your setup, click "Apply to My Real Workspace" in the Theme Studio. Need a refresher later? Click the "?" button in the top bar anytime to replay this tour.',
    tip: 'Leaving without clicking Apply automatically restores your previous saved theme.'
  }
]

const currentStepIndex = ref(0)
const currentStep = computed(() => steps[currentStepIndex.value])
const progressPct = computed(() => ((currentStepIndex.value + 1) / steps.length) * 100)

// Interactive mini-state inside the tutorial animations
const demoPortalView = ref('landlord') // 'landlord' | 'tenant'
const demoWorkflowBeat = ref(0) // 0 = click pay, 1 = momo select, 2 = receipt issued
const demoSwatchId = ref('forest')

const tutorialSwatches = [
  { id: 'forest', name: 'Forest', primary: '#144D2F', hero: '#0B2416', bg: '#F4F6F4', dark: false },
  { id: 'royal-sapphire', name: 'Sapphire', primary: '#1D4ED8', hero: '#0B1938', bg: '#F3F6FA', dark: false },
  { id: 'lusaka-terracotta', name: 'Sunset', primary: '#B91C1C', hero: '#2E0F08', bg: '#FAF5F3', dark: false },
  { id: 'midnight-emerald', name: 'Midnight', primary: '#10B981', hero: '#141B23', bg: '#0B0F14', dark: true }
]

const activeSwatch = computed(
  () => tutorialSwatches.find((s) => s.id === demoSwatchId.value) || tutorialSwatches[0]
)

let demoInterval = null

const stopDemoLoop = () => {
  if (demoInterval) {
    clearInterval(demoInterval)
    demoInterval = null
  }
}

const startDemoLoopForStep = (stepId) => {
  stopDemoLoop()
  if (!props.isOpen) return

  if (stepId === 'perspective') {
    demoPortalView.value = 'landlord'
    demoInterval = setInterval(() => {
      demoPortalView.value = demoPortalView.value === 'landlord' ? 'tenant' : 'landlord'
    }, 2400)
  } else if (stepId === 'workflows') {
    demoWorkflowBeat.value = 0
    demoInterval = setInterval(() => {
      demoWorkflowBeat.value = (demoWorkflowBeat.value + 1) % 3
    }, 1800)
  }
}

const selectTutorialSwatch = (swatch) => {
  demoSwatchId.value = swatch.id
  emit('preview-preset', swatch.id)
}

const toggleDemoPortal = (mode) => {
  stopDemoLoop()
  demoPortalView.value = mode
}

const goToStep = (idx) => {
  if (idx < 0 || idx >= steps.length) return
  currentStepIndex.value = idx
}

const nextStep = () => {
  if (currentStepIndex.value < steps.length - 1) {
    currentStepIndex.value += 1
  } else {
    emit('close')
  }
}

const prevStep = () => {
  if (currentStepIndex.value > 0) {
    currentStepIndex.value -= 1
  }
}

watch(
  () => props.isOpen,
  (open) => {
    if (open) {
      currentStepIndex.value = 0
      emit('step-change', steps[0].id)
      startDemoLoopForStep(steps[0].id)
    } else {
      stopDemoLoop()
    }
  }
)

watch(currentStepIndex, (idx) => {
  if (!props.isOpen) return
  const id = steps[idx]?.id
  emit('step-change', id)
  startDemoLoopForStep(id)
})

const handleKeydown = (e) => {
  if (!props.isOpen) return
  if (e.key === 'Escape') {
    e.preventDefault()
    emit('close')
  } else if (e.key === 'ArrowRight') {
    e.preventDefault()
    nextStep()
  } else if (e.key === 'ArrowLeft') {
    e.preventDefault()
    prevStep()
  }
}

onMounted(() => {
  window.addEventListener('keydown', handleKeydown)
  if (props.isOpen) {
    startDemoLoopForStep(steps[0].id)
  }
})

onUnmounted(() => {
  stopDemoLoop()
  window.removeEventListener('keydown', handleKeydown)
})
</script>

<template>
  <transition
    enter-active-class="transition duration-250 ease-out"
    enter-from-class="opacity-0"
    enter-to-class="opacity-100"
    leave-active-class="transition duration-200 ease-in"
    leave-from-class="opacity-100"
    leave-to-class="opacity-0"
  >
    <div
      v-if="isOpen"
      class="fixed inset-0 z-[80] flex items-center justify-center p-2.5 sm:p-4 bg-hero-dark/70 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Interactive Playground Tutorial"
    >
      <div class="w-full max-w-lg sm:max-w-xl bg-surface rounded-2xl sm:rounded-3xl border border-border-card shadow-2xl overflow-hidden flex flex-col max-h-[94vh]">
        <!-- Top Animated Progress Bar -->
        <div class="h-1.5 w-full bg-surface-dim overflow-hidden shrink-0">
          <div
            class="h-full bg-primary transition-all duration-400 ease-out rounded-r-full"
            :style="{ width: `${progressPct}%` }"
          ></div>
        </div>

        <!-- Modal Header -->
        <div class="px-4 sm:px-5 pt-3.5 sm:pt-4 pb-2.5 sm:pb-3 flex items-center justify-between gap-2 sm:gap-3 border-b border-border-card shrink-0">
          <div class="flex items-center gap-2 min-w-0">
            <span class="w-7 h-7 rounded-xl bg-primary-container text-primary flex items-center justify-center shrink-0">
              <span class="material-symbols-outlined text-[17px]">interactive_space</span>
            </span>
            <div class="min-w-0">
              <p class="text-[10px] font-bold uppercase tracking-wider text-primary leading-none">
                {{ isReplay ? 'Tutorial Replay' : 'Quick Interactive Setup Tour' }}
              </p>
              <p class="text-xs font-semibold text-on-surface-variant truncate mt-0.5">
                {{ currentStep.badge }}
              </p>
            </div>
          </div>

          <button
            type="button"
            @click="emit('close')"
            class="text-xs font-semibold text-on-surface-variant hover:text-on-surface px-2.5 py-1 rounded-full hover:bg-surface-dim transition-colors cursor-pointer shrink-0"
          >
            Skip Tour
          </button>
        </div>

        <!-- Animated Interactive Stage -->
        <div class="p-3.5 sm:p-5 overflow-y-auto space-y-3.5 sm:space-y-4">
          <div class="relative rounded-2xl border border-border-card bg-surface-dim/70 overflow-hidden min-h-[188px] sm:min-h-[216px] flex items-center justify-center p-3 sm:p-4">
            <!-- Subtle decorative grid dots -->
            <div
              class="absolute inset-0 opacity-30 pointer-events-none"
              style="background-image: radial-gradient(var(--color-outline) 1px, transparent 1px); background-size: 16px 16px;"
            ></div>

            <transition name="tut-slide" mode="out-in">
              <!-- SCENE 1: WELCOME SANDBOX -->
              <div
                v-if="currentStep.id === 'welcome'"
                key="welcome"
                class="relative z-10 w-full max-w-md space-y-3"
              >
                <div class="flex items-center justify-between px-3 py-2 rounded-xl bg-surface border border-border-card shadow-xs tut-float-slow">
                  <div class="flex items-center gap-2">
                    <span class="w-2.5 h-2.5 rounded-full bg-primary-accent animate-pulse"></span>
                    <span class="text-xs font-bold text-on-surface">Sandbox Mode Active</span>
                  </div>
                  <span class="badge-pill bg-primary-container text-primary text-[10px]">Zero Risk</span>
                </div>

                <div class="grid grid-cols-1 xs:grid-cols-3 sm:grid-cols-3 gap-2 sm:gap-2.5">
                  <div class="sm:col-span-2 rounded-xl p-3 bg-hero-dark text-white shadow-md space-y-2 tut-card-pop">
                    <div class="flex items-center justify-between">
                      <span class="text-[10px] uppercase tracking-wider text-white/65 font-bold">Demo Revenue</span>
                      <span class="material-symbols-outlined text-[15px] text-primary-accent">trending_up</span>
                    </div>
                    <p class="font-data-mono text-base sm:text-lg font-bold">ZMW 24,500</p>
                    <div class="flex items-end gap-1.5 h-7 sm:h-8 pt-1">
                      <span class="flex-1 rounded-t bg-white/20 tut-bar-1"></span>
                      <span class="flex-1 rounded-t bg-white/30 tut-bar-2"></span>
                      <span class="flex-1 rounded-t bg-primary-accent/70 tut-bar-3"></span>
                      <span class="flex-1 rounded-t bg-primary-accent tut-bar-4"></span>
                    </div>
                  </div>

                  <div class="rounded-xl p-3 bg-surface border border-border-card shadow-xs flex flex-col justify-between tut-card-pop-delay">
                    <span class="w-7 h-7 rounded-lg bg-primary-container text-primary flex items-center justify-center">
                      <span class="material-symbols-outlined text-[16px]">shield</span>
                    </span>
                    <div>
                      <p class="text-[10px] font-bold text-on-surface">Isolated Data</p>
                      <p class="text-[9px] text-on-surface-variant leading-tight mt-0.5">Real data stays untouched</p>
                    </div>
                  </div>
                </div>
              </div>

              <!-- SCENE 2: LANDLORD <-> TENANT PERSPECTIVE SWITCHER -->
              <div
                v-else-if="currentStep.id === 'perspective'"
                key="perspective"
                class="relative z-10 w-full max-w-md space-y-3"
              >
                <!-- Interactive Mini Pill Switcher -->
                <div class="flex justify-center">
                  <div class="inline-flex p-1 rounded-full bg-surface border border-border-card shadow-sm text-[11px] font-bold">
                    <button
                      type="button"
                      @click="toggleDemoPortal('landlord')"
                      class="px-3 py-1 rounded-full transition-all duration-300 flex items-center gap-1 cursor-pointer"
                      :class="demoPortalView === 'landlord' ? 'bg-primary text-on-primary shadow-xs scale-105' : 'text-on-surface-variant'"
                    >
                      <span class="material-symbols-outlined text-[14px]">real_estate_agent</span>
                      <span>Landlord View</span>
                    </button>
                    <button
                      type="button"
                      @click="toggleDemoPortal('tenant')"
                      class="px-3 py-1 rounded-full transition-all duration-300 flex items-center gap-1 cursor-pointer"
                      :class="demoPortalView === 'tenant' ? 'bg-primary text-on-primary shadow-xs scale-105' : 'text-on-surface-variant'"
                    >
                      <span class="material-symbols-outlined text-[14px]">person</span>
                      <span>Tenant View</span>
                    </button>
                  </div>
                </div>

                <!-- Animated Preview Screen -->
                <div class="rounded-xl bg-surface border border-border-card p-3.5 shadow-sm min-h-[116px] flex flex-col justify-center">
                  <transition name="tut-fade" mode="out-in">
                    <div v-if="demoPortalView === 'landlord'" key="ll" class="space-y-2">
                      <div class="flex items-center justify-between">
                        <span class="text-xs font-bold text-on-surface">Landlord Command Center</span>
                        <span class="badge-pill bg-primary-container text-primary text-[10px]">Boarding / Houses</span>
                      </div>
                      <div class="grid grid-cols-3 gap-2 text-[10px]">
                        <div class="p-2 rounded-lg bg-surface-dim">
                          <p class="text-on-surface-muted">Occupancy</p>
                          <p class="font-data-mono font-bold text-on-surface text-xs">88%</p>
                        </div>
                        <div class="p-2 rounded-lg bg-surface-dim">
                          <p class="text-on-surface-muted">Tenants</p>
                          <p class="font-data-mono font-bold text-on-surface text-xs">14 Active</p>
                        </div>
                        <div class="p-2 rounded-lg bg-surface-dim">
                          <p class="text-on-surface-muted">Repairs</p>
                          <p class="font-data-mono font-bold text-primary text-xs">2 Open</p>
                        </div>
                      </div>
                    </div>

                    <div v-else key="tn" class="space-y-2">
                      <div class="flex items-center justify-between">
                        <span class="text-xs font-bold text-on-surface">Tenant Resident Portal</span>
                        <span class="badge-pill bg-tertiary-container text-tertiary text-[10px]">Live Sync</span>
                      </div>
                      <div class="flex items-center justify-between p-2.5 rounded-lg bg-surface-dim">
                        <div>
                          <p class="text-[10px] text-on-surface-muted">Current Balance</p>
                          <p class="font-data-mono text-xs font-bold text-on-surface">ZMW 2,500</p>
                        </div>
                        <span class="px-2.5 py-1 rounded-full bg-primary text-on-primary text-[10px] font-bold">
                          Pay via MoMo
                        </span>
                      </div>
                    </div>
                  </transition>
                </div>
              </div>

              <!-- SCENE 3: WORKFLOWS & QR RECEIPT ANIMATION -->
              <div
                v-else-if="currentStep.id === 'workflows'"
                key="workflows"
                class="relative z-10 w-full max-w-md space-y-3"
              >
                <div class="grid grid-cols-3 gap-2">
                  <div
                    class="rounded-xl p-2.5 border transition-all duration-300 text-center space-y-1"
                    :class="demoWorkflowBeat === 0 ? 'bg-primary text-on-primary border-primary shadow-md scale-105' : 'bg-surface border-border-card text-on-surface-variant'"
                  >
                    <span class="material-symbols-outlined text-[20px]">add_card</span>
                    <p class="text-[10px] font-bold">1. Record Pay</p>
                  </div>
                  <div
                    class="rounded-xl p-2.5 border transition-all duration-300 text-center space-y-1"
                    :class="demoWorkflowBeat === 1 ? 'bg-primary text-on-primary border-primary shadow-md scale-105' : 'bg-surface border-border-card text-on-surface-variant'"
                  >
                    <span class="material-symbols-outlined text-[20px]">smartphone</span>
                    <p class="text-[10px] font-bold">2. MoMo / Cash</p>
                  </div>
                  <div
                    class="rounded-xl p-2.5 border transition-all duration-300 text-center space-y-1"
                    :class="demoWorkflowBeat === 2 ? 'bg-primary text-on-primary border-primary shadow-md scale-105' : 'bg-surface border-border-card text-on-surface-variant'"
                  >
                    <span class="material-symbols-outlined text-[20px]">qr_code_2</span>
                    <p class="text-[10px] font-bold">3. QR Receipt</p>
                  </div>
                </div>

                <!-- Animated Outcome Card -->
                <div class="rounded-xl bg-surface border border-border-card p-3 shadow-sm flex items-center justify-between gap-3">
                  <div class="flex items-center gap-2.5 min-w-0">
                    <span
                      class="w-9 h-9 rounded-xl flex items-center justify-center shrink-0 transition-all duration-300"
                      :class="demoWorkflowBeat === 2 ? 'bg-primary text-on-primary scale-110' : 'bg-primary-container text-primary'"
                    >
                      <span class="material-symbols-outlined text-[19px]">
                        {{ demoWorkflowBeat === 0 ? 'payments' : demoWorkflowBeat === 1 ? 'sync' : 'verified' }}
                      </span>
                    </span>
                    <div class="min-w-0">
                      <p class="text-xs font-bold text-on-surface truncate">
                        {{
                          demoWorkflowBeat === 0
                            ? 'Recording Rent Payment...'
                            : demoWorkflowBeat === 1
                              ? 'Confirming MTN MoMo Push...'
                              : 'Official QR Receipt #PS-2026 Issued!'
                        }}
                      </p>
                      <p class="text-[10px] text-on-surface-variant truncate">
                        {{
                          demoWorkflowBeat === 2
                            ? 'Tenant ledger & dashboard KPIs updated instantly'
                            : 'Also try Add Room, Assign Tenant & Repairs'
                        }}
                      </p>
                    </div>
                  </div>
                  <span class="font-data-mono text-xs font-bold text-primary shrink-0">K2,500</span>
                </div>
              </div>

              <!-- SCENE 4: INTERACTIVE THEME STUDIO PREVIEW -->
              <div
                v-else-if="currentStep.id === 'studio'"
                key="studio"
                class="relative z-10 w-full max-w-md space-y-3"
              >
                <!-- Live Interactive Swatch Selector -->
                <div class="flex items-center justify-center gap-2 flex-wrap">
                  <button
                    v-for="sw in tutorialSwatches"
                    :key="sw.id"
                    type="button"
                    @click="selectTutorialSwatch(sw)"
                    class="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-full border text-[11px] font-bold transition-all cursor-pointer"
                    :class="
                      demoSwatchId === sw.id
                        ? 'border-primary bg-surface shadow-sm scale-105 text-on-surface'
                        : 'border-border-card bg-surface/70 text-on-surface-variant hover:bg-surface'
                    "
                  >
                    <span
                      class="w-3.5 h-3.5 rounded-full border border-black/15"
                      :style="{ backgroundColor: sw.primary }"
                    ></span>
                    <span>{{ sw.name }}</span>
                  </button>
                </div>

                <!-- Morphing Theme Card Preview -->
                <div
                  class="rounded-2xl p-3.5 border border-black/10 shadow-md transition-all duration-350 space-y-2.5"
                  :style="{ backgroundColor: activeSwatch.bg }"
                >
                  <div class="flex items-center justify-between">
                    <div
                      class="px-2.5 py-1 rounded-lg text-white text-[10px] font-bold transition-colors duration-350"
                      :style="{ backgroundColor: activeSwatch.hero }"
                    >
                      Hero KPI Card
                    </div>
                    <span
                      class="px-2.5 py-1 rounded-full text-white text-[10px] font-bold transition-colors duration-350 shadow-xs"
                      :style="{ backgroundColor: activeSwatch.primary }"
                    >
                      Primary Action
                    </span>
                  </div>
                  <div class="flex items-center justify-between text-[10px] font-semibold">
                    <span :class="activeSwatch.dark ? 'text-white/80' : 'text-slate-600'">
                      Live WCAG contrast &amp; corner radius controls
                    </span>
                    <span
                      class="font-data-mono font-bold"
                      :style="{ color: activeSwatch.primary }"
                    >
                      AAA Ready
                    </span>
                  </div>
                </div>
              </div>

              <!-- SCENE 5: APPLY & QUESTION MARK REPLAY -->
              <div
                v-else
                key="apply"
                class="relative z-10 w-full max-w-md space-y-3"
              >
                <!-- Mini Header Highlighting the ? Button -->
                <div class="rounded-xl bg-surface border border-border-card px-3 py-2.5 shadow-sm flex items-center justify-between">
                  <div class="flex items-center gap-2">
                    <span class="w-6 h-6 rounded-lg bg-primary text-on-primary flex items-center justify-center text-[11px] font-bold">PS</span>
                    <span class="text-xs font-bold text-on-surface">Playground Top Bar</span>
                  </div>
                  <div class="flex items-center gap-2">
                    <span class="text-[10px] font-semibold text-primary tut-bounce-x">Replay anytime &rarr;</span>
                    <span class="relative w-8 h-8 rounded-full bg-primary text-on-primary flex items-center justify-center font-bold text-sm shadow-md">
                      <span class="absolute inset-0 rounded-full bg-primary/40 animate-ping"></span>
                      <span class="relative">?</span>
                    </span>
                  </div>
                </div>

                <!-- Mini Apply CTA Preview -->
                <div class="rounded-xl bg-hero-dark text-white p-3.5 shadow-md flex items-center justify-between gap-3">
                  <div>
                    <p class="text-xs font-bold">Love your new workspace theme?</p>
                    <p class="text-[10px] text-white/70 mt-0.5">Save it straight to your real Landlord Portal with one click.</p>
                  </div>
                  <span class="px-3 py-1.5 rounded-full bg-primary-accent text-hero-dark text-[10px] font-bold shrink-0">
                    Apply Theme
                  </span>
                </div>
              </div>
            </transition>
          </div>

          <!-- Step Copy -->
          <div class="space-y-1 sm:space-y-1.5">
            <h3 class="text-base sm:text-lg font-bold text-on-surface tracking-tight">
              {{ currentStep.title }}
            </h3>
            <p class="text-xs sm:text-sm text-on-surface-variant leading-relaxed">
              {{ currentStep.description }}
            </p>
            <div class="flex items-start sm:items-center gap-2 pt-1 text-[11px] text-primary font-semibold">
              <span class="material-symbols-outlined text-[15px] shrink-0 mt-0.5 sm:mt-0">tips_and_updates</span>
              <span>{{ currentStep.tip }}</span>
            </div>
          </div>
        </div>

        <!-- Footer Controls -->
        <div class="px-4 sm:px-5 py-3 sm:py-3.5 border-t border-border-card bg-surface-dim/40 flex flex-wrap items-center justify-between gap-2.5 shrink-0">
          <!-- Clickable Step Dots -->
          <div class="flex items-center gap-1.5">
            <button
              v-for="(st, idx) in steps"
              :key="st.id"
              type="button"
              @click="goToStep(idx)"
              :aria-label="`Go to tutorial step ${idx + 1}`"
              class="h-2 rounded-full transition-all duration-300 cursor-pointer"
              :class="
                idx === currentStepIndex
                  ? 'w-6 bg-primary'
                  : idx < currentStepIndex
                    ? 'w-2 bg-primary/50 hover:bg-primary/80'
                    : 'w-2 bg-border-card hover:bg-on-surface-muted'
              "
            ></button>
          </div>

          <!-- Back / Next / Finish Buttons -->
          <div class="flex items-center gap-2 ml-auto">
            <button
              v-if="currentStepIndex > 0"
              type="button"
              @click="prevStep"
              class="btn-pill-outline text-xs py-1.5 sm:py-2 px-3 sm:px-3.5 cursor-pointer"
            >
              Back
            </button>
            <button
              type="button"
              @click="nextStep"
              class="btn-pill-primary text-xs py-1.5 sm:py-2 px-3.5 sm:px-4 cursor-pointer"
            >
              <template v-if="currentStepIndex === steps.length - 1">
                <span class="hidden sm:inline">Start Exploring Playground</span>
                <span class="sm:hidden">Start Exploring</span>
              </template>
              <span v-else>Next</span>
              <span class="material-symbols-outlined text-[15px]">
                {{ currentStepIndex === steps.length - 1 ? 'play_arrow' : 'arrow_forward' }}
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>
  </transition>
</template>

<style scoped>
.tut-slide-enter-active,
.tut-slide-leave-active {
  transition: all 0.28s cubic-bezier(0.22, 1, 0.36, 1);
}
.tut-slide-enter-from {
  opacity: 0;
  transform: translateX(18px) scale(0.98);
}
.tut-slide-leave-to {
  opacity: 0;
  transform: translateX(-18px) scale(0.98);
}

.tut-fade-enter-active,
.tut-fade-leave-active {
  transition: opacity 0.22s ease, transform 0.22s ease;
}
.tut-fade-enter-from {
  opacity: 0;
  transform: translateY(6px);
}
.tut-fade-leave-to {
  opacity: 0;
  transform: translateY(-6px);
}

@keyframes tutFloat {
  0%, 100% { transform: translateY(0px); }
  50% { transform: translateY(-4px); }
}

@keyframes tutBarGrow {
  0%, 100% { height: 35%; }
  50% { height: 95%; }
}

@keyframes tutBounceX {
  0%, 100% { transform: translateX(0px); }
  50% { transform: translateX(4px); }
}

@keyframes tutCardPop {
  0% { opacity: 0; transform: translateY(10px) scale(0.96); }
  100% { opacity: 1; transform: translateY(0) scale(1); }
}

.tut-float-slow {
  animation: tutFloat 3s ease-in-out infinite;
}

.tut-card-pop {
  animation: tutCardPop 0.45s cubic-bezier(0.22, 1, 0.36, 1) both;
}

.tut-card-pop-delay {
  animation: tutCardPop 0.45s 0.12s cubic-bezier(0.22, 1, 0.36, 1) both;
}

.tut-bar-1 {
  height: 45%;
  animation: tutBarGrow 2.4s 0s ease-in-out infinite;
}
.tut-bar-2 {
  height: 65%;
  animation: tutBarGrow 2.4s 0.3s ease-in-out infinite;
}
.tut-bar-3 {
  height: 80%;
  animation: tutBarGrow 2.4s 0.6s ease-in-out infinite;
}
.tut-bar-4 {
  height: 95%;
  animation: tutBarGrow 2.4s 0.9s ease-in-out infinite;
}

.tut-bounce-x {
  animation: tutBounceX 1.2s ease-in-out infinite;
}
</style>
