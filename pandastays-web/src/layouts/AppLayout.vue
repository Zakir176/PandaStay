<script setup>
import { ref, computed, watch, onMounted, onUnmounted } from 'vue'
import { useRouter } from 'vue-router'
import { RecordPaymentModal, AuthModal, CreatePropertyModal, BrandLogo, TourGuide } from '../components'
import { getInitials } from '../utils/formatters'
import { useAuth, initAuth } from '../lib/auth'
import { useStore } from '../lib/store'
import { usePaymentGatewayStatus } from '../lib/paymentsStatus'
import { currentAccent, applyTheme, restoreSavedTheme, ACCENT_THEMES } from '../lib/theme'
import { searchWorkspace, buildLiveNotifications } from '../lib/workspaceSearchAndAlerts'
import { getPropertyTerms } from '../lib/propertyTerminology'
import {
  tourState,
  startOnboardingTour,
  resolveTourKey,
  hasCompletedTour
} from '../lib/tourGuide'

const router = useRouter()
const { userProfile, currentRole, staffRole, signOut } = useAuth()
const { state, switchProperty } = useStore()
const gatewayStatus = usePaymentGatewayStatus()

const isSidebarCollapsed = ref(localStorage.getItem('pandastays_sidebar_collapsed') === 'true')
const isMobileMenuOpen = ref(false)
const isPaymentModalOpen = ref(false)
const isAuthModalOpen = ref(false)
const isProfileDropdownOpen = ref(false)
const isThemeDropdownOpen = ref(false)
const isNotificationsOpen = ref(false)
const isPropertyMenuOpen = ref(false)
const isAddPropertyModalOpen = ref(false)
const searchQuery = ref('')
const isSearchFocused = ref(false)
const searchInputRef = ref(null)

const searchResults = computed(() => searchWorkspace(searchQuery.value, state))
const liveNotifications = computed(() => buildLiveNotifications(state))

const selectSearchResult = (item) => {
  searchQuery.value = ''
  isSearchFocused.value = false
  if (item?.to) {
    router.push(item.to)
  }
}

const openNotificationTarget = (alert) => {
  isNotificationsOpen.value = false
  if (alert?.to) {
    router.push(alert.to)
  }
}

const needsFirstProperty = computed(() => {
  return state.hasSynced && currentRole.value === 'landlord' && state.properties.length === 0
})

const handleSwitchProperty = async (propertyId) => {
  isPropertyMenuOpen.value = false
  await switchProperty(propertyId)
}

const openAddPropertyModal = () => {
  isPropertyMenuOpen.value = false
  isAddPropertyModalOpen.value = true
}

const toggleSidebarCollapse = () => {
  isSidebarCollapsed.value = !isSidebarCollapsed.value
  try {
    localStorage.setItem('pandastays_sidebar_collapsed', isSidebarCollapsed.value ? 'true' : 'false')
  } catch (e) {
    // ignore
  }
}

const handleKeydown = (e) => {
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'b') {
    e.preventDefault()
    toggleSidebarCollapse()
  } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
    e.preventDefault()
    isNotificationsOpen.value = false
    isThemeDropdownOpen.value = false
    isProfileDropdownOpen.value = false
    isSearchFocused.value = true
    searchInputRef.value?.focus()
    searchInputRef.value?.select()
  } else if (e.key === 'Escape') {
    if (isSearchFocused.value) {
      isSearchFocused.value = false
      searchInputRef.value?.blur()
    }
    isNotificationsOpen.value = false
    isThemeDropdownOpen.value = false
    isProfileDropdownOpen.value = false
    isPropertyMenuOpen.value = false
  }
}

onMounted(() => {
  restoreSavedTheme()
  initAuth()
  window.addEventListener('keydown', handleKeydown)
})

onUnmounted(() => {
  window.removeEventListener('keydown', handleKeydown)
})

const toggleMobileMenu = () => {
  isMobileMenuOpen.value = !isMobileMenuOpen.value
}

const closeMobileMenu = () => {
  isMobileMenuOpen.value = false
}

const openPaymentModal = () => {
  isPaymentModalOpen.value = true
}

const closePaymentModal = () => {
  isPaymentModalOpen.value = false
}

const openAuthModal = () => {
  isProfileDropdownOpen.value = false
  isAuthModalOpen.value = true
}

const handleSignOut = async () => {
  isProfileDropdownOpen.value = false
  router.push('/')
  await signOut()
}

const launchUserGuide = () => {
  isMobileMenuOpen.value = false
  isProfileDropdownOpen.value = false
  if (isSidebarCollapsed.value) {
    isSidebarCollapsed.value = false
  }
  startOnboardingTour({
    userId: userProfile.value?.id || '',
    role: currentRole.value || 'landlord',
    staffRole: staffRole.value || 'receptionist',
    propertyType: state.currentProperty?.property_type || 'boarding_house',
    propertyName: state.currentProperty?.name || ''
  })
}

// Keep mobile drawer & desktop sidebar synchronized when TourGuide spotlights sidebar targets
watch(
  () => tourState.sidebarOpen,
  (open) => {
    if (!tourState.active) return
    if (window.innerWidth < 768) {
      isMobileMenuOpen.value = open
    } else if (open && isSidebarCollapsed.value) {
      isSidebarCollapsed.value = false
    }
  }
)

// Auto-launch the onboarding User Guide once for new accounts after their first property is ready
let autoTourTimer = null
watch(
  () => [
    state.hasSynced,
    needsFirstProperty.value,
    isAddPropertyModalOpen.value,
    userProfile.value?.id,
    currentRole.value,
    state.currentProperty?.id
  ],
  ([synced, needsProp, addingProp, uid, role, propId]) => {
    if (!synced || needsProp || addingProp || !uid || !propId || tourState.active) return
    const propType = state.currentProperty?.property_type || 'boarding_house'
    const key = resolveTourKey({
      role: role || 'landlord',
      staffRole: staffRole.value || 'receptionist',
      propertyType: propType
    })
    if (hasCompletedTour(uid, key)) return

    if (autoTourTimer) clearTimeout(autoTourTimer)
    autoTourTimer = setTimeout(() => {
      if (needsFirstProperty.value || isAddPropertyModalOpen.value || tourState.active) return
      if (!hasCompletedTour(uid, key)) {
        launchUserGuide()
      }
    }, 900)
  },
  { immediate: true }
)

onUnmounted(() => {
  if (autoTourTimer) clearTimeout(autoTourTimer)
})

const propertyTerms = computed(() => getPropertyTerms(state.currentProperty))
const isStaffUser = computed(() => currentRole.value === 'staff')
const isHousekeepingStaff = computed(
  () => isStaffUser.value && staffRole.value === 'housekeeping'
)

const managementNav = computed(() => {
  if (propertyTerms.value.isHospitality) {
    if (isHousekeepingStaff.value) {
      return [
        { name: 'Room Status Board', path: '/app/rooms', icon: 'cleaning_services' }
      ]
    }
    if (isStaffUser.value) {
      return [
        { name: 'Front Desk Home', path: '/app', icon: 'grid_view' },
        { name: 'Front Office POS Desk', path: '/app/pos', icon: 'point_of_sale' },
        { name: 'Room Status Board', path: '/app/rooms', icon: 'meeting_room' }
      ]
    }
    return [
      { name: 'Owner Executive', path: '/app', icon: 'grid_view' },
      { name: 'Front Office POS Desk', path: '/app/pos', icon: 'point_of_sale' },
      { name: 'Room Status Board', path: '/app/rooms', icon: 'meeting_room' },
      { name: 'Daily Cash-Up & Ledger', path: '/app/financials', icon: 'receipt_long' }
    ]
  }
  return [
    { name: 'Dashboard', path: '/app', icon: 'grid_view' },
    { name: propertyTerms.value.inventoryNavLabel, path: '/app/rooms', icon: propertyTerms.value.isResidential ? 'apartment' : 'bed' },
    { name: 'Tenant Profiles', path: '/app/tenants', icon: 'group' },
    { name: 'Financial Ledger', path: '/app/financials', icon: 'receipt_long' }
  ]
})

const operationsNav = computed(() => {
  if (propertyTerms.value.isHospitality) {
    const items = [
      { name: 'Maintenance & Repairs', path: '/app/maintenance', icon: 'handyman' }
    ]
    if (!isStaffUser.value) {
      items.unshift({ name: 'Staff & Receptionists', path: '/app/staff', icon: 'badge' })
      items.push({ name: 'Business Card Studio', path: '/app/business-cards', icon: 'id_card' })
      items.push({ name: 'Settings & Reminders', path: '/app/settings', icon: 'tune' })
    }
    return items
  }
  return [
    { name: 'Maintenance & Repairs', path: '/app/maintenance', icon: 'handyman' },
    { name: propertyTerms.value.leasesNavLabel, path: '/app/leases', icon: 'date_range' },
    { name: 'Security Deposits', path: '/app/deposits', icon: 'shield' },
    { name: 'Business Card Studio', path: '/app/business-cards', icon: 'id_card' },
    { name: 'Settings & Reminders', path: '/app/settings', icon: 'tune' }
  ]
})
</script>

<template>
  <div class="relative min-h-screen bg-background text-on-surface antialiased flex">
    <!-- Interactive Spotlight Onboarding User Guide -->
    <TourGuide />

    <!-- Payment Modal Component -->
    <RecordPaymentModal 
      :is-open="isPaymentModalOpen" 
      @close="closePaymentModal" 
    />

    <!-- Supabase Auth Modal Component -->
    <AuthModal
      :is-open="isAuthModalOpen"
      :initial-role="currentRole || 'landlord'"
      @close="isAuthModalOpen = false"
    />

    <!-- Create Property Onboarding / Multi-Property Modal -->
    <CreatePropertyModal
      :is-open="needsFirstProperty || isAddPropertyModalOpen"
      :required="needsFirstProperty"
      @close="isAddPropertyModalOpen = false"
    />

    <!-- Mobile Backdrop Overlay -->
    <div 
      v-if="isMobileMenuOpen" 
      @click="closeMobileMenu"
      class="fixed inset-0 bg-hero-dark/40 z-40 md:hidden backdrop-blur-xs"
    ></div>

    <!-- Left Sidebar (Collapsible: ~250px expanded, ~72px collapsed) -->
    <aside 
      class="flex flex-col fixed left-0 top-0 h-full bg-surface border-r border-border-card z-50 py-5 transition-all duration-300 ease-in-out md:translate-x-0"
      :class="[
        isMobileMenuOpen ? 'translate-x-0 shadow-2xl w-sidebar-width px-3.5' : '-translate-x-full md:translate-x-0',
        isSidebarCollapsed ? 'md:w-18 md:px-2.5' : 'md:w-sidebar-width md:px-3.5'
      ]"
    >
      <!-- Brand Logo Header & Collapse Toggle -->
      <div 
        class="flex items-center mb-5 transition-all duration-200"
        :class="isSidebarCollapsed ? 'md:justify-center px-1' : 'justify-between px-2'"
      >
        <div class="flex items-center gap-2.5 overflow-hidden">
          <div class="w-9 h-9 min-w-9 rounded-xl bg-primary-container flex items-center justify-center text-primary shadow-xs">
            <BrandLogo :size="20" />
          </div>
          <div 
            v-if="!isSidebarCollapsed" 
            class="transition-opacity duration-200 whitespace-nowrap overflow-hidden"
          >
            <h1 class="text-base font-bold text-on-surface tracking-tight leading-none">PandaStays</h1>
            <p class="text-xs text-on-surface-variant font-medium mt-0.5">{{ propertyTerms.portalSubtitle }}</p>
          </div>
        </div>

        <!-- Collapse toggle button (desktop expanded) -->
        <button 
          v-if="!isSidebarCollapsed"
          @click="toggleSidebarCollapse" 
          class="hidden md:flex items-center justify-center w-7 h-7 rounded-lg text-on-surface-variant hover:text-on-surface hover:bg-surface-dim transition-colors"
          title="Collapse sidebar (Ctrl+B)"
        >
          <span class="material-symbols-outlined text-[19px]">dock_to_left</span>
        </button>

        <!-- Close button on mobile -->
        <button @click="closeMobileMenu" class="md:hidden text-on-surface-variant hover:text-on-surface p-1">
          <span class="material-symbols-outlined text-[20px]">close</span>
        </button>
      </div>

      <!-- Expand Button when collapsed (desktop icon rail) -->
      <div v-if="isSidebarCollapsed" class="hidden md:flex justify-center mb-4">
        <button 
          @click="toggleSidebarCollapse" 
          class="w-8 h-8 rounded-xl bg-surface-dim hover:bg-primary-container hover:text-primary text-on-surface-variant flex items-center justify-center transition-colors shadow-2xs"
          title="Expand sidebar (Ctrl+B)"
        >
          <span class="material-symbols-outlined text-[18px]">chevron_right</span>
        </button>
      </div>

      <!-- Property Switcher (Multi-Property Portfolio) -->
      <div v-if="!isSidebarCollapsed" id="tour-property-switcher" class="relative mb-4 px-1">
        <button
          @click="isPropertyMenuOpen = !isPropertyMenuOpen"
          class="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-surface-dim border border-border-card hover:border-primary/40 transition-colors text-left"
        >
          <div class="min-w-0">
            <div class="flex items-center gap-1.5">
              <p class="text-[10px] font-bold uppercase tracking-wider text-on-surface-muted leading-none">Active Property</p>
              <span
                v-if="state.currentProperty"
                class="text-[9px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded bg-primary-container text-primary leading-none"
              >
                {{ propertyTerms.shortBadge }}
              </span>
            </div>
            <p class="text-xs font-bold text-on-surface truncate mt-1">
              {{ state.currentProperty?.name || 'Create your property' }}
            </p>
          </div>
          <span class="material-symbols-outlined text-[17px] text-on-surface-muted shrink-0">unfold_more</span>
        </button>

        <div
          v-if="isPropertyMenuOpen"
          @click="isPropertyMenuOpen = false"
          class="fixed inset-0 z-40 bg-transparent"
        ></div>

        <div
          v-if="isPropertyMenuOpen"
          class="absolute left-1 right-1 top-full mt-1.5 bg-surface rounded-2xl shadow-xl border border-border-card p-1.5 z-50 space-y-1 text-xs"
        >
          <button
            v-for="prop in state.properties"
            :key="prop.id"
            @click="handleSwitchProperty(prop.id)"
            class="w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl text-left transition-colors"
            :class="state.currentProperty?.id === prop.id ? 'bg-primary-container text-primary font-bold' : 'text-on-surface hover:bg-surface-dim'"
          >
            <div class="min-w-0">
              <p class="truncate">{{ prop.name }}</p>
              <p class="text-[10px] text-on-surface-muted truncate">{{ prop.address }}</p>
            </div>
            <span v-if="state.currentProperty?.id === prop.id" class="material-symbols-outlined text-[15px] shrink-0">check</span>
          </button>

          <div v-if="state.properties.length > 0" class="h-px bg-border-card my-1"></div>

          <button
            v-if="!isStaffUser"
            @click="openAddPropertyModal"
            class="w-full flex items-center gap-2 px-2.5 py-2 rounded-xl text-left text-primary font-semibold hover:bg-primary-container/50 transition-colors"
          >
            <span class="material-symbols-outlined text-[16px]">add_business</span>
            <span>Add Property</span>
          </button>
        </div>
      </div>

      <!-- Navigation Sections -->
      <div id="tour-sidebar-nav" class="flex-1 flex flex-col gap-4 overflow-y-auto pr-0.5">
        <!-- Section 1: Management -->
        <div>
          <p 
            v-if="!isSidebarCollapsed" 
            class="text-xs font-bold uppercase tracking-wider text-on-surface-muted px-3 mb-1.5 transition-opacity duration-200"
          >
            Management
          </p>
          <div v-else class="hidden md:block h-px bg-border-card/60 my-1 mx-2"></div>

          <nav class="flex flex-col gap-1">
            <router-link 
              v-for="item in managementNav" 
              :key="item.path" 
              :to="item.path" 
              @click="closeMobileMenu"
              :title="item.name"
              class="group relative flex items-center rounded-xl text-sm font-medium transition-all duration-150"
              :class="[
                isSidebarCollapsed ? 'md:justify-center md:px-0 md:py-2.5 px-3 py-2 gap-2.5' : 'px-3 py-2 gap-2.5',
                ($route.path === item.path || (item.path === '/app' && $route.path === '/app/')) 
                  ? 'bg-primary-container text-primary font-semibold shadow-xs' 
                  : 'text-on-surface-variant hover:bg-surface-dim hover:text-on-surface'
              ]"
            >
              <span class="material-symbols-outlined text-[19px]">{{ item.icon }}</span>
              <span v-if="!isSidebarCollapsed" class="truncate">{{ item.name }}</span>

              <!-- Floating Tooltip on Hover when Collapsed -->
              <div 
                v-if="isSidebarCollapsed"
                class="hidden md:group-hover:flex absolute left-full ml-3 px-2.5 py-1.5 rounded-lg bg-surface-container-highest text-on-surface text-xs font-semibold whitespace-nowrap shadow-md z-50 pointer-events-none items-center border border-border-card"
              >
                {{ item.name }}
              </div>
            </router-link>
          </nav>
        </div>

        <!-- Section 2: Operations -->
        <div>
          <p 
            v-if="!isSidebarCollapsed" 
            class="text-xs font-bold uppercase tracking-wider text-on-surface-muted px-3 mb-1.5 transition-opacity duration-200"
          >
            Operations
          </p>
          <div v-else class="hidden md:block h-px bg-border-card/60 my-1 mx-2"></div>

          <nav class="flex flex-col gap-1">
            <router-link 
              v-for="item in operationsNav" 
              :key="item.path" 
              :to="item.path" 
              @click="closeMobileMenu"
              :title="item.name"
              class="group relative flex items-center rounded-xl text-sm font-medium transition-all duration-150"
              :class="[
                isSidebarCollapsed ? 'md:justify-center md:px-0 md:py-2.5 px-3 py-2 gap-2.5' : 'px-3 py-2 gap-2.5',
                ($route.path === item.path) 
                  ? 'bg-primary-container text-primary font-semibold shadow-xs' 
                  : 'text-on-surface-variant hover:bg-surface-dim hover:text-on-surface'
              ]"
            >
              <span class="material-symbols-outlined text-[19px]">{{ item.icon }}</span>
              <span v-if="!isSidebarCollapsed" class="truncate">{{ item.name }}</span>

              <!-- Floating Tooltip on Hover when Collapsed -->
              <div 
                v-if="isSidebarCollapsed"
                class="hidden md:group-hover:flex absolute left-full ml-3 px-2.5 py-1.5 rounded-lg bg-surface-container-highest text-on-surface text-xs font-semibold whitespace-nowrap shadow-md z-50 pointer-events-none items-center border border-border-card"
              >
                {{ item.name }}
              </div>
            </router-link>
          </nav>
        </div>
      </div>

      <!-- Docked Bottom Widget: User Guide Replay + Topographic Lenco MoMo Gateway -->
      <div class="mt-auto pt-3 border-t border-border-card space-y-2">
        <!-- Replay Interactive User Guide (matches AgriSense-AI sidebar footer button) -->
        <button
          type="button"
          @click="launchUserGuide"
          class="w-full flex items-center justify-center gap-2 py-2 rounded-xl bg-primary-container/60 hover:bg-primary-container border border-primary/20 text-xs font-bold text-primary transition-colors cursor-pointer"
          :class="isSidebarCollapsed ? 'px-0' : 'px-3'"
          title="Replay Interactive User Guide"
        >
          <span class="material-symbols-outlined text-[17px] shrink-0">help_outline</span>
          <span v-if="!isSidebarCollapsed" class="truncate">User Guide</span>
        </button>

        <!-- Quick Primary CTA inside mobile drawer -->
        <button
          v-if="propertyTerms.isHospitality && isHousekeepingStaff"
          @click="closeMobileMenu(); router.push('/app/maintenance')"
          class="md:hidden btn-pill-primary w-full justify-center text-xs py-2"
        >
          <span class="material-symbols-outlined text-[16px]">handyman</span>
          <span>Maintenance Tickets</span>
        </button>
        <button
          v-else-if="propertyTerms.isHospitality"
          @click="closeMobileMenu(); router.push('/app/pos')"
          class="md:hidden btn-pill-primary w-full justify-center text-xs py-2"
        >
          <span class="material-symbols-outlined text-[16px]">point_of_sale</span>
          <span>Walk-In POS Desk</span>
        </button>
        <button
          v-else
          @click="closeMobileMenu(); openPaymentModal()"
          class="md:hidden btn-pill-primary w-full justify-center text-xs py-2"
        >
          <span class="material-symbols-outlined text-[16px]">add_card</span>
          <span>Record Payment</span>
        </button>
        <!-- Expanded bottom widget (hidden for locked-down Housekeeping role) -->
        <div v-if="!isSidebarCollapsed && !isHousekeepingStaff" class="card-bento-hero bg-topo-dark p-3 text-white">
          <div class="flex items-center justify-between">
            <span class="text-xs font-bold uppercase tracking-wider text-white/80">Gateway</span>
            <span
              class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold"
              :class="gatewayStatus.paymentsEnabled ? 'bg-primary-accent/20 text-primary-accent' : 'bg-amber-400/20 text-amber-300'"
            >
              <span
                class="w-1.5 h-1.5 rounded-full"
                :class="gatewayStatus.paymentsEnabled ? 'bg-primary-accent animate-pulse' : 'bg-amber-300'"
              ></span>
              {{ gatewayStatus.paymentsEnabled ? 'Active' : 'Activation Pending' }}
            </span>
          </div>
          <p class="text-sm font-semibold mt-1">Lenco MoMo Gateway</p>
          <p class="text-xs text-white/70">
            {{ gatewayStatus.paymentsEnabled ? 'MTN • Airtel • Zamtel Push' : 'Manual ledger active; MoMo review in progress' }}
          </p>
        </div>

        <!-- Collapsed bottom widget icon -->
        <div 
          v-else-if="isSidebarCollapsed && !isHousekeepingStaff" 
          class="hidden md:flex card-bento-hero bg-topo-dark p-2 text-white flex-col items-center justify-center gap-1 rounded-xl cursor-default group relative"
          :title="gatewayStatus.paymentsEnabled ? 'Lenco MoMo Gateway: Active' : 'Lenco MoMo Gateway: Activation Pending'"
        >
          <span
            class="w-2 h-2 rounded-full"
            :class="gatewayStatus.paymentsEnabled ? 'bg-primary-accent animate-pulse' : 'bg-amber-300'"
          ></span>
          <span class="material-symbols-outlined text-[18px]">account_balance_wallet</span>
          <!-- Tooltip -->
          <div class="hidden group-hover:flex absolute left-full ml-3 px-2.5 py-1.5 rounded-lg bg-surface-container-highest text-on-surface text-xs font-semibold whitespace-nowrap shadow-md z-50 pointer-events-none items-center border border-border-card">
            {{ gatewayStatus.paymentsEnabled ? 'Lenco MoMo Gateway: Active' : 'Lenco MoMo Gateway: Activation Pending' }}
          </div>
        </div>
      </div>
    </aside>

    <!-- Main Content Wrapper -->
    <div 
      class="flex flex-col min-h-screen flex-1 min-w-0 overflow-x-clip w-full transition-all duration-300 ease-in-out"
      :class="isSidebarCollapsed ? 'md:ml-18 md:w-[calc(100%-72px)]' : 'md:ml-sidebar-width md:w-[calc(100%-250px)]'"
    >
      <!-- TopNavBar Header (Clean White Bento Header) -->
      <header class="flex justify-between items-center w-full px-3 sm:px-4 md:px-6 py-2.5 sm:py-3 h-16 bg-surface border-b border-border-card sticky top-0 z-40 gap-2">
        <!-- Left: Mobile Trigger, Desktop Collapse Toggle & Search Capsule -->
        <div class="flex items-center gap-2 sm:gap-3 flex-1 min-w-0 max-w-xs sm:max-w-md">
          <!-- Mobile Drawer Trigger -->
          <button @click="toggleMobileMenu" class="md:hidden text-on-surface-variant hover:text-on-surface p-1 shrink-0" title="Open navigation">
            <span class="material-symbols-outlined text-[22px]">menu</span>
          </button>

          <!-- Desktop Sidebar Collapse Toggle Button -->
          <button 
            @click="toggleSidebarCollapse" 
            class="hidden md:flex items-center justify-center w-8 h-8 rounded-full border border-border-card bg-surface hover:bg-surface-dim text-on-surface-variant hover:text-on-surface transition-colors shrink-0"
            :title="isSidebarCollapsed ? 'Expand sidebar (Ctrl+B)' : 'Collapse sidebar (Ctrl+B)'"
          >
            <span class="material-symbols-outlined text-[18px]">
              {{ isSidebarCollapsed ? 'menu_open' : 'menu' }}
            </span>
          </button>

          <!-- Central Capsule Search Input (⌘K / Ctrl+K) -->
          <div class="relative w-full min-w-0">
            <span class="material-symbols-outlined absolute left-3 top-1/2 -translate-y-1/2 text-[18px] text-on-surface-muted pointer-events-none">
              search
            </span>
            <input 
              ref="searchInputRef"
              v-model="searchQuery"
              @focus="isSearchFocused = true; isNotificationsOpen = false"
              @keydown.enter.prevent="searchResults.groups[0]?.items[0] && selectSearchResult(searchResults.groups[0].items[0])"
              type="text"
              placeholder="Search tenants, rooms, receipts..."
              aria-label="Global workspace search"
              class="w-full pl-9 pr-8 sm:pr-12 py-1.5 bg-surface-dim border border-border-card rounded-full text-xs sm:text-sm text-on-surface placeholder:text-on-surface-muted focus:outline-none focus:border-primary focus:bg-surface transition-colors"
            />
            <button
              v-if="searchQuery"
              @click="searchQuery = ''; searchInputRef?.focus()"
              type="button"
              class="absolute right-2.5 top-1/2 -translate-y-1/2 text-on-surface-muted hover:text-on-surface p-0.5 cursor-pointer"
              title="Clear search"
            >
              <span class="material-symbols-outlined text-[15px]">close</span>
            </button>
            <span
              v-else
              class="hidden sm:inline-block absolute right-2.5 top-1/2 -translate-y-1/2 text-xs font-mono font-semibold px-1.5 py-0.5 rounded bg-surface border border-border-card text-on-surface-muted pointer-events-none"
            >
              ⌘K
            </span>

            <!-- Backdrop to close search dropdown on click outside -->
            <div
              v-if="isSearchFocused && searchQuery.trim().length > 0"
              @click="isSearchFocused = false"
              class="fixed inset-0 z-40 bg-transparent"
            ></div>

            <!-- Instant Search Results Dropdown -->
            <div
              v-if="isSearchFocused && searchQuery.trim().length > 0"
              class="absolute left-0 right-0 sm:w-[420px] top-full mt-2 bg-surface rounded-2xl shadow-2xl border border-border-card p-2 z-50 max-h-[65vh] overflow-y-auto"
            >
              <div v-if="searchResults.total === 0" class="px-3 py-6 text-center text-xs text-on-surface-variant">
                <span class="material-symbols-outlined text-[24px] text-on-surface-muted block mb-1">search_off</span>
                No matches for <span class="font-semibold text-on-surface">"{{ searchQuery }}"</span>
              </div>

              <div v-else class="space-y-2">
                <div v-for="group in searchResults.groups" :key="group.key">
                  <p class="px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-on-surface-muted">
                    {{ group.label }}
                  </p>
                  <button
                    v-for="item in group.items"
                    :key="item.id"
                    @click="selectSearchResult(item)"
                    class="w-full flex items-center justify-between gap-2.5 px-2.5 py-2 rounded-xl hover:bg-surface-dim transition-colors text-left cursor-pointer"
                  >
                    <div class="flex items-center gap-2.5 min-w-0">
                      <span class="w-7 h-7 rounded-lg bg-primary-container/70 text-primary flex items-center justify-center shrink-0">
                        <span class="material-symbols-outlined text-[16px]">{{ item.icon }}</span>
                      </span>
                      <div class="min-w-0">
                        <p class="text-xs font-semibold text-on-surface truncate">{{ item.title }}</p>
                        <p class="text-[11px] text-on-surface-variant truncate">{{ item.subtitle }}</p>
                      </div>
                    </div>
                    <span class="badge-pill bg-surface-dim text-on-surface-variant text-[10px] uppercase font-bold shrink-0">
                      {{ item.badge }}
                    </span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>

        <!-- Right Utility Cluster -->
        <div id="tour-header-actions" class="flex items-center gap-1.5 sm:gap-2.5 md:gap-3 shrink-0">
          <!-- Primary CTA: Housekeeping Maintenance, Walk-In POS (Hospitality), or Record Payment (Basic Suite) -->
          <button
            v-if="propertyTerms.isHospitality && isHousekeepingStaff"
            id="tour-primary-cta"
            @click="router.push('/app/maintenance')"
            class="btn-pill-primary hidden md:inline-flex text-xs py-1.5 px-3.5"
          >
            <span class="material-symbols-outlined text-[16px]">handyman</span>
            <span>Log Repair</span>
          </button>
          <button
            v-else-if="propertyTerms.isHospitality"
            id="tour-primary-cta"
            @click="router.push('/app/pos')"
            class="btn-pill-primary hidden md:inline-flex text-xs py-1.5 px-3.5"
          >
            <span class="material-symbols-outlined text-[16px]">point_of_sale</span>
            <span>Walk-In POS</span>
          </button>
          <button
            v-else
            id="tour-primary-cta"
            @click="openPaymentModal"
            class="btn-pill-primary hidden md:inline-flex text-xs py-1.5 px-3.5"
          >
            <span class="material-symbols-outlined text-[16px]">add_card</span>
            <span>Record Payment</span>
          </button>

          <!-- Quick Palette Switcher Dropdown -->
          <div class="relative">
            <button 
              @click="isThemeDropdownOpen = !isThemeDropdownOpen" 
              class="w-8 h-8 sm:w-9 sm:h-9 rounded-full border border-border-card bg-surface hover:bg-surface-dim text-on-surface-variant flex items-center justify-center transition-colors shrink-0"
              :class="{ 'ring-2 ring-primary/30 border-primary text-primary': isThemeDropdownOpen }"
              title="Change Color Theme"
            >
              <span class="material-symbols-outlined text-[17px] sm:text-[18px]">palette</span>
            </button>

            <!-- Backdrop to close on click outside -->
            <div 
              v-if="isThemeDropdownOpen" 
              @click="isThemeDropdownOpen = false" 
              class="fixed inset-0 z-40 bg-transparent"
            ></div>

            <!-- Quick Palette Dropdown Menu -->
            <div 
              v-if="isThemeDropdownOpen"
              class="absolute top-full right-0 mt-2.5 w-72 max-w-[calc(100vw-2rem)] bg-surface rounded-2xl shadow-2xl border border-border-card p-3.5 z-50 space-y-2.5 text-xs"
            >
              <div class="flex items-center justify-between pb-2 border-b border-border-card">
                <div class="flex items-center gap-2">
                  <span class="font-bold text-sm text-on-surface">Accent Color</span>
                  <span class="badge-pill bg-primary-container text-primary text-xs font-bold">
                    {{ currentAccent }}
                  </span>
                </div>
                <router-link 
                  to="/app/settings" 
                  @click="isThemeDropdownOpen = false" 
                  class="text-xs text-primary hover:underline font-semibold flex items-center gap-0.5"
                >
                  Custom &rarr;
                </router-link>
              </div>

              <!-- 5x2 Swatch Grid with theme labels -->
              <div class="grid grid-cols-5 gap-1.5 pt-1">
                <button
                  v-for="accent in ACCENT_THEMES"
                  :key="accent.name"
                  @click="applyTheme(accent.name); isThemeDropdownOpen = false"
                  class="flex flex-col items-center gap-1 p-1 rounded-xl transition-all hover:bg-surface-dim group cursor-pointer"
                  :class="currentAccent === accent.name ? 'bg-surface-dim/80 ring-1 ring-primary/40' : ''"
                  :title="accent.name + ' — ' + accent.description"
                >
                  <span 
                    class="w-7 h-7 rounded-full flex items-center justify-center transition-transform group-hover:scale-110 shadow-xs border border-white/20"
                    :style="{ backgroundColor: accent.color }"
                  >
                    <span 
                      v-if="currentAccent === accent.name" 
                      class="material-symbols-outlined text-white text-[15px]"
                    >check</span>
                  </span>
                  <span 
                    class="text-xs font-medium text-on-surface-variant truncate max-w-full leading-tight"
                    :class="{ 'text-primary font-bold': currentAccent === accent.name }"
                  >
                    {{ accent.name }}
                  </span>
                </button>
              </div>
            </div>
          </div>

          <!-- Live Notifications Bell -->
          <div class="relative">
            <button
              @click="isNotificationsOpen = !isNotificationsOpen; isThemeDropdownOpen = false; isProfileDropdownOpen = false"
              class="relative w-8 h-8 sm:w-9 sm:h-9 rounded-full border border-border-card bg-surface hover:bg-surface-dim text-on-surface-variant flex items-center justify-center transition-colors shrink-0 cursor-pointer"
              :class="{ 'ring-2 ring-primary/30 border-primary text-primary': isNotificationsOpen }"
              title="Notifications"
              aria-label="Workspace notifications"
            >
              <span class="material-symbols-outlined text-[17px] sm:text-[18px]">notifications</span>
              <span
                v-if="liveNotifications.length > 0"
                class="absolute -top-1 -right-1 min-w-4 h-4 px-1 rounded-full bg-error text-white text-[10px] font-bold flex items-center justify-center ring-2 ring-surface"
              >
                {{ liveNotifications.length > 9 ? '9+' : liveNotifications.length }}
              </span>
            </button>

            <div
              v-if="isNotificationsOpen"
              @click="isNotificationsOpen = false"
              class="fixed inset-0 z-40 bg-transparent"
            ></div>

            <div
              v-if="isNotificationsOpen"
              class="absolute top-full right-0 mt-2.5 w-80 max-w-[calc(100vw-2rem)] bg-surface rounded-2xl shadow-2xl border border-border-card p-3 z-50 space-y-2 text-xs"
            >
              <div class="flex items-center justify-between pb-2 border-b border-border-card">
                <span class="font-bold text-sm text-on-surface">Live Alerts</span>
                <span
                  class="badge-pill text-[11px] font-bold"
                  :class="liveNotifications.length > 0 ? 'bg-error-container text-error' : 'bg-primary-container text-primary'"
                >
                  {{ liveNotifications.length > 0 ? `${liveNotifications.length} Action${liveNotifications.length === 1 ? '' : 's'}` : 'All Clear' }}
                </span>
              </div>

              <div v-if="liveNotifications.length === 0" class="py-6 text-center text-on-surface-variant space-y-1">
                <span class="material-symbols-outlined text-[26px] text-primary">verified</span>
                <p class="font-semibold text-on-surface">All caught up</p>
                <p class="text-[11px]">No overdue balances, unverified receipts, or open repairs.</p>
              </div>

              <div v-else class="space-y-1.5 max-h-72 overflow-y-auto">
                <button
                  v-for="alert in liveNotifications"
                  :key="alert.id"
                  @click="openNotificationTarget(alert)"
                  class="w-full flex items-start gap-2.5 p-2 rounded-xl hover:bg-surface-dim transition-colors text-left cursor-pointer"
                >
                  <span
                    class="w-7 h-7 rounded-lg flex items-center justify-center shrink-0 mt-0.5"
                    :class="{
                      'bg-error-container text-error': alert.severity === 'high',
                      'bg-tertiary-container text-tertiary': alert.severity === 'medium',
                      'bg-primary-container text-primary': alert.severity === 'info'
                    }"
                  >
                    <span class="material-symbols-outlined text-[16px]">{{ alert.icon }}</span>
                  </span>
                  <div class="min-w-0 flex-1">
                    <p class="font-semibold text-on-surface leading-snug">{{ alert.title }}</p>
                    <p class="text-[11px] text-on-surface-variant mt-0.5 truncate">{{ alert.subtitle }}</p>
                  </div>
                  <span class="material-symbols-outlined text-[15px] text-on-surface-muted mt-1">chevron_right</span>
                </button>
              </div>
            </div>
          </div>

          <!-- Landlord Profile Avatar Capsule -->
          <div class="relative">
            <button 
              @click="isProfileDropdownOpen = !isProfileDropdownOpen"
              class="flex items-center gap-1.5 sm:gap-2 p-1 sm:px-2.5 sm:py-1.5 rounded-full border border-border-card hover:bg-surface-dim transition-colors bg-surface shrink-0"
              :class="{ 'ring-2 ring-primary/30 border-primary': isProfileDropdownOpen }"
            >
              <div class="w-7 h-7 rounded-full bg-primary text-white font-bold text-xs flex items-center justify-center shadow-xs shrink-0">
                {{ getInitials(userProfile?.name) }}
              </div>
              <div class="hidden lg:flex flex-col text-left pr-1">
                <span class="text-sm font-semibold text-on-surface leading-tight">{{ userProfile?.name || 'Landlord' }}</span>
                <span class="text-xs text-on-surface-variant leading-none truncate max-w-[140px]">{{ state.currentProperty?.name || 'No property yet' }}</span>
              </div>
              <span class="hidden sm:inline-block material-symbols-outlined text-[16px] text-on-surface-muted">expand_more</span>
            </button>

            <!-- Backdrop to close on click outside -->
            <div 
              v-if="isProfileDropdownOpen" 
              @click="isProfileDropdownOpen = false" 
              class="fixed inset-0 z-40 bg-transparent"
            ></div>

            <!-- Profile Dropdown Menu -->
            <div 
              v-if="isProfileDropdownOpen"
              class="absolute top-full right-0 mt-2.5 w-60 bg-surface rounded-2xl shadow-2xl border border-border-card p-2.5 z-50 space-y-1 text-sm"
            >
              <div class="p-2 border-b border-border-card">
                <p class="font-bold text-sm text-on-surface truncate">{{ userProfile?.name || 'Landlord' }}</p>
                <p class="font-data-mono text-xs text-on-surface-variant truncate">{{ userProfile?.email || '' }}</p>
                <span class="badge-pill bg-primary-container text-primary text-xs mt-1.5 inline-flex uppercase tracking-wider font-bold">
                  {{ isStaffUser ? (staffRole || 'receptionist') : (currentRole || 'landlord') }} Account
                </span>
              </div>

              <button 
                @click="openAuthModal"
                class="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-left text-on-surface hover:bg-surface-dim transition-colors"
              >
                <span class="material-symbols-outlined text-[16px] text-primary">switch_account</span>
                <span>Switch Account / Sign In</span>
              </button>

              <router-link
                v-if="!isStaffUser"
                to="/app/settings"
                @click="isProfileDropdownOpen = false"
                class="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-left text-on-surface hover:bg-surface-dim transition-colors"
              >
                <span class="material-symbols-outlined text-[16px] text-on-surface-variant">settings</span>
                <span>Settings & Reminders</span>
              </router-link>

              <div class="border-t border-border-card pt-1">
                <button 
                  @click="handleSignOut"
                  class="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-left text-error hover:bg-error-container/40 transition-colors"
                >
                  <span class="material-symbols-outlined text-[16px]">logout</span>
                  <span>Sign Out</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      </header>

      <!-- Main Router Outlet -->
      <main class="flex-1 p-3 sm:p-4 lg:p-6 max-w-container-max mx-auto w-full min-w-0">
        <router-view />
      </main>
    </div>
  </div>
</template>
