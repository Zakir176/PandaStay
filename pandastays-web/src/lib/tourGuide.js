import { reactive } from 'vue'
import { normalizePropertyType } from './propertyTerminology.js'

// Bump suffix whenever tour steps change significantly enough to re-show to users.
export const TOUR_STORAGE_PREFIX = 'pandastays_onboarded_v1'

export function resolveTourKey({ role = 'landlord', staffRole = 'receptionist', propertyType = 'boarding_house' } = {}) {
  if (role === 'tenant') return 'tenant'
  const mode = normalizePropertyType(propertyType)
  if (mode === 'hospitality') {
    if (role === 'staff') {
      return staffRole === 'housekeeping' ? 'hospitality_housekeeping' : 'hospitality_staff'
    }
    return 'hospitality_owner'
  }
  return mode === 'residential' ? 'residential_landlord' : 'boarding_landlord'
}

export function getTourStorageKey(userId, tourKey) {
  const safeUser = String(userId || 'guest').trim() || 'guest'
  const safeKey = String(tourKey || 'default').trim() || 'default'
  return `${TOUR_STORAGE_PREFIX}:${safeUser}:${safeKey}`
}

export function hasCompletedTour(userId, tourKey) {
  try {
    return localStorage.getItem(getTourStorageKey(userId, tourKey)) === 'true'
  } catch {
    return false
  }
}

export function markTourCompleted(userId, tourKey) {
  try {
    localStorage.setItem(getTourStorageKey(userId, tourKey), 'true')
  } catch {
    // ignore storage errors (private browsing / node tests)
  }
}

export function resetTourCompleted(userId, tourKey) {
  try {
    localStorage.removeItem(getTourStorageKey(userId, tourKey))
  } catch {
    // ignore
  }
}

/**
 * Pure step builder returning an interactive spotlight tour tailored to the
 * signed-in user's exact role and active property suite so every spotlight
 * selector and route is valid and permission-safe.
 */
export function buildTourSteps({
  role = 'landlord',
  staffRole = 'receptionist',
  propertyType = 'boarding_house',
  propertyName = ''
} = {}) {
  const labelName = propertyName ? ` ${propertyName}` : ' your property'
  const tourKey = resolveTourKey({ role, staffRole, propertyType })

  // ── 0. EXECUTIVE LODGE — HOUSEKEEPING STAFF TOUR ─────────────────────────
  if (tourKey === 'hospitality_housekeeping') {
    return [
      {
        id: 'hk_welcome',
        route: '/app/rooms',
        icon: 'cleaning_services',
        title: 'Welcome to Housekeeping Operations',
        content: `You're signed into the Housekeeping workspace for${labelName}. Here you can see which rooms need cleaning, mark rooms Clean & Ready, and log maintenance repairs.`
      },
      {
        id: 'hk_sidebar',
        route: '/app/rooms',
        targetSelector: '#tour-sidebar-nav',
        placement: 'right',
        needsSidebar: true,
        icon: 'menu_open',
        title: 'Housekeeping Navigation',
        content: 'Switch cleanly between the Live Room Status Board and Maintenance & Repairs.'
      },
      {
        id: 'hk_rooms',
        route: '/app/rooms',
        targetSelector: 'main',
        placement: 'bottom',
        icon: 'map',
        title: 'Room Status & Turnover Board',
        content: 'Click any dirty or inspected room on the Compound Map or Card Grid to flip it to Clean & Ready (or flag it for Maintenance).'
      },
      {
        id: 'hk_maintenance',
        route: '/app/maintenance',
        targetSelector: 'main',
        placement: 'bottom',
        icon: 'handyman',
        title: 'Maintenance & Repair Tickets',
        content: 'Spotted a leaking tap, AC issue, or broken bulb while cleaning? Report it here so property management can resolve it fast.'
      },
      {
        id: 'hk_done',
        route: '/app/rooms',
        icon: 'check_circle',
        title: 'Ready for Your Shift!',
        content: 'Click User Guide in the sidebar anytime to replay this quick walkthrough.'
      }
    ]
  }

  // ── 1. RESIDENT / STUDENT TENANT PORTAL TOUR ─────────────────────────────
  if (tourKey === 'tenant') {
    const isRes = normalizePropertyType(propertyType) === 'residential'
    return [
      {
        id: 'tenant_welcome',
        route: '/tenant/portal',
        icon: 'waving_hand',
        title: 'Welcome to Your PandaStays Portal',
        content: `Everything for your stay at${labelName} lives here — live rent balance, Mobile Money checkout, tamper-proof QR receipts, and maintenance requests. Let's take a quick 1-minute tour.`
      },
      {
        id: 'tenant_nav',
        route: '/tenant/portal',
        targetSelector: '#tour-tenant-nav',
        placement: 'bottom',
        icon: 'explore',
        title: 'Portal Navigation',
        content: `Switch anytime between ${isRes ? 'My Rental Unit' : 'My Room'}, Rent & Payments, Maintenance Tickets, and your Lease & House Rules.`
      },
      {
        id: 'tenant_pay',
        route: '/tenant/portal',
        targetSelector: '#tour-tenant-pay',
        placement: 'bottom',
        icon: 'point_of_sale',
        title: 'Quick Rent Payment',
        content: 'Tap Pay Rent anytime to view your exact outstanding balance and settle rent cleanly via MTN MoMo, Airtel Money, or Zamtel.'
      },
      {
        id: 'tenant_payments',
        route: '/tenant/payments',
        targetSelector: 'main',
        placement: 'bottom',
        icon: 'receipt_long',
        title: 'Rent Ledger & QR Receipts',
        content: 'Every cleared payment issues an official receipt with a scannable QR verification badge so you always have undeniable proof of payment.'
      },
      {
        id: 'tenant_maintenance',
        route: '/tenant/maintenance',
        targetSelector: 'main',
        placement: 'bottom',
        icon: 'handyman',
        title: 'Maintenance & Repairs',
        content: 'Report plumbing, electrical, or room issues in seconds and track live status updates directly from property management.'
      },
      {
        id: 'tenant_lease',
        route: '/tenant/lease',
        targetSelector: 'main',
        placement: 'bottom',
        icon: 'gavel',
        title: 'Lease Agreement & House Rules',
        content: 'Review your lease dates, monthly rent terms, security deposit status, and property rules whenever you need them.'
      },
      {
        id: 'tenant_done',
        route: '/tenant/portal',
        icon: 'check_circle',
        title: "You're All Set!",
        content: 'You can replay this interactive guide anytime from the help button or your profile menu in the top right.'
      }
    ]
  }

  // ── 2. EXECUTIVE LODGE POS — RECEPTIONIST / STAFF TOUR ─────────────────────
  if (tourKey === 'hospitality_staff') {
    return [
      {
        id: 'staff_welcome',
        route: '/app/pos',
        icon: 'concierge',
        title: 'Welcome to Executive Lodge POS',
        content: `You're signed into the Front Office Desk for${labelName}. This quick walkthrough shows how to check guests in, track room housekeeping, and close your daily shift cash-up cleanly.`
      },
      {
        id: 'staff_sidebar',
        route: '/app/pos',
        targetSelector: '#tour-sidebar-nav',
        placement: 'right',
        needsSidebar: true,
        icon: 'menu_open',
        title: 'Front Desk Navigation',
        content: 'Move between Today at a Glance, the Walk-In POS Desk, the 2.5D Room Status Board, Daily Cash-Up, and Maintenance.'
      },
      {
        id: 'staff_header',
        route: '/app/pos',
        targetSelector: '#tour-header-actions',
        placement: 'bottom',
        icon: 'tune',
        title: 'Quick Search (Ctrl+K) & Live Alerts',
        content: 'Search any guest or room instantly, review today’s departures and dirty-room alerts, or customize your accent color.'
      },
      {
        id: 'staff_pos',
        route: '/app/pos',
        targetSelector: 'main',
        placement: 'bottom',
        icon: 'point_of_sale',
        title: 'Walk-In & Phone Check-In Desk',
        content: 'Pick check-in/out dates to filter available rooms automatically (preventing double-bookings), capture guest details + Cash/MoMo payment, and print a scannable QR receipt immediately.'
      },
      {
        id: 'staff_rooms',
        route: '/app/rooms',
        targetSelector: 'main',
        placement: 'bottom',
        icon: 'map',
        title: 'Interactive Lodge Compound Map',
        content: 'Click any chalet or suite on the isometric map to inspect active guests, check out departures, or toggle rooms between Dirty, Clean, and Maintenance.'
      },
      {
        id: 'staff_cashup',
        route: '/app/financials',
        targetSelector: 'main',
        placement: 'bottom',
        icon: 'receipt_long',
        title: 'Shift Cash-Up & Receipt Audit',
        content: 'Every payment you record is stamped under your staff shift so handover totals by Cash, MoMo, and Bank match to the exact kwacha.'
      },
      {
        id: 'staff_done',
        route: '/app/pos',
        icon: 'check_circle',
        title: 'Ready for Your Shift!',
        content: 'Need a refresher later? Click User Guide in the bottom-left sidebar anytime to replay this tour.'
      }
    ]
  }

  // ── 3. EXECUTIVE LODGE POS — OWNER TOUR ──────────────────────────────────
  if (tourKey === 'hospitality_owner') {
    return [
      {
        id: 'hosp_welcome',
        route: '/app',
        icon: 'villa',
        title: 'Welcome to PandaStays Executive Suite',
        content: `Your Lodge POS command center for${labelName} is ready. Let's walk through occupancy telemetry, walk-in check-ins, the 2.5D compound map, and anti-leakage receptionist controls.`
      },
      {
        id: 'property_switcher',
        route: '/app',
        targetSelector: '#tour-property-switcher',
        placement: 'right',
        needsSidebar: true,
        icon: 'domain',
        title: 'Multi-Property Switcher',
        content: 'Manage multiple lodges, boarding houses, or rental properties from one login — switch workspaces or add new properties here.'
      },
      {
        id: 'sidebar_nav',
        route: '/app',
        targetSelector: '#tour-sidebar-nav',
        placement: 'right',
        needsSidebar: true,
        icon: 'menu_open',
        title: 'Executive Suite Navigation',
        content: 'Every lodge tool is organized here: Today at a Glance, Front Office POS, Isometric Room Map, Daily Shift Cash-Up, Staff RBAC, Maintenance, and Settings.'
      },
      {
        id: 'header_actions',
        route: '/app',
        targetSelector: '#tour-header-actions',
        placement: 'bottom',
        icon: 'tune',
        title: 'Command Bar & Live Alerts',
        content: 'Use Ctrl+K global search, check departure/housekeeping alerts, jump straight into Walk-In POS, or change your workspace color theme.'
      },
      {
        id: 'hosp_pos',
        route: '/app/pos',
        targetSelector: 'main',
        placement: 'bottom',
        icon: 'point_of_sale',
        title: 'Front Office POS Desk',
        content: 'Check in walk-in or phone guests with automatic overlap prevention, record Cash or MoMo payments, and print tamper-proof QR receipts.'
      },
      {
        id: 'hosp_rooms',
        route: '/app/rooms',
        targetSelector: 'main',
        placement: 'bottom',
        icon: 'map',
        title: '2.5D Isometric Lodge Compound Map',
        content: 'Add your chalets, suites, and nightly rack rates here. Click any building on the live estate map to inspect guests, trigger check-out, or flip housekeeping status.'
      },
      {
        id: 'hosp_financials',
        route: '/app/financials',
        targetSelector: 'main',
        placement: 'bottom',
        icon: 'receipt_long',
        title: 'Anti-Leakage Daily Cash-Up & Ledger',
        content: 'Audit every kwacha collected today broken down by Cash, MTN MoMo, Airtel Money, and by individual receptionist — plus export CSV/PDF reports.'
      },
      {
        id: 'hosp_staff',
        route: '/app/staff',
        targetSelector: 'main',
        placement: 'bottom',
        icon: 'badge',
        title: 'Staff & Receptionist Controls',
        content: 'Invite receptionists with locked-down permissions: they can check guests in and issue QR receipts, but can never delete stays, edit payments, or discount rack rates.'
      },
      {
        id: 'settings',
        route: '/app/settings',
        targetSelector: 'main',
        placement: 'bottom',
        icon: 'tune',
        title: 'Settings & Theme Studio',
        content: 'Configure payout details, WhatsApp reminder templates, and try the Interactive Theme & Sandbox Playground anytime.'
      },
      {
        id: 'done',
        route: '/app',
        icon: 'check_circle',
        title: "You're Ready to Run Your Lodge!",
        content: 'Start by adding your rooms on the Room Status Board, then run your first check-in. Click User Guide in the sidebar whenever you want to replay this tour.'
      }
    ]
  }

  // ── 4. BASIC SUITE — BOARDING HOUSE & RESIDENTIAL RENTALS TOUR ───────────
  const isRes = tourKey === 'residential_landlord'
  return [
    {
      id: 'welcome',
      route: '/app',
      icon: isRes ? 'home_work' : 'real_estate_agent',
      title: `Welcome to PandaStays${isRes ? ' Rentals' : ''}`,
      content: `Your operating system for${labelName} is ready! Let's take a quick guided tour of occupancy tracking, tenant onboarding, rent billing, and QR-verified receipts.`
    },
    {
      id: 'property_switcher',
      route: '/app',
      targetSelector: '#tour-property-switcher',
      placement: 'right',
      needsSidebar: true,
      icon: 'domain',
      title: 'Multi-Property Portfolio Switcher',
      content: 'Switch effortlessly between all your boarding houses, rental units, or lodges — or click Add Property to onboard another site.'
    },
    {
      id: 'sidebar_nav',
      route: '/app',
      targetSelector: '#tour-sidebar-nav',
      placement: 'right',
      needsSidebar: true,
      icon: 'menu_open',
      title: 'Workspace Navigation',
      content: `Access your Dashboard, ${isRes ? 'Rental Units' : 'Rooms & Bed-Spaces'}, Tenant Profiles, Financial Ledger, Maintenance, Leases, Deposits, and Settings from here.`
    },
    {
      id: 'header_actions',
      route: '/app',
      targetSelector: '#tour-header-actions',
      placement: 'bottom',
      icon: 'tune',
      title: 'Quick Tools, Alerts & Theme',
      content: 'Use Record Payment to log Cash or MoMo rent in one click, check live arrears & maintenance alerts, or switch your color palette.'
    },
    {
      id: 'primary_cta',
      route: '/app',
      targetSelector: '#tour-primary-cta',
      placement: 'bottom',
      icon: 'add_card',
      title: 'Record Any Rent Payment Fast',
      content: 'Log Cash, MTN MoMo, Airtel Money, Zamtel, or Bank Transfer payments here — FIFO rent allocation and a scannable QR receipt are generated automatically.'
    },
    {
      id: 'rooms',
      route: '/app/rooms',
      targetSelector: 'main',
      placement: 'bottom',
      icon: isRes ? 'apartment' : 'bed',
      title: isRes ? 'Rental Units & Occupancy Grid' : 'Rooms & Bed-Level Floorplans',
      content: isRes
        ? 'Add your houses or flats, set monthly rent, onboard tenants directly onto vacant units, or vacate and edit profiles in one click.'
        : 'Add rooms with individual bed-spaces, reserve beds for incoming students, onboard tenants, and see live paid vs. unpaid bed status at a glance.'
    },
    {
      id: 'tenants',
      route: '/app/tenants',
      targetSelector: 'main',
      placement: 'bottom',
      icon: 'group',
      title: 'Tenant Profiles & Directory',
      content: 'View every resident’s contact info, emergency guardian, lease timeline, and payment history — plus edit typos or vacate tenants cleanly.'
    },
    {
      id: 'financials',
      route: '/app/financials',
      targetSelector: 'main',
      placement: 'bottom',
      icon: 'receipt_long',
      title: 'Financial Ledger, Billing & QR Receipts',
      content: 'Generate monthly rent bills, add optional utility charges, export CSV/PDF ledgers, and print or share QR-verified payment receipts.'
    },
    {
      id: 'maintenance',
      route: '/app/maintenance',
      targetSelector: 'main',
      placement: 'bottom',
      icon: 'handyman',
      title: 'Maintenance, Leases & Deposits',
      content: 'Track tenant repair tickets, manage lease renewals, and audit security deposits held vs. refunded.'
    },
    {
      id: 'settings',
      route: '/app/settings',
      targetSelector: 'main',
      placement: 'bottom',
      icon: 'tune',
      title: 'Settings & Interactive Theme Studio',
      content: 'Configure WhatsApp reminder templates, payout details, and explore the zero-risk Interactive Playground anytime.'
    },
    {
      id: 'done',
      route: '/app',
      icon: 'check_circle',
      title: "You're All Set to Launch!",
      content: `Start by adding your first ${isRes ? 'rental unit' : 'room & bed-spaces'} under ${isRes ? 'Rental Units' : 'Rooms & Beds'}. You can replay this User Guide anytime from the bottom of the sidebar.`
    }
  ]
}

// Shared reactive singleton state (mirroring AgriSense-AI store.tour)
export const tourState = reactive({
  active: false,
  currentStep: 0,
  sidebarOpen: false,
  steps: [],
  tourKey: '',
  userId: '',
  toastMessage: ''
})

let toastTimer = null

export function showTourToast(message) {
  tourState.toastMessage = message
  if (toastTimer) clearTimeout(toastTimer)
  toastTimer = setTimeout(() => {
    if (tourState.toastMessage === message) {
      tourState.toastMessage = ''
    }
  }, 4200)
}

export function startOnboardingTour({
  userId = '',
  role = 'landlord',
  staffRole = 'receptionist',
  propertyType = 'boarding_house',
  propertyName = ''
} = {}) {
  const tourKey = resolveTourKey({ role, staffRole, propertyType })
  const steps = buildTourSteps({ role, staffRole, propertyType, propertyName })
  tourState.userId = userId || ''
  tourState.tourKey = tourKey
  tourState.steps = steps
  tourState.currentStep = 0
  tourState.sidebarOpen = false
  tourState.active = true
}

export function stopOnboardingTour(completed = false) {
  const uid = tourState.userId
  const key = tourState.tourKey
  tourState.active = false
  tourState.currentStep = 0
  tourState.sidebarOpen = false
  if (key) {
    markTourCompleted(uid, key)
  }
  if (completed) {
    showTourToast('Onboarding guide completed! Replay it anytime from the User Guide button.')
  }
}
