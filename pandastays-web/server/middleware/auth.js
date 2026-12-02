import { supabase, supabaseAuthClient } from '../config/supabase.js'

function bearer(req) {
  const authHeader = req.headers.authorization || ''
  return authHeader.startsWith('Bearer ') ? authHeader.slice(7) : null
}

/**
 * Middleware: any valid Supabase session. Sets req.userId and req.userEmail.
 */
export async function requireUser(req, res, next) {
  const token = bearer(req)
  if (!token) {
    return res.status(401).json({ error: 'Missing Authorization bearer token' })
  }

  const { data, error } = await supabaseAuthClient.auth.getUser(token)
  const user = data?.user
  if (error || !user) {
    return res.status(401).json({ error: 'Invalid or expired session' })
  }

  req.userId = user.id
  req.userEmail = user.email || ''
  next()
}

/**
 * Middleware: valid session AND the caller has an active (non-held) landlords row.
 * Role and hold status are derived from the database, never from user-editable user_metadata.
 * Sets req.userId and req.landlordId.
 */
export async function requireLandlord(req, res, next) {
  await requireUser(req, res, async () => {
    let { data: landlord } = await supabase
      .from('landlords')
      .select('id, account_status, hold_reason')
      .eq('id', req.userId)
      .maybeSingle()

    if (!landlord && req.userEmail) {
      const { data: byEmail } = await supabase
        .from('landlords')
        .select('id, account_status, hold_reason')
        .ilike('email', req.userEmail)
        .maybeSingle()
      if (byEmail) landlord = byEmail
    }

    if (!landlord) {
      return res.status(403).json({ error: 'Landlord account required' })
    }

    if (landlord.account_status === 'on_hold' || landlord.account_status === 'suspended') {
      return res.status(403).json({
        success: false,
        code: 'ACCOUNT_ON_HOLD',
        error:
          landlord.hold_reason ||
          'Your landlord account is currently on hold. Please settle your monthly subscription to restore access.'
      })
    }

    req.landlordId = landlord.id
    next()
  })
}

/**
 * Middleware: valid session AND the caller is a verified platform superadmin
 * in public.platform_admins (never trusted from user_metadata).
 * Sets req.admin = { user_id, email, name }.
 */
export async function requireSuperAdmin(req, res, next) {
  await requireUser(req, res, async () => {
    let admin = null

    try {
      const { data: byId } = await supabase
        .from('platform_admins')
        .select('user_id, email, name')
        .eq('user_id', req.userId)
        .maybeSingle()
      if (byId) admin = byId

      if (!admin && req.userEmail) {
        const { data: byEmail } = await supabase
          .from('platform_admins')
          .select('user_id, email, name')
          .ilike('email', req.userEmail)
          .maybeSingle()
        if (byEmail) admin = byEmail
      }
    } catch (err) {
      console.warn('platform_admins lookup note:', err.message)
    }

    // Explicit dev-only email allow-list (never active in production)
    if (!admin && process.env.NODE_ENV === 'development' && process.env.SUPERADMIN_EMAILS && req.userEmail) {
      const devAllow = process.env.SUPERADMIN_EMAILS.split(',').map(e => e.trim().toLowerCase()).filter(Boolean)
      if (devAllow.includes(req.userEmail.toLowerCase())) {
        admin = { user_id: req.userId, email: req.userEmail, name: 'Platform Owner (Dev)' }
      }
    }

    if (!admin) {
      return res.status(403).json({ error: 'Superadmin privileges required' })
    }

    req.admin = admin
    next()
  })
}
