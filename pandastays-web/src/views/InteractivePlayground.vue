<script setup>
import { ref, reactive, computed, watch, onMounted, onUnmounted } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import BrandLogo from '../components/BrandLogo.vue'
import ReceiptVoucherModal from '../components/ReceiptVoucherModal.vue'
import PlaygroundTutorialModal from '../components/PlaygroundTutorialModal.vue'
import {
  DEFAULT_STUDIO_RECIPE,
  STUDIO_PRESETS,
  applyStudioRecipe,
  restoreSavedTheme,
  getContrastRatio,
  encodeStudioRecipe,
  decodeStudioRecipe,
  getSavedStudioRecipe
} from '../lib/theme'
import {
  PLAYGROUND_PAYMENT_METHODS,
  createInitialPlaygroundData,
  addPlaygroundSpace,
  assignPlaygroundTenant,
  vacatePlaygroundSpace,
  recordPlaygroundPayment,
  generatePlaygroundMonthlyBills,
  logPlaygroundTicket,
  cyclePlaygroundTicketStatus,
  refundPlaygroundDeposit
} from '../lib/playgroundEngine'
import { parseAmountInput } from '../lib/store'
import { getPropertyTerms } from '../lib/propertyTerminology'

const route = useRoute()
const router = useRouter()

// ─── 1. Live Theme Studio State (Never mutates default Forest unless user clicks Save) ───
const studio = reactive({ ...DEFAULT_STUDIO_RECIPE })
const isStudioOpen = ref(true)
const studioTab = ref('presets') // 'presets' | 'colors' | 'shapes'
const hasSavedToWorkspace = ref(false)
const toastMessage = ref('')

// ─── Interactive Tutorial State (Auto-plays on first setup, replayable via "?" button) ───
const TUTORIAL_SEEN_KEY = 'pandastays_playground_tutorial_seen'
const isTutorialOpen = ref(false)
const isTutorialReplay = ref(false)

const closeTutorial = () => {
  isTutorialOpen.value = false
  try {
    localStorage.setItem(TUTORIAL_SEEN_KEY, 'true')
  } catch {
    // ignore storage errors
  }
}

const replayTutorial = () => {
  isTutorialReplay.value = true
  isTutorialOpen.value = true
}

const handleTutorialStepChange = (stepId) => {
  if (stepId === 'studio' && typeof window !== 'undefined' && window.innerWidth >= 1280) {
    isStudioOpen.value = true
  }
}

const handleTutorialPreviewPreset = (presetId) => {
  const found = STUDIO_PRESETS.find((p) => p.id === presetId)
  if (found) {
    Object.assign(studio, found.recipe)
  }
}

const showToast = (msg) => {
  toastMessage.value = msg
  setTimeout(() => {
    if (toastMessage.value === msg) toastMessage.value = ''
  }, 3400)
}

// Apply studio changes live without overwriting user's saved theme
watch(
  studio,
  (val) => {
    applyStudioRecipe(val, { persist: false })
  },
  { deep: true }
)

const buttonContrast = computed(() => getContrastRatio(studio.primary, studio.buttonText))
const surfaceContrast = computed(() => getContrastRatio(studio.surface, studio.text))

const contrastMeta = (ratio) => {
  if (ratio >= 7) return { label: `AAA (${ratio}:1)`, cls: 'bg-primary-container text-primary' }
  if (ratio >= 4.5) return { label: `AA (${ratio}:1)`, cls: 'bg-primary-container text-primary' }
  return { label: `Low (${ratio}:1)`, cls: 'bg-error-container text-error' }
}

const applyPreset = (preset) => {
  Object.assign(studio, preset.recipe)
  showToast(`Applied "${preset.name}" palette`)
}

const toggleDarkSurface = () => {
  if (!studio.darkMode) {
    studio.darkMode = true
    studio.background = '#0B0F14'
    studio.surface = '#141B23'
    studio.heroDark = '#1C2632'
    studio.text = '#F1F5F9'
    studio.presetId = 'custom'
  } else {
    studio.darkMode = false
    studio.background = '#F4F6F4'
    studio.surface = '#FFFFFF'
    studio.heroDark = '#0B2416'
    studio.text = '#0C1A12'
    studio.presetId = 'custom'
  }
}

const randomizePalette = () => {
  const pool = STUDIO_PRESETS.filter((p) => p.id !== studio.presetId)
  const pick = pool[Math.floor(Math.random() * pool.length)] || STUDIO_PRESETS[0]
  applyPreset(pick)
}

const resetThemeToDefault = () => {
  Object.assign(studio, DEFAULT_STUDIO_RECIPE)
  showToast('Reset to PandaStays signature Forest theme')
}

const saveThemeToRealWorkspace = () => {
  applyStudioRecipe(studio, { persist: true })
  hasSavedToWorkspace.value = true
  showToast('Saved! Your custom theme will now appear in your real PandaStays workspace.')
}

const copyShareableLink = async () => {
  if (typeof window === 'undefined') return
  const encoded = encodeStudioRecipe(studio)
  const brand = encodeURIComponent(activeProperty.value?.name || '')
  const url = `${window.location.origin}/app/playground?studio=${encoded}${brand ? `&brand=${brand}` : ''}`
  try {
    await navigator.clipboard.writeText(url)
    showToast('Copied shareable Playground & Theme link!')
  } catch {
    showToast('Theme link ready in address bar.')
  }
}

// ─── 2. Isolated Interactive Sandbox Data ───
const sandbox = reactive(createInitialPlaygroundData())
const portalMode = ref('landlord') // 'landlord' | 'tenant'
const landlordTab = ref('dashboard') // 'dashboard' | 'spaces' | 'tenants' | 'financials' | 'maintenance' | 'deposits'
const tenantTab = ref('home') // 'home' | 'pay' | 'receipts' | 'repairs'
const mobileSidebarOpen = ref(false)
const ledgerFilter = ref('All')
const tenantSearch = ref('')

const activeProperty = computed(() => {
  return sandbox.properties.find((p) => p.id === sandbox.activePropertyId) || sandbox.properties[0]
})

const terms = computed(() => getPropertyTerms(activeProperty.value))

const activeSpaces = computed(() =>
  sandbox.spaces.filter((s) => s.property_id === sandbox.activePropertyId)
)

const occupiedSpaces = computed(() => activeSpaces.value.filter((s) => s.status === 'occupied' && s.tenant))
const vacantSpaces = computed(() => activeSpaces.value.filter((s) => s.status === 'vacant'))
const reservedSpaces = computed(() => activeSpaces.value.filter((s) => s.status === 'reserved'))

const activePayments = computed(() =>
  sandbox.payments.filter((p) => p.property_id === sandbox.activePropertyId)
)

const filteredPayments = computed(() => {
  if (ledgerFilter.value === 'All') return activePayments.value
  const k = ledgerFilter.value.toLowerCase()
  return activePayments.value.filter(
    (p) => p.method.toLowerCase().includes(k) || p.method_label.toLowerCase().includes(k)
  )
})

const activeTickets = computed(() =>
  sandbox.tickets.filter((t) => t.property_id === sandbox.activePropertyId)
)

const filteredOccupiedTenants = computed(() => {
  if (!tenantSearch.value.trim()) return occupiedSpaces.value
  const q = tenantSearch.value.toLowerCase()
  return occupiedSpaces.value.filter(
    (s) =>
      s.tenant?.name.toLowerCase().includes(q) ||
      s.label.toLowerCase().includes(q) ||
      s.tenant?.phone.toLowerCase().includes(q)
  )
})

const kpis = computed(() => {
  const total = activeSpaces.value.length
  const occupied = occupiedSpaces.value.length
  const occupancyPct = total > 0 ? Math.round((occupied / total) * 100) : 0
  const collected = activePayments.value.reduce((sum, p) => sum + Number(p.amount || 0), 0)
  const outstanding = activeSpaces.value.reduce((sum, s) => sum + Number(s.balance_due || 0), 0)
  const openTickets = activeTickets.value.filter((t) => t.status !== 'resolved').length
  const depositsHeld = occupiedSpaces.value
    .filter((s) => s.tenant?.deposit_status === 'held')
    .reduce((sum, s) => sum + Number(s.tenant?.deposit_amount || 0), 0)
  return { total, occupied, occupancyPct, collected, outstanding, openTickets, depositsHeld }
})

// Active Demo Tenant for Tenant Portal Mode
const demoTenantSpace = computed(() => {
  return (
    occupiedSpaces.value.find((s) => s.balance_due > 0) ||
    occupiedSpaces.value[0] ||
    null
  )
})

const demoTenantPayments = computed(() => {
  if (!demoTenantSpace.value?.tenant) return []
  return activePayments.value.filter(
    (p) => p.tenant_name === demoTenantSpace.value.tenant.name
  )
})

const heroPatternClass = computed(() => {
  if (studio.heroTexture === 'topo') return 'bg-topo-dark'
  if (studio.heroTexture === 'hatch') return 'bg-hatch-diagonal-dark'
  return ''
})

// ─── 3. Interactive Sandbox Modals & Actions ───
const selectedReceipt = ref(null)

// Add Room / Unit Modal
const isAddSpaceOpen = ref(false)
const addSpaceForm = reactive({ roomNumber: '', capacity: 2, rentAmount: '2,500' })
const submitAddSpace = () => {
  const created = addPlaygroundSpace(sandbox, {
    propertyId: sandbox.activePropertyId,
    roomNumber: addSpaceForm.roomNumber,
    capacity: addSpaceForm.capacity,
    rentAmount: parseAmountInput(addSpaceForm.rentAmount, 2500),
    isResidential: terms.value.isResidential
  })
  if (created.length > 0) {
    showToast(`Added ${created.length} new ${terms.value.unitSingular.toLowerCase()}(s) to ${activeProperty.value.name}!`)
    addSpaceForm.roomNumber = ''
    isAddSpaceOpen.value = false
  }
}

// Assign Tenant Modal
const assigningSpace = ref(null)
const assignForm = reactive({ name: '', phone: '+260 977 ', email: '', depositAmount: '1,250' })
const openAssignSpace = (space) => {
  assigningSpace.value = space
  assignForm.name = ''
  assignForm.phone = '+260 977 '
  assignForm.email = ''
  assignForm.depositAmount = String(Math.round(space.rent_amount / 2))
}
const submitAssignTenant = () => {
  if (!assigningSpace.value || !assignForm.name.trim()) return
  assignPlaygroundTenant(sandbox, {
    spaceId: assigningSpace.value.id,
    name: assignForm.name,
    phone: assignForm.phone,
    email: assignForm.email,
    depositAmount: parseAmountInput(assignForm.depositAmount, 0)
  })
  showToast(`Assigned ${assignForm.name.trim()} to ${assigningSpace.value.label}!`)
  assigningSpace.value = null
}

// Manage Occupied Space Modal (Edit / Quick Pay / Vacate)
const managingSpace = ref(null)
const editTenantName = ref('')
const editTenantPhone = ref('')
const openManageSpace = (space) => {
  managingSpace.value = space
  editTenantName.value = space.tenant?.name || ''
  editTenantPhone.value = space.tenant?.phone || ''
}
const saveEditedTenant = () => {
  if (!managingSpace.value?.tenant || !editTenantName.value.trim()) return
  managingSpace.value.tenant.name = editTenantName.value.trim()
  managingSpace.value.tenant.phone = editTenantPhone.value.trim()
  showToast(`Updated tenant details for ${managingSpace.value.tenant.name}.`)
  managingSpace.value = null
}
const handleVacateSpace = (space) => {
  const prevName = space.tenant?.name || 'Tenant'
  vacatePlaygroundSpace(sandbox, space.id)
  managingSpace.value = null
  showToast(`${prevName} vacated — ${space.label} is now Vacant!`)
}

// Record Payment Modal (Cash, Bank, MTN, Airtel, Zamtel)
const isPayModalOpen = ref(false)
const payForm = reactive({ spaceId: '', method: 'cash', amount: '', reference: '' })
const openPayModal = (space = null) => {
  const target = space || occupiedSpaces.value.find((s) => s.balance_due > 0) || occupiedSpaces.value[0]
  payForm.spaceId = target?.id || ''
  payForm.amount = String(target?.balance_due || target?.rent_amount || 2500)
  payForm.method = 'cash'
  payForm.reference = ''
  isPayModalOpen.value = true
}
const submitRecordPayment = () => {
  const rec = recordPlaygroundPayment(sandbox, {
    spaceId: payForm.spaceId,
    amount: parseAmountInput(payForm.amount, 0),
    method: payForm.method,
    reference: payForm.reference
  })
  if (rec) {
    isPayModalOpen.value = false
    selectedReceipt.value = rec
    showToast(`Recorded ZMW ${rec.amount.toLocaleString()} (${rec.method_label}) — QR Receipt #${rec.receipt_number} issued!`)
  }
}

// Generate Monthly Bills
const handleGenerateBills = () => {
  const count = generatePlaygroundMonthlyBills(sandbox, sandbox.activePropertyId)
  showToast(
    count > 0
      ? `Generated ${count} monthly rent invoice${count === 1 ? '' : 's'} for active tenants!`
      : 'Every active tenant already has an unpaid invoice this month.'
  )
}

// Tenant Portal Live MoMo Checkout
const tenantCheckoutMethod = ref('momo_mtn')
const tenantCheckoutPhone = ref('+260 977 412 890')
const isTenantPaying = ref(false)
const submitTenantCheckout = () => {
  if (!demoTenantSpace.value) return
  isTenantPaying.value = true
  setTimeout(() => {
    const amt = demoTenantSpace.value.balance_due || demoTenantSpace.value.rent_amount
    const rec = recordPlaygroundPayment(sandbox, {
      spaceId: demoTenantSpace.value.id,
      amount: amt,
      method: tenantCheckoutMethod.value,
      reference: `LENCO-STK-${Math.floor(100000 + Math.random() * 899999)}`
    })
    isTenantPaying.value = false
    if (rec) {
      selectedReceipt.value = rec
      showToast(`STK Push confirmed! Paid ZMW ${amt.toLocaleString()} — Receipt #${rec.receipt_number} issued.`)
    }
  }, 650)
}

// Maintenance Ticket Submission (works from BOTH Landlord & Tenant Portals!)
const ticketForm = reactive({ category: 'Plumbing', description: '' })
const submitTicket = () => {
  if (!ticketForm.description.trim()) return
  const tenant = demoTenantSpace.value?.tenant
  logPlaygroundTicket(sandbox, {
    propertyId: sandbox.activePropertyId,
    tenantName: tenant?.name || 'Demo Tenant',
    spaceLabel: demoTenantSpace.value?.label || activeSpaces.value[0]?.label || 'Unit',
    category: ticketForm.category,
    description: ticketForm.description
  })
  ticketForm.description = ''
  showToast('Repair ticket logged live! Flip between Tenant & Landlord portals to see it synced.')
}

const handleCycleTicket = (tk) => {
  cyclePlaygroundTicketStatus(sandbox, tk.id)
  showToast(`Ticket status updated to ${tk.status.replace('_', ' ')}`)
}

const handleRefundDeposit = (space) => {
  const res = refundPlaygroundDeposit(sandbox, { spaceId: space.id, deduction: 0 })
  if (res) {
    showToast(`Security deposit of ZMW ${res.deposit_amount.toLocaleString()} marked refunded for ${res.name}.`)
  }
}

const resetSandboxData = () => {
  const fresh = createInitialPlaygroundData()
  sandbox.activePropertyId = fresh.activePropertyId
  sandbox.properties = fresh.properties
  sandbox.spaces = fresh.spaces
  sandbox.payments = fresh.payments
  sandbox.tickets = fresh.tickets
  showToast('Sandbox data reset to fresh demo state!')
}

// ─── Lifecycle: Load URL studio theme if shared, restore real theme on exit ───
onMounted(() => {
  const encoded = typeof route.query?.studio === 'string' ? route.query.studio : ''
  const decoded = decodeStudioRecipe(encoded)
  if (decoded) {
    Object.assign(studio, decoded)
  } else {
    const saved = getSavedStudioRecipe()
    if (saved) Object.assign(studio, saved)
  }

  const brandOverride = typeof route.query?.brand === 'string' ? route.query.brand.trim() : ''
  if (brandOverride && sandbox.properties[0]) {
    sandbox.properties[0].name = brandOverride
  }

  applyStudioRecipe(studio, { persist: false })

  if (typeof window !== 'undefined' && window.innerWidth < 1280) {
    isStudioOpen.value = false
  }

  // Auto-play interactive tutorial animation on first setup
  try {
    if (localStorage.getItem(TUTORIAL_SEEN_KEY) !== 'true') {
      isTutorialReplay.value = false
      isTutorialOpen.value = true
    }
  } catch {
    isTutorialReplay.value = false
    isTutorialOpen.value = true
  }
})

onUnmounted(() => {
  if (!hasSavedToWorkspace.value) {
    restoreSavedTheme()
  }
})
</script>

<template>
  <div class="min-h-screen bg-background text-on-surface flex flex-col transition-colors duration-250">
    <!-- ─── LIVE TOAST ─── -->
    <transition enter-active-class="transition duration-200 ease-out" enter-from-class="opacity-0 -translate-y-2" enter-to-class="opacity-100 translate-y-0" leave-active-class="transition duration-150 ease-in" leave-from-class="opacity-100 translate-y-0" leave-to-class="opacity-0 -translate-y-2">
      <div
        v-if="toastMessage"
        class="fixed bottom-5 left-1/2 -translate-x-1/2 z-[75] flex items-center gap-2.5 px-4 py-2.5 rounded-full bg-hero-dark text-white shadow-2xl border border-white/15 text-xs font-semibold max-w-[92vw]"
      >
        <span class="material-symbols-outlined text-[17px] text-primary-accent shrink-0">auto_awesome</span>
        <span class="truncate">{{ toastMessage }}</span>
      </div>
    </transition>

    <!-- ─── TOP PLAYGROUND COMMAND RIBBON ─── -->
    <header class="sticky top-0 z-40 bg-surface/95 backdrop-blur-md border-b border-border-card px-3 sm:px-5 py-2.5">
      <div class="max-w-[1680px] mx-auto flex flex-wrap items-center justify-between gap-2.5">
        <!-- Left: Brand + Playground Badge -->
        <div class="flex items-center gap-2.5 min-w-0">
          <button
            v-if="portalMode === 'landlord'"
            type="button"
            @click="mobileSidebarOpen = !mobileSidebarOpen"
            class="lg:hidden w-8 h-8 rounded-full border border-border-card bg-surface-dim flex items-center justify-center text-on-surface cursor-pointer"
            aria-label="Toggle playground menu"
          >
            <span class="material-symbols-outlined text-[18px]">menu</span>
          </button>

          <router-link to="/app/settings" class="flex items-center gap-2 group shrink-0">
            <div class="w-8 h-8 rounded-xl bg-primary text-on-primary flex items-center justify-center shadow-xs">
              <BrandLogo :size="18" />
            </div>
            <div class="hidden sm:block">
              <span class="font-bold text-sm text-on-surface tracking-tight block leading-none">PandaStays</span>
              <span class="text-[10px] font-bold uppercase tracking-wider text-primary">Interactive Playground</span>
            </div>
          </router-link>

          <span class="hidden md:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-primary-container text-primary text-[11px] font-bold">
            <span class="w-1.5 h-1.5 rounded-full bg-primary-accent animate-pulse"></span>
            Sandbox Mode &bull; Test Everything Freely
          </span>
        </div>

        <!-- Center: Portal Perspective Switcher (Landlord <-> Tenant) -->
        <div class="inline-flex p-0.5 sm:p-1 rounded-full bg-surface-dim border border-border-card text-[11px] sm:text-xs font-bold order-3 sm:order-2 w-full sm:w-auto justify-center">
          <button
            type="button"
            @click="portalMode = 'landlord'"
            class="flex-1 sm:flex-initial justify-center px-2.5 sm:px-3 py-1 rounded-full transition-all flex items-center gap-1.5 cursor-pointer"
            :class="portalMode === 'landlord' ? 'bg-primary text-on-primary shadow-xs' : 'text-on-surface-variant hover:text-on-surface'"
          >
            <span class="material-symbols-outlined text-[15px]">real_estate_agent</span>
            <span class="hidden sm:inline">Landlord View</span>
            <span class="sm:hidden">Landlord</span>
          </button>
          <button
            type="button"
            @click="portalMode = 'tenant'"
            class="flex-1 sm:flex-initial justify-center px-2.5 sm:px-3 py-1 rounded-full transition-all flex items-center gap-1.5 cursor-pointer"
            :class="portalMode === 'tenant' ? 'bg-primary text-on-primary shadow-xs' : 'text-on-surface-variant hover:text-on-surface'"
          >
            <span class="material-symbols-outlined text-[15px]">person</span>
            <span class="hidden sm:inline">Tenant View</span>
            <span class="sm:hidden">Tenant</span>
          </button>
        </div>

        <!-- Right: Replay Tutorial (?) + Theme Studio Toggle + Back to Settings -->
        <div class="flex items-center gap-1.5 sm:gap-2 shrink-0 order-2 sm:order-3">
          <button
            type="button"
            @click="replayTutorial"
            class="w-8 h-8 rounded-full border border-border-card bg-surface-dim hover:bg-primary-container hover:border-primary hover:text-primary text-on-surface-variant flex items-center justify-center font-bold text-sm transition-colors cursor-pointer shrink-0"
            title="Replay Interactive Tutorial"
            aria-label="Replay Interactive Tutorial"
          >
            ?
          </button>

          <button
            type="button"
            @click="isStudioOpen = !isStudioOpen"
            class="btn-pill-outline text-xs py-1.5 px-3 cursor-pointer"
            :class="isStudioOpen ? 'border-primary text-primary' : ''"
          >
            <span
              class="w-3.5 h-3.5 rounded-full border border-black/15 shrink-0"
              :style="{ backgroundColor: studio.primary }"
            ></span>
            <span class="hidden sm:inline">{{ isStudioOpen ? 'Hide Theme Studio' : 'Customize Colors' }}</span>
            <span class="sm:hidden">Theme</span>
          </button>

          <router-link
            to="/app/settings"
            class="btn-pill-primary text-xs py-1.5 px-3.5 cursor-pointer"
          >
            <span class="material-symbols-outlined text-[15px]">arrow_back</span>
            <span class="hidden md:inline">Back to Settings</span>
            <span class="md:hidden">Settings</span>
          </router-link>
        </div>
      </div>
    </header>

    <!-- ─── MAIN BODY: FULL INTERACTIVE APP + DOCKABLE THEME STUDIO ─── -->
    <div class="flex-1 flex min-h-0 relative max-w-[1680px] w-full mx-auto overflow-x-clip">
      <!-- Mobile Sidebar Backdrop -->
      <div
        v-if="portalMode === 'landlord' && mobileSidebarOpen"
        @click="mobileSidebarOpen = false"
        class="fixed inset-0 bg-hero-dark/45 backdrop-blur-xs z-40 lg:hidden"
      ></div>

      <!-- LEFT SIDEBAR (Landlord Mode) -->
      <aside
        v-if="portalMode === 'landlord'"
        class="w-64 lg:w-56 xl:w-60 shrink-0 border-r border-border-card bg-surface flex-col justify-between p-3.5 transition-all overflow-y-auto"
        :class="mobileSidebarOpen ? 'fixed inset-y-0 left-0 z-50 flex shadow-2xl' : 'hidden lg:flex lg:sticky lg:top-14 lg:h-[calc(100vh-3.5rem)]'"
      >
        <div class="space-y-4">
          <!-- Mobile Drawer Close Header -->
          <div class="flex lg:hidden items-center justify-between pb-2 border-b border-border-card">
            <span class="text-xs font-bold uppercase tracking-wider text-primary">Playground Menu</span>
            <button
              type="button"
              @click="mobileSidebarOpen = false"
              class="w-7 h-7 rounded-full hover:bg-surface-dim flex items-center justify-center text-on-surface-variant cursor-pointer"
              aria-label="Close playground menu"
            >
              <span class="material-symbols-outlined text-[18px]">close</span>
            </button>
          </div>
          <!-- Property Mode Switcher Card -->
          <div class="p-3 rounded-2xl bg-surface-dim border border-border-card space-y-2">
            <div class="flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-on-surface-muted">
              <span>Active Property</span>
              <span class="text-primary">{{ terms.shortBadge }}</span>
            </div>
            <select
              v-model="sandbox.activePropertyId"
              class="w-full px-2.5 py-1.5 rounded-xl bg-surface border border-border-card text-xs font-bold text-on-surface focus:outline-none focus:border-primary"
            >
              <option v-for="p in sandbox.properties" :key="p.id" :value="p.id">
                {{ p.name }} ({{ p.property_type === 'residential' ? 'Houses' : 'Boarding' }})
              </option>
            </select>
            <p class="text-[11px] text-on-surface-variant truncate">{{ activeProperty.address }}</p>
          </div>

          <!-- Landlord Navigation -->
          <nav class="space-y-1 text-xs font-semibold">
            <button
              v-for="nav in [
                { id: 'dashboard', label: 'Dashboard', icon: 'dashboard' },
                { id: 'spaces', label: terms.inventoryNavLabel, icon: terms.isResidential ? 'apartment' : 'bed' },
                { id: 'tenants', label: `${terms.occupantSingular} Directory`, icon: 'groups' },
                { id: 'financials', label: 'Financial Ledger', icon: 'receipt_long' },
                { id: 'maintenance', label: 'Maintenance Queue', icon: 'handyman', count: kpis.openTickets },
                { id: 'deposits', label: 'Deposits & Leases', icon: 'account_balance_wallet' }
              ]"
              :key="nav.id"
              type="button"
              @click="landlordTab = nav.id; mobileSidebarOpen = false"
              class="w-full flex items-center justify-between px-3 py-2.5 rounded-xl transition-all cursor-pointer"
              :class="
                landlordTab === nav.id
                  ? 'bg-primary text-on-primary shadow-xs'
                  : 'text-on-surface-variant hover:bg-surface-dim hover:text-on-surface'
              "
            >
              <span class="flex items-center gap-2.5">
                <span class="material-symbols-outlined text-[18px]">{{ nav.icon }}</span>
                <span>{{ nav.label }}</span>
              </span>
              <span
                v-if="nav.count"
                class="px-1.5 py-0.5 rounded-full text-[10px] font-data-mono font-bold"
                :class="landlordTab === nav.id ? 'bg-white/20 text-white' : 'bg-error-container text-error'"
              >
                {{ nav.count }}
              </span>
            </button>
          </nav>
        </div>

        <div class="pt-4 border-t border-border-card space-y-2">
          <button
            type="button"
            @click="resetSandboxData"
            class="w-full btn-pill-outline text-xs py-2 justify-center cursor-pointer"
          >
            <span class="material-symbols-outlined text-[15px]">restart_alt</span>
            <span>Reset Demo Data</span>
          </button>
          <router-link
            to="/app/settings"
            class="w-full flex items-center justify-center gap-1.5 text-[11px] font-semibold text-on-surface-variant hover:text-primary py-1.5"
          >
            <span class="material-symbols-outlined text-[14px]">arrow_back</span>
            <span>Back to Settings</span>
          </router-link>
        </div>
      </aside>

      <!-- CENTER INTERACTIVE WORKSPACE -->
      <main class="flex-1 min-w-0 p-3 sm:p-4 lg:p-5 xl:p-6 space-y-5 overflow-y-auto">
        <!-- ================================================================ -->
        <!-- LANDLORD PORTAL SANDBOX VIEWS                                    -->
        <!-- ================================================================ -->
        <template v-if="portalMode === 'landlord'">
          <!-- TAB 1: DASHBOARD -->
          <div v-if="landlordTab === 'dashboard'" class="space-y-4 sm:space-y-5">
            <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div class="min-w-0">
                <p class="text-xs font-semibold text-primary truncate">{{ activeProperty.name }} &bull; {{ terms.propertyTypeLabel }}</p>
                <h1 class="text-xl sm:text-2xl font-bold text-on-surface tracking-tight">Operations Command Center</h1>
              </div>
              <div class="flex flex-wrap items-center gap-2">
                <button type="button" @click="isAddSpaceOpen = true" class="btn-pill-outline text-xs py-1.5 px-3 cursor-pointer">
                  <span class="material-symbols-outlined text-[16px]">add</span>
                  <span>{{ terms.addUnitTitle }}</span>
                </button>
                <button type="button" @click="openPayModal()" class="btn-pill-primary text-xs py-1.5 px-3.5 cursor-pointer">
                  <span class="material-symbols-outlined text-[16px]">add_card</span>
                  <span>Record Payment</span>
                </button>
              </div>
            </div>

            <!-- 4 Live Bento KPIs (Hero Card + 3 Standard Cards) -->
            <div
              class="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4"
              :class="isStudioOpen ? '2xl:grid-cols-4' : 'xl:grid-cols-4'"
            >
              <div class="card-bento-hero p-4 sm:p-5 flex flex-col justify-between" :class="heroPatternClass">
                <div>
                  <div class="flex items-center justify-between text-white/80">
                    <span class="text-[11px] sm:text-xs font-bold uppercase tracking-wider">Rent Collected</span>
                    <span class="w-2 h-2 rounded-full bg-primary-accent animate-pulse"></span>
                  </div>
                  <p class="text-2xl xl:text-[26px] 2xl:text-3xl font-bold font-data-mono text-white mt-2 break-words">
                    ZMW {{ kpis.collected.toLocaleString() }}
                  </p>
                </div>
                <p class="text-xs text-white/75 mt-3 pt-2 border-t border-white/15">
                  {{ activePayments.length }} cleared receipts (Cash, Bank &amp; MoMo)
                </p>
              </div>

              <div class="card-bento p-4 sm:p-5 flex flex-col justify-between border-t-3 border-t-primary">
                <div>
                  <span class="text-[11px] sm:text-xs font-bold uppercase tracking-wider text-on-surface-muted">Occupancy</span>
                  <p class="text-2xl xl:text-[26px] 2xl:text-3xl font-bold font-data-mono text-primary mt-2">{{ kpis.occupancyPct }}%</p>
                </div>
                <p class="text-xs text-on-surface-variant mt-3 pt-2 border-t border-border-card">
                  {{ kpis.occupied }} / {{ kpis.total }} {{ terms.unitPlural.toLowerCase() }} occupied
                </p>
              </div>

              <div class="card-bento p-4 sm:p-5 flex flex-col justify-between border-t-3 border-t-error">
                <div>
                  <span class="text-[11px] sm:text-xs font-bold uppercase tracking-wider text-error">Balance Due</span>
                  <p class="text-2xl xl:text-[26px] 2xl:text-3xl font-bold font-data-mono text-error mt-2 break-words">
                    ZMW {{ kpis.outstanding.toLocaleString() }}
                  </p>
                </div>
                <button
                  type="button"
                  @click="handleGenerateBills"
                  class="text-left text-xs font-semibold text-primary hover:underline mt-3 pt-2 border-t border-border-card cursor-pointer"
                >
                  + Click to Generate Monthly Bills &rarr;
                </button>
              </div>

              <div class="card-bento p-4 sm:p-5 flex flex-col justify-between">
                <div>
                  <span class="text-[11px] sm:text-xs font-bold uppercase tracking-wider text-on-surface-muted">Escrow Deposits</span>
                  <p class="text-2xl xl:text-[26px] 2xl:text-3xl font-bold font-data-mono text-on-surface mt-2 break-words">
                    ZMW {{ kpis.depositsHeld.toLocaleString() }}
                  </p>
                </div>
                <p class="text-xs text-on-surface-variant mt-3 pt-2 border-t border-border-card">
                  {{ kpis.openTickets }} open repair ticket{{ kpis.openTickets === 1 ? '' : 's' }}
                </p>
              </div>
            </div>

            <!-- Interactive Live Inventory Map Right on Dashboard -->
            <div class="card-bento p-4 sm:p-5 space-y-4">
              <div class="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-border-card">
                <div>
                  <h2 class="font-bold text-base text-on-surface">{{ terms.floorplanHeading }}</h2>
                  <p class="text-xs text-on-surface-variant">
                    Click any <strong>Vacant</strong> space to assign a tenant, or any <strong>Occupied</strong> space to pay, edit, or vacate!
                  </p>
                </div>
                <button type="button" @click="landlordTab = 'spaces'" class="text-xs font-bold text-primary hover:underline cursor-pointer">
                  Full Manager &rarr;
                </button>
              </div>

              <div
                class="grid grid-cols-1 sm:grid-cols-2 gap-3"
                :class="isStudioOpen ? '2xl:grid-cols-3' : 'xl:grid-cols-3'"
              >
                <button
                  v-for="sp in activeSpaces"
                  :key="sp.id"
                  type="button"
                  @click="sp.status === 'occupied' ? openManageSpace(sp) : openAssignSpace(sp)"
                  class="p-3.5 rounded-2xl border text-left transition-all hover:shadow-md cursor-pointer space-y-2"
                  :class="
                    sp.status === 'occupied' && sp.balance_due > 0
                      ? 'bg-error-container/25 border-error/40'
                      : sp.status === 'occupied'
                        ? 'bg-primary-container/35 border-primary/30'
                        : sp.status === 'reserved'
                          ? 'bg-tertiary-container/40 border-tertiary/40'
                          : 'bg-surface-dim/50 border-dashed border-outline'
                  "
                >
                  <div class="flex items-start justify-between gap-2">
                    <div class="min-w-0">
                      <p class="font-bold text-sm text-on-surface truncate">{{ sp.label }}</p>
                      <p class="text-[11px] font-data-mono text-on-surface-variant">
                        ZMW {{ Number(sp.rent_amount).toLocaleString() }}/mo
                      </p>
                    </div>
                    <span
                      class="badge-pill text-[10px] font-bold uppercase shrink-0"
                      :class="
                        sp.status === 'occupied' && sp.balance_due > 0
                          ? 'bg-error text-white'
                          : sp.status === 'occupied'
                            ? 'bg-primary text-on-primary'
                            : sp.status === 'reserved'
                              ? 'bg-tertiary text-white'
                              : 'bg-surface text-on-surface-variant border border-border-card'
                      "
                    >
                      {{ sp.status === 'occupied' && sp.balance_due > 0 ? 'Balance Due' : sp.status }}
                    </span>
                  </div>

                  <div class="text-xs">
                    <p v-if="sp.tenant" class="font-semibold text-on-surface truncate">{{ sp.tenant.name }}</p>
                    <p v-else-if="sp.reserved_by" class="text-tertiary font-medium truncate">Held: {{ sp.reserved_by }}</p>
                    <p v-else class="text-primary font-semibold flex items-center gap-1">
                      <span class="material-symbols-outlined text-[14px]">person_add</span>
                      Click to assign tenant
                    </p>
                    <p v-if="sp.balance_due > 0" class="text-[11px] font-data-mono text-error font-bold mt-0.5">
                      Owes ZMW {{ Number(sp.balance_due).toLocaleString() }}
                    </p>
                  </div>
                </button>
              </div>
            </div>
          </div>

          <!-- TAB 2: ROOMS / UNITS MANAGER -->
          <div v-else-if="landlordTab === 'spaces'" class="space-y-5">
            <div class="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h1 class="text-2xl font-bold text-on-surface">{{ terms.isResidential ? 'Houses, Flats & Units' : 'Rooms & Bed-Spaces' }}</h1>
                <p class="text-xs text-on-surface-variant">Add new spaces, assign incoming tenants, or vacate occupied spaces live.</p>
              </div>
              <button type="button" @click="isAddSpaceOpen = true" class="btn-pill-primary text-xs cursor-pointer">
                <span class="material-symbols-outlined text-[16px]">add</span>
                <span>{{ terms.addUnitTitle }}</span>
              </button>
            </div>

            <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div
                v-for="sp in activeSpaces"
                :key="sp.id"
                class="card-bento p-4 flex flex-col justify-between gap-3"
              >
                <div class="flex items-start justify-between gap-2">
                  <div>
                    <h3 class="font-bold text-base text-on-surface">{{ sp.label }}</h3>
                    <p class="text-xs font-data-mono text-primary font-bold">ZMW {{ Number(sp.rent_amount).toLocaleString() }} / month</p>
                  </div>
                  <span
                    class="badge-pill text-[10px] font-bold uppercase"
                    :class="sp.status === 'occupied' ? 'bg-primary-container text-primary' : sp.status === 'reserved' ? 'bg-tertiary-container text-tertiary' : 'bg-surface-dim text-on-surface-variant'"
                  >
                    {{ sp.status }}
                  </span>
                </div>

                <div class="p-3 rounded-xl bg-surface-dim/60 text-xs">
                  <template v-if="sp.tenant">
                    <p class="font-bold text-on-surface">{{ sp.tenant.name }}</p>
                    <p class="font-data-mono text-on-surface-variant">{{ sp.tenant.phone }}</p>
                    <p class="mt-1 font-bold" :class="sp.balance_due > 0 ? 'text-error' : 'text-primary'">
                      {{ sp.balance_due > 0 ? `Balance Due: ZMW ${sp.balance_due.toLocaleString()}` : 'Rent Paid Up' }}
                    </p>
                  </template>
                  <p v-else class="text-on-surface-variant italic">Vacant &amp; ready for immediate move-in</p>
                </div>

                <div class="flex flex-wrap items-center gap-2 pt-1">
                  <button
                    v-if="sp.status !== 'occupied'"
                    type="button"
                    @click="openAssignSpace(sp)"
                    class="btn-pill-primary text-xs py-1.5 px-3.5 cursor-pointer"
                  >
                    <span class="material-symbols-outlined text-[15px]">person_add</span>
                    Assign Tenant
                  </button>
                  <template v-else>
                    <button type="button" @click="openPayModal(sp)" class="btn-pill-primary text-xs py-1.5 px-3 cursor-pointer">
                      Record Pay
                    </button>
                    <button type="button" @click="openManageSpace(sp)" class="btn-pill-outline text-xs py-1.5 px-3 cursor-pointer">
                      Edit / Vacate
                    </button>
                  </template>
                </div>
              </div>
            </div>
          </div>

          <!-- TAB 3: TENANTS DIRECTORY -->
          <div v-else-if="landlordTab === 'tenants'" class="space-y-5">
            <div class="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h1 class="text-2xl font-bold text-on-surface">{{ terms.occupantSingular }} Directory</h1>
                <p class="text-xs text-on-surface-variant">Full CRUD: search, edit contact details, record payments, or vacate.</p>
              </div>
              <input
                v-model="tenantSearch"
                type="text"
                placeholder="Search tenant or space..."
                class="px-4 py-2 rounded-full bg-surface border border-border-card text-xs text-on-surface focus:outline-none focus:border-primary w-full sm:w-60"
              />
            </div>

            <div class="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
              <div
                v-for="sp in filteredOccupiedTenants"
                :key="sp.id"
                class="card-bento p-4 flex flex-col justify-between gap-3"
              >
                <div class="flex items-center gap-3">
                  <div class="w-10 h-10 rounded-full bg-primary-container text-primary font-bold text-sm flex items-center justify-center shrink-0">
                    {{ sp.tenant.name.split(' ').map((n) => n[0]).join('').slice(0, 2).toUpperCase() }}
                  </div>
                  <div class="min-w-0">
                    <h3 class="font-bold text-sm text-on-surface truncate">{{ sp.tenant.name }}</h3>
                    <p class="text-xs font-data-mono text-on-surface-variant truncate">{{ sp.tenant.phone }}</p>
                    <p class="text-[11px] font-semibold text-primary truncate">{{ sp.label }}</p>
                  </div>
                </div>
                <div class="flex items-center justify-between gap-2 pt-2 border-t border-border-card text-xs">
                  <button type="button" @click="openManageSpace(sp)" class="font-semibold text-primary hover:underline cursor-pointer">
                    Edit Profile
                  </button>
                  <button type="button" @click="handleVacateSpace(sp)" class="font-semibold text-error hover:underline cursor-pointer">
                    Vacate {{ terms.unitSingular }}
                  </button>
                </div>
              </div>
            </div>
          </div>

          <!-- TAB 4: FINANCIAL LEDGER & QR VOUCHERS -->
          <div v-else-if="landlordTab === 'financials'" class="space-y-5">
            <div class="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h1 class="text-2xl font-bold text-on-surface">Financial Ledger &amp; QR Receipts</h1>
                <p class="text-xs text-on-surface-variant">Record Cash, Bank Transfer, or Mobile Money payments and inspect scannable QR vouchers.</p>
              </div>
              <div class="flex flex-wrap gap-2">
                <button type="button" @click="handleGenerateBills" class="btn-pill-outline text-xs cursor-pointer">
                  <span class="material-symbols-outlined text-[15px]">calendar_add_on</span>
                  Generate Monthly Bills
                </button>
                <button type="button" @click="openPayModal()" class="btn-pill-primary text-xs cursor-pointer">
                  <span class="material-symbols-outlined text-[15px]">add_card</span>
                  Record Payment
                </button>
              </div>
            </div>

            <div class="flex flex-wrap items-center gap-1.5">
              <button
                v-for="m in ['All', 'Cash', 'Bank', 'MTN', 'Airtel', 'Zamtel']"
                :key="m"
                type="button"
                @click="ledgerFilter = m"
                class="badge-pill text-xs py-1.5 px-3 cursor-pointer transition-colors"
                :class="ledgerFilter === m ? 'bg-primary text-on-primary font-bold' : 'bg-surface border border-border-card text-on-surface-variant'"
              >
                {{ m }}
              </button>
            </div>

            <div class="card-bento p-4 space-y-3">
              <div
                v-for="p in filteredPayments"
                :key="p.id"
                class="p-3.5 rounded-xl bg-surface-dim/50 border border-border-card flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div class="min-w-0">
                  <div class="flex items-center gap-2 flex-wrap">
                    <span class="font-data-mono font-bold text-xs text-primary">#{{ p.receipt_number }}</span>
                    <span class="badge-pill bg-surface border border-border-card text-[10px] text-on-surface-variant">{{ p.method_label }}</span>
                  </div>
                  <p class="font-bold text-sm text-on-surface mt-0.5">{{ p.tenant_name }} &bull; {{ p.bed_label }}</p>
                  <p class="text-[11px] font-data-mono text-on-surface-variant">{{ p.paid_at }} &bull; {{ p.gateway_reference }}</p>
                </div>
                <div class="flex items-center justify-between sm:justify-end gap-3 shrink-0">
                  <span class="font-data-mono font-bold text-base text-on-surface">ZMW {{ Number(p.amount).toLocaleString() }}</span>
                  <button type="button" @click="selectedReceipt = p" class="btn-pill-primary text-xs py-1.5 px-3 cursor-pointer">
                    <span class="material-symbols-outlined text-[15px]">qr_code_2</span>
                    QR Voucher
                  </button>
                </div>
              </div>
            </div>
          </div>

          <!-- TAB 5: MAINTENANCE QUEUE -->
          <div v-else-if="landlordTab === 'maintenance'" class="space-y-5">
            <div>
              <h1 class="text-2xl font-bold text-on-surface">Maintenance &amp; Repair Board</h1>
              <p class="text-xs text-on-surface-variant">Click any status pill to cycle Open &rarr; In Progress &rarr; Resolved live.</p>
            </div>

            <div class="space-y-3">
              <div
                v-for="tk in activeTickets"
                :key="tk.id"
                class="card-bento p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div>
                  <div class="flex items-center gap-2">
                    <span class="badge-pill bg-surface-dim text-on-surface-variant text-[10px] font-bold">{{ tk.category }}</span>
                    <span class="text-xs text-on-surface-muted font-data-mono">{{ tk.created_at }}</span>
                  </div>
                  <p class="font-bold text-sm text-on-surface mt-1">{{ tk.description }}</p>
                  <p class="text-xs text-on-surface-variant">{{ tk.tenant_name }} &bull; {{ tk.space_label }}</p>
                </div>
                <button
                  type="button"
                  @click="handleCycleTicket(tk)"
                  class="badge-pill text-xs font-bold uppercase py-1.5 px-3.5 cursor-pointer self-start sm:self-center shrink-0"
                  :class="
                    tk.status === 'resolved'
                      ? 'bg-primary-container text-primary'
                      : tk.status === 'in_progress'
                        ? 'bg-tertiary-container text-tertiary'
                        : 'bg-error-container text-error'
                  "
                >
                  {{ tk.status.replace('_', ' ') }} (Click to Advance)
                </button>
              </div>
            </div>
          </div>

          <!-- TAB 6: DEPOSITS & LEASES -->
          <div v-else-if="landlordTab === 'deposits'" class="space-y-5">
            <div>
              <h1 class="text-2xl font-bold text-on-surface">Security Deposit Escrow &amp; Leases</h1>
              <p class="text-xs text-on-surface-variant">Track held security deposits and trigger instant escrow refunds.</p>
            </div>

            <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div v-for="sp in occupiedSpaces" :key="sp.id" class="card-bento p-4 space-y-3">
                <div class="flex items-start justify-between gap-2">
                  <div>
                    <h3 class="font-bold text-sm text-on-surface">{{ sp.tenant.name }}</h3>
                    <p class="text-xs text-on-surface-variant">{{ sp.label }} &bull; Ends {{ sp.tenant.lease_end }}</p>
                  </div>
                  <span
                    class="badge-pill text-[10px] font-bold uppercase"
                    :class="sp.tenant.deposit_status === 'held' ? 'bg-primary-container text-primary' : 'bg-surface-dim text-on-surface-variant'"
                  >
                    {{ sp.tenant.deposit_status }}
                  </span>
                </div>
                <div class="flex items-center justify-between pt-2 border-t border-border-card">
                  <span class="font-data-mono font-bold text-base text-on-surface">
                    ZMW {{ Number(sp.tenant.deposit_amount || 0).toLocaleString() }}
                  </span>
                  <button
                    v-if="sp.tenant.deposit_status === 'held'"
                    type="button"
                    @click="handleRefundDeposit(sp)"
                    class="btn-pill-outline text-xs py-1.5 px-3 cursor-pointer"
                  >
                    Process Refund
                  </button>
                </div>
              </div>
            </div>
          </div>
        </template>

        <!-- ================================================================ -->
        <!-- TENANT / STUDENT PORTAL LIVE PREVIEW                             -->
        <!-- ================================================================ -->
        <template v-else>
          <div class="max-w-4xl mx-auto space-y-5">
            <!-- Tenant Sub-Nav -->
            <div class="card-bento p-3 flex flex-wrap items-center justify-between gap-3">
              <div class="flex items-center gap-2.5">
                <div class="w-9 h-9 rounded-full bg-primary-container text-primary font-bold text-xs flex items-center justify-center">
                  {{ (demoTenantSpace?.tenant?.name || 'TN').split(' ').map((n) => n[0]).join('').slice(0, 2) }}
                </div>
                <div>
                  <p class="font-bold text-sm text-on-surface">{{ demoTenantSpace?.tenant?.name || 'Demo Tenant' }}</p>
                  <p class="text-[11px] text-on-surface-variant">{{ activeProperty.name }} &bull; {{ demoTenantSpace?.label }}</p>
                </div>
              </div>

              <div class="flex flex-wrap items-center gap-1.5 text-xs font-semibold">
                <button
                  v-for="tab in [
                    { id: 'home', label: 'My Space', icon: 'home' },
                    { id: 'pay', label: 'Pay Rent', icon: 'payments' },
                    { id: 'receipts', label: 'Receipts', icon: 'receipt_long' },
                    { id: 'repairs', label: 'Log Repair', icon: 'handyman' }
                  ]"
                  :key="tab.id"
                  type="button"
                  @click="tenantTab = tab.id"
                  class="px-3 py-1.5 rounded-full flex items-center gap-1.5 cursor-pointer transition-colors"
                  :class="tenantTab === tab.id ? 'bg-primary text-on-primary' : 'bg-surface-dim text-on-surface-variant'"
                >
                  <span class="material-symbols-outlined text-[15px]">{{ tab.icon }}</span>
                  <span>{{ tab.label }}</span>
                </button>
              </div>
            </div>

            <!-- Tenant Home -->
            <div v-if="tenantTab === 'home'" class="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div class="card-bento-hero p-6 space-y-3" :class="heroPatternClass">
                <span class="badge-pill bg-white/15 text-primary-accent text-[10px] font-bold uppercase">{{ terms.tenantAllocatedBadge }}</span>
                <h2 class="text-2xl font-bold text-white">{{ demoTenantSpace?.label }}</h2>
                <p class="text-xs text-white/80">{{ activeProperty.name }} &bull; {{ activeProperty.address }}</p>
                <div class="pt-3 border-t border-white/15 flex items-center justify-between text-xs text-white/85">
                  <span>Monthly Rent</span>
                  <span class="font-data-mono font-bold text-base text-white">ZMW {{ Number(demoTenantSpace?.rent_amount || 0).toLocaleString() }}</span>
                </div>
              </div>

              <div class="card-bento p-6 flex flex-col justify-between space-y-4">
                <div>
                  <span class="text-xs font-bold uppercase tracking-wider text-on-surface-muted">Current Balance Due</span>
                  <p
                    class="text-3xl font-bold font-data-mono mt-1.5"
                    :class="(demoTenantSpace?.balance_due || 0) > 0 ? 'text-error' : 'text-primary'"
                  >
                    ZMW {{ Number(demoTenantSpace?.balance_due || 0).toLocaleString() }}
                  </p>
                  <p class="text-xs text-on-surface-variant mt-1">
                    Security deposit held safely in escrow: <strong>ZMW {{ Number(demoTenantSpace?.tenant?.deposit_amount || 0).toLocaleString() }}</strong>
                  </p>
                </div>
                <button type="button" @click="tenantTab = 'pay'" class="btn-pill-primary text-xs justify-center py-2.5 cursor-pointer">
                  <span class="material-symbols-outlined text-[16px]">contactless</span>
                  <span>Pay Rent via Mobile Money</span>
                </button>
              </div>
            </div>

            <!-- Tenant Pay Rent (Live Demo STK Push) -->
            <div v-else-if="tenantTab === 'pay'" class="card-bento p-6 space-y-4">
              <div>
                <h2 class="text-lg font-bold text-on-surface">Mobile Money Instant Checkout</h2>
                <p class="text-xs text-on-surface-variant">Simulate paying rent via MTN MoMo, Airtel Money, or Zamtel — immediately clears balance &amp; issues a QR receipt!</p>
              </div>
              <div class="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <button
                  v-for="m in PLAYGROUND_PAYMENT_METHODS.filter((x) => x.id.startsWith('momo_'))"
                  :key="m.id"
                  type="button"
                  @click="tenantCheckoutMethod = m.id"
                  class="p-3 rounded-xl border text-xs font-bold cursor-pointer transition-all"
                  :class="tenantCheckoutMethod === m.id ? 'border-primary bg-primary-container text-primary' : 'border-border-card bg-surface-dim text-on-surface-variant'"
                >
                  {{ m.shortLabel }}
                </button>
              </div>
              <div>
                <label class="block text-xs font-bold uppercase text-on-surface-variant mb-1">Mobile Money Phone</label>
                <input
                  v-model="tenantCheckoutPhone"
                  type="text"
                  class="w-full px-3.5 py-2.5 rounded-xl bg-surface-dim border border-border-card text-sm font-data-mono text-on-surface"
                />
              </div>
              <button
                type="button"
                @click="submitTenantCheckout"
                :disabled="isTenantPaying"
                class="w-full btn-pill-primary justify-center py-3 text-sm cursor-pointer disabled:opacity-60"
              >
                <span v-if="isTenantPaying" class="material-symbols-outlined animate-spin text-[18px]">sync</span>
                <span v-else class="material-symbols-outlined text-[18px]">contactless</span>
                <span>{{ isTenantPaying ? 'Confirming STK Push...' : `Pay ZMW ${Number(demoTenantSpace?.balance_due || demoTenantSpace?.rent_amount || 0).toLocaleString()} via STK Push` }}</span>
              </button>
            </div>

            <!-- Tenant Receipts -->
            <div v-else-if="tenantTab === 'receipts'" class="card-bento p-5 space-y-3">
              <h2 class="font-bold text-base text-on-surface">My Official Receipts</h2>
              <div v-if="demoTenantPayments.length === 0" class="text-xs text-on-surface-variant py-6 text-center">
                No receipts yet — try completing a payment in the "Pay Rent" tab!
              </div>
              <div
                v-for="p in demoTenantPayments"
                :key="p.id"
                class="p-3.5 rounded-xl bg-surface-dim/60 border border-border-card flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 sm:gap-3"
              >
                <div class="min-w-0">
                  <p class="font-data-mono font-bold text-xs text-primary">#{{ p.receipt_number }}</p>
                  <p class="text-xs text-on-surface-variant">{{ p.method_label }} &bull; {{ p.paid_at }}</p>
                </div>
                <div class="flex items-center justify-between sm:justify-end gap-3 shrink-0">
                  <span class="font-data-mono font-bold text-sm text-on-surface">ZMW {{ Number(p.amount).toLocaleString() }}</span>
                  <button type="button" @click="selectedReceipt = p" class="btn-pill-primary text-xs py-1 px-3 cursor-pointer">
                    QR Voucher
                  </button>
                </div>
              </div>
            </div>

            <!-- Tenant Log Repair -->
            <div v-else-if="tenantTab === 'repairs'" class="card-bento p-6 space-y-4">
              <div>
                <h2 class="font-bold text-base text-on-surface">Report a Maintenance Issue</h2>
                <p class="text-xs text-on-surface-variant">Tickets submitted here appear instantly in the Landlord Maintenance Queue!</p>
              </div>
              <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <select v-model="ticketForm.category" class="px-3 py-2 rounded-xl bg-surface-dim border border-border-card text-xs text-on-surface">
                  <option>Plumbing</option>
                  <option>Electrical</option>
                  <option>Wi-Fi / Internet</option>
                  <option>Security / Locks</option>
                  <option>General</option>
                </select>
                <input
                  v-model="ticketForm.description"
                  type="text"
                  placeholder="Describe the repair needed..."
                  class="sm:col-span-2 px-3.5 py-2 rounded-xl bg-surface-dim border border-border-card text-xs text-on-surface"
                />
              </div>
              <button type="button" @click="submitTicket" class="btn-pill-primary text-xs cursor-pointer">
                <span class="material-symbols-outlined text-[15px]">send</span>
                Submit Ticket to Landlord
              </button>
            </div>
          </div>
        </template>
      </main>

      <!-- Overlay Backdrop for Theme Studio on Small PCs & Mobile (< xl) -->
      <div
        v-if="isStudioOpen"
        @click="isStudioOpen = false"
        class="fixed inset-0 bg-hero-dark/45 backdrop-blur-xs z-40 xl:hidden"
      ></div>

      <!-- ─── RIGHT DOCKABLE / FLOATING THEME CUSTOMIZER STUDIO ─── -->
      <aside
        v-if="isStudioOpen"
        class="w-full max-w-sm sm:w-84 xl:w-80 2xl:w-88 shrink-0 border-l border-border-card bg-surface flex flex-col fixed xl:sticky inset-y-0 xl:top-14 right-0 xl:bottom-auto xl:h-[calc(100vh-3.5rem)] z-50 xl:z-30 shadow-2xl xl:shadow-none"
      >
        <!-- Studio Header -->
        <div class="p-4 border-b border-border-card flex items-center justify-between gap-2 bg-surface-dim/50">
          <div class="flex items-center gap-2">
            <span class="w-8 h-8 rounded-xl bg-primary text-on-primary flex items-center justify-center">
              <span class="material-symbols-outlined text-[18px]">palette</span>
            </span>
            <div>
              <h2 class="font-bold text-sm text-on-surface leading-tight">Live Theme Studio</h2>
              <p class="text-[11px] text-on-surface-variant">Customize every surface in real time</p>
            </div>
          </div>
          <button
            type="button"
            @click="isStudioOpen = false"
            class="w-7 h-7 rounded-full hover:bg-surface-dim flex items-center justify-center text-on-surface-variant cursor-pointer"
            title="Collapse Studio"
          >
            <span class="material-symbols-outlined text-[18px]">close</span>
          </button>
        </div>

        <!-- Studio Tabs -->
        <div class="px-4 pt-3 pb-2 border-b border-border-card grid grid-cols-3 gap-1.5 text-xs font-bold">
          <button
            v-for="t in [
              { id: 'presets', label: 'Presets' },
              { id: 'colors', label: 'Colors' },
              { id: 'shapes', label: 'Shapes' }
            ]"
            :key="t.id"
            type="button"
            @click="studioTab = t.id"
            class="py-1.5 rounded-xl transition-colors cursor-pointer"
            :class="studioTab === t.id ? 'bg-primary text-on-primary' : 'bg-surface-dim text-on-surface-variant hover:text-on-surface'"
          >
            {{ t.label }}
          </button>
        </div>

        <!-- Studio Scrollable Controls -->
        <div class="flex-1 overflow-y-auto p-4 space-y-4 text-xs">
          <!-- Brand Name Live White-Label Preview -->
          <div class="p-3 rounded-xl bg-surface-dim/60 border border-border-card space-y-1.5">
            <label class="block text-[10px] font-bold uppercase tracking-wider text-on-surface-muted">
              Try Your Own Property Name
            </label>
            <input
              v-model="activeProperty.name"
              type="text"
              placeholder="e.g. Mwanza Executive Flats"
              class="w-full px-3 py-1.5 rounded-lg bg-surface border border-border-card text-xs font-bold text-on-surface focus:outline-none focus:border-primary"
            />
          </div>

          <!-- STUDIO TAB 1: PRESETS -->
          <div v-if="studioTab === 'presets'" class="space-y-3">
            <div class="flex items-center justify-between gap-2">
              <button
                type="button"
                @click="toggleDarkSurface"
                class="flex-1 py-2 px-3 rounded-xl border border-border-card bg-surface-dim font-bold text-on-surface flex items-center justify-center gap-1.5 cursor-pointer hover:border-primary"
              >
                <span class="material-symbols-outlined text-[16px]">{{ studio.darkMode ? 'light_mode' : 'dark_mode' }}</span>
                <span>{{ studio.darkMode ? 'Switch to Light' : 'Try Dark Mode' }}</span>
              </button>
              <button
                type="button"
                @click="randomizePalette"
                class="py-2 px-3 rounded-xl border border-border-card bg-surface-dim font-bold text-on-surface flex items-center gap-1 cursor-pointer hover:border-primary"
                title="Randomize Palette"
              >
                <span class="material-symbols-outlined text-[16px]">shuffle</span>
                <span>Surprise</span>
              </button>
            </div>

            <div class="grid grid-cols-1 gap-2">
              <button
                v-for="preset in STUDIO_PRESETS"
                :key="preset.id"
                type="button"
                @click="applyPreset(preset)"
                class="p-2.5 rounded-xl border text-left flex items-center justify-between gap-2 transition-all cursor-pointer"
                :class="
                  studio.presetId === preset.id
                    ? 'border-primary bg-primary-container/40 ring-1 ring-primary/30'
                    : 'border-border-card bg-surface hover:border-primary/40'
                "
              >
                <div class="min-w-0">
                  <p class="font-bold text-on-surface truncate">{{ preset.name }}</p>
                  <p class="text-[10px] text-on-surface-variant">{{ preset.tag }}</p>
                </div>
                <div class="flex items-center -space-x-1.5 shrink-0">
                  <span class="w-5 h-5 rounded-full border border-white/70 shadow-2xs" :style="{ backgroundColor: preset.recipe.primary }"></span>
                  <span class="w-5 h-5 rounded-full border border-white/70 shadow-2xs" :style="{ backgroundColor: preset.recipe.heroDark }"></span>
                  <span class="w-5 h-5 rounded-full border border-black/15 shadow-2xs" :style="{ backgroundColor: preset.recipe.background }"></span>
                </div>
              </button>
            </div>
          </div>

          <!-- STUDIO TAB 2: GRANULAR COLOR PICKERS -->
          <div v-else-if="studioTab === 'colors'" class="space-y-3">
            <!-- Live Contrast Health Meter -->
            <div class="p-3 rounded-xl bg-surface-dim/60 border border-border-card space-y-1.5">
              <p class="text-[10px] font-bold uppercase tracking-wider text-on-surface-muted">Live Accessibility Check</p>
              <div class="flex items-center justify-between">
                <span class="text-on-surface-variant">Button Readability</span>
                <span class="badge-pill text-[10px]" :class="contrastMeta(buttonContrast).cls">{{ contrastMeta(buttonContrast).label }}</span>
              </div>
              <div class="flex items-center justify-between">
                <span class="text-on-surface-variant">Card Text Readability</span>
                <span class="badge-pill text-[10px]" :class="contrastMeta(surfaceContrast).cls">{{ contrastMeta(surfaceContrast).label }}</span>
              </div>
            </div>

            <div
              v-for="ctrl in [
                { key: 'primary', label: 'Primary Buttons & Active Nav' },
                { key: 'buttonText', label: 'Primary Button Text' },
                { key: 'accent', label: 'Accent Glow & Highlights' },
                { key: 'background', label: 'Page Canvas Background' },
                { key: 'surface', label: 'Card & Sidebar Surface' },
                { key: 'heroDark', label: 'Hero KPI Card Background' },
                { key: 'text', label: 'Main Text Ink' }
              ]"
              :key="ctrl.key"
              class="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-surface-dim/50 border border-border-card"
            >
              <label class="font-semibold text-on-surface truncate">{{ ctrl.label }}</label>
              <div class="flex items-center gap-2 shrink-0">
                <span class="font-data-mono text-[10px] text-on-surface-variant uppercase">{{ studio[ctrl.key] }}</span>
                <input
                  type="color"
                  :value="studio[ctrl.key]"
                  @input="studio[ctrl.key] = $event.target.value; studio.presetId = 'custom'"
                  class="w-7 h-7 rounded-lg border border-border-card cursor-pointer bg-transparent p-0"
                />
              </div>
            </div>
          </div>

          <!-- STUDIO TAB 3: SHAPES & TEXTURE -->
          <div v-else class="space-y-4">
            <div class="space-y-1.5">
              <label class="block text-[10px] font-bold uppercase tracking-wider text-on-surface-muted">Button Corners</label>
              <div class="grid grid-cols-3 gap-1.5">
                <button
                  v-for="opt in [
                    { v: '9999px', label: 'Pill' },
                    { v: '0.75rem', label: 'Rounded' },
                    { v: '0.35rem', label: 'Crisp' }
                  ]"
                  :key="opt.v"
                  type="button"
                  @click="studio.buttonRadius = opt.v"
                  class="py-2 rounded-xl border font-bold cursor-pointer"
                  :class="studio.buttonRadius === opt.v ? 'border-primary bg-primary-container text-primary' : 'border-border-card bg-surface-dim text-on-surface-variant'"
                >
                  {{ opt.label }}
                </button>
              </div>
            </div>

            <div class="space-y-1.5">
              <label class="block text-[10px] font-bold uppercase tracking-wider text-on-surface-muted">Card Corners</label>
              <div class="grid grid-cols-3 gap-1.5">
                <button
                  v-for="opt in [
                    { v: '1.5rem', label: 'Soft' },
                    { v: '1rem', label: 'Bento' },
                    { v: '0.45rem', label: 'Sharp' }
                  ]"
                  :key="opt.v"
                  type="button"
                  @click="studio.cardRadius = opt.v"
                  class="py-2 rounded-xl border font-bold cursor-pointer"
                  :class="studio.cardRadius === opt.v ? 'border-primary bg-primary-container text-primary' : 'border-border-card bg-surface-dim text-on-surface-variant'"
                >
                  {{ opt.label }}
                </button>
              </div>
            </div>

            <div class="space-y-1.5">
              <label class="block text-[10px] font-bold uppercase tracking-wider text-on-surface-muted">Hero Card Texture</label>
              <div class="grid grid-cols-3 gap-1.5">
                <button
                  v-for="opt in [
                    { v: 'topo', label: 'Topo' },
                    { v: 'hatch', label: 'Hatch' },
                    { v: 'clean', label: 'Clean' }
                  ]"
                  :key="opt.v"
                  type="button"
                  @click="studio.heroTexture = opt.v"
                  class="py-2 rounded-xl border font-bold cursor-pointer"
                  :class="studio.heroTexture === opt.v ? 'border-primary bg-primary-container text-primary' : 'border-border-card bg-surface-dim text-on-surface-variant'"
                >
                  {{ opt.label }}
                </button>
              </div>
            </div>
          </div>
        </div>

        <!-- Studio Action Footer -->
        <div class="p-3.5 border-t border-border-card bg-surface space-y-2">
          <button
            type="button"
            @click="saveThemeToRealWorkspace"
            class="w-full btn-pill-primary justify-center py-2.5 text-xs cursor-pointer"
          >
            <span class="material-symbols-outlined text-[16px]">check_circle</span>
            <span>Apply to My Real Workspace</span>
          </button>

          <div class="grid grid-cols-2 gap-2">
            <button
              type="button"
              @click="copyShareableLink"
              class="btn-pill-outline justify-center py-2 text-xs cursor-pointer"
            >
              <span class="material-symbols-outlined text-[15px]">share</span>
              <span>Share Link</span>
            </button>
            <button
              type="button"
              @click="resetThemeToDefault"
              class="btn-pill-outline justify-center py-2 text-xs cursor-pointer"
            >
              <span class="material-symbols-outlined text-[15px]">undo</span>
              <span>Reset</span>
            </button>
          </div>
        </div>
      </aside>
    </div>

    <!-- ─── SANDBOX MODALS ─── -->
    <!-- 1. Add Room / House Modal -->
    <div v-if="isAddSpaceOpen" class="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-hero-dark/60 backdrop-blur-xs" @click.self="isAddSpaceOpen = false">
      <form @submit.prevent="submitAddSpace" class="card-bento w-full max-w-md max-h-[90vh] overflow-y-auto p-4 sm:p-5 space-y-4 shadow-2xl">
        <h3 class="font-bold text-base text-on-surface">{{ terms.addUnitTitle }}</h3>
        <div class="space-y-3 text-xs">
          <div>
            <label class="block font-bold uppercase text-on-surface-variant mb-1">{{ terms.unitNameLabel }}</label>
            <input v-model="addSpaceForm.roomNumber" required type="text" :placeholder="terms.unitNamePlaceholder" class="w-full px-3 py-2 rounded-xl bg-surface-dim border border-border-card text-sm text-on-surface" />
          </div>
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div v-if="!terms.isResidential">
              <label class="block font-bold uppercase text-on-surface-variant mb-1">Beds in Room</label>
              <input v-model.number="addSpaceForm.capacity" type="number" min="1" max="6" class="w-full px-3 py-2 rounded-xl bg-surface-dim border border-border-card text-sm text-on-surface" />
            </div>
            <div :class="terms.isResidential ? 'col-span-2' : ''">
              <label class="block font-bold uppercase text-on-surface-variant mb-1">Monthly Rent (ZMW)</label>
              <input v-model="addSpaceForm.rentAmount" type="text" inputmode="decimal" placeholder="e.g. 2,500" class="w-full px-3 py-2 rounded-xl bg-surface-dim border border-border-card text-sm font-data-mono text-on-surface" />
            </div>
          </div>
        </div>
        <div class="flex justify-end gap-2 pt-2 border-t border-border-card">
          <button type="button" @click="isAddSpaceOpen = false" class="btn-pill-outline text-xs cursor-pointer">Cancel</button>
          <button type="submit" class="btn-pill-primary text-xs cursor-pointer">{{ terms.createUnitCta }}</button>
        </div>
      </form>
    </div>

    <!-- 2. Assign Tenant Modal -->
    <div v-if="assigningSpace" class="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-hero-dark/60 backdrop-blur-xs" @click.self="assigningSpace = null">
      <form @submit.prevent="submitAssignTenant" class="card-bento w-full max-w-md max-h-[90vh] overflow-y-auto p-4 sm:p-5 space-y-4 shadow-2xl">
        <div>
          <h3 class="font-bold text-base text-on-surface">Assign Tenant to {{ assigningSpace.label }}</h3>
          <p class="text-xs text-on-surface-variant">Rent: ZMW {{ Number(assigningSpace.rent_amount).toLocaleString() }}/mo</p>
        </div>
        <div class="space-y-3 text-xs">
          <div>
            <label class="block font-bold uppercase text-on-surface-variant mb-1">Tenant Full Name *</label>
            <input v-model="assignForm.name" required type="text" placeholder="e.g. Bwalya Mulenga" class="w-full px-3 py-2 rounded-xl bg-surface-dim border border-border-card text-sm text-on-surface" />
          </div>
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label class="block font-bold uppercase text-on-surface-variant mb-1">Phone</label>
              <input v-model="assignForm.phone" type="text" class="w-full px-3 py-2 rounded-xl bg-surface-dim border border-border-card text-sm font-data-mono text-on-surface" />
            </div>
            <div>
              <label class="block font-bold uppercase text-on-surface-variant mb-1">Deposit (ZMW)</label>
              <input v-model="assignForm.depositAmount" type="text" inputmode="decimal" class="w-full px-3 py-2 rounded-xl bg-surface-dim border border-border-card text-sm font-data-mono text-on-surface" />
            </div>
          </div>
        </div>
        <div class="flex justify-end gap-2 pt-2 border-t border-border-card">
          <button type="button" @click="assigningSpace = null" class="btn-pill-outline text-xs cursor-pointer">Cancel</button>
          <button type="submit" class="btn-pill-primary text-xs cursor-pointer">Confirm Move-In</button>
        </div>
      </form>
    </div>

    <!-- 3. Manage Occupied Space Modal -->
    <div v-if="managingSpace" class="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-hero-dark/60 backdrop-blur-xs" @click.self="managingSpace = null">
      <div class="card-bento w-full max-w-md max-h-[90vh] overflow-y-auto p-4 sm:p-5 space-y-4 shadow-2xl">
        <div class="flex items-start justify-between">
          <div>
            <h3 class="font-bold text-base text-on-surface">{{ managingSpace.label }}</h3>
            <p class="text-xs text-on-surface-variant">Edit details, record payment, or vacate space</p>
          </div>
          <button type="button" @click="managingSpace = null" class="text-on-surface-variant cursor-pointer">
            <span class="material-symbols-outlined">close</span>
          </button>
        </div>
        <div class="space-y-3 text-xs">
          <div>
            <label class="block font-bold uppercase text-on-surface-variant mb-1">Tenant Name</label>
            <input v-model="editTenantName" type="text" class="w-full px-3 py-2 rounded-xl bg-surface-dim border border-border-card text-sm text-on-surface" />
          </div>
          <div>
            <label class="block font-bold uppercase text-on-surface-variant mb-1">Phone</label>
            <input v-model="editTenantPhone" type="text" class="w-full px-3 py-2 rounded-xl bg-surface-dim border border-border-card text-sm font-data-mono text-on-surface" />
          </div>
        </div>
        <div class="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-border-card">
          <button type="button" @click="handleVacateSpace(managingSpace)" class="btn-pill-outline text-xs text-error border-error/40 cursor-pointer">
            Vacate {{ terms.unitSingular }}
          </button>
          <div class="flex gap-2">
            <button type="button" @click="openPayModal(managingSpace); managingSpace = null" class="btn-pill-outline text-xs cursor-pointer">
              Record Pay
            </button>
            <button type="button" @click="saveEditedTenant" class="btn-pill-primary text-xs cursor-pointer">
              Save Details
            </button>
          </div>
        </div>
      </div>
    </div>

    <!-- 4. Record Payment Modal (Cash, Bank, MTN, Airtel, Zamtel) -->
    <div v-if="isPayModalOpen" class="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-hero-dark/60 backdrop-blur-xs" @click.self="isPayModalOpen = false">
      <form @submit.prevent="submitRecordPayment" class="card-bento w-full max-w-md max-h-[90vh] overflow-y-auto p-4 sm:p-5 space-y-4 shadow-2xl">
        <h3 class="font-bold text-base text-on-surface">Record Sandbox Payment</h3>
        <div class="space-y-3 text-xs">
          <div>
            <label class="block font-bold uppercase text-on-surface-variant mb-1">Tenant &amp; Space</label>
            <select v-model="payForm.spaceId" class="w-full px-3 py-2 rounded-xl bg-surface-dim border border-border-card text-sm text-on-surface">
              <option v-for="sp in occupiedSpaces" :key="sp.id" :value="sp.id">
                {{ sp.tenant.name }} — {{ sp.label }}
              </option>
            </select>
          </div>
          <div>
            <label class="block font-bold uppercase text-on-surface-variant mb-1.5">Method</label>
            <div class="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
              <button
                v-for="ch in PLAYGROUND_PAYMENT_METHODS"
                :key="ch.id"
                type="button"
                @click="payForm.method = ch.id"
                class="p-2 rounded-xl border text-xs font-bold flex items-center justify-center gap-1 cursor-pointer"
                :class="payForm.method === ch.id ? 'border-primary bg-primary-container text-primary' : 'border-border-card bg-surface-dim text-on-surface-variant'"
              >
                <span class="material-symbols-outlined text-[14px]">{{ ch.icon }}</span>
                <span>{{ ch.shortLabel }}</span>
              </button>
            </div>
          </div>
          <div>
            <label class="block font-bold uppercase text-on-surface-variant mb-1">Amount (ZMW)</label>
            <input v-model="payForm.amount" type="text" inputmode="decimal" required class="w-full px-3 py-2 rounded-xl bg-surface-dim border border-border-card text-sm font-data-mono font-bold text-on-surface" />
          </div>
        </div>
        <div class="flex justify-end gap-2 pt-2 border-t border-border-card">
          <button type="button" @click="isPayModalOpen = false" class="btn-pill-outline text-xs cursor-pointer">Cancel</button>
          <button type="submit" class="btn-pill-primary text-xs cursor-pointer">Record &amp; Issue QR Receipt</button>
        </div>
      </form>
    </div>

    <!-- Real Official QR Receipt Modal -->
    <ReceiptVoucherModal
      :is-open="Boolean(selectedReceipt)"
      :receipt="selectedReceipt"
      :property-name="activeProperty.name"
      :property-city="`${activeProperty.city}, Zambia`"
      @close="selectedReceipt = null"
    />

    <!-- Interactive Playground Tutorial Animation (Auto-plays on setup, replayable via "?" button) -->
    <PlaygroundTutorialModal
      :is-open="isTutorialOpen"
      :is-replay="isTutorialReplay"
      @close="closeTutorial"
      @step-change="handleTutorialStepChange"
      @preview-preset="handleTutorialPreviewPreset"
    />
  </div>
</template>
