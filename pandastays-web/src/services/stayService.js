import { supabase } from '../lib/supabaseClient.js'

const API_BASE_URL = (import.meta.env.VITE_API_URL || '').replace(/\/$/, '')

async function authHeaders() {
  const {
    data: { session }
  } = await supabase.auth.getSession()
  const headers = { 'Content-Type': 'application/json' }
  if (session?.access_token) {
    headers.Authorization = `Bearer ${session.access_token}`
  }
  return headers
}

async function apiJson(path, options = {}) {
  const headers = await authHeaders()
  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...options,
    headers: { ...headers, ...(options.headers || {}) }
  })
  const data = await response.json().catch(() => ({}))
  if (!response.ok) {
    const err = new Error(data?.error || `Request failed (${response.status})`)
    err.status = response.status
    err.code = data?.code || null
    throw err
  }
  return data
}

export const stayService = {
  async getStaysForProperty(propertyId) {
    if (!propertyId) return []
    const { data, error } = await supabase
      .from('stays')
      .select('*')
      .eq('property_id', propertyId)
      .order('created_at', { ascending: false })
    if (error) {
      if (/relation .*stays.* does not exist/i.test(String(error.message || ''))) return []
      throw error
    }
    return data || []
  },

  async getStaffForProperty(propertyId) {
    if (!propertyId) return []
    const { data, error } = await supabase
      .from('property_staff')
      .select('*')
      .eq('property_id', propertyId)
      .order('created_at', { ascending: false })
    if (error) {
      if (/relation .*property_staff.* does not exist/i.test(String(error.message || ''))) return []
      throw error
    }
    return data || []
  },

  async checkInGuest(payload) {
    return apiJson('/api/stays/check-in', {
      method: 'POST',
      body: JSON.stringify(payload)
    })
  },

  async recordStayPayment(stayId, payload) {
    return apiJson(`/api/stays/${encodeURIComponent(stayId)}/payment`, {
      method: 'POST',
      body: JSON.stringify(payload)
    })
  },

  async checkOutGuest(stayId) {
    return apiJson(`/api/stays/${encodeURIComponent(stayId)}/check-out`, {
      method: 'POST',
      body: JSON.stringify({})
    })
  },

  async updateRoomHousekeeping(roomId, housekeepingStatus) {
    return apiJson(`/api/stays/rooms/${encodeURIComponent(roomId)}/housekeeping`, {
      method: 'PATCH',
      body: JSON.stringify({ housekeeping_status: housekeepingStatus })
    })
  },

  async getDailyCashUp(propertyId, dateStr = '') {
    const params = new URLSearchParams({ property_id: propertyId })
    if (dateStr) params.set('date', dateStr)
    return apiJson(`/api/stays/cash-up?${params.toString()}`, { method: 'GET' })
  },

  async listStaff(propertyId) {
    const params = new URLSearchParams({ property_id: propertyId })
    return apiJson(`/api/stays/staff?${params.toString()}`, { method: 'GET' })
  },

  async addStaff(propertyId, { name, email, phone = '', role = 'receptionist' }) {
    return apiJson('/api/stays/staff', {
      method: 'POST',
      body: JSON.stringify({ property_id: propertyId, name, email, phone, role })
    })
  },

  async updateStaff(staffId, patch) {
    return apiJson(`/api/stays/staff/${encodeURIComponent(staffId)}`, {
      method: 'PATCH',
      body: JSON.stringify(patch)
    })
  },

  async deleteStaff(staffId) {
    return apiJson(`/api/stays/staff/${encodeURIComponent(staffId)}`, {
      method: 'DELETE'
    })
  },

  async createLodgeRoom(propertyId, { room_number, room_category = 'Standard', nightly_rate = 0, capacity = 2 }) {
    const { data, error } = await supabase
      .from('rooms')
      .insert({
        property_id: propertyId,
        room_number: String(room_number || '').trim(),
        room_category: String(room_category || 'Standard').trim(),
        nightly_rate: Number(nightly_rate || 0),
        capacity: Number(capacity || 2),
        housekeeping_status: 'clean'
      })
      .select()
      .single()

    if (error) throw error
    return data
  },

  async updateLodgeRoom(roomId, { room_number, room_category, nightly_rate, capacity }) {
    const patch = {}
    if (room_number !== undefined) patch.room_number = String(room_number).trim()
    if (room_category !== undefined) patch.room_category = String(room_category).trim()
    if (nightly_rate !== undefined) patch.nightly_rate = Number(nightly_rate)
    if (capacity !== undefined) patch.capacity = Number(capacity)

    const { data, error } = await supabase
      .from('rooms')
      .update(patch)
      .eq('id', roomId)
      .select()
      .single()

    if (error) throw error
    return data
  }
}
