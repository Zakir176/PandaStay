<script setup>
import { ref, onMounted, onUnmounted, watch } from 'vue'
import { useRouter, useRoute } from 'vue-router'
import AuthModal from '../components/AuthModal.vue'
import BrandLogo from '../components/BrandLogo.vue'
import { applyTheme } from '../lib/theme'
import { useAuth } from '../lib/auth'
import {
  PRICING_PLANS,
  LAUNCH_OFFER,
  CONTACT_INFO,
  buildPlanWhatsAppUrl,
  buildWhatsAppUrl
} from '../lib/pricingPlans'

const router = useRouter()
const route = useRoute()
const { isAuthenticated } = useAuth()
const isScrolled = ref(false)
const isMobileNavOpen = ref(false)
const isAuthModalOpen = ref(false)
const authInitialRole = ref('landlord')
const isInitialLoading = ref(true)
const loadingPortal = ref(null)

let loaderTimer = null

const handleScroll = () => {
  isScrolled.value = window.scrollY > 20
}

const openAuth = (role = 'landlord') => {
  authInitialRole.value = role
  isAuthModalOpen.value = true
}

const handlePortalClick = (role = 'landlord') => {
  if (isAuthenticated.value) {
    loadingPortal.value = role
    if (role === 'landlord') {
      router.push('/app').finally(() => { loadingPortal.value = null })
    } else {
      router.push('/tenant/portal').finally(() => { loadingPortal.value = null })
    }
  } else {
    openAuth(role)
  }
}

onMounted(() => {
  applyTheme('Forest')
  window.addEventListener('scroll', handleScroll)
  if (route.query.auth_required) {
    isInitialLoading.value = false
    openAuth(route.query.restricted === 'tenant_only' ? 'tenant' : 'landlord')
  } else {
    loaderTimer = setTimeout(() => {
      isInitialLoading.value = false
    }, 550)
  }
})

onUnmounted(() => {
  window.removeEventListener('scroll', handleScroll)
  if (loaderTimer) clearTimeout(loaderTimer)
})

watch(() => route.query.auth_required, (val) => {
  if (val) {
    openAuth(route.query.restricted === 'tenant_only' ? 'tenant' : 'landlord')
  }
})

// Early access interest submission
const earlyAccessEmail = ref('')
const earlyAccessSubmitted = ref(false)

const handleEarlyAccessSubmit = () => {
  if (earlyAccessEmail.value.trim()) {
    earlyAccessSubmitted.value = true
    setTimeout(() => {
      openAuth('landlord')
    }, 1200)
  }
}

// Six real features (verbatim descriptions from product spec)
const features = [
  {
    icon: 'dashboard',
    title: 'Property Dashboard',
    desc: 'A birds-eye view of every room, bed, and tenant. Occupancy rates, rent status, and alerts — all live.',
    badge: 'Live Operations',
    badgeClass: 'bg-primary-container text-primary'
  },
  {
    icon: 'payments',
    title: 'Mobile Money Collection',
    desc: 'Trigger MTN MoMo or Airtel Money STK push prompts directly from the app. Payments reconcile automatically.',
    badge: 'MTN & Airtel Rails',
    badgeClass: 'bg-primary-container text-primary'
  },
  {
    icon: 'receipt_long',
    title: 'Financial Ledger',
    desc: 'Full transaction history with date and method filters. Export to PDF or Excel in one click.',
    badge: 'Audit Ready',
    badgeClass: 'bg-secondary-container text-secondary'
  },
  {
    icon: 'handyman',
    title: 'Maintenance Tracking',
    desc: 'Log and resolve repair tickets with urgency priorities. Track costs and resolution timelines.',
    badge: 'Work Orders',
    badgeClass: 'bg-tertiary-container text-tertiary'
  },
  {
    icon: 'event_repeat',
    title: 'Semester & Lease Manager',
    desc: 'Manage lease renewals, vacation notices, and waitlists per academic term — stress-free.',
    badge: 'Academic Terms',
    badgeClass: 'bg-primary-container text-primary'
  },
  {
    icon: 'account_balance_wallet',
    title: 'Security Deposit Escrow',
    desc: 'Track deposits held per tenant, log damage deductions, and trigger mobile refunds instantly.',
    badge: 'Damage Escrow',
    badgeClass: 'bg-tertiary-container text-tertiary'
  }
]

// Four real steps (verbatim descriptions from product spec)
const steps = [
  {
    step: '01',
    icon: 'add_home_work',
    title: 'Add Your Property',
    desc: 'Register your hostel, rooms and beds in under 5 minutes.'
  },
  {
    step: '02',
    icon: 'person_add',
    title: 'Onboard Tenants',
    desc: 'Create tenant profiles with student IDs, room assignments and lease dates.'
  },
  {
    step: '03',
    icon: 'contactless',
    title: 'Collect Rent via MoMo',
    desc: "One tap triggers an STK push to the tenant's phone. Funds land in your account."
  },
  {
    step: '04',
    icon: 'insights',
    title: 'Track Everything',
    desc: 'Financials, maintenance, deposits and leases — all in your dashboard.'
  }
]

// Demo rooms preview consistent with Mukuba House data
const demoRooms = [
  {
    num: '101',
    type: '2-Bed Double',
    beds: [
      { slot: 'A', status: 'occupied', label: 'Occupied' },
      { slot: 'B', status: 'occupied', label: 'Occupied' }
    ]
  },
  {
    num: '102',
    type: '2-Bed Double',
    beds: [
      { slot: 'A', status: 'occupied', label: 'Occupied' },
      { slot: 'B', status: 'reserved', label: 'Reserved' }
    ]
  },
  {
    num: '103',
    type: '2-Bed Double',
    beds: [
      { slot: 'A', status: 'overdue', label: 'Overdue' },
      { slot: 'B', status: 'occupied', label: 'Occupied' }
    ]
  },
  {
    num: '104',
    type: '2-Bed Double',
    beds: [
      { slot: 'A', status: 'vacant', label: 'Vacant' },
      { slot: 'B', status: 'occupied', label: 'Occupied' }
    ]
  }
]

const getBedPreviewClass = (status) => {
  if (status === 'occupied') {
    return 'bg-primary text-white border-primary'
  }
  if (status === 'reserved') {
    return 'bg-tertiary-container text-tertiary border-tertiary bg-hatch-diagonal'
  }
  if (status === 'overdue') {
    return 'bg-error-container text-error border-error'
  }
  return 'bg-surface text-on-surface-muted border-dashed border-outline'
}
</script>

<template>
  <div class="min-h-screen bg-background text-on-surface">
    <!-- ─── INITIAL BRAND LOADING REVEAL ─── -->
    <transition
      leave-active-class="transition duration-300 ease-out"
      leave-from-class="opacity-100"
      leave-to-class="opacity-0"
    >
      <div
        v-if="isInitialLoading"
        class="fixed inset-0 z-[90] bg-hero-dark bg-topo-dark flex flex-col items-center justify-center px-6"
        role="status"
        aria-label="Loading PandaStays"
      >
        <div class="flex flex-col items-center gap-4">
          <div class="relative flex items-center justify-center">
            <span class="absolute w-16 h-16 rounded-2xl bg-primary-accent/20 animate-ping"></span>
            <div class="relative w-14 h-14 rounded-2xl bg-primary flex items-center justify-center text-white shadow-xl border border-white/15">
              <BrandLogo :size="28" />
            </div>
          </div>
          <div class="text-center space-y-1">
            <p class="text-white font-bold text-xl tracking-tight font-headline">PandaStays</p>
            <p class="text-white/65 text-xs tracking-wide">Student Housing Management &bull; Zambia</p>
          </div>
          <div class="w-44 h-1 rounded-full bg-white/15 overflow-hidden mt-1">
            <div class="h-full rounded-full bg-primary-accent brand-loader-bar"></div>
          </div>
        </div>
      </div>
    </transition>

    <!-- ─── NAVBAR ─── -->
    <nav
      class="fixed top-0 left-0 right-0 z-50 transition-all duration-300 px-4 sm:px-6 lg:px-12"
      :class="isScrolled || isMobileNavOpen ? 'bg-background/95 backdrop-blur-md border-b border-border-card py-3 shadow-xs' : 'bg-transparent py-4 sm:py-5'"
    >
      <div class="max-w-7xl mx-auto flex items-center justify-between gap-2">
        <!-- Brand -->
        <router-link to="/" class="flex items-center gap-2.5 sm:gap-3 group shrink-0">
          <div class="w-8 h-8 sm:w-9 sm:h-9 rounded-xl bg-primary flex items-center justify-center text-white shadow-xs group-hover:bg-primary-hover transition-colors">
            <BrandLogo :size="19" />
          </div>
          <div class="flex items-center gap-2">
            <span class="text-on-surface font-bold text-base sm:text-lg tracking-tight font-headline">PandaStays</span>
            <span class="badge-pill bg-primary-container text-primary text-[10px] hidden xl:inline-flex">Pre-Launch</span>
          </div>
        </router-link>

        <!-- Center Nav Links (Laptop & Desktop) -->
        <div class="hidden lg:flex items-center gap-6 xl:gap-8 text-sm font-medium text-on-surface-variant whitespace-nowrap">
          <a href="#features" class="hover:text-primary transition-colors">Features</a>
          <a href="#how-it-works" class="hover:text-primary transition-colors">How It Works</a>
          <a href="#pricing" class="hover:text-primary transition-colors">Pricing</a>
          <a href="#why-pandastays" class="hover:text-primary transition-colors">Why PandaStays</a>
        </div>

        <!-- Right Portal Actions -->
        <div class="flex items-center gap-2 shrink-0">
          <button
            @click="openAuth('landlord')"
            class="text-xs font-semibold text-on-surface-variant hover:text-on-surface px-2 py-1.5 transition-colors cursor-pointer hidden md:inline-flex"
          >
            Sign In
          </button>
          <button
            @click="handlePortalClick('tenant')"
            :disabled="loadingPortal === 'tenant'"
            class="btn-pill-outline text-xs py-1.5 px-3 cursor-pointer disabled:opacity-70 hidden sm:inline-flex"
            title="Resident Portal"
          >
            <span v-if="loadingPortal === 'tenant'" class="material-symbols-outlined text-[15px] animate-spin">progress_activity</span>
            <span v-else class="material-symbols-outlined text-[15px]">school</span>
            <span>Resident</span>
          </button>
          <button
            @click="handlePortalClick('landlord')"
            :disabled="loadingPortal === 'landlord'"
            class="btn-pill-primary text-xs py-1.5 px-3 sm:px-3.5 cursor-pointer disabled:opacity-70"
            title="Landlord Operations Portal"
          >
            <span v-if="loadingPortal === 'landlord'" class="material-symbols-outlined text-[15px] animate-spin">progress_activity</span>
            <span v-else class="material-symbols-outlined text-[15px]">real_estate_agent</span>
            <span class="sm:hidden">Sign In</span>
            <span class="hidden sm:inline">Landlord Portal</span>
          </button>

          <!-- Mobile / Tablet Hamburger Toggle -->
          <button
            @click="isMobileNavOpen = !isMobileNavOpen"
            class="lg:hidden w-9 h-9 rounded-full border border-border-card bg-surface text-on-surface-variant hover:text-on-surface flex items-center justify-center cursor-pointer"
            aria-label="Toggle navigation menu"
          >
            <span class="material-symbols-outlined text-[20px]">{{ isMobileNavOpen ? 'close' : 'menu' }}</span>
          </button>
        </div>
      </div>

      <!-- Mobile / Small-Laptop Dropdown Navigation Drawer -->
      <div
        v-if="isMobileNavOpen"
        class="lg:hidden mt-3 pt-3 pb-2 border-t border-border-card space-y-2"
      >
        <div class="grid grid-cols-2 gap-1.5 text-sm font-medium text-on-surface-variant">
          <a href="#features" @click="isMobileNavOpen = false" class="px-3 py-2 rounded-xl hover:bg-surface-dim hover:text-primary">Features</a>
          <a href="#how-it-works" @click="isMobileNavOpen = false" class="px-3 py-2 rounded-xl hover:bg-surface-dim hover:text-primary">How It Works</a>
          <a href="#pricing" @click="isMobileNavOpen = false" class="px-3 py-2 rounded-xl hover:bg-surface-dim hover:text-primary">Pricing</a>
          <a href="#why-pandastays" @click="isMobileNavOpen = false" class="px-3 py-2 rounded-xl hover:bg-surface-dim hover:text-primary">Why PandaStays</a>
        </div>
        <div class="grid grid-cols-2 gap-2 pt-2 border-t border-border-card">
          <button
            @click="isMobileNavOpen = false; handlePortalClick('tenant')"
            class="btn-pill-outline justify-center text-xs py-2 px-3 cursor-pointer"
          >
            <span class="material-symbols-outlined text-[15px]">school</span>
            <span>Resident Portal</span>
          </button>
          <button
            @click="isMobileNavOpen = false; handlePortalClick('landlord')"
            class="btn-pill-primary justify-center text-xs py-2 px-3 cursor-pointer"
          >
            <span class="material-symbols-outlined text-[15px]">real_estate_agent</span>
            <span>Landlord Portal</span>
          </button>
        </div>
      </div>
    </nav>

    <!-- ─── HERO SECTION ─── -->
    <section class="relative pt-24 pb-14 sm:pt-32 sm:pb-20 lg:pt-36 lg:pb-24 overflow-hidden bg-background">
      <!-- Architectural Subtle Hatch Texture Background -->
      <div class="absolute inset-0 opacity-[0.03] bg-hatch-diagonal pointer-events-none"></div>

      <div class="max-w-7xl mx-auto px-4 sm:px-6 lg:px-12 relative">
        <div class="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 xl:gap-12 items-center">
          <!-- Left Column: Copy & CTAs -->
          <div class="lg:col-span-7 space-y-6 animate-bento-in">
            <!-- Honest Pre-launch Badge -->
            <div class="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-primary-container border border-primary/20 text-primary text-xs font-semibold">
              <span class="w-2 h-2 rounded-full bg-primary-accent animate-pulse"></span>
              <span>Built for Zambian Boarding Houses, Flats &amp; Rental Properties</span>
            </div>

            <h1 class="text-4xl sm:text-5xl lg:text-6xl font-bold tracking-tight text-on-surface leading-[1.1] font-headline">
              Boarding House &amp; Rental Management <span class="text-primary">Made Simple</span>
            </h1>

            <p class="text-base sm:text-lg text-on-surface-variant leading-relaxed max-w-2xl">
              Ditch handwritten counter books and chaotic WhatsApp groups. Manage multi-bed boarding houses or standalone flats and houses — automate MTN MoMo, Airtel Money &amp; Zamtel rent collection, QR receipts, and tenant portals from one dashboard.
            </p>

            <!-- Action Pill Buttons -->
            <div class="flex flex-wrap items-center gap-3 pt-2">
              <button
                @click="handlePortalClick('landlord')"
                class="btn-pill-primary text-sm py-3 px-6 shadow-sm cursor-pointer"
              >
                <span class="material-symbols-outlined text-[18px]">rocket_launch</span>
                <span>Launch Landlord Portal</span>
              </button>

              <a
                href="#how-it-works"
                class="btn-pill-outline text-sm py-3 px-6"
              >
                <span class="material-symbols-outlined text-[18px]">arrow_downward</span>
                <span>See How It Works</span>
              </a>

              <button
                @click="openAuth('landlord')"
                class="btn-pill-outline text-sm py-3 px-5 border-dashed cursor-pointer"
              >
                <span class="material-symbols-outlined text-[18px]">edit_calendar</span>
                <span>Join Early Access</span>
              </button>
            </div>

            <!-- Honest Pre-Launch Note -->
            <div class="pt-4 flex items-center gap-3 text-xs text-on-surface-variant border-t border-border-card max-w-xl">
              <span class="material-symbols-outlined text-primary text-[18px] shrink-0">verified</span>
              <span>Engineered specifically for local student rentals — multi-occupancy rooms, termly leases, NRC verification, and Mobile Money.</span>
            </div>
          </div>

          <!-- Right Column: Tactile Bento Dashboard Preview Widget -->
          <div class="lg:col-span-5 animate-bento-in animate-delay-2">
            <div class="card-bento p-5 border border-border-card shadow-sm space-y-4 bg-surface">
              <!-- Widget Header -->
              <div class="flex items-center justify-between pb-3 border-b border-border-card">
                <div>
                  <span class="text-[10px] font-bold uppercase tracking-wider text-on-surface-muted block">Demo Property</span>
                  <h3 class="font-bold text-on-surface text-base">Mukuba House</h3>
                  <p class="text-[11px] text-on-surface-variant">Northmead, Lusaka &bull; Active Term 1</p>
                </div>
                <span class="badge-pill bg-primary-container text-primary text-[10px]">
                  <span class="w-1.5 h-1.5 rounded-full bg-primary-accent animate-pulse"></span>
                  Live Preview
                </span>
              </div>

              <!-- Mini Bento Metric Row -->
              <div class="grid grid-cols-3 gap-2">
                <!-- Occupancy Mini Card -->
                <div class="p-2.5 sm:p-3 rounded-xl bg-surface-container border border-border-card min-w-0">
                  <span class="text-[9px] font-bold uppercase tracking-wider text-on-surface-muted block truncate">Occupancy</span>
                  <div class="flex items-baseline gap-0.5 mt-1">
                    <span class="font-data-mono font-bold text-sm sm:text-base text-on-surface">18</span>
                    <span class="text-[10px] sm:text-[11px] text-on-surface-muted">/20</span>
                  </div>
                  <div class="w-full bg-border-card h-1.5 rounded-full mt-2 overflow-hidden">
                    <div class="bg-primary-accent h-full rounded-full" style="width: 90%;"></div>
                  </div>
                </div>

                <!-- Collected Mini Card -->
                <div class="p-2.5 sm:p-3 rounded-xl bg-primary-container/40 border border-primary/15 min-w-0">
                  <span class="text-[9px] font-bold uppercase tracking-wider text-primary block truncate">Collected</span>
                  <div class="mt-1">
                    <span class="font-data-mono font-bold text-sm sm:text-base text-primary">K14,400</span>
                  </div>
                  <span class="text-[10px] text-primary-accent font-semibold block mt-1 truncate">100% MoMo</span>
                </div>

                <!-- Overdue Mini Card -->
                <div class="p-2.5 sm:p-3 rounded-xl bg-error-container/30 border border-error/15 min-w-0">
                  <span class="text-[9px] font-bold uppercase tracking-wider text-error block truncate">Overdue</span>
                  <div class="mt-1">
                    <span class="font-data-mono font-bold text-sm sm:text-base text-error">K3,200</span>
                  </div>
                  <span class="text-[10px] text-on-surface-variant font-medium block mt-1 truncate">2 Pending</span>
                </div>
              </div>

              <!-- Architectural Bed Grid Preview -->
              <div class="space-y-2 pt-1">
                <div class="flex items-center justify-between text-[11px] text-on-surface-variant">
                  <span class="font-semibold text-on-surface">Bed-Space Inventory Preview</span>
                  <span class="font-data-mono text-[10px]">4 / 10 Rooms</span>
                </div>

                <div class="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <div
                    v-for="room in demoRooms"
                    :key="room.num"
                    class="p-2.5 rounded-xl bg-surface-container border border-border-card text-xs flex items-center justify-between"
                  >
                    <div>
                      <span class="font-bold font-data-mono text-on-surface">Room {{ room.num }}</span>
                      <p class="text-[10px] text-on-surface-variant">{{ room.type }}</p>
                    </div>
                    <div class="flex items-center gap-1.5">
                      <div
                        v-for="(bed, bi) in room.beds"
                        :key="bi"
                        class="w-4 h-5 rounded-xs border flex items-center justify-center text-[8px] font-bold"
                        :class="getBedPreviewClass(bed.status)"
                        :title="bed.label"
                      >
                        {{ bed.slot }}
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              <!-- Widget Footer Link to Dashboard -->
              <div class="pt-2">
                <router-link
                  to="/app"
                  class="w-full flex items-center justify-between p-2.5 rounded-xl bg-surface-container-high hover:bg-surface-dim border border-border-card transition-colors text-xs font-semibold text-primary"
                >
                  <span>Explore Full Interactive Dashboard</span>
                  <span class="material-symbols-outlined text-[16px]">arrow_forward</span>
                </router-link>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>

    <!-- ─── FEATURES SECTION (BENTO GRID) ─── -->
    <section id="features" class="py-16 sm:py-20 lg:py-24 px-4 sm:px-6 lg:px-12 bg-surface border-y border-border-card">
      <div class="max-w-7xl mx-auto">
        <div class="max-w-2xl mx-auto text-center mb-16">
          <span class="badge-pill bg-primary-container text-primary text-xs uppercase tracking-widest mb-3">Core Capabilities</span>
          <h2 class="text-3xl sm:text-4xl font-bold text-on-surface font-headline tracking-tight">Built for how Zambia rents</h2>
          <p class="text-on-surface-variant text-base sm:text-lg mt-3 leading-relaxed">
            Every tool a student hostel landlord needs — from MoMo collection to maintenance tracking, in one place.
          </p>
        </div>

        <!-- Six Real Features in Bento Grid -->
        <div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          <div
            v-for="feature in features"
            :key="feature.title"
            class="card-bento p-6 flex flex-col justify-between hover:border-primary/40 group bg-surface"
          >
            <div>
              <div class="flex items-center justify-between mb-4">
                <div class="w-12 h-12 rounded-2xl bg-primary-container flex items-center justify-center text-primary group-hover:bg-primary group-hover:text-white transition-colors duration-200">
                  <span class="material-symbols-outlined text-[24px]">{{ feature.icon }}</span>
                </div>
                <span class="badge-pill text-[10px]" :class="feature.badgeClass">
                  {{ feature.badge }}
                </span>
              </div>

              <h3 class="text-lg font-bold text-on-surface font-headline mb-2">{{ feature.title }}</h3>
              <p class="text-on-surface-variant text-sm leading-relaxed">{{ feature.desc }}</p>
            </div>

            <div class="pt-5 mt-4 border-t border-border-card flex items-center justify-between text-xs text-primary font-semibold">
              <span>Purpose-built module</span>
              <span class="material-symbols-outlined text-[16px] transform group-hover:translate-x-1 transition-transform">arrow_forward</span>
            </div>
          </div>
        </div>
      </div>
    </section>

    <!-- ─── HOW IT WORKS (FOUR STEPS) ─── -->
    <section id="how-it-works" class="py-16 sm:py-20 lg:py-24 px-4 sm:px-6 lg:px-12 bg-background">
      <div class="max-w-7xl mx-auto">
        <div class="max-w-2xl mx-auto text-center mb-16">
          <span class="badge-pill bg-primary-container text-primary text-xs uppercase tracking-widest mb-3">Simple Workflow</span>
          <h2 class="text-3xl sm:text-4xl font-bold text-on-surface font-headline tracking-tight">How It Works</h2>
          <p class="text-on-surface-variant text-base sm:text-lg mt-3 leading-relaxed">
            Set up your student hostel in minutes without changing your daily operations.
          </p>
        </div>

        <!-- 4 Bento Step Cards -->
        <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
          <div
            v-for="step in steps"
            :key="step.step"
            class="card-bento p-6 flex flex-col justify-between bg-surface"
          >
            <div>
              <div class="flex items-center justify-between mb-5">
                <span class="text-2xl font-bold font-data-mono text-primary">{{ step.step }}</span>
                <div class="w-10 h-10 rounded-xl bg-surface-container flex items-center justify-center text-on-surface-variant">
                  <span class="material-symbols-outlined text-[20px]">{{ step.icon }}</span>
                </div>
              </div>
              <h3 class="text-base font-bold text-on-surface font-headline mb-2">{{ step.title }}</h3>
              <p class="text-on-surface-variant text-xs leading-relaxed">{{ step.desc }}</p>
            </div>

            <div class="mt-6 pt-3 border-t border-border-card">
              <div class="w-full bg-border-card h-1 rounded-full overflow-hidden">
                <div class="bg-primary h-full" :style="{ width: `${parseInt(step.step) * 25}%` }"></div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>

    <!-- ─── PRICING SECTION (BENTO TIERS) ─── -->
    <section id="pricing" class="py-16 sm:py-20 lg:py-24 px-4 sm:px-6 lg:px-12 bg-surface border-t border-border-card">
      <div class="max-w-7xl mx-auto space-y-12">
        <!-- Section Header -->
        <div class="max-w-3xl mx-auto text-center space-y-3">
          <span class="badge-pill bg-primary-container text-primary text-xs uppercase tracking-widest">
            Transparent ZMW Pricing
          </span>
          <h2 class="text-3xl sm:text-4xl font-bold text-on-surface font-headline tracking-tight">
            Simple Monthly Plans Priced by Bed Capacity
          </h2>
          <p class="text-on-surface-variant text-base sm:text-lg leading-relaxed">
            Predictable monthly software plans for Zambian boarding houses — sized to your bed capacity.
          </p>
        </div>

        <!-- First Month Free Promo Ribbon -->
        <div class="card-bento-hero bg-topo-dark p-6 md:p-7 text-white flex flex-col md:flex-row md:items-center justify-between gap-5">
          <div class="space-y-1.5 max-w-2xl">
            <div class="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-primary-accent/20 border border-primary-accent/40 text-primary-accent text-[11px] font-bold uppercase tracking-wider">
              <span class="w-2 h-2 rounded-full bg-primary-accent animate-pulse"></span>
              <span>{{ LAUNCH_OFFER.badge }}</span>
            </div>
            <h3 class="text-xl sm:text-2xl font-bold font-headline tracking-tight text-white">
              {{ LAUNCH_OFFER.headline }}
            </h3>
            <p class="text-xs sm:text-sm text-white/75 leading-relaxed">
              {{ LAUNCH_OFFER.subtext }}
            </p>
          </div>
          <div class="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              @click="openAuth('landlord')"
              class="btn-pill-primary text-xs py-2.5 px-5 bg-surface text-on-surface hover:bg-surface-dim cursor-pointer"
              style="color: var(--color-hero-dark); background-color: var(--color-surface);"
            >
              <span class="material-symbols-outlined text-[16px]">rocket_launch</span>
              <span>Claim Free First Month</span>
            </button>
            <a
              :href="buildWhatsAppUrl()"
              target="_blank"
              rel="noopener noreferrer"
              class="btn-pill-outline text-xs py-2.5 px-4 text-white border-white/25 hover:bg-white/10"
            >
              <span class="material-symbols-outlined text-[16px]">chat</span>
              <span>WhatsApp {{ CONTACT_INFO.name.split(' ')[0] }}</span>
            </a>
          </div>
        </div>

        <!-- 4 Pricing Tier Cards -->
        <div class="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-5 items-stretch">
          <div
            v-for="plan in PRICING_PLANS"
            :key="plan.id"
            class="rounded-3xl p-6 flex flex-col justify-between transition-all duration-200 border relative overflow-hidden"
            :class="
              plan.popular
                ? 'bg-hero-dark text-white border-primary-accent/40 shadow-xl bg-topo-dark'
                : 'bg-background text-on-surface border-border-card hover:border-primary/40 shadow-xs'
            "
          >
            <div class="space-y-5">
              <!-- Tier Header -->
              <div class="flex items-start justify-between gap-2">
                <div>
                  <span
                    class="text-[11px] font-bold uppercase tracking-wider font-data-mono"
                    :class="plan.popular ? 'text-primary-accent' : 'text-primary'"
                  >
                    {{ plan.bedsLabel }}
                  </span>
                  <h3
                    class="text-2xl font-bold font-headline tracking-tight mt-0.5"
                    :class="plan.popular ? 'text-white' : 'text-on-surface'"
                  >
                    {{ plan.name }}
                  </h3>
                </div>
                <span
                  class="badge-pill text-[10px] font-bold shrink-0"
                  :class="
                    plan.popular
                      ? 'bg-primary-accent text-hero-dark'
                      : 'bg-primary-container text-primary'
                  "
                >
                  {{ plan.badge }}
                </span>
              </div>

              <!-- Price -->
              <div
                class="pb-4 border-b"
                :class="plan.popular ? 'border-white/15' : 'border-border-card'"
              >
                <div class="flex items-baseline gap-1">
                  <span
                    class="text-4xl font-bold font-data-mono tracking-tight"
                    :class="plan.popular ? 'text-white' : 'text-on-surface'"
                  >
                    {{ plan.priceFormatted }}
                  </span>
                  <span
                    class="text-xs font-semibold"
                    :class="plan.popular ? 'text-white/65' : 'text-on-surface-muted'"
                  >
                    {{ plan.period }}
                  </span>
                </div>
                <p
                  class="text-[11px] font-semibold mt-1.5 flex items-center gap-1"
                  :class="plan.popular ? 'text-primary-accent' : 'text-primary'"
                >
                  <span class="material-symbols-outlined text-[14px]">celebration</span>
                  <span>Month 1 Free &bull; Billed from Month 2</span>
                </p>
                <p
                  class="text-[11px] font-medium mt-1"
                  :class="plan.popular ? 'text-white/70' : 'text-on-surface-muted'"
                >
                  {{ LAUNCH_OFFER.rateLockNote }}
                </p>
                <p
                  class="text-xs mt-2 leading-relaxed"
                  :class="plan.popular ? 'text-white/75' : 'text-on-surface-variant'"
                >
                  {{ plan.summary }}
                </p>
              </div>

              <!-- Feature List -->
              <ul class="space-y-2.5 text-xs">
                <li
                  v-for="feat in plan.features"
                  :key="feat"
                  class="flex items-start gap-2.5 leading-relaxed"
                >
                  <span
                    class="material-symbols-outlined text-[16px] shrink-0 mt-0.5"
                    :class="plan.popular ? 'text-primary-accent' : 'text-primary'"
                  >
                    check_circle
                  </span>
                  <span :class="plan.popular ? 'text-white/90' : 'text-on-surface-variant'">
                    {{ feat }}
                  </span>
                </li>
              </ul>
            </div>

            <!-- Card Footer Actions -->
            <div class="pt-6 mt-6 space-y-2">
              <button
                @click="openAuth('landlord')"
                class="w-full justify-center text-xs py-2.5 cursor-pointer"
                :class="
                  plan.popular
                    ? 'btn-pill-primary bg-surface hover:bg-surface-dim'
                    : 'btn-pill-primary'
                "
                :style="
                  plan.popular
                    ? 'color: var(--color-hero-dark); background-color: var(--color-surface);'
                    : ''
                "
              >
                <span>Start Free First Month</span>
                <span class="material-symbols-outlined text-[15px]">arrow_forward</span>
              </button>
              <a
                :href="buildPlanWhatsAppUrl(plan)"
                target="_blank"
                rel="noopener noreferrer"
                class="w-full inline-flex items-center justify-center gap-1.5 py-2 text-[11px] font-semibold rounded-full transition-colors"
                :class="
                  plan.popular
                    ? 'text-white/80 hover:text-white hover:bg-white/10'
                    : 'text-on-surface-variant hover:text-primary hover:bg-primary-container/50'
                "
              >
                <span class="material-symbols-outlined text-[14px]">chat</span>
                <span>Ask about {{ plan.name }} on WhatsApp</span>
              </a>
            </div>
          </div>
        </div>

        <!-- Transparent Billing & Direct Contact Strip -->
        <div class="card-bento p-5 bg-background border border-border-card flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div class="flex items-start gap-3">
            <div class="w-9 h-9 rounded-xl bg-primary-container text-primary flex items-center justify-center shrink-0">
              <span class="material-symbols-outlined text-[18px]">verified</span>
            </div>
            <div class="text-xs leading-relaxed text-on-surface-variant">
              <p class="font-bold text-on-surface">
                Built for Zambian Mobile Money — MTN MoMo, Airtel Money &amp; Zamtel supported.
              </p>
              <p class="mt-0.5">
                Standard Mobile Money network fees apply at checkout. Need a quick walkthrough or help choosing a plan? Reach <strong class="text-on-surface">{{ CONTACT_INFO.name }}</strong> directly on <span class="font-data-mono font-semibold text-primary">{{ CONTACT_INFO.phoneDisplay }}</span>.
              </p>
            </div>
          </div>
          <div class="flex items-center gap-2 shrink-0">
            <a
              :href="CONTACT_INFO.telHref"
              class="btn-pill-outline text-xs py-2 px-3.5"
            >
              <span class="material-symbols-outlined text-[15px]">call</span>
              <span>Call Now</span>
            </a>
            <a
              :href="buildWhatsAppUrl()"
              target="_blank"
              rel="noopener noreferrer"
              class="btn-pill-primary text-xs py-2 px-4"
            >
              <span class="material-symbols-outlined text-[15px]">chat</span>
              <span>WhatsApp Onboarding</span>
            </a>
          </div>
        </div>
      </div>
    </section>

    <!-- ─── HONEST POSITIONING SECTION (REPLACES FAKE STATS & FAKE TESTIMONIALS) ─── -->
    <section id="why-pandastays" class="py-16 sm:py-20 lg:py-24 px-4 sm:px-6 lg:px-12 bg-surface border-t border-border-card">
      <div class="max-w-7xl mx-auto space-y-12">
        <div class="max-w-2xl mx-auto text-center">
          <span class="badge-pill bg-tertiary-container text-tertiary text-xs uppercase tracking-widest mb-3">Pre-Launch &bull; Origin Note</span>
          <h2 class="text-3xl sm:text-4xl font-bold text-on-surface font-headline tracking-tight">The Reality of Student Housing in Zambia</h2>
          <p class="text-on-surface-variant text-base sm:text-lg mt-3 leading-relaxed">
            Why we are building PandaStays from the ground up for Zambian landlords, caretakers, and student residents.
          </p>
        </div>

        <!-- 3-Pillar Bento Grid -->
        <div class="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <!-- Card 1: Problem Framing -->
          <div class="card-bento p-6 flex flex-col justify-between bg-surface">
            <div class="space-y-4">
              <div class="w-10 h-10 rounded-xl bg-error-container text-error flex items-center justify-center">
                <span class="material-symbols-outlined text-[22px]">edit_note</span>
              </div>
              <h3 class="text-lg font-bold text-on-surface font-headline">The Paper & WhatsApp Problem</h3>
              <p class="text-sm text-on-surface-variant leading-relaxed">
                Most Zambian boarding houses still track rent on paper notebooks or cluttered WhatsApp chats. Rent lands across multiple SIM cards, receipts are scribbled on slips of paper, and knowing who paid for Bed 2-B takes hours of manual checking.
              </p>
            </div>
            <div class="mt-6 pt-4 border-t border-border-card">
              <span class="badge-pill bg-surface-container text-on-surface-variant text-[11px]">
                Zero spreadsheets. Zero manual reconciliation.
              </span>
            </div>
          </div>

          <!-- Card 2: Real Conversations & Origin -->
          <div class="card-bento p-6 flex flex-col justify-between bg-surface">
            <div class="space-y-4">
              <div class="w-10 h-10 rounded-xl bg-primary-container text-primary flex items-center justify-center">
                <span class="material-symbols-outlined text-[22px]">handshake</span>
              </div>
              <h3 class="text-lg font-bold text-on-surface font-headline">Built From Real Conversations</h3>
              <p class="text-sm text-on-surface-variant leading-relaxed">
                PandaStays was born out of discussions with landlords managing boarding houses and student hostels across Zambia. We saw how much time was lost chasing late rent, handling deposit deductions at move-out, and coordinating maintenance repairs.
              </p>
            </div>
            <div class="mt-6 pt-4 border-t border-border-card">
              <span class="badge-pill bg-primary-container text-primary text-[11px]">
                Tailored to multi-occupancy student rooms.
              </span>
            </div>
          </div>

          <!-- Card 3: Early Access & Pioneer Cohort -->
          <div class="card-bento p-6 flex flex-col justify-between bg-surface-container-low border-primary/20">
            <div class="space-y-4">
              <div class="w-10 h-10 rounded-xl bg-primary text-white flex items-center justify-center">
                <span class="material-symbols-outlined text-[22px]">flag</span>
              </div>
              <h3 class="text-lg font-bold text-on-surface font-headline">Join Our Pioneer Cohort</h3>
              <p class="text-sm text-on-surface-variant leading-relaxed">
                We are onboarding our first cohort of student housing operators for the upcoming academic semester. No inflated numbers or false claims — just software built specifically for how Zambia rents.
              </p>
            </div>

            <div class="mt-6 pt-4 border-t border-border-card space-y-3">
              <div v-if="!earlyAccessSubmitted" class="space-y-2">
                <div class="flex flex-col sm:flex-row gap-2">
                  <input
                    v-model="earlyAccessEmail"
                    type="text"
                    placeholder="Enter email or phone..."
                    class="flex-1 min-w-0 px-3 py-2 text-xs rounded-full border border-border-card bg-surface text-on-surface focus:outline-none focus:border-primary"
                    @keyup.enter="handleEarlyAccessSubmit"
                  />
                  <button
                    @click="handleEarlyAccessSubmit"
                    class="btn-pill-primary justify-center text-xs shrink-0 cursor-pointer"
                  >
                    Request Access
                  </button>
                </div>
                <p class="text-[10px] text-on-surface-muted">We will reach out to schedule an onboarding walkthrough.</p>
              </div>
              <div v-else class="p-2.5 rounded-xl bg-primary-container text-primary text-xs flex items-center gap-2">
                <span class="material-symbols-outlined text-[18px]">check_circle</span>
                <span>Thank you! We'll be in touch shortly.</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>

    <!-- ─── FINAL CTA BAND (DARK HERO SECTION) ─── -->
    <section class="py-20 px-6 md:px-12 bg-hero-dark text-white relative overflow-hidden bg-topo-dark">
      <!-- Subtle diagonal hatch overlay -->
      <div class="absolute inset-0 bg-hatch-diagonal-dark opacity-10 pointer-events-none"></div>

      <div class="max-w-4xl mx-auto text-center relative space-y-6">
        <div class="w-14 h-14 rounded-2xl bg-white/10 border border-white/20 flex items-center justify-center mx-auto text-white">
          <span class="material-symbols-outlined text-[28px]">real_estate_agent</span>
        </div>

        <h2 class="text-3xl sm:text-5xl font-bold font-headline tracking-tight text-white leading-tight">
          Ready to modernise your hostel?
        </h2>

        <p class="text-white/70 text-base sm:text-lg max-w-2xl mx-auto leading-relaxed">
          Explore the live interactive demo right now, or request early access to be among our first pilot landlords for the upcoming semester.
        </p>

        <div class="flex flex-wrap items-center justify-center gap-3 pt-4">
          <router-link
            to="/app"
            class="btn-pill-primary text-sm py-3 px-6 bg-surface text-on-surface hover:bg-surface-dim"
            style="color: var(--color-hero-dark); background-color: var(--color-surface);"
          >
            <span class="material-symbols-outlined text-[18px]">rocket_launch</span>
            <span>Launch Landlord Portal</span>
          </router-link>

          <router-link
            to="/tenant/portal"
            class="btn-pill-outline text-sm py-3 px-6 text-white border-white/30 hover:bg-white/10"
          >
            <span class="material-symbols-outlined text-[18px]">school</span>
            <span>View Resident Portal</span>
          </router-link>

          <button
            @click="openAuth('landlord')"
            class="btn-pill-outline text-sm py-3 px-5 text-white/90 border-white/20 hover:bg-white/10 cursor-pointer"
          >
            <span class="material-symbols-outlined text-[18px]">edit_calendar</span>
            <span>Join Early Access</span>
          </button>
        </div>
      </div>
    </section>

    <!-- ─── FOOTER ─── -->
    <footer class="border-t border-border-card py-10 px-6 md:px-12 bg-background">
      <div class="max-w-7xl mx-auto flex flex-col md:flex-row items-center justify-between gap-6">
        <div class="flex items-center gap-3">
          <div class="w-8 h-8 rounded-xl bg-primary flex items-center justify-center text-white">
            <BrandLogo :size="18" />
          </div>
          <div>
            <span class="text-on-surface font-bold text-base tracking-tight font-headline">PandaStays</span>
            <p class="text-on-surface-variant text-xs">Built for Zambian student housing & hostels.</p>
          </div>
        </div>

        <div class="flex flex-wrap items-center gap-6 text-xs text-on-surface-variant font-medium">
          <a href="#features" class="hover:text-primary transition-colors">Features</a>
          <a href="#how-it-works" class="hover:text-primary transition-colors">How It Works</a>
          <a href="#pricing" class="hover:text-primary transition-colors">Pricing</a>
          <a href="#why-pandastays" class="hover:text-primary transition-colors">Why PandaStays</a>
          <button @click="handlePortalClick('tenant')" class="hover:text-primary transition-colors cursor-pointer">Resident Portal</button>
          <button @click="handlePortalClick('landlord')" class="hover:text-primary transition-colors cursor-pointer">Landlord Portal</button>
          <router-link to="/privacy" class="hover:text-primary transition-colors">Privacy</router-link>
          <router-link to="/terms" class="hover:text-primary transition-colors">Terms</router-link>
          <router-link to="/contact" class="hover:text-primary transition-colors">Contact</router-link>
        </div>

        <p class="text-on-surface-muted text-xs font-data-mono">
          &copy; 2026 PandaStays. Built for Zambia.
        </p>
      </div>
    </footer>

    <!-- ─── AUTH / ONBOARDING MODAL ─── -->
    <AuthModal
      :is-open="isAuthModalOpen"
      :initial-role="authInitialRole"
      @close="isAuthModalOpen = false"
      @auth-success="isAuthModalOpen = false"
    />
  </div>
</template>
