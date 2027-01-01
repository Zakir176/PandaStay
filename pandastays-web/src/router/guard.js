/**
 * Pure route-guard decision logic (no Vue / Supabase imports so it is unit-testable).
 * Returns null to allow, or a vue-router location to redirect to.
 *
 * Role & accountStatus come only from the database (see lib/auth.js).
 * - A null role means the account has no admin, landlord, staff, or tenant row.
 * - A landlord (or property staff member) whose accountStatus is 'on_hold' or 'suspended'
 *   is redirected to /account-held.
 * - A signed-in receptionist/manager ('staff') lands on /app/pos and is blocked from
 *   owner-only routes (/app/staff, /app/settings, /app/playground, etc.).
 */
const STAFF_BLOCKED_PATHS = [
  '/app/staff',
  '/app/settings',
  '/app/business-cards',
  '/app/playground',
  '/app/tenants',
  '/app/leases',
  '/app/deposits'
]

const HOUSEKEEPING_ALLOWED_PATHS = [
  '/app/rooms',
  '/app/maintenance'
]

function isHousekeepingAllowedTarget(to) {
  const p = String(to?.path || '')
  return HOUSEKEEPING_ALLOWED_PATHS.some((allowed) => p === allowed || p.startsWith(`${allowed}/`))
}

function defaultStaffHome(staffRole) {
  return staffRole === 'housekeeping' ? '/app/rooms' : '/app/pos'
}

function isOwnerOnlyTarget(to) {
  if (!to) return false
  if (to.meta?.ownerOnly) return true
  if (Array.isArray(to.matched) && to.matched.some((r) => r.meta?.ownerOnly)) return true
  const p = String(to.path || '')
  return STAFF_BLOCKED_PATHS.some((blocked) => p === blocked || p.startsWith(`${blocked}/`))
}

export function resolveGuardRedirect({
  requiresRole,
  isAuthenticated,
  currentRole,
  staffRole = 'receptionist',
  accountStatus = 'active',
  to
}) {
  const staffHome = defaultStaffHome(staffRole)
  const isHeldLandlord =
    currentRole === 'landlord' && (accountStatus === 'on_hold' || accountStatus === 'suspended')
  const isHeldStaff =
    currentRole === 'staff' && (accountStatus === 'on_hold' || accountStatus === 'suspended')

  if (!requiresRole) {
    // Pending page is only meaningful for signed-in users without a role
    if (to?.name === 'AccountPending') {
      if (!isAuthenticated) return { path: '/', query: { auth_required: '1' } }
      if (currentRole === 'superadmin') return { path: '/admin' }
      if (isHeldLandlord || isHeldStaff) return { path: '/account-held' }
      if (currentRole === 'landlord') return { path: '/app' }
      if (currentRole === 'staff') return { path: staffHome }
      if (currentRole === 'tenant') return { path: '/tenant/portal' }
    }

    // AccountHeld page is only meaningful for held/suspended landlords or suspended staff
    if (to?.name === 'AccountHeld') {
      if (!isAuthenticated) return { path: '/', query: { auth_required: '1' } }
      if (currentRole === 'superadmin') return { path: '/admin' }
      if (currentRole === 'tenant') return { path: '/tenant/portal' }
      if (currentRole === 'landlord' && !isHeldLandlord) return { path: '/app' }
      if (currentRole === 'staff' && !isHeldStaff) return { path: staffHome }
      if (!currentRole) return { path: '/account-pending' }
    }

    return null
  }

  if (!isAuthenticated) {
    return { path: '/', query: { auth_required: '1' } }
  }

  if (!currentRole) {
    return { path: '/account-pending' }
  }

  // Enforce landlord / staff account hold / suspension across all /app routes
  if (requiresRole === 'landlord' && (isHeldLandlord || isHeldStaff)) {
    return { path: '/account-held' }
  }

  // Superadmin isolation & routing
  if (requiresRole === 'superadmin') {
    if (currentRole === 'superadmin') return null
    if (isHeldLandlord || isHeldStaff) return { path: '/account-held' }
    if (currentRole === 'landlord') return { path: '/app', query: { restricted: 'superadmin_only' } }
    if (currentRole === 'staff') return { path: staffHome, query: { restricted: 'superadmin_only' } }
    if (currentRole === 'tenant') return { path: '/tenant/portal', query: { restricted: 'superadmin_only' } }
    return { path: '/account-pending' }
  }

  if (currentRole === 'superadmin' && requiresRole !== 'superadmin') {
    return { path: '/admin' }
  }

  if (requiresRole === 'landlord' && currentRole === 'tenant') {
    return { path: '/tenant/portal', query: { restricted: 'landlord_only' } }
  }

  if (requiresRole === 'tenant' && currentRole === 'landlord') {
    return isHeldLandlord
      ? { path: '/account-held' }
      : { path: '/app', query: { restricted: 'tenant_only' } }
  }

  if (requiresRole === 'tenant' && currentRole === 'staff') {
    return isHeldStaff
      ? { path: '/account-held' }
      : { path: staffHome, query: { restricted: 'tenant_only' } }
  }

  // Property Staff (Receptionist / Manager / Housekeeping) RBAC inside /app
  if (requiresRole === 'landlord' && currentRole === 'staff') {
    if (staffRole === 'housekeeping') {
      if (!isHousekeepingAllowedTarget(to)) {
        return { path: '/app/rooms', query: { restricted: 'housekeeping_only' } }
      }
      return null
    }
    if (isOwnerOnlyTarget(to)) {
      return { path: '/app/pos', query: { restricted: 'owner_only' } }
    }
    return null
  }

  if (currentRole !== requiresRole) {
    return { path: '/account-pending' }
  }

  return null
}
