import { supabase } from '../lib/supabaseClient'
import { normalizePropertyType, formatNewSpaceLabel } from '../lib/propertyTerminology.js'
import { isSafeLogoUrl, saveCachedPropertyBranding } from '../lib/propertyBranding.js'

/**
 * Property & Inventory Data Service
 * Handles CRUD operations for Properties, Rooms, and Bed-Spaces.
 */

export const propertyService = {
  /**
   * Fetch all properties for current landlord
   */
  async getProperties() {
    const { data, error } = await supabase.from('properties').select('*')
    if (error) throw error
    return data || []
  },

  /**
   * Fetch landlord profile by ID
   */
  async getLandlord(landlordId) {
    const { data, error } = await supabase
      .from('landlords')
      .select('*')
      .eq('id', landlordId)
    if (error) throw error
    return data?.[0] || null
  },

  /**
   * Create a new property for the authenticated landlord
   */
  async createProperty(landlordId, { name, address, propertyType = 'boarding_house' }) {
    const cleanName = typeof name === 'string' ? name.trim() : ''
    const cleanAddress = typeof address === 'string' ? address.trim() : ''
    const normalizedType = normalizePropertyType(propertyType)

    if (!landlordId) throw new Error('Authenticated landlord account is required.')
    if (!cleanName) throw new Error('Property name is required.')
    if (!cleanAddress) throw new Error('Property address is required.')

    const newProperty = {
      id: crypto.randomUUID ? crypto.randomUUID() : `prop-${Date.now()}`,
      landlord_id: landlordId,
      name: cleanName,
      address: cleanAddress,
      property_type: normalizedType
    }

    let { data: inserted, error } = await supabase
      .from('properties')
      .insert(newProperty)
      .select()
      .single()

    // Graceful fallback if the additive property_type column has not been migrated yet
    if (error && /property_type/i.test(String(error.message || ''))) {
      const { property_type, ...legacyRow } = newProperty
      const retry = await supabase.from('properties').insert(legacyRow).select().single()
      inserted = retry.data ? { ...retry.data, property_type: normalizedType } : null
      error = retry.error
    }

    if (error) throw error
    return inserted
  },

  /**
   * Update an existing property's name, address, or property_type
   */
  async updateProperty(propertyId, { name, address, propertyType = null }) {
    const cleanName = typeof name === 'string' ? name.trim() : ''
    const cleanAddress = typeof address === 'string' ? address.trim() : ''
    if (!cleanName) throw new Error('Property name is required.')
    if (!cleanAddress) throw new Error('Property address is required.')

    const patch = { name: cleanName, address: cleanAddress }
    if (propertyType) {
      patch.property_type = normalizePropertyType(propertyType)
    }

    let { data, error } = await supabase
      .from('properties')
      .update(patch)
      .eq('id', propertyId)
      .select()
      .single()

    if (error && /property_type/i.test(String(error.message || ''))) {
      const retry = await supabase
        .from('properties')
        .update({ name: cleanName, address: cleanAddress })
        .eq('id', propertyId)
        .select()
        .single()
      data = retry.data
      error = retry.error
    }

    if (error) throw error
    return data
  },

  /**
   * Update a property's custom logo, receipt logo toggle, or business card configuration
   */
  async updatePropertyBranding(propertyId, { logo_url, use_custom_receipt_logo, business_card_config } = {}) {
    if (!propertyId) throw new Error('Active property is required.')
    const patch = {}
    if (logo_url !== undefined) {
      if (logo_url === null || logo_url === '') {
        patch.logo_url = null
      } else if (isSafeLogoUrl(logo_url)) {
        patch.logo_url = logo_url.trim()
      } else {
        throw new Error('Invalid logo format. Upload an image file or provide an https:// logo URL.')
      }
    }
    if (typeof use_custom_receipt_logo === 'boolean') {
      patch.use_custom_receipt_logo = use_custom_receipt_logo
    }
    if (business_card_config !== undefined && business_card_config && typeof business_card_config === 'object') {
      patch.business_card_config = business_card_config
    }

    saveCachedPropertyBranding(propertyId, patch)

    const { data, error } = await supabase
      .from('properties')
      .update(patch)
      .eq('id', propertyId)
      .select()
      .single()

    // Graceful fallback if additive branding columns have not been applied to an older DB yet
    if (error && /(logo_url|use_custom_receipt_logo|business_card_config)/i.test(String(error.message || ''))) {
      return { id: propertyId, ...patch, _cachedOnly: true }
    }

    if (error) throw error
    return data
  },

  /**
   * Ensure property exists for landlord; only creates one if explicit name & address are provided
   */
  async ensureProperty(landlordId, propertyData = null) {
    const { data: existing, error: fetchError } = await supabase
      .from('properties')
      .select('*')
      .eq('landlord_id', landlordId)
      .limit(1)

    if (fetchError) throw fetchError
    if (existing && existing.length > 0) {
      return existing[0]
    }

    if (propertyData?.name && propertyData?.address) {
      return this.createProperty(landlordId, propertyData)
    }

    throw new Error('Please create your property first before adding rooms or records.')
  },

  /**
   * Fetch rooms
   */
  async getRooms() {
    const { data, error } = await supabase.from('rooms').select('*')
    if (error) throw error
    return data || []
  },

  /**
   * Fetch bed spaces
   */
  async getBedSpaces() {
    const { data, error } = await supabase.from('bed_spaces').select('*')
    if (error) throw error
    return data || []
  },

  /**
   * Create new room (boarding house) or standalone unit/flat (residential)
   */
  async createRoom({ propertyId, roomNumber, capacity = 2, defaultRent = 2500, propertyType = 'boarding_house' }) {
    const normalizedType = normalizePropertyType(propertyType)
    const effectiveCapacity = normalizedType === 'residential' ? 1 : Math.max(1, Number(capacity) || 1)
    const roomId = crypto.randomUUID ? crypto.randomUUID() : `room-${Date.now()}`
    
    const { data: dbRoom, error: roomError } = await supabase.from('rooms').insert({
      id: roomId,
      property_id: propertyId,
      room_number: roomNumber,
      capacity: effectiveCapacity
    }).select().single()

    if (roomError) throw roomError

    const bedRecords = []
    for (let i = 0; i < effectiveCapacity; i++) {
      const label = formatNewSpaceLabel(roomNumber, i, normalizedType)
      const bedId = crypto.randomUUID ? crypto.randomUUID() : `bed-${Date.now()}-${i}`

      bedRecords.push({
        id: bedId,
        room_id: dbRoom?.id || roomId,
        label,
        rent_amount: Number(defaultRent),
        status: 'vacant'
      })
    }

    const { data: dbBeds, error: bedError } = await supabase
      .from('bed_spaces')
      .insert(bedRecords)
      .select()

    if (bedError) throw bedError

    return {
      room: dbRoom,
      beds: dbBeds || bedRecords
    }
  },

  /**
   * Update room capacity, number, and bed specs
   */
  updateRoom({ roomId, roomNumber, capacity }) {
    return supabase
      .from('rooms')
      .update({
        room_number: roomNumber,
        capacity: Number(capacity)
      })
      .eq('id', roomId)
      .select()
      .single()
      .then(({ data, error }) => {
        if (error) throw error
        return data
      })
  },

  /**
   * Update bed space label and rent
   */
  async updateBedSpace(bedId, { label, rent_amount }) {
    const { data, error } = await supabase
      .from('bed_spaces')
      .update({ label, rent_amount: Number(rent_amount) })
      .eq('id', bedId)
      .select()
      .single()

    if (error) throw error
    return data
  },

  /**
   * Delete room and its associated bed spaces
   */
  async deleteRoom(roomId) {
    await supabase.from('bed_spaces').delete().eq('room_id', roomId)
    const { error } = await supabase.from('rooms').delete().eq('id', roomId)
    if (error) throw error
    return true
  }
}
