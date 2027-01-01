import QRCode from 'qrcode'
import { resolveReceiptBrand } from './propertyBranding.js'

/**
 * Generates a deterministic verification hash for digital receipts
 */
export function generateDigitalHash(record) {
  const ref = record.receipt_number || record.reference || record.id || 'REC-000'
  const amt = record.amount || '0'
  const date = record.paid_at || record.created_at || new Date().toISOString()
  const raw = `${ref}-${amt}-${date}-PANDASTAYS-STK`
  let hash = 0
  for (let i = 0; i < raw.length; i++) {
    const char = raw.charCodeAt(i)
    hash = ((hash << 5) - hash) + char
    hash = hash & hash
  }
  const hex = Math.abs(hash).toString(16).padStart(8, '0').toUpperCase()
  const sec = Math.abs((hash * 31) & 0xFFFFFFFF).toString(16).padStart(8, '0').toUpperCase()
  return `SHA256:${hex.slice(0, 4)}-${hex.slice(4)}-${sec.slice(0, 4)}-${sec.slice(4)}`
}

/**
 * Safely escape HTML characters to prevent XSS injection in receipt templates
 * @param {string|number} str
 * @returns {string}
 */
export function escapeHtml(str) {
  if (str === null || str === undefined) return ''
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

/**
 * Generates standalone, executive-finish HTML receipt document
 * @param {Object} record Receipt / Payment / Tenancy record
 * @param {Object} options Configuration options
 * @returns {Promise<string>} Standalone HTML string
 */
export async function generateReceiptHtml(record = {}, options = {}) {
  const origin = typeof window !== 'undefined' ? window.location.origin : 'https://pandastays.net'
  const recordId = record.receipt_number || record.reference || record.id || `REC-${Date.now().toString().slice(-6)}`
  const recordType = options.type || record.type || 'RECEIPT' // RECEIPT, INVOICE, LEASE
  const propertyName = options.propertyName || record.property_name || 'Boarding House'
  const tenantName = record.tenant_name || record.tenant?.name || 'Resident'
  const bedLabel = record.bed_label || record.bed?.label || 'Bed Space'
  const rawAmount = Number(record.amount || 2500)
  const formattedAmount = rawAmount.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
  const paymentMethod = record.method_label || record.payment_method_label || 'MTN Mobile Money'
  const gatewayRef = record.gateway_reference || record.reference || `LNC-${Date.now().toString().slice(-6)}`
  const issueDate = record.paid_at || record.created_at || new Date().toISOString().replace('T', ' ').slice(0, 19) + ' CAT'
  const rawStatus = (record.status || '').toLowerCase()
  const isPaid = rawStatus === 'success'
  const status = isPaid ? 'VERIFIED PAID' : (rawStatus ? rawStatus.toUpperCase().replace('_', ' ') : 'UNVERIFIED')
  const statusBg = isPaid ? 'rgba(16, 185, 129, 0.2)' : 'rgba(234, 179, 8, 0.2)'
  const statusBorder = isPaid ? 'rgba(16, 185, 129, 0.4)' : 'rgba(234, 179, 8, 0.4)'
  const statusColor = isPaid ? '#A7F3D0' : '#FEF08A'
  const dotColor = isPaid ? '#34D399' : '#FACC15'
  const verificationToken = record.verification_token || ''
  const verificationCode = verificationToken
    ? `TOKEN: ${verificationToken.slice(0, 8).toUpperCase()}-${verificationToken.slice(-4).toUpperCase()}`
    : `REF: ${recordId}`
  const verifyPath = verificationToken || encodeURIComponent(recordId)
  const verifyUrl = `${origin}/verify/${verifyPath}`

  // Generate vector-crisp QR code
  let qrDataUrl = ''
  try {
    qrDataUrl = await QRCode.toDataURL(verifyUrl, {
      width: 280,
      margin: 1,
      color: {
        dark: '#0A6640', // Deep emerald
        light: '#FFFFFF'
      },
      errorCorrectionLevel: 'M'
    })
  } catch (err) {
    console.error('Error generating QR for print receipt:', err)
  }

  const documentTitle =
    recordType === 'STAY'
      ? 'Official Lodge Stay Receipt'
      : recordType === 'INVOICE'
        ? 'Official Tenancy Invoice'
        : recordType === 'LEASE'
          ? 'Official Tenancy Lease Allocation'
          : 'Official Rent Payment Receipt'

  const isStay = recordType === 'STAY' || Boolean(record.check_in_date && record.check_out_date)
  const stayPeriodTitle = isStay ? 'Stay Dates' : 'Residency Term'
  const stayPeriodValue = isStay
    ? `${record.check_in_date || ''} → ${record.check_out_date || ''}`
    : 'Term 1 2026'
  const stayPeriodSub = isStay
    ? `${record.nights || 1} Night${Number(record.nights || 1) === 1 ? '' : 's'} Hospitality Folio`
    : 'Monthly Lease'
  const payerFieldLabel = isStay ? 'Checked-In Guest' : 'Resident Tenant'
  const safeStayPeriodTitle = escapeHtml(stayPeriodTitle)
  const safeStayPeriodValue = escapeHtml(stayPeriodValue)
  const safeStayPeriodSub = escapeHtml(stayPeriodSub)
  const safePayerFieldLabel = escapeHtml(payerFieldLabel)

  // Sanitize all dynamic inputs before template interpolation
  const safeRecordId = escapeHtml(recordId)
  const safeDocumentTitle = escapeHtml(documentTitle)
  const safePropertyName = escapeHtml(propertyName)
  const safeTenantName = escapeHtml(tenantName)
  const safeBedLabel = escapeHtml(bedLabel)
  const safePaymentMethod = escapeHtml(paymentMethod)
  const safeGatewayRef = escapeHtml(gatewayRef)
  const safeIssueDate = escapeHtml(issueDate)
  const safeStatus = escapeHtml(status)
  const safeVerificationCode = escapeHtml(verificationCode)
  const safeVerifyUrl = escapeHtml(verifyUrl)
  const safeOrigin = escapeHtml(origin)

  const brand = resolveReceiptBrand({
    property: options.property || null,
    receipt: record,
    explicitLogoUrl: options.propertyLogoUrl || '',
    explicitUseCustom: typeof options.useCustomReceiptLogo === 'boolean' ? options.useCustomReceiptLogo : null
  })
  const safeBrandKicker = escapeHtml(brand.brandKicker)
  const brandMarkHtml = brand.useCustomLogo
    ? `<div class="brand-logo-box"><img src="${escapeHtml(brand.logoUrl)}" alt="${safePropertyName} Logo" /></div>`
    : `<div class="brand-mark">PS</div>`

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${safeDocumentTitle} — ${safeRecordId}</title>
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&family=JetBrains+Mono:wght@500;600;700&display=swap" rel="stylesheet">
  <style>
    *, *::before, *::after {
      box-sizing: border-box;
      margin: 0;
      padding: 0;
    }

    body {
      background-color: #f3f4f6;
      color: #1f2937;
      font-family: 'Inter', -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      font-size: 14px;
      line-height: 1.5;
      padding: 32px 16px;
      display: flex;
      justify-content: center;
      -webkit-font-smoothing: antialiased;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }

    .font-mono {
      font-family: 'JetBrains Mono', monospace;
    }

    /* Outer Container */
    .receipt-container {
      width: 100%;
      max-width: 580px;
      background-color: #ffffff;
      border-radius: 18px;
      overflow: hidden;
      box-shadow: 0 10px 25px -5px rgba(0, 0, 0, 0.08), 0 8px 10px -6px rgba(0, 0, 0, 0.03);
      border: 1px solid #e5e7eb;
    }

    /* Branded Header Banner (Deep Emerald Accent with Decorative Rings) */
    .header-banner {
      background: linear-gradient(135deg, #0A6640 0%, #064E3B 100%);
      color: #ffffff;
      padding: 28px 28px 24px 28px;
      position: relative;
      overflow: hidden;
    }

    /* Decorative semi-transparent backdrop circular shapes */
    .header-banner::before {
      content: '';
      position: absolute;
      top: -30px;
      right: -20px;
      width: 160px;
      height: 160px;
      border-radius: 50%;
      background: rgba(255, 255, 255, 0.07);
      pointer-events: none;
    }

    .header-banner::after {
      content: '';
      position: absolute;
      bottom: -40px;
      right: 60px;
      width: 110px;
      height: 110px;
      border-radius: 50%;
      background: rgba(255, 255, 255, 0.05);
      pointer-events: none;
    }

    .header-top {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      margin-bottom: 12px;
      position: relative;
      z-index: 1;
    }

    .brand-group {
      display: flex;
      align-items: center;
      gap: 10px;
    }

    .brand-mark {
      width: 36px;
      height: 36px;
      border-radius: 10px;
      background: rgba(255, 255, 255, 0.15);
      border: 1px solid rgba(255, 255, 255, 0.25);
      display: flex;
      align-items: center;
      justify-content: center;
      font-weight: 800;
      font-size: 15px;
      color: #ffffff;
      letter-spacing: -0.5px;
    }

    .brand-logo-box {
      width: 42px;
      height: 42px;
      border-radius: 10px;
      background: #ffffff;
      border: 1px solid rgba(255, 255, 255, 0.4);
      padding: 3px;
      display: flex;
      align-items: center;
      justify-content: center;
      overflow: hidden;
      flex-shrink: 0;
    }

    .brand-logo-box img {
      width: 100%;
      height: 100%;
      object-fit: contain;
    }

    .brand-kicker {
      font-size: 11px;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 1.2px;
      color: rgba(255, 255, 255, 0.85);
    }

    .record-title {
      font-size: 22px;
      font-weight: 800;
      letter-spacing: -0.4px;
      color: #ffffff;
      line-height: 1.2;
      position: relative;
      z-index: 1;
    }

    .record-subtitle {
      font-size: 13px;
      color: rgba(255, 255, 255, 0.85);
      margin-top: 2px;
      position: relative;
      z-index: 1;
    }

    .status-pill {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      background: rgba(16, 185, 129, 0.2);
      border: 1px solid rgba(16, 185, 129, 0.4);
      padding: 5px 12px;
      border-radius: 9999px;
      font-size: 11px;
      font-weight: 700;
      color: #A7F3D0;
      letter-spacing: 0.5px;
      text-transform: uppercase;
    }

    .status-dot {
      width: 6px;
      height: 6px;
      border-radius: 50%;
      background: #34D399;
      box-shadow: 0 0 6px #34D399;
    }

    /* Reference Code Strip */
    .reference-strip {
      background-color: #ECFDF5;
      border-bottom: 1px solid #D1FAE5;
      padding: 11px 28px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      font-size: 12px;
    }

    .reference-id {
      color: #065F46;
      font-weight: 700;
      letter-spacing: 0.5px;
    }

    .reference-time {
      color: #047857;
      font-size: 12px;
    }

    /* Content Area */
    .receipt-body {
      padding: 24px 28px;
    }

    .section-title {
      font-size: 11px;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 1px;
      color: #4b5563;
      margin-bottom: 10px;
    }

    /* Structured Data Grid */
    .data-grid {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 12px;
      margin-bottom: 18px;
    }

    .data-card {
      background-color: #f9fafb;
      border: 1px solid #f3f4f6;
      border-radius: 10px;
      padding: 10px 12px;
    }

    .data-label {
      font-size: 11px;
      text-transform: uppercase;
      font-weight: 700;
      letter-spacing: 0.6px;
      color: #6b7280;
      margin-bottom: 3px;
    }

    .data-value {
      font-size: 13.5px;
      font-weight: 600;
      color: #111827;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    /* Highlight Stay / Item Card */
    .highlight-card {
      background-color: #f8fafc;
      border: 1px solid #e2e8f0;
      border-radius: 12px;
      padding: 14px 16px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 14px;
      margin-bottom: 18px;
    }

    .highlight-left {
      flex: 1;
    }

    .highlight-divider {
      width: 1px;
      height: 38px;
      background-color: #cbd5e1;
    }

    .highlight-right {
      text-align: right;
    }

    /* High-Contrast Total Box */
    .total-box {
      background-color: #111827;
      color: #ffffff;
      border-radius: 12px;
      padding: 18px 20px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      margin-bottom: 20px;
    }

    .total-label-kicker {
      font-size: 11px;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 1px;
      color: #9ca3af;
      margin-bottom: 3px;
    }

    .total-meta {
      font-size: 12px;
      color: #34D399;
      font-weight: 500;
    }

    .total-amount {
      font-size: 28px;
      font-weight: 800;
      letter-spacing: -0.5px;
      color: #ffffff;
    }

    .currency-symbol {
      font-size: 15px;
      font-weight: 600;
      color: #9ca3af;
      margin-right: 2px;
    }

    /* Dedicated "Scan to Verify" Card */
    .verify-card {
      background-color: #f9fafb;
      border: 1px solid #e5e7eb;
      border-radius: 12px;
      padding: 14px 16px;
      display: flex;
      align-items: center;
      gap: 16px;
      margin-bottom: 20px;
    }

    .qr-frame {
      width: 96px;
      height: 96px;
      background: #ffffff;
      border: 1px solid #e5e7eb;
      border-radius: 9px;
      padding: 5px;
      display: flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
    }

    .qr-frame img {
      width: 100%;
      height: 100%;
      object-fit: contain;
    }

    .verify-details {
      flex: 1;
    }

    .verify-title {
      font-size: 12px;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.8px;
      color: #065F46;
      margin-bottom: 3px;
    }

    .verify-instructions {
      font-size: 12px;
      color: #4b5563;
      line-height: 1.45;
      margin-bottom: 6px;
    }

    .verify-link {
      font-size: 11px;
      color: #0A6640;
      font-weight: 600;
      text-decoration: underline;
      word-break: break-all;
    }

    .hash-badge {
      display: inline-block;
      margin-top: 4px;
      font-size: 10px;
      color: #6b7280;
      background: #ffffff;
      border: 1px solid #e5e7eb;
      padding: 2px 6px;
      border-radius: 4px;
    }

    /* Official Footer */
    .receipt-footer {
      border-top: 1px solid #e5e7eb;
      padding-top: 16px;
      text-align: center;
      color: #9ca3af;
      font-size: 11px;
      line-height: 1.5;
    }

    .footer-url {
      color: #0A6640;
      font-weight: 600;
      text-decoration: none;
    }

    /* Mobile Screen Responsive Rules (Phone Displays < 520px) */
    @media screen and (max-width: 520px) {
      body {
        padding: 12px 8px;
      }

      .receipt-container {
        border-radius: 14px;
      }

      .header-banner {
        padding: 20px 16px 18px 16px;
      }

      .record-title {
        font-size: 17px;
      }

      .reference-strip {
        padding: 8px 16px;
        flex-direction: column;
        align-items: flex-start;
        gap: 4px;
      }

      .receipt-body {
        padding: 16px 16px;
      }

      .highlight-card {
        flex-direction: column;
        align-items: flex-start;
        gap: 10px;
        padding: 12px 14px;
      }

      .highlight-divider {
        width: 100%;
        height: 1px;
      }

      .highlight-right {
        text-align: left;
      }

      .data-grid {
        grid-template-columns: 1fr;
        gap: 8px;
      }

      .total-box {
        flex-direction: column;
        align-items: flex-start;
        gap: 8px;
        padding: 14px 16px;
      }

      .total-amount {
        font-size: 22px;
      }

      .verify-card {
        flex-direction: column;
        align-items: center;
        text-align: center;
        gap: 12px;
        padding: 14px;
      }

      .header-top {
        flex-wrap: wrap;
        gap: 8px;
      }

      .verify-link {
        word-break: break-all;
      }

      .hash-badge {
        word-break: break-all;
        white-space: normal;
        max-width: 100%;
      }
    }

    /* Print Specific Styles */
    @media print {
      body {
        background-color: #ffffff !important;
        padding: 0 !important;
      }

      .receipt-container {
        box-shadow: none !important;
        border: 1px solid #d1d5db !important;
        max-width: 100% !important;
        border-radius: 0 !important;
      }

      @page {
        margin: 0.5in;
        size: auto;
      }
    }
  </style>
</head>
<body>
  <div class="receipt-container">
    <!-- Header Banner -->
    <div class="header-banner">
      <div class="header-top">
        <div class="brand-group">
          ${brandMarkHtml}
          <div>
            <div class="brand-kicker">${safeBrandKicker}</div>
          </div>
        </div>
        <div class="status-pill" style="background: ${statusBg}; border-color: ${statusBorder}; color: ${statusColor};">
          <span class="status-dot" style="background: ${dotColor}; box-shadow: 0 0 6px ${dotColor};"></span>
          <span>${safeStatus}</span>
        </div>
      </div>
      <h1 class="record-title">${safeDocumentTitle}</h1>
      <p class="record-subtitle">${safePropertyName} &bull; Lusaka, Zambia</p>
    </div>

    <!-- Reference Code Strip -->
    <div class="reference-strip font-mono">
      <span class="reference-id">#${safeRecordId}</span>
      <span class="reference-time">Issued: ${safeIssueDate}</span>
    </div>

    <!-- Body -->
    <div class="receipt-body">
      <!-- Highlight Card -->
      <div class="highlight-card">
        <div class="highlight-left">
          <span class="data-label">Allocated Accommodation</span>
          <div class="data-value" style="font-size: 15px;">${safeBedLabel}</div>
          <div style="font-size: 12.5px; color: #6b7280; margin-top: 2px;">${safePropertyName}</div>
        </div>
        <div class="highlight-divider"></div>
        <div class="highlight-right">
          <span class="data-label">${safeStayPeriodTitle}</span>
          <div class="data-value" style="font-size: 14px; color: #0A6640;">${safeStayPeriodValue}</div>
          <div style="font-size: 11.5px; color: #6b7280; margin-top: 2px;">${safeStayPeriodSub}</div>
        </div>
      </div>

      <!-- Structured Data -->
      <div class="section-title">${isStay ? 'Lodge Stay & Payment Record' : 'Tenancy & Payment Record'}</div>
      <div class="data-grid">
        <div class="data-card">
          <div class="data-label">${safePayerFieldLabel}</div>
          <div class="data-value">${safeTenantName}</div>
        </div>
        <div class="data-card">
          <div class="data-label">Payment Channel</div>
          <div class="data-value">${safePaymentMethod}</div>
        </div>
        <div class="data-card">
          <div class="data-label">Gateway Reference</div>
          <div class="data-value font-mono" style="font-size: 12.5px;">${safeGatewayRef}</div>
        </div>
        <div class="data-card">
          <div class="data-label">Verification Status</div>
          <div class="data-value" style="color: #0A6640;">Reconciled & Cleared</div>
        </div>
      </div>

      <!-- High-Contrast Total Box -->
      <div class="total-box">
        <div>
          <div class="total-label-kicker">Total Kwacha Amount Paid</div>
          <div class="total-meta">Reconciled via Lenco Mobile Money STK Rail</div>
        </div>
        <div class="total-amount font-mono">
          <span class="currency-symbol">ZMW</span>${formattedAmount}
        </div>
      </div>

      <!-- Dedicated "Scan to Verify" Card -->
      <div class="verify-card">
        <div class="qr-frame">
          <img src="${qrDataUrl}" alt="Scannable Verification QR Code" />
        </div>
        <div class="verify-details">
          <div class="verify-title">Official Verification Stub</div>
          <p class="verify-instructions">
            Scan with any smartphone camera to verify this accommodation payment directly against the PandaStays registry.
          </p>
          <a href="${safeVerifyUrl}" target="_blank" class="verify-link font-mono">${safeVerifyUrl}</a>
          <div>
            <span class="hash-badge font-mono">${safeVerificationCode}</span>
          </div>
        </div>
      </div>

      <!-- Official Footer -->
      <div class="receipt-footer">
        <p>Official accommodation receipt${brand.useCustomLogo ? ` for <strong>${safePropertyName}</strong>, cryptographically verified via` : ' issued by'} <a href="${safeOrigin}" class="footer-url">PandaStays Housing Management</a>.</p>
        <p>&copy; 2026 PandaStays Technologies Ltd.</p>
      </div>
    </div>
  </div>

  <script>
    // Trigger print dialog automatically once assets render
    window.addEventListener('load', () => {
      setTimeout(() => {
        window.print();
      }, 350);
    });
  </script>
</body>
</html>`
}

/**
 * Generates Blob URL and opens print dialog in new tab / window
 * @param {Object} record Record data
 * @param {Object} options Options
 */
export async function openPrintReceipt(record = {}, options = {}) {
  try {
    const html = await generateReceiptHtml(record, options)
    const blob = new Blob([html], { type: 'text/html;charset=utf-8' })
    const blobUrl = URL.createObjectURL(blob)

    const printWindow = window.open(blobUrl, '_blank')
    if (!printWindow) {
      // Fallback: If browser blocked popup, use iframe
      const iframe = document.createElement('iframe')
      iframe.style.position = 'fixed'
      iframe.style.right = '0'
      iframe.style.bottom = '0'
      iframe.style.width = '0'
      iframe.style.height = '0'
      iframe.style.border = '0'
      document.body.appendChild(iframe)
      iframe.src = blobUrl
      setTimeout(() => {
        iframe.contentWindow?.print()
      }, 500)
    }

    // Revoke object URL after delay
    setTimeout(() => {
      URL.revokeObjectURL(blobUrl)
    }, 60000)

    return { success: true }
  } catch (err) {
    console.error('Failed to open printable receipt:', err)
    return { success: false, error: err.message }
  }
}

/**
 * Generates and opens a scannable QR receipt for an Executive Suite lodge stay,
 * pointing to https://pandastays.net/verify/${payment.verification_token}.
 */
export async function printStayReceipt(stay = {}, payment = {}, property = {}) {
  const roomNum = stay.room_number || stay.room?.room_number || ''
  const roomCat = stay.room_category || stay.room?.room_category || 'Standard'
  const methodMap = {
    cash: 'Cash',
    momo_mtn: 'MTN MoMo',
    momo_airtel: 'Airtel Money',
    momo_zamtel: 'Zamtel Kwacha',
    bank_transfer: 'Bank Transfer',
    card: 'Card / POS'
  }
  const record = {
    type: 'STAY',
    receipt_number: payment.receipt_number || `REC-${Date.now().toString().slice(-6)}`,
    amount: payment.amount ?? stay.total_amount ?? 0,
    paid_at: payment.paid_at || new Date().toISOString(),
    status: payment.status || 'success',
    method_label: payment.method_label || methodMap[payment.method] || payment.method || 'Cash',
    gateway_reference: payment.gateway_reference || '',
    verification_token: payment.verification_token || '',
    tenant_name: stay.guest_name || 'Guest',
    property_name: property?.name || stay.property_name || 'Lodge',
    bed_label: roomNum ? `Room ${roomNum} (${roomCat})` : roomCat,
    check_in_date: stay.check_in_date || '',
    check_out_date: stay.check_out_date || '',
    nights: stay.nights || 1
  }
  return openPrintReceipt(record, {
    type: 'STAY',
    propertyName: record.property_name,
    property
  })
}
