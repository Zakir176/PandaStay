/**
 * Optional Utility & Extra Charges Engine (Water, ZESCO, Garbage, Security, Maintenance, Other)
 * Integrates directly into public.rent_charges so FIFO payment allocation & WhatsApp reminders work seamlessly.
 */

export const UTILITY_CHARGE_CATEGORIES = [
  { id: 'water', label: 'Water Bill', shortLabel: 'Water', icon: 'water_drop', suggestedZmw: 150 },
  { id: 'electricity', label: 'ZESCO / Electricity', shortLabel: 'ZESCO', icon: 'bolt', suggestedZmw: 300 },
  { id: 'garbage', label: 'Garbage Collection', shortLabel: 'Garbage', icon: 'delete_sweep', suggestedZmw: 100 },
  { id: 'security', label: 'Security / Guard Levy', shortLabel: 'Security', icon: 'shield', suggestedZmw: 200 },
  { id: 'maintenance', label: 'Maintenance / Repair', shortLabel: 'Repair', icon: 'handyman', suggestedZmw: 250 },
  { id: 'other', label: 'Other Extra Charge', shortLabel: 'Extra', icon: 'receipt_long', suggestedZmw: 100 }
]

const VALID_CHARGE_TYPES = new Set(['rent', ...UTILITY_CHARGE_CATEGORIES.map((c) => c.id)])

export const normalizeChargeType = (raw) => {
  const clean = String(raw || 'rent').trim().toLowerCase()
  return VALID_CHARGE_TYPES.has(clean) ? clean : 'other'
}

export const formatChargeCategoryBadge = (chargeType) => {
  const normalized = normalizeChargeType(chargeType)
  if (normalized === 'rent') {
    return { type: 'rent', label: 'Rent', isUtility: false }
  }
  const preset = UTILITY_CHARGE_CATEGORIES.find((c) => c.id === normalized)
  return {
    type: normalized,
    label: preset?.shortLabel || 'Extra',
    isUtility: true
  }
}

export const buildDefaultChargeDescription = (category, billingMonth) => {
  const preset = UTILITY_CHARGE_CATEGORIES.find((c) => c.id === normalizeChargeType(category))
  const label = preset?.label || 'Utility Charge'
  const monthStr = String(billingMonth || '').slice(0, 7)
  if (/^\d{4}-\d{2}$/.test(monthStr)) {
    const [y, m] = monthStr.split('-').map(Number)
    const dt = new Date(Date.UTC(y, m - 1, 1))
    const formatted = dt.toLocaleString('en-US', { month: 'short', year: 'numeric', timeZone: 'UTC' })
    return `${label} — ${formatted}`
  }
  return label
}

export const validateUtilityCharge = ({
  tenancyId,
  category = 'water',
  amount,
  billingMonth,
  dueDate,
  description = ''
} = {}) => {
  if (!tenancyId) {
    return { valid: false, error: 'Select an active tenant/unit to bill.' }
  }

  const chargeType = normalizeChargeType(category)
  if (chargeType === 'rent') {
    return { valid: false, error: 'Select a utility or extra charge category.' }
  }

  const numAmount = Number(amount)
  if (!Number.isFinite(numAmount) || numAmount <= 0) {
    return { valid: false, error: 'Charge amount must be greater than ZMW 0.' }
  }
  if (numAmount > 500000) {
    return { valid: false, error: 'Charge amount exceeds allowed limit.' }
  }

  const cleanBillingMonth = String(billingMonth || new Date().toISOString().slice(0, 7)).slice(0, 7) + '-01'
  const cleanDueDate = String(dueDate || new Date().toISOString().slice(0, 10)).slice(0, 10)
  const cleanDesc =
    String(description || '').trim() || buildDefaultChargeDescription(chargeType, cleanBillingMonth)

  return {
    valid: true,
    error: null,
    payload: {
      tenancyId,
      chargeType,
      amountDue: Number(numAmount.toFixed(2)),
      billingMonth: cleanBillingMonth,
      dueDate: cleanDueDate,
      description: cleanDesc
    }
  }
}

export const summarizeChargesByCategory = (charges = []) => {
  let rentTotal = 0
  let utilitiesTotal = 0
  let unpaidUtilitiesTotal = 0

  for (const c of Array.isArray(charges) ? charges : []) {
    if (c.charge_status === 'voided' || c.voided_at) continue
    const due = Number(c.amount_due || 0)
    const bal = Number(c.balance_due ?? due)
    const isUtil = formatChargeCategoryBadge(c.charge_type).isUtility
    if (isUtil) {
      utilitiesTotal += due
      unpaidUtilitiesTotal += Math.max(0, bal)
    } else {
      rentTotal += due
    }
  }

  return {
    rentTotal: Number(rentTotal.toFixed(2)),
    utilitiesTotal: Number(utilitiesTotal.toFixed(2)),
    combinedDue: Number((rentTotal + utilitiesTotal).toFixed(2)),
    unpaidUtilitiesTotal: Number(unpaidUtilitiesTotal.toFixed(2))
  }
}
