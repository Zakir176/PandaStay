import { formatZambianWhatsAppPhone } from './billingEngine.js'

/**
 * One-tap WhatsApp billing nudge to a landlord (wa.me link, zero Meta API wait).
 */
export function buildLandlordWhatsAppNudgeLink(landlord) {
  const waPhone = formatZambianWhatsAppPhone(landlord?.phone)
  if (!waPhone) return null

  const firstName = String(landlord?.name || 'Landlord').trim().split(/\s+/)[0]
  const fee = Number(landlord?.monthly_subscription_fee || 0).toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  })
  const isHeld = landlord?.account_status === 'on_hold' || landlord?.account_status === 'suspended'

  const bodyLine = isHeld
    ? `Your PandaStays landlord account is currently on hold (${landlord.hold_reason || 'monthly subscription pending'}). Please settle ZMW ${fee} so we can reactivate your dashboard immediately.`
    : `Friendly reminder from PandaStays: your monthly landlord subscription of ZMW ${fee} is due for this month. Once sent via Mobile Money or bank transfer, reply with your reference so we can update your account right away.`

  const text = [
    `Hello ${firstName},`,
    bodyLine,
    'Thank you for partnering with PandaStays!'
  ].join('\n\n')

  return `https://wa.me/${waPhone}?text=${encodeURIComponent(text)}`
}

/**
 * Export landlord subscription income ledger to CSV for personal accounting / ZRA.
 */
export function exportPaymentsToCsv(payments = []) {
  const escapeCsv = (val) => {
    const str = String(val ?? '')
    return /[",\n\r]/.test(str) ? `"${str.replace(/"/g, '""')}"` : str
  }

  const headers = ['Date Paid', 'Billing Month', 'Landlord Name', 'Landlord Email', 'Amount (ZMW)', 'Method', 'Reference', 'Status', 'Notes']
  const rows = payments.map(p => [
    p.paid_at ? String(p.paid_at).slice(0, 16).replace('T', ' ') : '',
    p.billing_month || '',
    p.landlord_name || '',
    p.landlord_email || '',
    Number(p.amount || 0).toFixed(2),
    p.method || '',
    p.reference || '',
    p.status || '',
    p.notes || ''
  ])

  return [headers, ...rows].map(row => row.map(escapeCsv).join(',')).join('\r\n')
}
