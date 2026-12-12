/**
 * Financial Ledger Export Helpers (CSV & Printable PDF Statement)
 * Pure formatting functions are unit-testable without DOM dependencies.
 */

export const escapeCsvCell = (value) => {
  if (value === null || value === undefined) return ''
  const str = String(value)
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`
  }
  return str
}

export const escapeHtml = (value) => {
  if (value === null || value === undefined) return ''
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

const formatZmw = (amount) => {
  const num = Number(amount) || 0
  return `ZMW ${num.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
}

const slugifyFilename = (name) => {
  return String(name || 'pandastays')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'pandastays'
}

/**
 * Generates an RFC-4180 compliant CSV string with UTF-8 BOM for Excel compatibility.
 */
export const exportLedgerToCsv = (payments = [], options = {}) => {
  const { propertyName = 'PandaStays Property', filterLabel = 'All' } = options
  const headers = [
    'Receipt No.',
    'Date & Time',
    'Tenant Name',
    'Bed Allocation',
    'Payment Channel',
    'Gateway Reference',
    'Status',
    'Amount (ZMW)'
  ]

  const rows = (Array.isArray(payments) ? payments : []).map((p) => [
    p.receipt_number || '',
    p.paid_at || '',
    p.tenant_name || '',
    p.bed_label || '',
    p.method_label || p.method || 'Mobile Money',
    p.gateway_reference || '',
    p.status || 'success',
    (Number(p.amount) || 0).toFixed(2)
  ])

  const totalAmount = (Array.isArray(payments) ? payments : []).reduce(
    (sum, p) => sum + (Number(p.amount) || 0),
    0
  )

  const lines = [
    [`PandaStays Financial Ledger — ${propertyName}`, `Filter: ${filterLabel}`, `Entries: ${rows.length}`]
      .map(escapeCsvCell)
      .join(','),
    headers.map(escapeCsvCell).join(','),
    ...rows.map((row) => row.map(escapeCsvCell).join(',')),
    ['TOTAL', '', '', '', '', '', '', totalAmount.toFixed(2)].map(escapeCsvCell).join(',')
  ]

  return '\uFEFF' + lines.join('\r\n')
}

/**
 * Generates a clean, print-ready HTML document for Save-as-PDF financial statements.
 */
export const buildPrintableLedgerHtml = (payments = [], options = {}) => {
  const {
    propertyName = 'PandaStays Property',
    propertyAddress = '',
    filterLabel = 'All Channels',
    generatedAt = new Date().toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' }),
    totalCollected = null,
    outstandingBalance = 0
  } = options

  const safeList = Array.isArray(payments) ? payments : []
  const computedTotal = safeList.reduce((sum, p) => sum + (Number(p.amount) || 0), 0)
  const displayTotal = totalCollected !== null ? Number(totalCollected) : computedTotal

  const rowsHtml = safeList.length
    ? safeList
        .map((p) => {
          const status = String(p.status || 'success').toLowerCase()
          const statusBadgeClass =
            status === 'success'
              ? 'badge-ok'
              : status === 'needs_review'
                ? 'badge-warn'
                : 'badge-muted'
          return `
            <tr>
              <td class="mono bold">${escapeHtml(p.receipt_number || '—')}</td>
              <td class="mono muted">${escapeHtml(p.paid_at || '—')}</td>
              <td class="bold">${escapeHtml(p.tenant_name || 'Resident')}</td>
              <td>${escapeHtml(p.bed_label || '—')}</td>
              <td>${escapeHtml(p.method_label || p.method || 'Mobile Money')}</td>
              <td class="mono muted">${escapeHtml(p.gateway_reference || '—')}</td>
              <td><span class="badge ${statusBadgeClass}">${escapeHtml(status)}</span></td>
              <td class="mono right bold">${escapeHtml(formatZmw(p.amount))}</td>
            </tr>`
        })
        .join('')
    : `<tr><td colspan="8" class="empty">No ledger transactions match the active filter.</td></tr>`

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>PandaStays Financial Ledger — ${escapeHtml(propertyName)}</title>
  <style>
    @page { size: A4 landscape; margin: 14mm; }
    * { box-sizing: border-box; }
    body {
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
      color: #0f172a;
      background: #ffffff;
      margin: 0;
      padding: 20px;
      font-size: 12px;
      line-height: 1.45;
    }
    .header {
      background: #0a2e22;
      color: #ffffff;
      padding: 20px 24px;
      border-radius: 12px;
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      margin-bottom: 18px;
    }
    .brand { font-size: 11px; letter-spacing: 0.14em; text-transform: uppercase; color: #a7f3d0; font-weight: 700; }
    .header h1 { margin: 4px 0 4px; font-size: 22px; font-weight: 800; letter-spacing: -0.02em; }
    .header .sub { font-size: 12px; color: #d1fae5; margin: 0; }
    .meta { text-align: right; font-size: 11px; color: #d1fae5; }
    .meta strong { color: #ffffff; }
    .kpi-grid {
      display: grid;
      grid-template-columns: repeat(3, 1fr);
      gap: 12px;
      margin-bottom: 18px;
    }
    .kpi {
      border: 1px solid #e2e8f0;
      border-radius: 10px;
      padding: 12px 16px;
      background: #f8fafc;
    }
    .kpi-label { font-size: 10px; text-transform: uppercase; letter-spacing: 0.08em; color: #64748b; font-weight: 700; }
    .kpi-value { font-size: 19px; font-weight: 800; margin-top: 4px; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; }
    .kpi-value.emerald { color: #059669; }
    .kpi-value.danger { color: #dc2626; }
    table { width: 100%; border-collapse: collapse; border: 1px solid #e2e8f0; border-radius: 8px; overflow: hidden; }
    thead th {
      background: #f1f5f9;
      color: #475569;
      font-size: 10px;
      text-transform: uppercase;
      letter-spacing: 0.06em;
      text-align: left;
      padding: 10px 10px;
      border-bottom: 1px solid #cbd5e1;
    }
    tbody td { padding: 9px 10px; border-bottom: 1px solid #e2e8f0; vertical-align: middle; }
    tbody tr:nth-child(even) { background: #fafafa; }
    tfoot td {
      background: #ecfdf5;
      font-weight: 800;
      padding: 11px 10px;
      border-top: 2px solid #059669;
    }
    .mono { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 11px; }
    .bold { font-weight: 700; }
    .muted { color: #64748b; }
    .right { text-align: right; }
    .empty { text-align: center; padding: 28px; color: #64748b; }
    .badge {
      display: inline-block;
      padding: 2px 8px;
      border-radius: 999px;
      font-size: 10px;
      font-weight: 700;
      text-transform: uppercase;
    }
    .badge-ok { background: #dcfce7; color: #166534; }
    .badge-warn { background: #fef3c7; color: #92400e; }
    .badge-muted { background: #f1f5f9; color: #475569; }
    .footer {
      margin-top: 16px;
      padding-top: 10px;
      border-top: 1px solid #e2e8f0;
      display: flex;
      justify-content: space-between;
      font-size: 10px;
      color: #64748b;
    }
    @media print {
      body { padding: 0; }
      .header, .kpi, thead th, tfoot td, .badge { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    }
  </style>
</head>
<body>
  <div class="header">
    <div>
      <div class="brand">PandaStays • Verified Rent Register</div>
      <h1>${escapeHtml(propertyName)}</h1>
      <p class="sub">${escapeHtml(propertyAddress || 'Student Boarding House Financial Statement')}</p>
    </div>
    <div class="meta">
      <div><strong>Channel Filter:</strong> ${escapeHtml(filterLabel)}</div>
      <div><strong>Generated:</strong> ${escapeHtml(generatedAt)}</div>
      <div><strong>Entries:</strong> ${safeList.length}</div>
    </div>
  </div>

  <div class="kpi-grid">
    <div class="kpi">
      <div class="kpi-label">Filtered Ledger Total</div>
      <div class="kpi-value emerald">${escapeHtml(formatZmw(computedTotal))}</div>
    </div>
    <div class="kpi">
      <div class="kpi-label">Total Collected (All Channels)</div>
      <div class="kpi-value">${escapeHtml(formatZmw(displayTotal))}</div>
    </div>
    <div class="kpi">
      <div class="kpi-label">Outstanding Rent Balance</div>
      <div class="kpi-value ${Number(outstandingBalance) > 0 ? 'danger' : 'emerald'}">${escapeHtml(formatZmw(outstandingBalance))}</div>
    </div>
  </div>

  <table>
    <thead>
      <tr>
        <th>Receipt No.</th>
        <th>Date &amp; Time</th>
        <th>Tenant</th>
        <th>Bed Space</th>
        <th>Channel</th>
        <th>Gateway Ref</th>
        <th>Status</th>
        <th class="right">Amount (ZMW)</th>
      </tr>
    </thead>
    <tbody>
      ${rowsHtml}
    </tbody>
    <tfoot>
      <tr>
        <td colspan="7">Total (${safeList.length} transaction${safeList.length === 1 ? '' : 's'})</td>
        <td class="mono right">${escapeHtml(formatZmw(computedTotal))}</td>
      </tr>
    </tfoot>
  </table>

  <div class="footer">
    <span>Generated by PandaStays Operating System • pandastays.net</span>
    <span>All cryptographic receipts verifiable at pandastays.net/verify</span>
  </div>
</body>
</html>`
}

export const downloadLedgerCsv = (payments, options = {}) => {
  const csv = exportLedgerToCsv(payments, options)
  const dateStamp = new Date().toISOString().slice(0, 10)
  const filename = `${slugifyFilename(options.propertyName)}-ledger-${dateStamp}.csv`

  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.appendChild(link)
  link.click()
  document.body.removeChild(link)
  setTimeout(() => URL.revokeObjectURL(url), 1000)
  return filename
}

export const printLedgerPdf = (payments, options = {}) => {
  const html = buildPrintableLedgerHtml(payments, options)
  const win = window.open('', '_blank', 'width=1080,height=760')
  if (!win) {
    return false
  }
  win.document.open()
  win.document.write(html)
  win.document.close()
  win.focus()
  setTimeout(() => {
    win.print()
  }, 250)
  return true
}
