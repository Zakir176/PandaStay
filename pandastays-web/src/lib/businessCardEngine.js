/**
 * Interactive Business Card Studio Engine (Softcopy PNG + A4 8-Card Print Sheet)
 * Pure data, QR payload builders (WhatsApp, vCard, Website), 300-DPI HTML5 Canvas
 * card renderer, and print-ready A4 8-up trim-mark sheet generator.
 */

export const CARD_WIDTH_PX = 1050 // 3.5 in @ 300 DPI
export const CARD_HEIGHT_PX = 600 // 2.0 in @ 300 DPI

export const BUSINESS_CARD_TEMPLATES = [
  {
    id: 'emerald_gold',
    name: 'Executive Emerald & Gold',
    badge: 'Flagship Lodge',
    bgColor: '#0C2B1A',
    bgSecondary: '#144429',
    accentColor: '#F5B942',
    textColor: '#FFFFFF',
    mutedColor: '#B8DAC6',
    layout: 'executive'
  },
  {
    id: 'minimal_ivory',
    name: 'Architectural Crisp White',
    badge: 'Clean Corporate',
    bgColor: '#FFFFFF',
    bgSecondary: '#EEF4F0',
    accentColor: '#0E5A36',
    textColor: '#0E2216',
    mutedColor: '#4E6256',
    layout: 'minimal'
  },
  {
    id: 'royal_navy',
    name: 'Sapphire Modern Split',
    badge: 'Apartments',
    bgColor: '#0F1E36',
    bgSecondary: '#193154',
    accentColor: '#38BDF8',
    textColor: '#FFFFFF',
    mutedColor: '#BDD2EC',
    layout: 'split'
  },
  {
    id: 'safari_terracotta',
    name: 'Zambezi Slate & Copper',
    badge: 'Boutique Safari',
    bgColor: '#1F1B18',
    bgSecondary: '#2E2722',
    accentColor: '#E08E55',
    textColor: '#FAF7F4',
    mutedColor: '#CFC4B8',
    layout: 'executive'
  }
]

export function getCardMonogram(name = '') {
  const parts = String(name || 'PS')
    .trim()
    .split(/\s+/)
    .filter(Boolean)
  if (parts.length === 0) return 'PS'
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase()
  return (parts[0][0] + parts[1][0]).toUpperCase()
}

export function normalizeZambianPhoneDigits(phone = '') {
  const digits = String(phone || '').replace(/\D/g, '')
  if (!digits) return ''
  if (digits.startsWith('260') && digits.length >= 12) return digits
  if (digits.startsWith('0') && digits.length === 10) return `260${digits.slice(1)}`
  if (digits.length === 9 && /^[79]/.test(digits)) return `260${digits}`
  return digits
}

export function createDefaultBusinessCardConfig({ property = null, landlord = null } = {}) {
  const propType = property?.property_type || 'boarding_house'
  const saved =
    property?.business_card_config && typeof property.business_card_config === 'object'
      ? property.business_card_config
      : {}

  const defaultTemplateId = propType === 'residential' ? 'minimal_ivory' : 'emerald_gold'
  const tpl =
    BUSINESS_CARD_TEMPLATES.find((t) => t.id === (saved.templateId || defaultTemplateId)) ||
    BUSINESS_CARD_TEMPLATES[0]

  const defaultTagline =
    propType === 'hospitality'
      ? 'Executive Suites, Chalets & Warm Zambian Hospitality'
      : propType === 'residential'
        ? 'Modern Residential Apartments & Managed Rentals'
        : 'Safe, Modern Student Boarding & Accommodation'

  const defaultTitle =
    propType === 'hospitality'
      ? 'Proprietor & General Manager'
      : propType === 'residential'
        ? 'Property Owner & Portfolio Manager'
        : 'Proprietor & Boarding Manager'

  const defaultBackHeadline =
    propType === 'hospitality'
      ? 'Scan to Book Your Stay on WhatsApp'
      : 'Scan to Inquire About Rooms & Availability'

  return {
    templateId: tpl.id,
    businessName: saved.businessName ?? (property?.name || 'Zambezi Palms Lodge'),
    tagline: saved.tagline ?? defaultTagline,
    personName: saved.personName ?? (landlord?.name || 'Property Management'),
    jobTitle: saved.jobTitle ?? defaultTitle,
    phonePrimary: saved.phonePrimary ?? (landlord?.phone || '+260 97 000 0000'),
    phoneSecondary: saved.phoneSecondary ?? '',
    email: saved.email ?? (landlord?.email || ''),
    address: saved.address ?? (property?.address || 'Lusaka, Republic of Zambia'),
    website: saved.website ?? 'www.pandastays.net',
    logoMode: saved.logoMode ?? (property?.logo_url ? 'custom' : 'monogram'), // 'custom' | 'monogram' | 'pandastays'
    qrMode: saved.qrMode ?? 'whatsapp', // 'whatsapp' | 'vcard' | 'website' | 'none'
    cornerStyle: saved.cornerStyle ?? 'rounded', // 'rounded' | 'sharp'
    bgColor: saved.bgColor || tpl.bgColor,
    accentColor: saved.accentColor || tpl.accentColor,
    textColor: saved.textColor || tpl.textColor,
    backHeadline: saved.backHeadline ?? defaultBackHeadline
  }
}

/**
 * Builds the scannable QR code payload for the business card (`whatsapp` | `vcard` | `website` | `none`).
 */
export function buildBusinessCardQrPayload(config = {}) {
  const mode = config.qrMode || 'whatsapp'
  if (mode === 'none') return ''

  if (mode === 'vcard') {
    const cleanName = String(config.personName || config.businessName || 'Contact').trim()
    const org = String(config.businessName || '').trim()
    const title = String(config.jobTitle || '').trim()
    const tel1 = String(config.phonePrimary || '').trim()
    const tel2 = String(config.phoneSecondary || '').trim()
    const email = String(config.email || '').trim()
    const addr = String(config.address || '').trim()
    const rawWeb = String(config.website || '').trim()
    const url = rawWeb ? (/^https?:\/\//i.test(rawWeb) ? rawWeb : `https://${rawWeb}`) : ''

    const lines = [
      'BEGIN:VCARD',
      'VERSION:3.0',
      `FN:${cleanName}`,
      org ? `ORG:${org}` : '',
      title ? `TITLE:${title}` : '',
      tel1 ? `TEL;TYPE=CELL,VOICE:${tel1}` : '',
      tel2 ? `TEL;TYPE=WORK,VOICE:${tel2}` : '',
      email ? `EMAIL:${email}` : '',
      addr ? `ADR;TYPE=WORK:;;${addr.replace(/;/g, ',')};;;;` : '',
      url ? `URL:${url}` : '',
      'END:VCARD'
    ].filter(Boolean)
    return lines.join('\n')
  }

  if (mode === 'website') {
    const raw = String(config.website || 'https://pandastays.net').trim()
    if (!raw) return 'https://pandastays.net'
    return /^https?:\/\//i.test(raw) ? raw : `https://${raw}`
  }

  // Default: 'whatsapp'
  const digits = normalizeZambianPhoneDigits(config.phonePrimary || config.phoneSecondary || '')
  const biz = String(config.businessName || 'your property').trim()
  const msg = encodeURIComponent(
    `Hello, I received your business card for ${biz} and would like to inquire about availability.`
  )
  return digits ? `https://wa.me/${digits}?text=${msg}` : `https://pandastays.net`
}

function drawRoundedRect(ctx, x, y, w, h, r) {
  const radius = Math.max(0, Math.min(r, Math.min(w, h) / 2))
  ctx.beginPath()
  ctx.moveTo(x + radius, y)
  ctx.arcTo(x + w, y, x + w, y + h, radius)
  ctx.arcTo(x + w, y + h, x, y + h, radius)
  ctx.arcTo(x, y + h, x, y, radius)
  ctx.arcTo(x, y, x + w, y, radius)
  ctx.closePath()
}

function drawLogoMark(ctx, { x, y, size, config, logoImg }) {
  drawRoundedRect(ctx, x, y, size, size, Math.round(size * 0.24))
  if (config.logoMode === 'custom' && logoImg) {
    ctx.fillStyle = '#FFFFFF'
    ctx.fill()
    ctx.save()
    drawRoundedRect(ctx, x + 6, y + 6, size - 12, size - 12, Math.round(size * 0.18))
    ctx.clip()
    const iw = logoImg.naturalWidth || logoImg.width || size
    const ih = logoImg.naturalHeight || logoImg.height || size
    const scale = Math.min((size - 16) / iw, (size - 16) / ih)
    const dw = iw * scale
    const dh = ih * scale
    ctx.drawImage(logoImg, x + (size - dw) / 2, y + (size - dh) / 2, dw, dh)
    ctx.restore()
    return
  }

  ctx.fillStyle = config.accentColor || '#F5B942'
  ctx.fill()
  ctx.fillStyle = config.bgColor === '#FFFFFF' ? '#FFFFFF' : '#0B1E13'
  ctx.font = `800 ${Math.round(size * 0.38)}px "IBM Plex Sans", "Segoe UI", sans-serif`
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  const label = config.logoMode === 'pandastays' ? 'PS' : getCardMonogram(config.businessName)
  ctx.fillText(label, x + size / 2, y + size / 2 + 2)
  ctx.textAlign = 'left'
  ctx.textBaseline = 'alphabetic'
}

function drawFittedText(ctx, text, x, y, maxWidth, basePx, minPx, weight = '700', family = '"IBM Plex Sans", "Segoe UI", sans-serif') {
  const str = String(text || '').trim()
  if (!str) return
  let size = basePx
  ctx.font = `${weight} ${size}px ${family}`
  while (size > minPx && ctx.measureText(str).width > maxWidth) {
    size -= 2
    ctx.font = `${weight} ${size}px ${family}`
  }
  ctx.fillText(str, x, y, maxWidth)
}

function drawWrappedLines(ctx, text, x, y, maxWidth, lineHeight, maxLines = 2) {
  const words = String(text || '').trim().split(/\s+/).filter(Boolean)
  if (words.length === 0) return y
  const lines = []
  let current = words[0]
  for (let i = 1; i < words.length; i++) {
    const test = `${current} ${words[i]}`
    if (ctx.measureText(test).width <= maxWidth || lines.length === maxLines - 1) {
      current = test
    } else {
      lines.push(current)
      current = words[i]
    }
  }
  lines.push(current)
  for (let i = 0; i < Math.min(lines.length, maxLines); i++) {
    ctx.fillText(lines[i], x, y + i * lineHeight, maxWidth)
  }
  return y + Math.min(lines.length, maxLines) * lineHeight
}

/**
 * Draws a single 1050x600 (300-DPI) business card side ('front' or 'back') onto a 2D canvas context.
 */
export function paintBusinessCardSide(ctx, config, { side = 'front', qrImg = null, logoImg = null } = {}) {
  const w = CARD_WIDTH_PX
  const h = CARD_HEIGHT_PX
  const radius = config.cornerStyle === 'sharp' ? 0 : 34
  const tpl = BUSINESS_CARD_TEMPLATES.find((t) => t.id === config.templateId) || BUSINESS_CARD_TEMPLATES[0]
  const bg = config.bgColor || tpl.bgColor
  const accent = config.accentColor || tpl.accentColor
  const textCol = config.textColor || tpl.textColor
  const isLightBg = bg.toUpperCase() === '#FFFFFF' || bg.toUpperCase() === '#FAF7F4'
  const mutedCol = isLightBg ? '#4F6257' : 'rgba(255,255,255,0.74)'

  ctx.save()
  ctx.clearRect(0, 0, w, h)
  drawRoundedRect(ctx, 0, 0, w, h, radius)
  ctx.clip()

  // Background Fill
  ctx.fillStyle = bg
  ctx.fillRect(0, 0, w, h)

  // Architectural Decorative Geometry
  if (tpl.layout === 'split') {
    ctx.fillStyle = tpl.bgSecondary || accent
    ctx.beginPath()
    ctx.moveTo(w * 0.64, 0)
    ctx.lineTo(w, 0)
    ctx.lineTo(w, h)
    ctx.lineTo(w * 0.56, h)
    ctx.closePath()
    ctx.fill()
  } else {
    ctx.save()
    ctx.globalAlpha = isLightBg ? 0.08 : 0.14
    ctx.fillStyle = accent
    ctx.beginPath()
    ctx.arc(w - 70, 70, 230, 0, Math.PI * 2)
    ctx.fill()
    ctx.globalAlpha = isLightBg ? 0.16 : 0.25
    ctx.strokeStyle = accent
    ctx.lineWidth = 2.5
    ctx.beginPath()
    ctx.arc(w - 70, 70, 295, 0, Math.PI * 2)
    ctx.stroke()
    ctx.restore()
  }

  // Top or Bottom Accent Bar
  ctx.fillStyle = accent
  ctx.fillRect(0, h - 12, w, 12)

  if (side === 'front') {
    // FRONT SIDE: Logo + Business Name + Tagline on Top, Person + Contact Details + Mini QR on Bottom
    drawLogoMark(ctx, { x: 64, y: 56, size: 88, config, logoImg })

    ctx.fillStyle = textCol
    drawFittedText(ctx, config.businessName || 'Property Name', 174, 98, w - 238, 40, 26, '700')

    ctx.fillStyle = accent
    drawFittedText(ctx, config.tagline || '', 174, 132, w - 238, 20, 15, '600')

    // Divider line
    ctx.strokeStyle = isLightBg ? 'rgba(14,34,22,0.12)' : 'rgba(255,255,255,0.14)'
    ctx.lineWidth = 2
    ctx.beginPath()
    ctx.moveTo(64, 184)
    ctx.lineTo(w - 64, 184)
    ctx.stroke()

    // Person Name & Role
    ctx.fillStyle = textCol
    ctx.font = '700 34px "IBM Plex Sans", "Segoe UI", sans-serif'
    ctx.fillText(String(config.personName || '').slice(0, 32), 64, 248)

    ctx.fillStyle = accent
    ctx.font = '700 18px "JetBrains Mono", Consolas, monospace'
    ctx.fillText(String(config.jobTitle || '').toUpperCase().slice(0, 42), 64, 282)

    // Contact Details List
    const contactRows = [
      config.phonePrimary
        ? `TEL:  ${config.phonePrimary}${config.phoneSecondary ? `  •  ${config.phoneSecondary}` : ''}`
        : '',
      config.email ? `MAIL: ${config.email}` : '',
      config.address ? `LOC:  ${config.address}` : '',
      config.website ? `WEB:  ${config.website}` : ''
    ].filter(Boolean)

    let cy = 354
    const contactMaxW = qrImg && config.qrMode !== 'none' ? w - 310 : w - 128
    for (const line of contactRows) {
      ctx.fillStyle = mutedCol
      drawFittedText(ctx, line, 64, cy, contactMaxW, 21, 15, '600', '"JetBrains Mono", "IBM Plex Sans", sans-serif')
      cy += 44
    }

    // Optional Scannable QR on Front Bottom-Right
    if (qrImg && config.qrMode !== 'none') {
      const qSize = 186
      const qx = w - 64 - qSize
      const qy = h - 56 - qSize
      drawRoundedRect(ctx, qx - 10, qy - 10, qSize + 20, qSize + 20, 18)
      ctx.fillStyle = '#FFFFFF'
      ctx.fill()
      ctx.drawImage(qrImg, qx, qy, qSize, qSize)
    }
  } else {
    // BACK SIDE: Centered Emblem + Brand Name + Large Scannable QR Call-to-Action
    if (qrImg && config.qrMode !== 'none') {
      // Left Brand Block, Right Big QR Block
      const qSize = 264
      const qx = w - 80 - qSize
      const qy = Math.round((h - qSize) / 2) - 10
      const leftMaxW = qx - 112

      drawLogoMark(ctx, { x: 76, y: 108, size: 108, config, logoImg })

      ctx.fillStyle = textCol
      ctx.font = '700 38px "IBM Plex Sans", "Segoe UI", sans-serif'
      const afterTitleY = drawWrappedLines(ctx, config.businessName || '', 76, 274, leftMaxW, 44, 2)

      ctx.fillStyle = mutedCol
      ctx.font = '500 20px "IBM Plex Sans", "Segoe UI", sans-serif'
      drawWrappedLines(ctx, config.tagline || '', 76, afterTitleY + 8, leftMaxW, 26, 2)

      ctx.fillStyle = accent
      drawFittedText(ctx, config.backHeadline || 'Scan to Connect', 76, 442, leftMaxW, 21, 16, '700')

      ctx.fillStyle = mutedCol
      drawFittedText(ctx, config.phonePrimary || config.website || '', 76, 480, leftMaxW, 19, 15, '600', '"JetBrains Mono", Consolas, monospace')

      drawRoundedRect(ctx, qx - 16, qy - 16, qSize + 32, qSize + 48, 24)
      ctx.fillStyle = '#FFFFFF'
      ctx.fill()
      ctx.drawImage(qrImg, qx, qy, qSize, qSize)

      ctx.fillStyle = '#0C2B1A'
      ctx.font = '700 15px "JetBrains Mono", Consolas, monospace'
      ctx.textAlign = 'center'
      const qrLabel =
        config.qrMode === 'vcard'
          ? 'SCAN TO SAVE CONTACT'
          : config.qrMode === 'website'
            ? 'SCAN TO VISIT ONLINE'
            : 'SCAN FOR WHATSAPP'
      ctx.fillText(qrLabel, qx + qSize / 2, qy + qSize + 21)
      ctx.textAlign = 'left'
    } else {
      // Pure Centered Luxury Crest Back
      const s = 132
      drawLogoMark(ctx, { x: Math.round((w - s) / 2), y: 140, size: s, config, logoImg })
      ctx.textAlign = 'center'
      ctx.fillStyle = textCol
      ctx.font = '700 48px "IBM Plex Sans", "Segoe UI", sans-serif'
      ctx.fillText(String(config.businessName || '').slice(0, 30), w / 2, 344)
      ctx.fillStyle = accent
      ctx.font = '600 23px "IBM Plex Sans", "Segoe UI", sans-serif'
      ctx.fillText(String(config.tagline || '').slice(0, 54), w / 2, 392)
      ctx.fillStyle = mutedCol
      ctx.font = '600 20px "JetBrains Mono", Consolas, monospace'
      ctx.fillText(String(config.address || ''), w / 2, 456)
      ctx.textAlign = 'left'
    }
  }

  // Border hairline for light backgrounds so white softcopy cards look crisp
  if (isLightBg) {
    drawRoundedRect(ctx, 1, 1, w - 2, h - 2, radius)
    ctx.strokeStyle = '#CBDAD0'
    ctx.lineWidth = 3
    ctx.stroke()
  }

  ctx.restore()
}

/**
 * Generates an A4 8-Card Print Sheet HTML document (standard 88.9mm x 50.8mm cards with crop marks).
 */
export function generatePrintableBusinessCardSheetHtml(
  config = {},
  { frontDataUrl = '', backDataUrl = '', includeBackSheet = true } = {}
) {
  const safeBiz = String(config.businessName || 'Business Cards')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')

  const eightFronts = Array.from({ length: 8 })
    .map(() => `<div class="cut-cell"><img src="${frontDataUrl}" alt="Front Card" /></div>`)
    .join('')

  const eightBacks = Array.from({ length: 8 })
    .map(() => `<div class="cut-cell"><img src="${backDataUrl}" alt="Back Card" /></div>`)
    .join('')

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>${safeBiz} — A4 Print-Ready Business Cards (8-Up)</title>
  <style>
    @page { size: A4 portrait; margin: 0; }
    * { box-sizing: border-box; margin: 0; padding: 0; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
    body { background: #E5ECE8; font-family: 'Segoe UI', sans-serif; color: #102016; }
    .print-toolbar {
      padding: 12px 24px; background: #0C2B1A; color: #FFF; display: flex; align-items: center; justify-content: space-between; font-size: 13px;
    }
    .print-btn {
      padding: 8px 18px; border-radius: 999px; border: 0; background: #4ADE80; color: #0B2416; font-weight: 700; cursor: pointer;
    }
    .a4-sheet {
      width: 210mm; height: 297mm; margin: 14px auto; background: #FFFFFF;
      display: flex; flex-direction: column; align-items: center; justify-content: center;
      position: relative; page-break-after: always;
    }
    .sheet-caption {
      position: absolute; top: 9mm; left: 14mm; right: 14mm; display: flex; justify-content: space-between;
      font-size: 9pt; color: #687A6F; font-family: Consolas, monospace;
    }
    .cards-grid {
      display: grid;
      grid-template-columns: repeat(2, 88.9mm);
      grid-template-rows: repeat(4, 50.8mm);
      gap: 6mm 8mm;
    }
    .cut-cell {
      width: 88.9mm; height: 50.8mm; position: relative;
      outline: 0.25mm dashed #B8C7BE;
    }
    .cut-cell img {
      width: 100%; height: 100%; display: block; object-fit: cover;
    }
    @media print {
      body { background: #FFFFFF; }
      .print-toolbar { display: none !important; }
      .a4-sheet { margin: 0; box-shadow: none; }
    }
  </style>
</head>
<body>
  <div class="print-toolbar">
    <span><strong>${safeBiz}</strong> &bull; A4 8-Card Print Layout (Standard 89mm &times; 51mm with trim guides &bull; Print at 100% / Actual Size)</span>
    <button class="print-btn" onclick="window.print()">Print / Save as PDF</button>
  </div>

  <section class="a4-sheet">
    <div class="sheet-caption">
      <span>SHEET 1 OF ${includeBackSheet && backDataUrl ? '2' : '1'} — FRONT SIDE (${safeBiz})</span>
      <span>TRIM SIZE: 88.9mm &times; 50.8mm (3.5" &times; 2.0") &bull; 300 DPI</span>
    </div>
    <div class="cards-grid">${eightFronts}</div>
  </section>

  ${
    includeBackSheet && backDataUrl
      ? `<section class="a4-sheet" style="page-break-after:auto;">
    <div class="sheet-caption">
      <span>SHEET 2 OF 2 — BACK SIDE (DUPLEX FLIP ON LONG EDGE)</span>
      <span>TRIM SIZE: 88.9mm &times; 50.8mm (3.5" &times; 2.0") &bull; 300 DPI</span>
    </div>
    <div class="cards-grid">${eightBacks}</div>
  </section>`
      : ''
  }

  <script>window.addEventListener('load', () => setTimeout(() => window.print(), 400));</script>
</body>
</html>`
}
