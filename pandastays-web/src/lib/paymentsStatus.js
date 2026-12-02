import { reactive } from 'vue'

const paymentGatewayState = reactive({
  loaded: false,
  paymentsEnabled: true,
  feeBearer: 'customer',
  message: ''
})

let fetchPromise = null

export const loadPaymentGatewayStatus = async () => {
  if (fetchPromise) return fetchPromise

  fetchPromise = (async () => {
    try {
      const apiBase = (import.meta.env.VITE_API_BASE_URL || '/api').replace(/\/$/, '')
      const res = await fetch(`${apiBase}/payments/status`)
      if (res.ok) {
        const data = await res.json()
        paymentGatewayState.paymentsEnabled = data.paymentsEnabled !== false
        paymentGatewayState.feeBearer = data.feeBearer || 'customer'
        paymentGatewayState.message = data.message || ''
      }
    } catch {
      // If backend is unreachable locally during UI-only dev, keep default
    } finally {
      paymentGatewayState.loaded = true
    }
    return paymentGatewayState
  })()

  return fetchPromise
}

export const usePaymentGatewayStatus = () => {
  if (!paymentGatewayState.loaded && !fetchPromise) {
    loadPaymentGatewayStatus()
  }
  return paymentGatewayState
}
