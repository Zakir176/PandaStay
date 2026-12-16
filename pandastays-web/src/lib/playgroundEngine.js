/**
 * Isolated Interactive Playground Sandbox Engine
 * Zero database writes — lets visitors freely test every PandaStays feature
 * (Boarding Houses + Standalone Rental Houses, Landlord + Tenant Portals,
 * Cash/Bank/MoMo payments, QR Receipts, Vacate, Repairs, Deposits & Custom Branding).
 */

export const PLAYGROUND_PAYMENT_METHODS = [
  { id: 'cash', label: 'Cash', shortLabel: 'Cash', icon: 'payments' },
  { id: 'bank_transfer', label: 'Bank Transfer', shortLabel: 'Bank / EFT', icon: 'account_balance' },
  { id: 'momo_mtn', label: 'MTN Mobile Money', shortLabel: 'MTN MoMo', icon: 'smartphone' },
  { id: 'momo_airtel', label: 'Airtel Money', shortLabel: 'Airtel Money', icon: 'smartphone' },
  { id: 'momo_zamtel', label: 'Zamtel Kwacha', shortLabel: 'Zamtel', icon: 'smartphone' }
]

export function createInitialPlaygroundData() {
  return {
    activePropertyId: 'pg-prop-boarding',
    properties: [
      {
        id: 'pg-prop-boarding',
        name: 'Greenview Student Residence',
        property_type: 'boarding_house',
        city: 'Lusaka',
        province: 'Lusaka',
        address: 'Plot 18, Chindo Road, Woodlands, Lusaka, Zambia'
      },
      {
        id: 'pg-prop-residential',
        name: 'Suncrest Executive Houses',
        property_type: 'residential',
        city: 'Lusaka',
        province: 'Lusaka',
        address: 'Plot 54, Leopards Hill Rd, Kabulonga, Lusaka, Zambia'
      }
    ],
    spaces: [
      // Boarding House Spaces (4 rooms, 8 beds)
      {
        id: 'sp-101a',
        property_id: 'pg-prop-boarding',
        room_number: '101',
        label: 'Bed 101-A (Window)',
        rent_amount: 2500,
        status: 'occupied',
        tenant: {
          id: 'pt-1',
          name: 'Lombe Phiri',
          email: 'lombe.phiri@student.zm',
          phone: '+260 977 412 890',
          id_number: '248912/10/1',
          deposit_amount: 1250,
          deposit_status: 'held',
          lease_end: '2027-02-28'
        },
        balance_due: 0
      },
      {
        id: 'sp-101b',
        property_id: 'pg-prop-boarding',
        room_number: '101',
        label: 'Bed 101-B',
        rent_amount: 2500,
        status: 'occupied',
        tenant: {
          id: 'pt-2',
          name: 'Mutale Chilufya',
          email: 'mutale.chilufya@student.zm',
          phone: '+260 966 518 320',
          id_number: '310445/10/1',
          deposit_amount: 1250,
          deposit_status: 'held',
          lease_end: '2027-02-28'
        },
        balance_due: 2500
      },
      {
        id: 'sp-102a',
        property_id: 'pg-prop-boarding',
        room_number: '102',
        label: 'Bed 102-A (Window)',
        rent_amount: 2400,
        status: 'occupied',
        tenant: {
          id: 'pt-3',
          name: 'Thandiwe Mwale',
          email: 'thandiwe.mwale@student.zm',
          phone: '+260 974 882 140',
          id_number: '289102/10/1',
          deposit_amount: 1200,
          deposit_status: 'held',
          lease_end: '2027-01-31'
        },
        balance_due: 0
      },
      {
        id: 'sp-102b',
        property_id: 'pg-prop-boarding',
        room_number: '102',
        label: 'Bed 102-B',
        rent_amount: 2400,
        status: 'reserved',
        reserved_by: 'Kabwe Tembo (+260 955 219 774)',
        tenant: null,
        balance_due: 0
      },
      {
        id: 'sp-103a',
        property_id: 'pg-prop-boarding',
        room_number: '103',
        label: 'Bed 103-A (Window)',
        rent_amount: 2200,
        status: 'occupied',
        tenant: {
          id: 'pt-4',
          name: 'Kelvin Mwape',
          email: 'kelvin.mwape@student.zm',
          phone: '+260 977 803 119',
          id_number: '264990/10/1',
          deposit_amount: 1100,
          deposit_status: 'held',
          lease_end: '2027-02-28'
        },
        balance_due: 1100
      },
      {
        id: 'sp-103b',
        property_id: 'pg-prop-boarding',
        room_number: '103',
        label: 'Bed 103-B',
        rent_amount: 2200,
        status: 'vacant',
        tenant: null,
        balance_due: 0
      },
      // Standalone Residential Houses & Flats (4 Whole Units)
      {
        id: 'sp-res-1a',
        property_id: 'pg-prop-residential',
        room_number: 'House 1A',
        label: 'House 1A (3-Bed Standalone)',
        rent_amount: 8500,
        status: 'occupied',
        tenant: {
          id: 'pt-r1',
          name: 'Dr. Musonda Kaluba',
          email: 'musonda.kaluba@lusaka.zm',
          phone: '+260 977 812 300',
          id_number: '184210/10/1',
          deposit_amount: 8500,
          deposit_status: 'held',
          lease_end: '2027-06-30'
        },
        balance_due: 0
      },
      {
        id: 'sp-res-2b',
        property_id: 'pg-prop-residential',
        room_number: 'House 2B',
        label: 'House 2B (2-Bed Executive)',
        rent_amount: 6500,
        status: 'occupied',
        tenant: {
          id: 'pt-r2',
          name: 'Chipo Simukonda',
          email: 'chipo.simukonda@gmail.com',
          phone: '+260 966 409 118',
          id_number: '219402/10/1',
          deposit_amount: 6500,
          deposit_status: 'held',
          lease_end: '2027-05-31'
        },
        balance_due: 0
      },
      {
        id: 'sp-res-3c',
        property_id: 'pg-prop-residential',
        room_number: 'Flat 3C',
        label: 'Flat 3C (2-Bed Apartment)',
        rent_amount: 5200,
        status: 'occupied',
        tenant: {
          id: 'pt-r3',
          name: 'Nadia Patel',
          email: 'nadia.patel@lusaka.zm',
          phone: '+260 974 600 412',
          id_number: '263011/10/1',
          deposit_amount: 5200,
          deposit_status: 'held',
          lease_end: '2027-03-31'
        },
        balance_due: 5200
      },
      {
        id: 'sp-res-4d',
        property_id: 'pg-prop-residential',
        room_number: 'Cottage 4D',
        label: 'Cottage 4D (Garden Flat)',
        rent_amount: 3800,
        status: 'vacant',
        tenant: null,
        balance_due: 0
      }
    ],
    payments: [
      {
        id: 'pp-1',
        property_id: 'pg-prop-boarding',
        space_id: 'sp-101a',
        receipt_number: 'REC-2026-0412',
        paid_at: '2026-12-03 10:15',
        tenant_name: 'Lombe Phiri',
        bed_label: 'Bed 101-A (Window)',
        method: 'momo_mtn',
        method_label: 'MTN Mobile Money',
        gateway_reference: 'LENCO-MOMO-882411',
        amount: 2500,
        status: 'success',
        verification_token: 'PG-DEMO-2026-0412'
      },
      {
        id: 'pp-2',
        property_id: 'pg-prop-boarding',
        space_id: 'sp-102a',
        receipt_number: 'REC-2026-0415',
        paid_at: '2026-12-04 14:22',
        tenant_name: 'Thandiwe Mwale',
        bed_label: 'Bed 102-A (Window)',
        method: 'momo_airtel',
        method_label: 'Airtel Money',
        gateway_reference: 'LENCO-AIRTEL-773109',
        amount: 2400,
        status: 'success',
        verification_token: 'PG-DEMO-2026-0415'
      },
      {
        id: 'pp-3',
        property_id: 'pg-prop-boarding',
        space_id: 'sp-103a',
        receipt_number: 'REC-2026-0419',
        paid_at: '2026-12-05 09:40',
        tenant_name: 'Kelvin Mwape',
        bed_label: 'Bed 103-A (Window)',
        method: 'cash',
        method_label: 'Cash',
        gateway_reference: 'MANUAL-CASH-0419',
        amount: 1100,
        status: 'success',
        verification_token: 'PG-DEMO-2026-0419'
      },
      {
        id: 'pp-4',
        property_id: 'pg-prop-residential',
        space_id: 'sp-res-1a',
        receipt_number: 'REC-2026-0421',
        paid_at: '2026-12-02 09:10',
        tenant_name: 'Dr. Musonda Kaluba',
        bed_label: 'House 1A (3-Bed Standalone)',
        method: 'bank_transfer',
        method_label: 'Bank Transfer',
        gateway_reference: 'FNB-EFT-904112',
        amount: 8500,
        status: 'success',
        verification_token: 'PG-DEMO-2026-0421'
      },
      {
        id: 'pp-5',
        property_id: 'pg-prop-residential',
        space_id: 'sp-res-2b',
        receipt_number: 'REC-2026-0424',
        paid_at: '2026-12-03 11:30',
        tenant_name: 'Chipo Simukonda',
        bed_label: 'House 2B (2-Bed Executive)',
        method: 'momo_mtn',
        method_label: 'MTN Mobile Money',
        gateway_reference: 'LENCO-MOMO-988310',
        amount: 6500,
        status: 'success',
        verification_token: 'PG-DEMO-2026-0424'
      }
    ],
    tickets: [
      {
        id: 'tk-1',
        property_id: 'pg-prop-boarding',
        tenant_name: 'Lombe Phiri',
        space_label: 'Bed 101-A (Window)',
        category: 'Plumbing',
        description: 'Shower mixer tap dripping slightly in Wing A bathroom.',
        status: 'in_progress',
        created_at: '2026-12-10 08:20'
      },
      {
        id: 'tk-2',
        property_id: 'pg-prop-boarding',
        tenant_name: 'Thandiwe Mwale',
        space_label: 'Bed 102-A (Window)',
        category: 'Wi-Fi / Internet',
        description: 'Study lounge router needs a quick reset.',
        status: 'open',
        created_at: '2026-12-12 15:45'
      },
      {
        id: 'tk-3',
        property_id: 'pg-prop-residential',
        tenant_name: 'Nadia Patel',
        space_label: 'Flat 3C (2-Bed Apartment)',
        category: 'Electrical',
        description: 'Gate security floodlight bulb needs replacement.',
        status: 'open',
        created_at: '2026-12-11 17:10'
      }
    ]
  }
}

export function addPlaygroundSpace(data, { propertyId, roomNumber, capacity = 1, rentAmount = 2500, isResidential = false }) {
  const cleanName = String(roomNumber || '').trim()
  const rent = Number(rentAmount) > 0 ? Number(rentAmount) : 2500
  if (!cleanName) return []

  const count = isResidential ? 1 : Math.max(1, Math.min(6, Number(capacity) || 1))
  const created = []
  for (let i = 0; i < count; i++) {
    const letter = String.fromCharCode(65 + i)
    const label = isResidential ? cleanName : `Bed ${cleanName}-${letter}${i === 0 ? ' (Window)' : ''}`
    const sp = {
      id: `sp-${Date.now()}-${i}`,
      property_id: propertyId,
      room_number: cleanName,
      label,
      rent_amount: rent,
      status: 'vacant',
      tenant: null,
      balance_due: 0
    }
    data.spaces.push(sp)
    created.push(sp)
  }
  return created
}

export function assignPlaygroundTenant(data, { spaceId, name, phone, email, depositAmount = 0 }) {
  const sp = data.spaces.find((s) => s.id === spaceId)
  if (!sp) return null
  const cleanName = String(name || '').trim()
  if (!cleanName) return null

  sp.status = 'occupied'
  sp.reserved_by = null
  sp.balance_due = sp.rent_amount
  sp.tenant = {
    id: `pt-${Date.now()}`,
    name: cleanName,
    email: String(email || `${cleanName.toLowerCase().replace(/\s+/g, '.')}@example.zm`).trim(),
    phone: String(phone || '+260 977 000 111').trim(),
    id_number: '291044/10/1',
    deposit_amount: Number(depositAmount) > 0 ? Number(depositAmount) : 0,
    deposit_status: Number(depositAmount) > 0 ? 'held' : 'none',
    lease_end: '2027-06-30'
  }
  return sp
}

export function vacatePlaygroundSpace(data, spaceId) {
  const sp = data.spaces.find((s) => s.id === spaceId)
  if (!sp) return false
  sp.status = 'vacant'
  sp.tenant = null
  sp.reserved_by = null
  sp.balance_due = 0
  return true
}

export function recordPlaygroundPayment(data, { spaceId, amount, method = 'cash', reference = '' }) {
  const sp = data.spaces.find((s) => s.id === spaceId)
  const numericAmount = Number(amount)
  if (!sp || !sp.tenant || !(numericAmount > 0)) return null

  const ch = PLAYGROUND_PAYMENT_METHODS.find((m) => m.id === method) || PLAYGROUND_PAYMENT_METHODS[0]
  const seq = 430 + data.payments.length
  const recNum = `REC-2026-0${seq}`
  const payment = {
    id: `pp-${Date.now()}`,
    property_id: sp.property_id,
    space_id: sp.id,
    receipt_number: recNum,
    paid_at: new Date().toISOString().replace('T', ' ').slice(0, 16),
    tenant_name: sp.tenant.name,
    bed_label: sp.label,
    method: ch.id,
    method_label: ch.label,
    gateway_reference: String(reference || '').trim() || `${ch.id.toUpperCase()}-${seq}`,
    amount: numericAmount,
    status: 'success',
    verification_token: `PG-LIVE-${seq}`
  }

  data.payments.unshift(payment)
  sp.balance_due = Math.max(0, Number(sp.balance_due || 0) - numericAmount)
  return payment
}

export function generatePlaygroundMonthlyBills(data, propertyId) {
  let added = 0
  data.spaces
    .filter((s) => s.property_id === propertyId && s.status === 'occupied' && s.tenant)
    .forEach((sp) => {
      if (Number(sp.balance_due || 0) === 0) {
        sp.balance_due = Number(sp.rent_amount || 0)
        added++
      }
    })
  return added
}

export function logPlaygroundTicket(data, { propertyId, tenantName, spaceLabel, category = 'General', description }) {
  const desc = String(description || '').trim()
  if (!desc) return null
  const ticket = {
    id: `tk-${Date.now()}`,
    property_id: propertyId,
    tenant_name: tenantName || 'Tenant',
    space_label: spaceLabel || 'Assigned Space',
    category,
    description: desc,
    status: 'open',
    created_at: new Date().toISOString().replace('T', ' ').slice(0, 16)
  }
  data.tickets.unshift(ticket)
  return ticket
}

export function cyclePlaygroundTicketStatus(data, ticketId) {
  const tk = data.tickets.find((t) => t.id === ticketId)
  if (!tk) return null
  const next = tk.status === 'open' ? 'in_progress' : tk.status === 'in_progress' ? 'resolved' : 'open'
  tk.status = next
  return tk
}

export function refundPlaygroundDeposit(data, { spaceId, deduction = 0 }) {
  const sp = data.spaces.find((s) => s.id === spaceId)
  if (!sp?.tenant || !(sp.tenant.deposit_amount > 0)) return null
  const ded = Math.max(0, Math.min(sp.tenant.deposit_amount, Number(deduction) || 0))
  sp.tenant.deposit_status = ded > 0 ? 'partially_refunded' : 'refunded'
  sp.tenant.deposit_deduction = ded
  return sp.tenant
}
