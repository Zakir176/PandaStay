import { ref, computed } from 'vue'
import { supabase } from './supabaseClient.js'
import { syncWithSupabase } from './store.js'

// Global Auth State
const currentUser = ref(null)
const currentRole = ref(null) // 'superadmin' | 'landlord' | 'tenant' | null
const accountStatus = ref('active') // 'active' | 'on_hold' | 'suspended' | 'pending_approval'
const userProfile = ref(null)
const isLoading = ref(false)
const authError = ref(null)

let authInitPromise = null

// Load profile from platform_admins, landlords, or tenants table (strict role verification from DB)
const loadProfile = async (user) => {
  if (!user) {
    userProfile.value = null
    currentRole.value = null
    accountStatus.value = 'active'
    return
  }

  try {
    const metaRole = user.user_metadata?.role

    // 0. Check if user is a verified platform superadmin in public.platform_admins
    try {
      let { data: adminRow } = await supabase
        .from('platform_admins')
        .select('*')
        .eq('user_id', user.id)
        .maybeSingle()

      if (!adminRow && user.email) {
        const { data: adminByEmail } = await supabase
          .from('platform_admins')
          .select('*')
          .ilike('email', user.email)
          .maybeSingle()
        if (adminByEmail) adminRow = adminByEmail
      }

      if (adminRow) {
        currentRole.value = 'superadmin'
        accountStatus.value = 'active'
        userProfile.value = {
          id: user.id,
          name: adminRow.name || 'Platform Owner',
          email: adminRow.email || user.email,
          role: 'superadmin'
        }
        return
      }
    } catch {}

    // 1. If metadata explicitly declares tenant, prioritize tenant lookup
    if (metaRole === 'tenant') {
      // Check if tenant row exists by matching email first (safe across database schema variations)
      if (user.email) {
        const { data: emailMatches } = await supabase
          .from('tenants')
          .select('*')
          .ilike('email', user.email)

        if (emailMatches && emailMatches.length > 0) {
          currentRole.value = 'tenant'
          userProfile.value = {
            ...emailMatches[0],
            role: 'tenant',
            tenantRecords: emailMatches
          }
          return
        }
      }

      try {
        await supabase.rpc('link_tenant_profile')
      } catch {}

      try {
        const { data: tenantRows } = await supabase
          .from('tenants')
          .select('*')
          .eq('auth_user_id', user.id)

        if (tenantRows && tenantRows.length > 0) {
          currentRole.value = 'tenant'
          userProfile.value = { 
            ...tenantRows[0], 
            role: 'tenant',
            tenantRecords: tenantRows
          }
          return
        }
      } catch {}

      // No tenant rows linked yet: account pending (metadata never grants access)
      currentRole.value = null
      userProfile.value = { id: user.id, email: user.email, role: null, pendingHint: 'tenant' }
      return
    }

    // 2. Check if user is a registered landlord in the database
    let { data: landlord } = await supabase
      .from('landlords')
      .select('*')
      .eq('id', user.id)
      .maybeSingle()

    // Fall back to matching by email (e.g. if auth user ID was assigned dynamically from remote Supabase)
    if (!landlord && user.email) {
      const { data: landlordByEmail } = await supabase
        .from('landlords')
        .select('*')
        .ilike('email', user.email)
        .maybeSingle()
      if (landlordByEmail) {
        landlord = landlordByEmail
      }
    }

    if (landlord) {
      currentRole.value = 'landlord'
      accountStatus.value = landlord.account_status || 'active'
      userProfile.value = { ...landlord, role: 'landlord' }
      return
    }

    // 3. Next check if user is linked to one or more tenant records
    if (user.email) {
      const { data: emailMatches } = await supabase
        .from('tenants')
        .select('*')
        .ilike('email', user.email)

      if (emailMatches && emailMatches.length > 0) {
        currentRole.value = 'tenant'
        userProfile.value = {
          ...emailMatches[0],
          role: 'tenant',
          tenantRecords: emailMatches
        }
        return
      }
    }

    try {
      await supabase.rpc('link_tenant_profile')
    } catch {}

    try {
      const { data: tenantRows } = await supabase
        .from('tenants')
        .select('*')
        .eq('auth_user_id', user.id)

      if (tenantRows && tenantRows.length > 0) {
        currentRole.value = 'tenant'
        userProfile.value = { 
          ...tenantRows[0], 
          role: 'tenant',
          tenantRecords: tenantRows
        }
        return
      }
    } catch {}

    // No landlord row, no tenant rows: role comes only from the database.
    // user_metadata.role is user-editable and may only choose which pending message to show.
    currentRole.value = null
    userProfile.value = {
      id: user.id,
      email: user.email,
      role: null,
      pendingHint: metaRole === 'tenant' ? 'tenant' : 'landlord'
    }
  } catch (err) {
    console.warn('Error loading profile from DB:', err)
  }
}

// Initialize session and listener (Supabase session is the single source of truth)
export const initAuth = () => {
  if (!authInitPromise) {
    authInitPromise = (async () => {
      try {
        isLoading.value = true
        const { data: { session }, error } = await supabase.auth.getSession()
        if (session?.user && !error) {
          currentUser.value = session.user
          await loadProfile(session.user)
        } else {
          currentUser.value = null
          currentRole.value = null
          userProfile.value = null
        }

        supabase.auth.onAuthStateChange(async (event, session) => {
          if (session?.user) {
            currentUser.value = session.user
            await loadProfile(session.user)
          } else {
            currentUser.value = null
            currentRole.value = null
            userProfile.value = null
          }
          await syncWithSupabase()
        })
      } catch (err) {
        console.warn('Auth initialization warning:', err)
        currentUser.value = null
        currentRole.value = null
        userProfile.value = null
      } finally {
        isLoading.value = false
      }
    })()
  }
  return authInitPromise
}

export const useAuth = () => {
  const isAuthenticated = computed(() => Boolean(currentUser.value))

  // 1. Sign In with Email & Password (Strictly Supabase)
  const signInWithPassword = async (email, password) => {
    isLoading.value = true
    authError.value = null
    try {
      const { data, error } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password
      })

      if (error || !data?.user) {
        authError.value = error?.message || 'Invalid login credentials'
        return { success: false, error: authError.value }
      }

      currentUser.value = data.user
      await loadProfile(data.user)
      return { success: true, user: data.user }
    } catch (err) {
      authError.value = err.message || 'Invalid login credentials'
      return { success: false, error: authError.value }
    } finally {
      isLoading.value = false
    }
  }

  // 2. Sign Up with Email, Password & Role Metadata (Strictly Supabase)
  const signUp = async ({ email, password, name, phone, role = 'landlord' }) => {
    isLoading.value = true
    authError.value = null
    try {
      const { data, error } = await supabase.auth.signUp({
        email: email.trim(),
        password,
        options: {
          data: {
            name,
            phone,
            role
          }
        }
      })

      if (error) {
        const isRateLimit = error.status === 429 ||
          error.code === 'over_email_send_rate_limit' ||
          error.message?.toLowerCase().includes('rate limit') ||
          error.message?.toLowerCase().includes('too many')

        if (isRateLimit) {
          authError.value = 'Too many attempts, please try again in a few minutes.'
        } else {
          authError.value = error.message || 'Failed to create account'
        }
        return { success: false, error: authError.value }
      }

      if (!data?.user) {
        authError.value = 'Failed to create user account'
        return { success: false, error: authError.value }
      }

      currentUser.value = data.user
      await loadProfile(data.user)
      return { success: true, user: data.user }
    } catch (err) {
      authError.value = err.message || 'Failed to create account'
      return { success: false, error: authError.value }
    } finally {
      isLoading.value = false
    }
  }

  // 3. Magic Link (Email OTP / Passwordless)
  const signInWithMagicLink = async (email) => {
    isLoading.value = true
    authError.value = null
    try {
      const { error } = await supabase.auth.signInWithOtp({
        email: email.trim(),
        options: {
          emailRedirectTo: typeof window !== 'undefined' ? window.location.origin : undefined
        }
      })
      if (error) throw error
      return { success: true, message: 'Magic link dispatched to your inbox!' }
    } catch (err) {
      authError.value = err.message || 'Failed to send magic link'
      return { success: false, error: authError.value }
    } finally {
      isLoading.value = false
    }
  }

  // 4. Sign Out
  const signOut = async () => {
    // Clear in-memory auth state immediately for instant UI response
    currentUser.value = null
    currentRole.value = null
    accountStatus.value = 'active'
    userProfile.value = null
    isLoading.value = true
    try {
      await supabase.auth.signOut().catch(() => {})
    } catch (err) {
      console.warn('Sign out warning:', err)
    } finally {
      isLoading.value = false
    }
  }

  const refreshProfile = async () => {
    if (currentUser.value) {
      await loadProfile(currentUser.value)
    }
  }

  return {
    currentUser,
    currentRole,
    accountStatus,
    userProfile,
    isLoading,
    authError,
    isAuthenticated,
    signInWithPassword,
    signUp,
    signInWithMagicLink,
    signOut,
    refreshProfile
  }
}
