<script setup>
import { ref, computed, onMounted, onUnmounted, watch } from 'vue'
import { useRouter, useRoute } from 'vue-router'
import AuthModal from '../components/AuthModal.vue'
import BrandLogo from '../components/BrandLogo.vue'
import { applyTheme, restoreSavedTheme } from '../lib/theme'
import { useAuth } from '../lib/auth'
import { supabase } from '../lib/supabaseClient'
import {
  PRICING_PLANS,
  RESIDENTIAL_PRICING_PLANS,
  LAUNCH_OFFER,
  CONTACT_INFO,
  buildPlanWhatsAppUrl,
  buildWhatsAppUrl
} from '../lib/pricingPlans'

const router = useRouter()
const route = useRoute()
const { isAuthenticated, currentRole, staffRole, accountStatus, isLoading: authLoading, refreshProfile } = useAuth()

const isScrolled = ref(false)
const isMobileNavOpen = ref(false)
const isAuthModalOpen = ref(false)
const authInitialRole = ref('landlord')
const isInitialLoading = ref(true)
const loadingPortal = ref(null)

// 3-Mode Interactive Hero Preview ('boarding_house' | 'residential' | 'hospitality') & Pricing Switcher
const heroPreviewMode = ref('boarding_house')
const pricingMode = ref('boarding_house')

// Email Verification / Magic Link Callback Banner
const verificationNotice = ref(null) // { type: 'success' | 'info' | 'error', title, message }

const activePricingPlans = computed(() =>
  pricingMode.value === 'residential' ? RESIDENTIAL_PRICING_PLANS : PRICING_PLANS
)

let loaderTimer = null

const handleScroll = () => {
  isScrolled.value = window.scrollY > 20
}

const openAuth = (role = 'landlord') => {
  authInitialRole.value = role
  isAuthModalOpen.value = true
}

const redirectAuthenticatedUser = () => {
  if (!isAuthenticated.value) return false
  if (currentRole.value === 'superadmin' || currentRole.value === 'platform_admin') {
    router.replace('/admin')
    return true
  }
  if (currentRole.value === 'staff') {
    if (accountStatus.value === 'on_hold' || accountStatus.value === 'suspended') {
      router.replace('/account-held')
      return true
    }
    router.replace(staffRole.value === 'housekeeping' ? '/app/rooms' : '/app/pos')
    return true
  }
  if (currentRole.value === 'tenant') {
    router.replace('/tenant/portal')
    return true
  }
  if (currentRole.value === 'landlord') {
    if (accountStatus.value === 'on_hold' || accountStatus.value === 'suspended') {
      router.replace('/account-held')
      return true
    }
    router.replace('/app')
    return true
  }
  if (!authLoading.value) {
    router.replace('/account-pending')
    return true
  }
  return false
}

const handlePortalClick = (role = 'landlord') => {
  if (isAuthenticated.value) {
    loadingPortal.value = role
    const target =
      currentRole.value === 'superadmin' || currentRole.value === 'platform_admin'
        ? '/admin'
        : currentRole.value === 'staff'
          ? (staffRole.value === 'housekeeping' ? '/app/rooms' : '/app/pos')
          : currentRole.value === 'tenant'
            ? '/tenant/portal'
            : role === 'tenant'
              ? '/tenant/portal'
              : '/app'
    router.push(target).finally(() => {
      loadingPortal.value = null
    })
  } else {
    openAuth(role)
  }
}

const handleEmailAuthCallback = async () => {
  if (typeof window === 'undefined') return

  const hashStr = window.location.hash || ''
  const hashParams = new URLSearchParams(hashStr.startsWith('#') ? hashStr.slice(1) : hashStr)
  const queryVerified = route.query?.verified === '1'
  const queryCode = typeof route.query?.code === 'string' ? route.query.code : ''
  const hashType = hashParams.get('type') || ''
  const hashAccessToken = hashParams.get('access_token') || ''
  const callbackError =
    hashParams.get('error_description') ||
    (typeof route.query?.error_description === 'string' ? route.query.error_description : '')

  if (callbackError) {
    isInitialLoading.value = false
    verificationNotice.value = {
      type: 'error',
      title: 'Verification link expired or invalid',
      message: `${callbackError.replace(/\+/g, ' ')}. Please request a fresh link or sign in below.`
    }
    window.history.replaceState({}, document.title, window.location.pathname)
    return
  }

  const isAuthCallback = Boolean(queryVerified || queryCode || hashAccessToken || hashType === 'signup' || hashType === 'magiclink')
  if (!isAuthCallback) return

  isInitialLoading.value = false

  // If PKCE code is in query, exchange it for an active session cleanly
  if (queryCode) {
    try {
      await supabase.auth.exchangeCodeForSession(queryCode)
    } catch (err) {
      console.warn('Auth code exchange notice:', err?.message)
    }
  }

  // Wait briefly for Supabase session hydration
  const { data } = await supabase.auth.getSession()
  if (data?.session?.user) {
    await refreshProfile()
    verificationNotice.value = {
      type: 'success',
      title: 'Email Verified — Signing You In!',
      message: `Welcome, ${data.session.user.email}. Redirecting you to your PandaStays workspace...`
    }
    window.history.replaceState({}, document.title, window.location.pathname)
    setTimeout(() => {
      redirectAuthenticatedUser()
    }, 900)
  } else {
    // Verified in another browser/device without local session
    verificationNotice.value = {
      type: 'success',
      title: 'Email Verified Successfully!',
      message: 'Your email address has been confirmed. Sign in below to enter your portal.'
    }
    window.history.replaceState({}, document.title, window.location.pathname)
    openAuth('landlord')
  }
}

onMounted(async () => {
  // Preview Forest theme on Landing Page WITHOUT overwriting user's saved theme preference
  applyTheme('Forest', null, { persist: false })
  window.addEventListener('scroll', handleScroll)

  await handleEmailAuthCallback()

  if (route.query.auth_required) {
    isInitialLoading.value = false
    openAuth(route.query.restricted === 'tenant_only' ? 'tenant' : 'landlord')
  } else if (isInitialLoading.value) {
    loaderTimer = setTimeout(() => {
      isInitialLoading.value = false
    }, 450)
  }
})

onUnmounted(() => {
  window.removeEventListener('scroll', handleScroll)
  if (loaderTimer) clearTimeout(loaderTimer)
  restoreSavedTheme()
})

watch(() => route.query.auth_required, (val) => {
  if (val) {
    openAuth(route.query.restricted === 'tenant_only' ? 'tenant' : 'landlord')
  }
})

watch(
  () => route.query.staffInvite,
  (val) => {
    if (val && !isAuthenticated.value) {
      openAuth('landlord')
    }
  },
  { immediate: true }
)

// Early access interest submission
const earlyAccessEmail = ref('')
const earlyAccessSubmitted = ref(false)

const handleEarlyAccessSubmit = () => {
  if (earlyAccessEmail.value.trim()) {
    earlyAccessSubmitted.value = true
    setTimeout(() => {
      openAuth('landlord')
    }, 900)
  }
}

// Concise, Scannable Core Capabilities (Boarding Houses + Rental Properties + Lodges POS)
const features = [
  {
    icon: 'domain',
    title: '3-in-1 Property Operating Modes',
    desc: 'Run student boarding houses, standalone houses & flats, or nightly lodges under one unified account.',
    badge: 'Basic + Executive',
    badgeClass: 'bg-primary-container text-primary'
  },
  {
    icon: 'point_of_sale',
    title: 'Lodge Front Office POS & Cash-Up',
    desc: 'Check in walk-in guests with date-overlap protection, live housekeeping, and staff shift reconciliation.',
    badge: 'Anti-Leakage',
    badgeClass: 'bg-secondary-container text-secondary'
  },
  {
    icon: 'payments',
    title: 'Unified MoMo, Bank & Cash Ledger',
    desc: 'Record Cash, Bank Transfer, Card, or MTN/Airtel/Zamtel Mobile Money collections with automatic FIFO billing.',
    badge: 'MTN • Airtel • Zamtel',
    badgeClass: 'bg-primary-container text-primary'
  },
  {
    icon: 'qr_code_2',
    title: 'Tamper-Proof QR Receipts',
    desc: 'Every rent payment or lodge check-in issues a PDF receipt verified live against the PandaStays server.',
    badge: 'Anti-Forgery',
    badgeClass: 'bg-secondary-container text-secondary'
  },
  {
    icon: 'badge',
    title: 'Controlled Receptionist Logins',
    desc: 'Give front-desk staff dedicated logins that can check guests in and issue receipts—never delete or alter totals.',
    badge: 'Role-Locked',
    badgeClass: 'bg-tertiary-container text-tertiary'
  },
  {
    icon: 'insights',
    title: 'Deposits, WhatsApp & Exports',
    desc: 'Send 1-tap WhatsApp rent reminders, hold security deposits, track repairs, and export CSV/PDF statements.',
    badge: 'CSV & PDF',
    badgeClass: 'bg-tertiary-container text-tertiary'
  }
]

// Dual-Audience Split (Evenly distributed software info — no text walls)
const landlordBenefits = [
  { icon: 'grid_view', label: 'Live Bed-Grid, Unit & Room Boards', detail: 'See occupied, vacant, overdue, or dirty rooms across every property in 1 second.' },
  { icon: 'shield_lock', label: 'Stop Front-Desk Cash Leakage', detail: 'Every Kwacha collected at reception is stamped with the staff login and a live QR receipt.' },
  { icon: 'calendar_add_on', label: '1-Click Monthly Rent & Utility Bills', detail: 'Generate monthly rent and optional Water, ZESCO, or Garbage charges with automatic arrears.' },
  { icon: 'download', label: 'Shift Cash-Ups & Accountant Exports', detail: 'Reconcile daily Cash vs. MoMo totals per receptionist or export filtered CSV & PDF ledgers.' }
]

const tenantBenefits = [
  { icon: 'contactless', label: 'Fast Mobile Money Checkout', detail: 'Pay rent cleanly via MTN MoMo, Airtel Money, or Zamtel Kwacha with transparent fee display.' },
  { icon: 'verified', label: 'Scannable Digital QR Receipts', detail: 'Download official proof of payment verifiable online by parents, sponsors, or employers.' },
  { icon: 'build', label: 'Online Maintenance Tracking', detail: 'Log plumbing, electrical, or Wi-Fi issues directly from your phone and track resolution live.' },
  { icon: 'description', label: 'Zero-Confusion Balance & Lease View', detail: 'Check exact balance due, security deposit held, and lease renewal dates anytime.' }
]

// Four concise onboarding steps
const steps = [
  {
    step: '01',
    icon: 'add_home_work',
    title: 'Choose Your Suite Mode',
    desc: 'Pick Boarding House, Rental Units, or Executive Lodge POS and add your beds, flats, or nightly rooms in minutes.'
  },
  {
    step: '02',
    icon: 'group_add',
    title: 'Add Tenants or Desk Staff',
    desc: 'Assign residents to beds/units for self-service portal access, or authorize lodge receptionists with anti-leakage roles.'
  },
  {
    step: '03',
    icon: 'qr_code_2',
    title: 'Collect & Issue QR Receipts',
    desc: 'Bill monthly rent, check in walk-in lodge guests, and record Cash, Bank, or MoMo payments with live QR verification.'
  },
  {
    step: '04',
    icon: 'insights',
    title: 'Reconcile & Scale',
    desc: 'Audit daily staff cash-ups, Occupancy %, ADR, arrears, and deposits—and export clean PDF/CSV statements anytime.'
  }
]

// Interactive Hero Preview Data (Boarding House vs Standalone Houses)
const boardingPreviewRooms = [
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

const residentialPreviewUnits = [
  { name: 'House 1A', specs: '3-Bed Standalone', rent: 'K8,500/mo', status: 'occupied', badge: 'Paid' },
  { name: 'House 2B', specs: '2-Bed Executive', rent: 'K6,500/mo', status: 'occupied', badge: 'Paid' },
  { name: 'Flat 3C', specs: '2-Bed Apartment', rent: 'K5,200/mo', status: 'overdue', badge: 'Overdue' },
  { name: 'Cottage 4D', specs: '1-Bed Garden Flat', rent: 'K3,800/mo', status: 'vacant', badge: 'Vacant' }
]

const hospitalityPreviewRooms = [
  { name: 'Room 101', category: 'Executive Suite', rate: 'K1,200/night', status: 'checked_in', badge: 'Checked-In' },
  { name: 'Room 102', category: 'Deluxe Double', rate: 'K850/night', status: 'clean', badge: 'Available' },
  { name: 'Chalet 03', category: 'Garden Chalet', rate: 'K1,450/night', status: 'dirty', badge: 'Dirty' },
  { name: 'Room 104', category: 'Standard Queen', rate: 'K650/night', status: 'checkout', badge: 'Out Today' }
]

const getBedPreviewClass = (status) => {
  if (status === 'occupied') return 'bg-primary text-white border-primary'
  if (status === 'reserved') return 'bg-tertiary-container text-tertiary border-tertiary bg-hatch-diagonal'
  if (status === 'overdue') return 'bg-error-container text-error border-error'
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
            <p class="text-white/65 text-xs tracking-wide">Boarding Houses, Rentals &amp; Lodge POS &bull; Zambia</p>
          </div>
          <div class="w-44 h-1 rounded-full bg-white/15 overflow-hidden mt-1">
            <div class="h-full rounded-full bg-primary-accent brand-loader-bar"></div>
          </div>
        </div>
      </div>
    </transition>

    <!-- ─── EMAIL VERIFICATION / MAGIC LINK STATUS BANNER ─── -->
    <div
      v-if="verificationNotice"
      class="fixed top-20 left-1/2 -translate-x-1/2 z-[80] w-[calc(100%-2rem)] max-w-xl"
    >
      <div
        class="rounded-2xl p-4 shadow-2xl border flex items-start gap-3"
        :class="
          verificationNotice.type === 'error'
            ? 'bg-error-container text-error border-error/30'
            : 'bg-hero-dark text-white border-primary-accent/50'
        "
      >
        <span
          class="material-symbols-outlined text-[22px] shrink-0 mt-0.5"
          :class="verificationNotice.type === 'error' ? 'text-error' : 'text-primary-accent'"
        >
          {{ verificationNotice.type === 'error' ? 'error' : 'verified' }}
        </span>
        <div class="flex-1 min-w-0 text-xs sm:text-sm">
          <p class="font-bold">{{ verificationNotice.title }}</p>
          <p class="opacity-85 mt-0.5 leading-relaxed">{{ verificationNotice.message }}</p>
        </div>
        <button
          type="button"
          @click="verificationNotice = null"
          class="w-7 h-7 rounded-full hover:bg-white/15 flex items-center justify-center shrink-0 cursor-pointer"
          aria-label="Dismiss notification"
        >
          <span class="material-symbols-outlined text-[16px]">close</span>
        </button>
      </div>
    </div>

    <!-- ─── NAVBAR ─── -->
    <nav
      class="fixed top-0 left-0 right-0 z-50 transition-all duration-300 px-4 sm:px-6 lg:px-12"
      :class="isScrolled || isMobileNavOpen ? 'bg-background/95 backdrop-blur-md border-b border-border-card py-3 shadow-xs' : 'bg-transparent py-4 sm:py-5'"
    >
      <div class="max-w-7xl mx-auto flex items-center justify-between gap-2">
        <router-link to="/" class="flex items-center gap-2.5 sm:gap-3 group shrink-0">
          <div class="w-8 h-8 sm:w-9 sm:h-9 rounded-xl bg-primary flex items-center justify-center text-white shadow-xs group-hover:bg-primary-hover transition-colors">
            <BrandLogo :size="19" />
          </div>
          <div class="flex items-center gap-2">
            <span class="text-on-surface font-bold text-base sm:text-lg tracking-tight font-headline">PandaStays</span>
            <span class="badge-pill bg-primary-container text-primary text-[10px] hidden xl:inline-flex">Month 1 Free</span>
          </div>
        </router-link>

        <div class="hidden lg:flex items-center gap-6 xl:gap-8 text-sm font-medium text-on-surface-variant whitespace-nowrap">
          <a href="#suites" class="hover:text-primary transition-colors">Suites</a>
          <a href="#who-its-for" class="hover:text-primary transition-colors">Portals</a>
          <a href="#features" class="hover:text-primary transition-colors">Features</a>
          <a href="#pricing" class="hover:text-primary transition-colors">Pricing</a>
        </div>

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
            title="Tenant & Resident Portal"
          >
            <span v-if="loadingPortal === 'tenant'" class="material-symbols-outlined text-[15px] animate-spin">progress_activity</span>
            <span v-else class="material-symbols-outlined text-[15px]">person</span>
            <span>Tenant Portal</span>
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

          <button
            @click="isMobileNavOpen = !isMobileNavOpen"
            class="lg:hidden w-9 h-9 rounded-full border border-border-card bg-surface text-on-surface-variant hover:text-on-surface flex items-center justify-center cursor-pointer"
            aria-label="Toggle navigation menu"
          >
            <span class="material-symbols-outlined text-[20px]">{{ isMobileNavOpen ? 'close' : 'menu' }}</span>
          </button>
        </div>
      </div>

      <!-- Mobile / Small-Laptop Drawer -->
      <div
        v-if="isMobileNavOpen"
        class="lg:hidden mt-3 pt-3 pb-2 border-t border-border-card space-y-2"
      >
        <div class="grid grid-cols-2 gap-1.5 text-sm font-medium text-on-surface-variant">
          <a href="#suites" @click="isMobileNavOpen = false" class="px-3 py-2 rounded-xl hover:bg-surface-dim hover:text-primary">Suites</a>
          <a href="#who-its-for" @click="isMobileNavOpen = false" class="px-3 py-2 rounded-xl hover:bg-surface-dim hover:text-primary">Portals</a>
          <a href="#features" @click="isMobileNavOpen = false" class="px-3 py-2 rounded-xl hover:bg-surface-dim hover:text-primary">Features</a>
          <a href="#pricing" @click="isMobileNavOpen = false" class="px-3 py-2 rounded-xl hover:bg-surface-dim hover:text-primary">Pricing</a>
        </div>
        <div class="grid grid-cols-2 gap-2 pt-2 border-t border-border-card">
          <button
            @click="isMobileNavOpen = false; handlePortalClick('tenant')"
            class="btn-pill-outline justify-center text-xs py-2 px-3 cursor-pointer"
          >
            <span class="material-symbols-outlined text-[15px]">person</span>
            <span>Tenant Portal</span>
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

    <!-- ─── HERO SECTION (PUNCHY + INTERACTIVE DUAL-MODE PREVIEW) ─── -->
    <section class="relative pt-24 pb-14 sm:pt-30 sm:pb-18 lg:pt-34 lg:pb-22 overflow-hidden bg-background">
      <div class="absolute inset-0 opacity-[0.03] bg-hatch-diagonal pointer-events-none"></div>

      <div class="max-w-7xl mx-auto px-4 sm:px-6 lg:px-12 relative">
        <div class="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-center">
          <!-- Left Column: Crisp Headline, Key Value Chips & Clear CTAs -->
          <div class="lg:col-span-6 space-y-5 animate-bento-in">
            <div class="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-primary-container border border-primary/20 text-primary text-xs font-semibold">
              <span class="w-2 h-2 rounded-full bg-primary-accent animate-pulse"></span>
              <span>Month 1 Free &bull; Boarding Houses, Rental Units &amp; Lodges Across Zambia</span>
            </div>

            <h1 class="text-3xl sm:text-5xl lg:text-[52px] font-bold tracking-tight text-on-surface leading-[1.08] font-headline">
              Run Your Properties &amp; Lodge Front Desk <span class="text-primary">Without Revenue Leakage</span>
            </h1>

            <p class="text-sm sm:text-base text-on-surface-variant leading-relaxed max-w-xl">
              One Zambian operations &amp; payments platform for <strong class="text-on-surface">student boarding houses</strong>, <strong class="text-on-surface">rental houses &amp; flats</strong>, and <strong class="text-on-surface">lodges &amp; guest houses</strong>. Track every bed, unit, and walk-in check-in with audited Cash/MoMo ledgers and live QR receipts.
            </p>

            <!-- Scannable Quick-Proof Pills -->
            <div class="flex flex-wrap items-center gap-2 text-xs font-semibold text-on-surface">
              <span class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-surface border border-border-card">
                <span class="material-symbols-outlined text-[15px] text-primary">point_of_sale</span>
                Lodge POS &amp; Cash-Up
              </span>
              <span class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-surface border border-border-card">
                <span class="material-symbols-outlined text-[15px] text-primary">qr_code_2</span>
                Live QR Verification
              </span>
              <span class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-surface border border-border-card">
                <span class="material-symbols-outlined text-[15px] text-primary">payments</span>
                Basic Suite from K120/mo
              </span>
            </div>

            <!-- Action Pill Buttons -->
            <div class="flex flex-wrap items-center gap-3 pt-1">
              <button
                @click="openAuth('landlord')"
                class="btn-pill-primary text-sm py-3 px-6 shadow-sm cursor-pointer"
              >
                <span class="material-symbols-outlined text-[18px]">rocket_launch</span>
                <span>Start Free First Month</span>
              </button>
            </div>
          </div>

          <!-- Right Column: Interactive Boarding House <-> Standalone Houses Preview -->
          <div class="lg:col-span-6 animate-bento-in animate-delay-2">
            <div class="card-bento p-4 sm:p-5 border border-border-card shadow-md space-y-4 bg-surface">
              <!-- Mode Switcher Inside Preview -->
              <div class="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-border-card">
                <div class="inline-flex flex-wrap p-1 rounded-2xl sm:rounded-full bg-surface-dim border border-border-card text-xs font-semibold gap-0.5">
                  <button
                    type="button"
                    @click="heroPreviewMode = 'boarding_house'"
                    class="px-2.5 py-1.5 rounded-full transition-all flex items-center gap-1 cursor-pointer"
                    :class="heroPreviewMode === 'boarding_house' ? 'bg-primary text-white shadow-xs' : 'text-on-surface-variant hover:text-on-surface'"
                  >
                    <span class="material-symbols-outlined text-[14px]">bed</span>
                    <span>Boarding</span>
                  </button>
                  <button
                    type="button"
                    @click="heroPreviewMode = 'residential'"
                    class="px-2.5 py-1.5 rounded-full transition-all flex items-center gap-1 cursor-pointer"
                    :class="heroPreviewMode === 'residential' ? 'bg-primary text-white shadow-xs' : 'text-on-surface-variant hover:text-on-surface'"
                  >
                    <span class="material-symbols-outlined text-[14px]">home</span>
                    <span>Rentals</span>
                  </button>
                  <button
                    type="button"
                    @click="heroPreviewMode = 'hospitality'"
                    class="px-2.5 py-1.5 rounded-full transition-all flex items-center gap-1 cursor-pointer"
                    :class="heroPreviewMode === 'hospitality' ? 'bg-hero-dark text-primary-accent shadow-xs' : 'text-on-surface-variant hover:text-on-surface'"
                  >
                    <span class="material-symbols-outlined text-[14px]">hotel</span>
                    <span>Lodge POS</span>
                  </button>
                </div>

                <span class="badge-pill bg-primary-container text-primary text-[10px]">
                  <span class="w-1.5 h-1.5 rounded-full bg-primary-accent animate-pulse"></span>
                  Live Workspace Preview
                </span>
              </div>

              <!-- Boarding House Preview Mode -->
              <template v-if="heroPreviewMode === 'boarding_house'">
                <div class="flex items-center justify-between">
                  <div>
                    <h3 class="font-bold text-on-surface text-base">Greenview Boarding House</h3>
                    <p class="text-[11px] text-on-surface-variant">Bed-Space Occupancy &bull; Monthly / Term Billing</p>
                  </div>
                  <span class="font-data-mono text-xs font-bold text-primary">90% Full</span>
                </div>

                <div class="grid grid-cols-3 gap-2">
                  <div class="p-2.5 rounded-xl bg-surface-container border border-border-card min-w-0">
                    <span class="text-[9px] font-bold uppercase tracking-wider text-on-surface-muted block truncate">Occupancy</span>
                    <div class="font-data-mono font-bold text-sm sm:text-base text-on-surface mt-0.5">18<span class="text-xs text-on-surface-muted">/20 beds</span></div>
                  </div>
                  <div class="p-2.5 rounded-xl bg-primary-container/40 border border-primary/15 min-w-0">
                    <span class="text-[9px] font-bold uppercase tracking-wider text-primary block truncate">Collected</span>
                    <div class="font-data-mono font-bold text-sm sm:text-base text-primary mt-0.5">K27,000</div>
                  </div>
                  <div class="p-2.5 rounded-xl bg-error-container/30 border border-error/15 min-w-0">
                    <span class="text-[9px] font-bold uppercase tracking-wider text-error block truncate">Overdue</span>
                    <div class="font-data-mono font-bold text-sm sm:text-base text-error mt-0.5">K3,000</div>
                  </div>
                </div>

                <div class="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <div
                    v-for="room in boardingPreviewRooms"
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
                        class="w-5 h-6 rounded-xs border flex items-center justify-center text-[9px] font-bold"
                        :class="getBedPreviewClass(bed.status)"
                        :title="bed.label"
                      >
                        {{ bed.slot }}
                      </div>
                    </div>
                  </div>
                </div>
              </template>

              <!-- Standalone Houses & Flats Preview Mode -->
              <template v-else-if="heroPreviewMode === 'residential'">
                <div class="flex items-center justify-between">
                  <div>
                    <h3 class="font-bold text-on-surface text-base">Kabulonga Executive Houses</h3>
                    <p class="text-[11px] text-on-surface-variant">Whole Houses &amp; Flats &bull; Lease &amp; Deposit Ledger</p>
                  </div>
                  <span class="font-data-mono text-xs font-bold text-primary">3 / 4 Leased</span>
                </div>

                <div class="grid grid-cols-3 gap-2">
                  <div class="p-2.5 rounded-xl bg-surface-container border border-border-card min-w-0">
                    <span class="text-[9px] font-bold uppercase tracking-wider text-on-surface-muted block truncate">Units</span>
                    <div class="font-data-mono font-bold text-sm sm:text-base text-on-surface mt-0.5">3<span class="text-xs text-on-surface-muted">/4 doors</span></div>
                  </div>
                  <div class="p-2.5 rounded-xl bg-primary-container/40 border border-primary/15 min-w-0">
                    <span class="text-[9px] font-bold uppercase tracking-wider text-primary block truncate">Collected</span>
                    <div class="font-data-mono font-bold text-sm sm:text-base text-primary mt-0.5">K15,000</div>
                  </div>
                  <div class="p-2.5 rounded-xl bg-error-container/30 border border-error/15 min-w-0">
                    <span class="text-[9px] font-bold uppercase tracking-wider text-error block truncate">Overdue</span>
                    <div class="font-data-mono font-bold text-sm sm:text-base text-error mt-0.5">K5,200</div>
                  </div>
                </div>

                <div class="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <div
                    v-for="unit in residentialPreviewUnits"
                    :key="unit.name"
                    class="p-2.5 rounded-xl bg-surface-container border border-border-card text-xs flex items-center justify-between gap-2"
                  >
                    <div class="min-w-0">
                      <span class="font-bold text-on-surface block truncate">{{ unit.name }}</span>
                      <p class="text-[10px] text-on-surface-variant truncate">{{ unit.specs }} &bull; {{ unit.rent }}</p>
                    </div>
                    <span
                      class="badge-pill text-[10px] font-bold shrink-0"
                      :class="{
                        'bg-primary-container text-primary': unit.status === 'occupied',
                        'bg-error-container text-error': unit.status === 'overdue',
                        'bg-surface-dim text-on-surface-muted border border-border-card': unit.status === 'vacant'
                      }"
                    >
                      {{ unit.badge }}
                    </span>
                  </div>
                </div>
              </template>

              <!-- Executive Suite: Lodge POS Preview Mode -->
              <template v-else>
                <div class="flex items-center justify-between">
                  <div>
                    <h3 class="font-bold text-on-surface text-base">Zambezi Palms Lodge</h3>
                    <p class="text-[11px] text-on-surface-variant">Executive Lodge POS &bull; Anti-Leakage Shift Cash-Up</p>
                  </div>
                  <span class="badge-pill bg-hero-dark text-primary-accent text-[10px] font-bold">Executive POS</span>
                </div>

                <div class="grid grid-cols-3 gap-2">
                  <div class="p-2.5 rounded-xl bg-surface-container border border-border-card min-w-0">
                    <span class="text-[9px] font-bold uppercase tracking-wider text-on-surface-muted block truncate">ADR Tonight</span>
                    <div class="font-data-mono font-bold text-sm sm:text-base text-on-surface mt-0.5">K1,050</div>
                  </div>
                  <div class="p-2.5 rounded-xl bg-primary-container/40 border border-primary/15 min-w-0">
                    <span class="text-[9px] font-bold uppercase tracking-wider text-primary block truncate">Shift Cash-Up</span>
                    <div class="font-data-mono font-bold text-sm sm:text-base text-primary mt-0.5">K4,150</div>
                  </div>
                  <div class="p-2.5 rounded-xl bg-tertiary-container/40 border border-tertiary/20 min-w-0">
                    <span class="text-[9px] font-bold uppercase tracking-wider text-tertiary block truncate">Housekeeping</span>
                    <div class="font-data-mono font-bold text-sm sm:text-base text-tertiary mt-0.5">1 Dirty</div>
                  </div>
                </div>

                <div class="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <div
                    v-for="room in hospitalityPreviewRooms"
                    :key="room.name"
                    class="p-2.5 rounded-xl bg-surface-container border border-border-card text-xs flex items-center justify-between gap-2"
                  >
                    <div class="min-w-0">
                      <span class="font-bold text-on-surface block truncate">{{ room.name }}</span>
                      <p class="text-[10px] text-on-surface-variant truncate">{{ room.category }} &bull; {{ room.rate }}</p>
                    </div>
                    <span
                      class="badge-pill text-[10px] font-bold shrink-0"
                      :class="{
                        'bg-hero-dark text-white': room.status === 'checked_in',
                        'bg-primary-container text-primary': room.status === 'clean',
                        'bg-tertiary-container text-tertiary': room.status === 'dirty' || room.status === 'checkout'
                      }"
                    >
                      {{ room.badge }}
                    </span>
                  </div>
                </div>
              </template>

              <div class="pt-1">
                <button
                  type="button"
                  @click="handlePortalClick('landlord')"
                  class="w-full flex items-center justify-between p-2.5 rounded-xl bg-surface-container-high hover:bg-surface-dim border border-border-card transition-colors text-xs font-semibold text-primary cursor-pointer"
                >
                  <span>Open Landlord Portal (Month 1 Free)</span>
                  <span class="material-symbols-outlined text-[16px]">arrow_forward</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>

    <!-- ─── DUAL-PORTAL VALUE SPLIT (LANDLORDS vs TENANTS — EVENLY DISTRIBUTED) ─── -->
    <section id="who-its-for" class="py-14 sm:py-18 px-4 sm:px-6 lg:px-12 bg-surface border-y border-border-card">
      <div class="max-w-7xl mx-auto">
        <div class="max-w-2xl mx-auto text-center mb-10">
          <span class="badge-pill bg-primary-container text-primary text-xs uppercase tracking-widest mb-2.5">Role-Isolated Portals</span>
          <h2 class="text-2xl sm:text-4xl font-bold text-on-surface font-headline tracking-tight">
            Built for Owners, Front Desk &amp; Residents
          </h2>
          <p class="text-on-surface-variant text-sm sm:text-base mt-2">
            Replace messy notebooks and WhatsApp screenshots with live occupancy, staff shift cash-ups, and verifiable QR receipts.
          </p>
        </div>

        <div class="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <!-- For Landlords -->
          <div class="card-bento-hero bg-topo-dark p-6 sm:p-7 text-white flex flex-col justify-between space-y-5">
            <div class="space-y-4">
              <div class="flex items-center justify-between gap-2">
                <span class="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-primary-accent/20 border border-primary-accent/40 text-primary-accent text-xs font-bold">
                  <span class="material-symbols-outlined text-[15px]">real_estate_agent</span>
                  For Owners, Managers &amp; Front Desk
                </span>
                <span class="text-xs font-data-mono text-white/60">Web &amp; Mobile</span>
              </div>
              <h3 class="text-xl sm:text-2xl font-bold font-headline">Full Control Over Every Kwacha &amp; Space</h3>

              <div class="space-y-3 pt-1">
                <div
                  v-for="item in landlordBenefits"
                  :key="item.label"
                  class="flex items-start gap-3 p-3 rounded-2xl bg-white/8 border border-white/10"
                >
                  <span class="material-symbols-outlined text-[20px] text-primary-accent shrink-0 mt-0.5">{{ item.icon }}</span>
                  <div>
                    <p class="text-sm font-bold text-white">{{ item.label }}</p>
                    <p class="text-xs text-white/75 mt-0.5">{{ item.detail }}</p>
                  </div>
                </div>
              </div>
            </div>

            <button
              type="button"
              @click="handlePortalClick('landlord')"
              class="w-full py-2.5 px-5 rounded-full bg-white text-[#0B2416] hover:bg-emerald-50 font-bold text-xs sm:text-sm inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
            >
              <span class="material-symbols-outlined text-[17px]">rocket_launch</span>
              <span>Launch Landlord Portal</span>
            </button>
          </div>

          <!-- For Tenants & Students -->
          <div class="card-bento p-6 sm:p-7 bg-background border border-border-card flex flex-col justify-between space-y-5">
            <div class="space-y-4">
              <div class="flex items-center justify-between gap-2">
                <span class="badge-pill bg-primary-container text-primary text-xs font-bold">
                  <span class="material-symbols-outlined text-[15px]">person</span>
                  For Tenants &amp; Students
                </span>
                <span class="text-xs font-data-mono text-on-surface-muted">Zero Extra Cost</span>
              </div>
              <h3 class="text-xl sm:text-2xl font-bold font-headline text-on-surface">Transparent Rent, Instant Proof of Payment</h3>

              <div class="space-y-3 pt-1">
                <div
                  v-for="item in tenantBenefits"
                  :key="item.label"
                  class="flex items-start gap-3 p-3 rounded-2xl bg-surface border border-border-card"
                >
                  <span class="material-symbols-outlined text-[20px] text-primary shrink-0 mt-0.5">{{ item.icon }}</span>
                  <div>
                    <p class="text-sm font-bold text-on-surface">{{ item.label }}</p>
                    <p class="text-xs text-on-surface-variant mt-0.5">{{ item.detail }}</p>
                  </div>
                </div>
              </div>
            </div>

            <button
              type="button"
              @click="handlePortalClick('tenant')"
              class="w-full btn-pill-primary py-2.5 px-5 text-xs sm:text-sm justify-center cursor-pointer"
            >
              <span class="material-symbols-outlined text-[17px]">login</span>
              <span>Open Tenant Portal</span>
            </button>
          </div>
        </div>
      </div>
    </section>

    <!-- ─── CORE CAPABILITIES (COMPACT 6-CARD BENTO GRID) ─── -->
    <section id="features" class="py-14 sm:py-18 px-4 sm:px-6 lg:px-12 bg-background">
      <div class="max-w-7xl mx-auto">
        <div class="max-w-2xl mx-auto text-center mb-10">
          <span class="badge-pill bg-primary-container text-primary text-xs uppercase tracking-widest mb-2.5">Everything Included</span>
          <h2 class="text-2xl sm:text-4xl font-bold text-on-surface font-headline tracking-tight">Built for How Zambia Rents &amp; Hosts</h2>
          <p class="text-on-surface-variant text-sm sm:text-base mt-2">
            One unified software stack replacing paper receipt books, Excel spreadsheets, and manual shift handovers.
          </p>
        </div>

        <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
          <div
            v-for="feature in features"
            :key="feature.title"
            class="card-bento p-5 hover:border-primary/40 group bg-surface space-y-3"
          >
            <div class="flex items-center justify-between">
              <div class="w-11 h-11 rounded-2xl bg-primary-container flex items-center justify-center text-primary group-hover:bg-primary group-hover:text-white transition-colors duration-200">
                <span class="material-symbols-outlined text-[22px]">{{ feature.icon }}</span>
              </div>
              <span class="badge-pill text-[10px]" :class="feature.badgeClass">
                {{ feature.badge }}
              </span>
            </div>
            <div>
              <h3 class="text-base font-bold text-on-surface font-headline">{{ feature.title }}</h3>
              <p class="text-on-surface-variant text-xs sm:text-sm leading-relaxed mt-1">{{ feature.desc }}</p>
            </div>
          </div>
        </div>
      </div>
    </section>

    <!-- ─── HOW IT WORKS (4 COMPACT STEPS) ─── -->
    <section id="how-it-works" class="py-14 sm:py-18 px-4 sm:px-6 lg:px-12 bg-surface border-t border-border-card">
      <div class="max-w-7xl mx-auto">
        <div class="max-w-2xl mx-auto text-center mb-10">
          <span class="badge-pill bg-primary-container text-primary text-xs uppercase tracking-widest mb-2.5">Fast Onboarding</span>
          <h2 class="text-2xl sm:text-4xl font-bold text-on-surface font-headline tracking-tight">Go Live in 4 Steps</h2>
        </div>

        <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
          <div
            v-for="step in steps"
            :key="step.step"
            class="card-bento p-5 flex flex-col justify-between bg-background"
          >
            <div>
              <div class="flex items-center justify-between mb-4">
                <span class="text-xl font-bold font-data-mono text-primary">{{ step.step }}</span>
                <div class="w-9 h-9 rounded-xl bg-surface flex items-center justify-center text-primary border border-border-card">
                  <span class="material-symbols-outlined text-[19px]">{{ step.icon }}</span>
                </div>
              </div>
              <h3 class="text-sm sm:text-base font-bold text-on-surface font-headline mb-1.5">{{ step.title }}</h3>
              <p class="text-on-surface-variant text-xs leading-relaxed">{{ step.desc }}</p>
            </div>

            <div class="mt-5 pt-3 border-t border-border-card">
              <div class="w-full bg-border-card h-1 rounded-full overflow-hidden">
                <div class="bg-primary h-full" :style="{ width: `${parseInt(step.step) * 25}%` }"></div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>

    <!-- ─── BASIC SUITE VS. EXECUTIVE SUITE (PROPERTY, BOARDING & LODGE OPERATIONS) ─── -->
    <section id="suites" class="py-14 sm:py-18 px-4 sm:px-6 lg:px-12 bg-surface border-t border-border-card">
      <div class="max-w-7xl mx-auto space-y-8">
        <div class="max-w-3xl mx-auto text-center space-y-2.5">
          <span class="badge-pill bg-primary-container text-primary text-xs uppercase tracking-widest">
            One Platform &bull; Two Purpose-Built Suites
          </span>
          <h2 class="text-2xl sm:text-4xl font-bold text-on-surface font-headline tracking-tight">
            Property, Boarding House &amp; Lodge Operations Software
          </h2>
          <p class="text-on-surface-variant text-sm sm:text-base">
            Switch seamlessly between monthly residential rent management and nightly lodge Front Office POS under one audited ledger and QR receipt engine.
          </p>
        </div>

        <div class="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <!-- Basic Suite -->
          <div class="card-bento p-6 bg-background flex flex-col justify-between gap-5">
            <div class="space-y-4">
              <div class="flex items-center justify-between gap-2">
                <span class="badge-pill bg-primary-container text-primary text-xs font-bold uppercase tracking-wider">
                  Basic Suite
                </span>
                <span class="text-xs font-data-mono text-on-surface-muted">Boarding Houses &amp; Rental Units</span>
              </div>
              <div>
                <h3 class="text-xl font-bold text-on-surface font-headline">Boarding Houses, Flats &amp; Standalone Rentals</h3>
                <p class="text-xs sm:text-sm text-on-surface-variant mt-1">
                  Built for monthly and semester-based leases with bed-space or whole-unit occupancy tracking.
                </p>
              </div>
              <ul class="space-y-2 text-xs sm:text-sm text-on-surface-variant">
                <li class="flex items-start gap-2"><span class="material-symbols-outlined text-primary text-[18px] shrink-0">check_circle</span><span>Bed-space floorplans &amp; whole-unit residential occupancy grids</span></li>
                <li class="flex items-start gap-2"><span class="material-symbols-outlined text-primary text-[18px] shrink-0">check_circle</span><span>FIFO monthly rent &amp; optional utility billing with arrears alerts</span></li>
                <li class="flex items-start gap-2"><span class="material-symbols-outlined text-primary text-[18px] shrink-0">check_circle</span><span>Resident self-service portal, security deposits &amp; scannable QR receipts</span></li>
              </ul>
            </div>
            <button
              type="button"
              @click="handlePortalClick('landlord')"
              class="btn-pill-outline w-full justify-center py-2.5 text-xs sm:text-sm font-semibold cursor-pointer"
            >
              Launch Basic Suite
            </button>
          </div>

          <!-- Executive Suite -->
          <div class="card-bento-hero bg-topo-dark p-6 text-white flex flex-col justify-between gap-5">
            <div class="space-y-4">
              <div class="flex items-center justify-between gap-2">
                <span class="badge-pill bg-primary-accent/20 text-primary-accent text-xs font-bold uppercase tracking-wider">
                  Executive Suite &bull; Lodge POS
                </span>
                <span class="text-xs font-data-mono text-white/70">Lodges, Guest Houses &amp; Serviced Apts</span>
              </div>
              <div>
                <h3 class="text-xl font-bold font-headline">Nightly Front Office POS &amp; Anti-Leakage Cash-Up</h3>
                <p class="text-xs sm:text-sm text-white/75 mt-1">
                  Stop cash-drawer leakage at reception with staff-audited check-ins, live housekeeping, and instant QR receipts.
                </p>
              </div>
              <ul class="space-y-2 text-xs sm:text-sm text-white/85">
                <li class="flex items-start gap-2"><span class="material-symbols-outlined text-primary-accent text-[18px] shrink-0">check_circle</span><span>Walk-in POS desk with automatic double-booking overlap prevention</span></li>
                <li class="flex items-start gap-2"><span class="material-symbols-outlined text-primary-accent text-[18px] shrink-0">check_circle</span><span>Receptionist logins (cannot delete stays, alter receipts, or discount rack rates)</span></li>
                <li class="flex items-start gap-2"><span class="material-symbols-outlined text-primary-accent text-[18px] shrink-0">check_circle</span><span>Live Occupancy %, ADR, RevPAR &amp; Daily Shift Cash-Up by staff &amp; channel</span></li>
              </ul>
            </div>
            <button
              type="button"
              @click="handlePortalClick('landlord')"
              class="btn-pill-accent w-full justify-center py-2.5 text-xs sm:text-sm font-bold cursor-pointer"
            >
              Launch Executive Lodge POS
            </button>
          </div>
        </div>
      </div>
    </section>

    <!-- ─── DUAL-TIER PRICING SECTION (BOARDING HOUSES <-> RENTAL HOUSES & FLATS) ─── -->
    <section id="pricing" class="py-14 sm:py-20 px-4 sm:px-6 lg:px-12 bg-background border-t border-border-card">
      <div class="max-w-7xl mx-auto space-y-8">
        <!-- Section Header + Interactive Mode Toggle -->
        <div class="max-w-3xl mx-auto text-center space-y-4">
          <span class="badge-pill bg-primary-container text-primary text-xs uppercase tracking-widest">
            Transparent ZMW Pricing
          </span>
          <h2 class="text-2xl sm:text-4xl font-bold text-on-surface font-headline tracking-tight">
            Simple Monthly Plans Sized to Your Property
          </h2>
          <p class="text-on-surface-variant text-sm sm:text-base">
            Switch below to compare <strong class="text-on-surface">Boarding Houses (Beds)</strong> and <strong class="text-on-surface">Rental Houses &amp; Flats (Units/Doors)</strong>.
          </p>

          <!-- Interactive Property Category Switcher -->
          <div class="inline-flex flex-wrap justify-center p-1.5 rounded-full bg-surface border border-border-card shadow-xs gap-1">
            <button
              type="button"
              @click="pricingMode = 'boarding_house'"
              class="px-4 sm:px-5 py-2 rounded-full text-xs sm:text-sm font-bold transition-all flex items-center gap-1.5 cursor-pointer"
              :class="pricingMode === 'boarding_house' ? 'bg-primary text-white shadow-sm' : 'text-on-surface-variant hover:text-on-surface'"
            >
              <span class="material-symbols-outlined text-[17px]">bed</span>
              <span>Boarding Houses (K120–K500)</span>
            </button>
            <button
              type="button"
              @click="pricingMode = 'residential'"
              class="px-4 sm:px-5 py-2 rounded-full text-xs sm:text-sm font-bold transition-all flex items-center gap-1.5 cursor-pointer"
              :class="pricingMode === 'residential' ? 'bg-primary text-white shadow-sm' : 'text-on-surface-variant hover:text-on-surface'"
            >
              <span class="material-symbols-outlined text-[17px]">home</span>
              <span>Rental Houses &amp; Flats (K180–K750)</span>
            </button>
          </div>
        </div>

        <!-- First Month Free Promo Ribbon (High-Contrast Buttons!) -->
        <div class="card-bento-hero bg-topo-dark p-5 sm:p-6 text-white flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div class="space-y-1 max-w-2xl">
            <div class="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-primary-accent/20 border border-primary-accent/40 text-primary-accent text-[11px] font-bold uppercase tracking-wider">
              <span class="w-2 h-2 rounded-full bg-primary-accent animate-pulse"></span>
              <span>{{ LAUNCH_OFFER.badge }}</span>
            </div>
            <h3 class="text-lg sm:text-xl font-bold font-headline tracking-tight text-white">
              {{ LAUNCH_OFFER.headline }}
            </h3>
            <p class="text-xs sm:text-sm text-white/80 leading-relaxed">
              {{ LAUNCH_OFFER.subtext }}
            </p>
          </div>
          <div class="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              @click="openAuth('landlord')"
              class="inline-flex items-center justify-center gap-2 rounded-full text-xs font-bold py-2.5 px-5 bg-white text-[#0B2416] hover:bg-emerald-50 transition-colors cursor-pointer"
            >
              <span class="material-symbols-outlined text-[16px]">rocket_launch</span>
              <span>Claim Free First Month</span>
            </button>
            <a
              :href="buildWhatsAppUrl()"
              target="_blank"
              rel="noopener noreferrer"
              class="inline-flex items-center justify-center gap-2 rounded-full text-xs font-semibold py-2.5 px-4 bg-white/10 hover:bg-white/20 text-white border border-white/30 transition-colors"
            >
              <span class="material-symbols-outlined text-[16px]">chat</span>
              <span>WhatsApp {{ CONTACT_INFO.name.split(' ')[0] }}</span>
            </a>
          </div>
        </div>

        <!-- 4 Pricing Tier Cards -->
        <div class="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-5 items-stretch">
          <div
            v-for="plan in activePricingPlans"
            :key="`${pricingMode}-${plan.id}`"
            class="rounded-3xl p-6 flex flex-col justify-between transition-all duration-200 border relative overflow-hidden"
            :class="
              plan.popular
                ? 'bg-hero-dark text-white border-primary-accent/40 shadow-xl bg-topo-dark'
                : 'bg-surface text-on-surface border-border-card hover:border-primary/40 shadow-xs'
            "
          >
            <div class="space-y-4">
              <div class="flex items-start justify-between gap-2">
                <div>
                  <span
                    class="text-[11px] font-bold uppercase tracking-wider font-data-mono"
                    :class="plan.popular ? 'text-primary-accent' : 'text-primary'"
                  >
                    {{ plan.capacityLabel }}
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
                  :class="plan.popular ? 'text-white/80' : 'text-on-surface-variant'"
                >
                  {{ plan.summary }}
                </p>
              </div>

              <ul class="space-y-2 text-xs">
                <li
                  v-for="feat in plan.features"
                  :key="feat"
                  class="flex items-start gap-2 leading-relaxed"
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

            <div class="pt-5 mt-5 space-y-2">
              <button
                @click="openAuth('landlord')"
                class="w-full inline-flex items-center justify-center gap-1.5 rounded-full font-bold text-xs py-2.5 px-4 transition-colors cursor-pointer"
                :class="
                  plan.popular
                    ? 'bg-white text-[#0B2416] hover:bg-emerald-50'
                    : 'bg-primary text-white hover:bg-primary-hover'
                "
              >
                <span>Start Free First Month</span>
                <span class="material-symbols-outlined text-[15px]">arrow_forward</span>
              </button>
              <a
                :href="buildPlanWhatsAppUrl(plan, pricingMode)"
                target="_blank"
                rel="noopener noreferrer"
                class="w-full inline-flex items-center justify-center gap-1.5 py-2 text-[11px] font-semibold rounded-full transition-colors"
                :class="
                  plan.popular
                    ? 'text-white/85 hover:text-white hover:bg-white/10'
                    : 'text-on-surface-variant hover:text-primary hover:bg-primary-container/50'
                "
              >
                <span class="material-symbols-outlined text-[14px]">chat</span>
                <span>Ask about {{ plan.name }} on WhatsApp</span>
              </a>
            </div>
          </div>
        </div>

        <!-- Direct Onboarding Contact Strip -->
        <div class="card-bento p-5 bg-surface border border-border-card flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div class="flex items-start gap-3">
            <div class="w-9 h-9 rounded-xl bg-primary-container text-primary flex items-center justify-center shrink-0">
              <span class="material-symbols-outlined text-[18px]">support_agent</span>
            </div>
            <div class="text-xs leading-relaxed text-on-surface-variant">
              <p class="font-bold text-on-surface">
                Need a quick 5-minute walkthrough or help picking a tier?
              </p>
              <p class="mt-0.5">
                Reach <strong class="text-on-surface">{{ CONTACT_INFO.name }}</strong> directly on
                <span class="font-data-mono font-semibold text-primary">{{ CONTACT_INFO.phoneDisplay }}</span>
                or <span class="font-data-mono text-on-surface">{{ CONTACT_INFO.supportEmail }}</span>.
              </p>
            </div>
          </div>
          <div class="flex flex-wrap items-center gap-2 shrink-0">
            <a :href="CONTACT_INFO.telHref" class="btn-pill-outline text-xs py-2 px-3.5">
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

    <!-- ─── FINAL CTA BAND (DARK HERO SECTION — FIXED HIGH-CONTRAST BUTTONS) ─── -->
    <section class="py-16 sm:py-20 px-4 sm:px-6 lg:px-12 bg-hero-dark text-white relative overflow-hidden bg-topo-dark">
      <div class="absolute inset-0 bg-hatch-diagonal-dark opacity-10 pointer-events-none"></div>

      <div class="max-w-4xl mx-auto text-center relative space-y-5">
        <div class="w-13 h-13 rounded-2xl bg-white/10 border border-white/20 flex items-center justify-center mx-auto text-white">
          <span class="material-symbols-outlined text-[26px]">real_estate_agent</span>
        </div>

        <h2 class="text-2xl sm:text-4xl lg:text-5xl font-bold font-headline tracking-tight text-white leading-tight">
          Ready to run your property or lodge with total clarity?
        </h2>

        <p class="text-white/80 text-sm sm:text-base max-w-xl mx-auto leading-relaxed">
          Start your free first month today — whether you manage a student boarding house, standalone flats &amp; houses, or a nightly lodge with receptionists.
        </p>

        <div class="flex flex-wrap items-center justify-center gap-3 pt-2">
          <button
            type="button"
            @click="handlePortalClick('landlord')"
            class="inline-flex items-center justify-center gap-2 rounded-full text-sm font-bold py-3 px-6 bg-white text-[#0B2416] hover:bg-emerald-50 shadow-md transition-colors cursor-pointer"
          >
            <span class="material-symbols-outlined text-[18px]">rocket_launch</span>
            <span>Launch Landlord Portal</span>
          </button>

          <button
            type="button"
            @click="handlePortalClick('tenant')"
            class="inline-flex items-center justify-center gap-2 rounded-full text-sm font-semibold py-3 px-6 bg-white/12 hover:bg-white/22 text-white border border-white/35 transition-colors cursor-pointer"
          >
            <span class="material-symbols-outlined text-[18px]">person</span>
            <span>View Tenant Portal</span>
          </button>
        </div>

        <!-- Inline Quick Early Access Input -->
        <div class="max-w-md mx-auto pt-3">
          <div v-if="!earlyAccessSubmitted" class="flex flex-col sm:flex-row gap-2">
            <input
              v-model="earlyAccessEmail"
              type="text"
              placeholder="Enter email or phone for a guided walkthrough..."
              class="flex-1 min-w-0 px-4 py-2.5 text-xs rounded-full border border-white/25 bg-white/10 text-white placeholder:text-white/55 focus:outline-none focus:border-primary-accent"
              @keyup.enter="handleEarlyAccessSubmit"
            />
            <button
              type="button"
              @click="handleEarlyAccessSubmit"
              class="px-5 py-2.5 rounded-full bg-primary-accent text-[#0B2416] font-bold text-xs hover:opacity-90 transition-opacity shrink-0 cursor-pointer"
            >
              Request Setup
            </button>
          </div>
          <div v-else class="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-primary-accent/20 border border-primary-accent/40 text-primary-accent text-xs font-semibold">
            <span class="material-symbols-outlined text-[16px]">check_circle</span>
            <span>Got it! Opening your account setup now...</span>
          </div>
        </div>
      </div>
    </section>

    <!-- ─── FOOTER ─── -->
    <footer class="border-t border-border-card py-10 px-4 sm:px-6 lg:px-12 bg-background">
      <div class="max-w-7xl mx-auto flex flex-col md:flex-row items-center justify-between gap-6">
        <div class="flex items-center gap-3">
          <div class="w-8 h-8 rounded-xl bg-primary flex items-center justify-center text-white">
            <BrandLogo :size="18" />
          </div>
          <div>
            <span class="text-on-surface font-bold text-base tracking-tight font-headline">PandaStays</span>
            <p class="text-on-surface-variant text-xs">Property, Boarding House &amp; Lodge Operations Software &bull; Zambia.</p>
          </div>
        </div>

        <div class="flex flex-wrap items-center justify-center gap-5 text-xs text-on-surface-variant font-medium">
          <a href="#who-its-for" class="hover:text-primary transition-colors">Portals</a>
          <a href="#features" class="hover:text-primary transition-colors">Features</a>
          <a href="#pricing" class="hover:text-primary transition-colors">Pricing</a>
          <button @click="handlePortalClick('tenant')" class="hover:text-primary transition-colors cursor-pointer">Tenant Portal</button>
          <button @click="handlePortalClick('landlord')" class="hover:text-primary transition-colors cursor-pointer">Landlord Portal</button>
          <router-link to="/privacy" class="hover:text-primary transition-colors">Privacy</router-link>
          <router-link to="/terms" class="hover:text-primary transition-colors">Terms</router-link>
          <router-link to="/contact" class="hover:text-primary transition-colors">Contact</router-link>
        </div>

        <p class="text-on-surface-muted text-xs font-data-mono">
          &copy; 2026 PandaStays &bull; Made by Zakir Motala for Zambia.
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
