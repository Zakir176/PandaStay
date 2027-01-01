import { createRouter, createWebHistory } from 'vue-router'
import { useAuth, initAuth } from '../lib/auth'
import { resolveGuardRedirect } from './guard'

// Lazy-loaded layouts & views for per-portal code-splitting (faster loads on Zambian 3G/4G)
const AppLayout = () => import('../layouts/AppLayout.vue')
const TenantLayout = () => import('../layouts/TenantLayout.vue')
const AdminLayout = () => import('../layouts/AdminLayout.vue')

const LandingPage = () => import('../views/LandingPage.vue')
const PublicVerification = () => import('../views/PublicVerification.vue')
const PrivacyPolicy = () => import('../views/PrivacyPolicy.vue')
const TermsOfService = () => import('../views/TermsOfService.vue')
const ContactPage = () => import('../views/ContactPage.vue')
const AccountPending = () => import('../views/AccountPending.vue')
const AccountHeld = () => import('../views/AccountHeld.vue')
const ResetPassword = () => import('../views/ResetPassword.vue')
const InteractivePlayground = () => import('../views/InteractivePlayground.vue')

const AdminDashboard = () => import('../views/AdminDashboard.vue')
const AdminLandlords = () => import('../views/AdminLandlords.vue')
const AdminSubscriptions = () => import('../views/AdminSubscriptions.vue')
const AdminReferrals = () => import('../views/AdminReferrals.vue')
const AdminAuditAndReviews = () => import('../views/AdminAuditAndReviews.vue')

const Dashboard = () => import('../views/Dashboard.vue')
const Rooms = () => import('../views/Rooms.vue')
const Financials = () => import('../views/Financials.vue')
const Maintenance = () => import('../views/Maintenance.vue')
const Leases = () => import('../views/Leases.vue')
const Deposits = () => import('../views/Deposits.vue')
const Tenants = () => import('../views/Tenants.vue')
const TenantProfile = () => import('../views/TenantProfile.vue')
const Settings = () => import('../views/Settings.vue')
const BusinessCardStudio = () => import('../views/BusinessCardStudio.vue')
const LodgePosDesk = () => import('../views/LodgePosDesk.vue')
const StaffManagement = () => import('../views/StaffManagement.vue')

const TenantPortal = () => import('../views/TenantPortal.vue')
const TenantPayments = () => import('../views/TenantPayments.vue')
const TenantMaintenance = () => import('../views/TenantMaintenance.vue')
const TenantLease = () => import('../views/TenantLease.vue')
const TenantCheckout = () => import('../views/TenantCheckout.vue')

const routes = [
  // ─── Public Landing Site ───
  {
    path: '/',
    name: 'Landing',
    component: LandingPage
  },

  // ─── Landlord Portal Live Interactive Playground & Theme Studio (Authenticated Landlords) ───
  {
    path: '/app/playground',
    name: 'InteractivePlayground',
    component: InteractivePlayground,
    meta: { role: 'landlord', ownerOnly: true }
  },
  {
    path: '/playground',
    redirect: '/app/playground'
  },

  // ─── Public Scannable Verification Route (Zero Auth Required) ───
  {
    path: '/verify/:id',
    name: 'PublicVerification',
    component: PublicVerification
  },

  // ─── Public Legal & Contact Pages (Required for Gateway Compliance) ───
  {
    path: '/privacy',
    name: 'PrivacyPolicy',
    component: PrivacyPolicy
  },
  {
    path: '/terms',
    name: 'TermsOfService',
    component: TermsOfService
  },
  {
    path: '/contact',
    name: 'ContactPage',
    component: ContactPage
  },

  // ─── Signed-in users with no landlord row and no tenant rows ───
  {
    path: '/account-pending',
    name: 'AccountPending',
    component: AccountPending
  },

  // ─── Held / Suspended Landlord Notice Screen ───
  {
    path: '/account-held',
    name: 'AccountHeld',
    component: AccountHeld
  },

  // ─── Public Password Reset Completion Screen ───
  {
    path: '/reset-password',
    name: 'ResetPassword',
    component: ResetPassword
  },

  // ─── Superadmin Command Center (Founder-Only Platform Authority) ───
  {
    path: '/admin',
    component: AdminLayout,
    meta: { role: 'superadmin' },
    children: [
      {
        path: '',
        name: 'AdminDashboard',
        component: AdminDashboard,
        meta: { role: 'superadmin' }
      },
      {
        path: 'landlords',
        name: 'AdminLandlords',
        component: AdminLandlords,
        meta: { role: 'superadmin' }
      },
      {
        path: 'subscriptions',
        name: 'AdminSubscriptions',
        component: AdminSubscriptions,
        meta: { role: 'superadmin' }
      },
      {
        path: 'referrals',
        name: 'AdminReferrals',
        component: AdminReferrals,
        meta: { role: 'superadmin' }
      },
      {
        path: 'reviews',
        name: 'AdminAuditAndReviews',
        component: AdminAuditAndReviews,
        meta: { role: 'superadmin' }
      }
    ]
  },

  // ─── Landlord Operations Portal (Dedicated to Property Owners & Managers) ───
  {
    path: '/app',
    component: AppLayout,
    meta: { role: 'landlord' },
    children: [
      {
        path: '',
        name: 'Dashboard',
        component: Dashboard,
        meta: { role: 'landlord' }
      },
      {
        path: 'rooms',
        name: 'Rooms',
        component: Rooms,
        meta: { role: 'landlord' }
      },
      {
        path: 'pos',
        name: 'LodgePosDesk',
        component: LodgePosDesk,
        meta: { role: 'landlord' }
      },
      {
        path: 'staff',
        name: 'StaffManagement',
        component: StaffManagement,
        meta: { role: 'landlord', ownerOnly: true }
      },
      {
        path: 'financials',
        name: 'Financials',
        component: Financials,
        meta: { role: 'landlord' }
      },
      {
        path: 'maintenance',
        name: 'Maintenance',
        component: Maintenance,
        meta: { role: 'landlord' }
      },
      {
        path: 'leases',
        name: 'Leases',
        component: Leases,
        meta: { role: 'landlord', ownerOnly: true }
      },
      {
        path: 'deposits',
        name: 'Deposits',
        component: Deposits,
        meta: { role: 'landlord', ownerOnly: true }
      },
      {
        path: 'tenants',
        name: 'Tenants',
        component: Tenants,
        meta: { role: 'landlord', ownerOnly: true }
      },
      {
        path: 'tenants/:id',
        name: 'TenantProfile',
        component: TenantProfile,
        meta: { role: 'landlord', ownerOnly: true }
      },
      {
        path: 'business-cards',
        name: 'BusinessCardStudio',
        component: BusinessCardStudio,
        meta: { role: 'landlord', ownerOnly: true }
      },
      {
        path: 'settings',
        name: 'Settings',
        component: Settings,
        meta: { role: 'landlord', ownerOnly: true }
      }
    ]
  },

  // ─── Student Resident Portal (Dedicated to Tenants & Boarding Students) ───
  {
    path: '/tenant',
    component: TenantLayout,
    meta: { role: 'tenant' },
    children: [
      {
        path: '',
        redirect: '/tenant/portal'
      },
      {
        path: 'portal',
        name: 'TenantPortal',
        component: TenantPortal,
        meta: { role: 'tenant' }
      },
      {
        path: 'payments',
        name: 'TenantPayments',
        component: TenantPayments,
        meta: { role: 'tenant' }
      },
      {
        path: 'maintenance',
        name: 'TenantMaintenance',
        component: TenantMaintenance,
        meta: { role: 'tenant' }
      },
      {
        path: 'lease',
        name: 'TenantLease',
        component: TenantLease,
        meta: { role: 'tenant' }
      },
      {
        path: 'checkout',
        name: 'TenantCheckout',
        component: TenantCheckout,
        meta: { role: 'tenant' }
      }
    ]
  },

  // ─── Quick Pay Alias ───
  {
    path: '/pay',
    redirect: '/tenant/checkout'
  },

  // ─── Fallback Catch-All ───
  {
    path: '/:pathMatch(.*)*',
    redirect: '/'
  }
]

const router = createRouter({
  history: createWebHistory(),
  routes,
  scrollBehavior(to) {
    if (to.hash) {
      return { el: to.hash, behavior: 'smooth' }
    }
    return { top: 0, behavior: 'smooth' }
  }
})

// Route Navigation Guard: Enforce Real Authentication, Role Isolation & Account Hold
router.beforeEach(async (to, from, next) => {
  await initAuth()
  const { currentRole, staffRole, accountStatus, isAuthenticated } = useAuth()
  const requiresRole = to.matched.find(record => record.meta?.role)?.meta?.role

  const redirect = resolveGuardRedirect({
    requiresRole,
    isAuthenticated: isAuthenticated.value,
    currentRole: currentRole.value,
    staffRole: staffRole.value,
    accountStatus: accountStatus.value,
    to
  })
  if (redirect) return next(redirect)

  next()
})

export default router
