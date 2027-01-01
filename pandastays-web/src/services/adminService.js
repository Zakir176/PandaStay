import { supabase } from '../lib/supabaseClient.js'
import {
  buildLandlordWhatsAppNudgeLink,
  exportPaymentsToCsv,
  openSubscriptionReceiptPrint,
  buildSubscriptionReceiptWhatsAppLink
} from '../lib/adminUtils.js'

const API_BASE = (import.meta.env.VITE_API_BASE_URL || '/api').replace(/\/$/, '')

async function authHeaders() {
  const { data: { session } } = await supabase.auth.getSession()
  const token = session?.access_token
  if (!token) {
    throw new Error('Authentication required. Please sign in again.')
  }
  return {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${token}`
  }
}

async function adminRequest(path, options = {}) {
  const headers = await authHeaders()
  const res = await fetch(`${API_BASE}/admin${path}`, {
    ...options,
    headers: {
      ...headers,
      ...(options.headers || {})
    }
  })

  let body = null
  try {
    body = await res.json()
  } catch {}

  if (!res.ok) {
    throw new Error(body?.error || `Admin request failed (HTTP ${res.status})`)
  }
  return body
}

export const adminService = {
  getOverview() {
    return adminRequest('/overview')
  },

  getLandlords() {
    return adminRequest('/landlords')
  },

  inspectLandlord(landlordId) {
    return adminRequest(`/landlords/${encodeURIComponent(landlordId)}/inspect`)
  },

  updateLandlordStatus(landlordId, { account_status, hold_reason = '' }) {
    return adminRequest(`/landlords/${encodeURIComponent(landlordId)}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ account_status, hold_reason })
    })
  },

  updateLandlordSubscription(landlordId, payload) {
    return adminRequest(`/landlords/${encodeURIComponent(landlordId)}/subscription`, {
      method: 'PATCH',
      body: JSON.stringify(payload)
    })
  },

  getSubscriptionPayments() {
    return adminRequest('/subscriptions/payments')
  },

  recordSubscriptionPayment(payload) {
    return adminRequest('/subscriptions/payments', {
      method: 'POST',
      body: JSON.stringify(payload)
    })
  },

  getReviews() {
    return adminRequest('/reviews')
  },

  resolveReview(paymentId, { decision, note = '' }) {
    return adminRequest(`/reviews/${encodeURIComponent(paymentId)}`, {
      method: 'PATCH',
      body: JSON.stringify({ decision, note })
    })
  },

  getAuditLog() {
    return adminRequest('/audit-log')
  },

  getReferrals() {
    return adminRequest('/referrals')
  },

  createSalesAgent(payload) {
    return adminRequest('/referrals/agents', {
      method: 'POST',
      body: JSON.stringify(payload)
    })
  },

  updateSalesAgent(agentId, payload) {
    return adminRequest(`/referrals/agents/${encodeURIComponent(agentId)}`, {
      method: 'PATCH',
      body: JSON.stringify(payload)
    })
  },

  recordAgentPayout(payload) {
    return adminRequest('/referrals/payouts', {
      method: 'POST',
      body: JSON.stringify(payload)
    })
  },

  buildLandlordWhatsAppNudgeLink,
  exportPaymentsToCsv,
  openSubscriptionReceiptPrint,
  buildSubscriptionReceiptWhatsAppLink
}
