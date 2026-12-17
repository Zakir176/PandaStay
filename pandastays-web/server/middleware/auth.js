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
 * Helper: resolves whether a user is the owning landlord OR an active property_staff member
 * for a given propertyId. Also enforces that the owning landlord's account is not on_hold/suspended.
 */
export async function resolvePropertyAccess(userId, userEmail, propertyId) {
  if (!propertyId) {
    return { ok: false, status: 400, error: 'property_id is required' }
  }

  const { data: property, error: propErr } = await supabase
    .from('properties')
    .select('id, landlord_id, name, property_type')
    .eq('id', propertyId)
    .maybeSingle()

  if (propErr || !property) {
    return { ok: false, status: 404, error: 'Property not found' }
  }

  const { data: owner } = await supabase
    .from('landlords')
    .select('id, email, account_status, hold_reason')
    .eq('id', property.landlord_id)
    .maybeSingle()

  if (!owner) {
    return { ok: false, status: 403, error: 'Property owner record missing' }
  }

  if (owner.account_status === 'on_hold' || owner.account_status === 'suspended') {
    return {
      ok: false,
      status: 403,
      code: 'ACCOUNT_ON_HOLD',
      error:
        owner.hold_reason ||
        'This property account is currently on hold. Please contact the property owner.'
    }
  }

  const isOwner =
    owner.id === userId ||
    (userEmail && owner.email && owner.email.toLowerCase() === userEmail.toLowerCase())

  if (isOwner) {
    return {
      ok: true,
      property,
      landlordId: owner.id,
      staffRole: 'owner',
      staffMember: null
    }
  }

  // Check active property_staff membership (by auth_user_id first, then verified email)
  let { data: staff } = await supabase
    .from('property_staff')
    .select('id, property_id, landlord_id, auth_user_id, name, email, role, status')
    .eq('property_id', property.id)
    .eq('auth_user_id', userId)
    .maybeSingle()

  if (!staff && userEmail) {
    const { data: byEmail } = await supabase
      .from('property_staff')
      .select('id, property_id, landlord_id, auth_user_id, name, email, role, status')
      .eq('property_id', property.id)
      .ilike('email', userEmail)
      .maybeSingle()

    if (byEmail) {
      staff = byEmail
      if (!byEmail.auth_user_id) {
        await supabase
          .from('property_staff')
          .update({ auth_user_id: userId })
          .eq('id', byEmail.id)
          .is('auth_user_id', null)
      }
    }
  }

  if (!staff || staff.status !== 'active') {
    return { ok: false, status: 403, error: 'Not authorized to access this property' }
  }

  return {
    ok: true,
    property,
    landlordId: owner.id,
    staffRole: staff.role || 'receptionist',
    staffMember: staff
  }
}

/**
 * Middleware: valid session AND caller is either the owning landlord OR an active
 * property_staff member for the target property (resolved from body/query/params,
 * or inferred from stay :id or :roomId).
 * Sets req.propertyId, req.property, req.landlordId, req.staffRole ('owner' | 'manager' | 'receptionist').
 */
export async function requirePropertyAccess(req, res, next) {
  await requireUser(req, res, async () => {
    try {
      let propertyId =
        req.body?.property_id || req.query?.property_id || req.params?.propertyId || null

      if (!propertyId && req.params?.roomId) {
        const { data: room } = await supabase
          .from('rooms')
          .select('property_id')
          .eq('id', req.params.roomId)
          .maybeSingle()
        propertyId = room?.property_id || null
      }

      if (!propertyId && req.params?.id) {
        const { data: stay } = await supabase
          .from('stays')
          .select('property_id')
          .eq('id', req.params.id)
          .maybeSingle()
        propertyId = stay?.property_id || null
      }

      if (!propertyId && req.params?.staffId) {
        const { data: staffRow } = await supabase
          .from('property_staff')
          .select('property_id')
          .eq('id', req.params.staffId)
          .maybeSingle()
        propertyId = staffRow?.property_id || null
      }

      const access = await resolvePropertyAccess(req.userId, req.userEmail, propertyId)
      if (!access.ok) {
        return res.status(access.status).json({
          success: false,
          ...(access.code ? { code: access.code } : {}),
          error: access.error
        })
      }

      req.propertyId = access.property.id
      req.property = access.property
      req.landlordId = access.landlordId
      req.staffRole = access.staffRole
      req.staffMember = access.staffMember
      next()
    } catch (err) {
      console.error('requirePropertyAccess error:', err)
      return res.status(500).json({ success: false, error: 'Failed to verify property access' })
    }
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
