import { ref, computed } from 'vue'
import { supabase } from './supabaseClient.js'
import { syncWithSupabase } from './store.js'
import { normalizeReferralCode } from './referralEngine.js'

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

// Translate raw Supabase/network errors into clear, human-readable messages
// (never leaks raw "{}" or opaque JSON payloads to the UI).
export function formatAuthError(error, fallback = 'Something went wrong. Please try again.') {
  const status = error?.status
  const code = String(error?.code || '').toLowerCase()
  const rawMsg = typeof error === 'string'
    ? error.trim()
    : typeof error?.message === 'string'
      ? error.message.trim()
      : ''

  const normalized = rawMsg.toLowerCase()
  const isOpaque = !rawMsg || rawMsg === '{}' || rawMsg === '[]' || rawMsg === '[object Object]'

  if (
    status === 429 ||
    code === 'over_email_send_rate_limit' ||
    normalized.includes('rate limit') ||
    normalized.includes('too many')
  ) {
    return 'Too many attempts. Please wait a few minutes and try again.'
  }

  if (
    normalized.includes('sending confirmation') ||
    normalized.includes('sending magic link') ||
    normalized.includes('sending recovery') ||
    normalized.includes('smtp')
  ) {
    return 'We could not send your verification email right now. Please try again shortly or contact PandaStays support.'
  }

  if (normalized.includes('invalid login credentials')) {
    return 'Incorrect email or password. Please check your details and try again.'
  }

  if (normalized.includes('email not confirmed')) {
    return 'Please confirm your email address using the link sent to your inbox before signing in.'
  }

  if (normalized.includes('user already registered') || normalized.includes('already been registered')) {
    return 'An account with this email already exists. Switch to Sign In to continue.'
  }

  if (normalized.includes('password should be at least')) {
    return 'Please choose a password that is at least 6 characters long.'
  }

  if (normalized.includes('failed to fetch') || normalized.includes('network')) {
    return 'Could not connect to the server. Please check your internet connection and try again.'
  }

  if (isOpaque) {
    if (status >= 500 || code === 'unexpected_failure') {
      return 'The authentication service hit a temporary error (such as email delivery). Please try again shortly.'
    }
    return fallback
  }

  return rawMsg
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
        authError.value = formatAuthError(error, 'Incorrect email or password. Please try again.')
        return { success: false, error: authError.value }
      }

      currentUser.value = data.user
      await loadProfile(data.user)
      return { success: true, user: data.user }
    } catch (err) {
      authError.value = formatAuthError(err, 'Unable to sign in right now. Please try again.')
      return { success: false, error: authError.value }
    } finally {
      isLoading.value = false
    }
  }

  // 2. Sign Up with Email, Password & Role Metadata (Strictly Supabase)
  const signUp = async ({ email, password, name, phone, role = 'landlord', referralCode = '' }) => {
    isLoading.value = true
    authError.value = null
    try {
      const cleanEmail = email.trim()
      const cleanRef = role === 'landlord' ? normalizeReferralCode(referralCode) : ''
      const redirectOrigin = typeof window !== 'undefined' ? window.location.origin : undefined
      const { data, error } = await supabase.auth.signUp({
        email: cleanEmail,
        password,
        options: {
          emailRedirectTo: redirectOrigin,
          data: {
            name: String(name || '').trim(),
            phone: String(phone || '').trim(),
            role,
            ...(cleanRef ? { referral_code: cleanRef } : {})
          }
        }
      })

      if (error) {
        authError.value = formatAuthError(error, 'Unable to create your account right now. Please try again.')
        return { success: false, error: authError.value }
      }

      if (!data?.user) {
        authError.value = 'Unable to create your account right now. Please try again.'
        return { success: false, error: authError.value }
      }

      // Supabase returns an empty identities array when email confirmation is on and the email already exists
      if (Array.isArray(data.user.identities) && data.user.identities.length === 0) {
        authError.value = 'An account with this email already exists. Switch to Sign In to continue.'
        return { success: false, error: authError.value }
      }

      // If email confirmation is required, Supabase returns user with session=null.
      // Do NOT mark the user authenticated or redirect until they confirm their email.
      if (!data.session) {
        currentUser.value = null
        currentRole.value = null
        userProfile.value = null
        return {
          success: true,
          user: data.user,
          requiresEmailConfirmation: true
        }
      }

      currentUser.value = data.user
      await loadProfile(data.user)

      // Brief retry in case the Postgres on_auth_user_created trigger just committed
      if (!currentRole.value) {
        await new Promise((r) => setTimeout(r, 350))
        await loadProfile(data.user)
      }

      return {
        success: true,
        user: data.user,
        requiresEmailConfirmation: false
      }
    } catch (err) {
      authError.value = formatAuthError(err, 'Unable to create your account right now. Please try again.')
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
      authError.value = formatAuthError(err, 'Could not send magic link right now. Please try again.')
      return { success: false, error: authError.value }
    } finally {
      isLoading.value = false
    }
  }

  // 3b. Request Password Reset Email
  const requestPasswordReset = async (email) => {
    isLoading.value = true
    authError.value = null
    try {
      const cleanEmail = String(email || '').trim()
      if (!cleanEmail) {
        authError.value = 'Please enter your email address first.'
        return { success: false, error: authError.value }
      }
      const redirectTo =
        typeof window !== 'undefined' ? `${window.location.origin}/reset-password` : undefined
      const { error } = await supabase.auth.resetPasswordForEmail(cleanEmail, { redirectTo })
      if (error) throw error
      return {
        success: true,
        message: `Password reset link sent to ${cleanEmail}. Check your inbox to set a new password.`
      }
    } catch (err) {
      authError.value = formatAuthError(err, 'Could not send a password reset email right now. Please try again.')
      return { success: false, error: authError.value }
    } finally {
      isLoading.value = false
    }
  }

  // 3c. Complete Password Reset (Update Password for active recovery session)
  const updatePassword = async (newPassword) => {
    isLoading.value = true
    authError.value = null
    try {
      const pwd = String(newPassword || '')
      if (pwd.length < 6) {
        authError.value = 'Please choose a password that is at least 6 characters long.'
        return { success: false, error: authError.value }
      }
      const { data, error } = await supabase.auth.updateUser({ password: pwd })
      if (error) throw error
      if (data?.user) {
        currentUser.value = data.user
        await loadProfile(data.user)
      }
      return { success: true, user: data?.user || null }
    } catch (err) {
      authError.value = formatAuthError(err, 'Could not update your password. Your reset link may have expired — request a new one.')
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
    requestPasswordReset,
    updatePassword,
    signOut,
    refreshProfile
  }
}
