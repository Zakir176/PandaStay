/**
 * Pure route-guard decision logic (no Vue / Supabase imports so it is unit-testable).
 * Returns null to allow, or a vue-router location to redirect to.
 *
 * Role & accountStatus come only from the database (see lib/auth.js).
 * - A null role means the account has no admin, landlord, or tenant row.
 * - A landlord whose accountStatus is 'on_hold' or 'suspended' is redirected to /account-held.
 */
export function resolveGuardRedirect({
  requiresRole,
  isAuthenticated,
  currentRole,
  accountStatus = 'active',
  to
}) {
  const isHeldLandlord =
    currentRole === 'landlord' && (accountStatus === 'on_hold' || accountStatus === 'suspended')

  if (!requiresRole) {
    // Pending page is only meaningful for signed-in users without a role
    if (to?.name === 'AccountPending') {
      if (!isAuthenticated) return { path: '/', query: { auth_required: '1' } }
      if (currentRole === 'superadmin') return { path: '/admin' }
      if (isHeldLandlord) return { path: '/account-held' }
      if (currentRole === 'landlord') return { path: '/app' }
      if (currentRole === 'tenant') return { path: '/tenant/portal' }
    }

    // AccountHeld page is only meaningful for held/suspended landlords
    if (to?.name === 'AccountHeld') {
      if (!isAuthenticated) return { path: '/', query: { auth_required: '1' } }
      if (currentRole === 'superadmin') return { path: '/admin' }
      if (currentRole === 'tenant') return { path: '/tenant/portal' }
      if (currentRole === 'landlord' && !isHeldLandlord) return { path: '/app' }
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

  // Enforce landlord account hold / suspension across all /app routes
  if (requiresRole === 'landlord' && isHeldLandlord) {
    return { path: '/account-held' }
  }

  // Superadmin isolation & routing
  if (requiresRole === 'superadmin') {
    if (currentRole === 'superadmin') return null
    if (isHeldLandlord) return { path: '/account-held' }
    if (currentRole === 'landlord') return { path: '/app', query: { restricted: 'superadmin_only' } }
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

  if (currentRole !== requiresRole) {
    return { path: '/account-pending' }
  }

  return null
}
