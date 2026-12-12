#!/usr/bin/env node
/**
 * Generates the official PandaStays branded A4 PDF Price List directly from
 * src/lib/pricingPlans.js so website pricing and customer PDF stay 100% synced.
 *
 * Pure-vector architecture: avoids CSS gradients/box-shadows and raster PNGs
 * so Chromium's Skia PDF backend outputs 100% crisp vector text, borders,
 * SVG icons, and an inline vector SVG QR code (zero pixelation at any zoom).
 *
 * Output: ../PandaStays-Price-List.pdf (workspace root)
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import QRCode from 'qrcode'
import {
  CONTACT_INFO,
  LAUNCH_OFFER,
  PRICING_PLANS,
  buildWhatsAppUrl
} from '../src/lib/pricingPlans.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const webRoot = path.resolve(__dirname, '..')
const repoRoot = path.resolve(webRoot, '..')

const outPdfPath = path.join(repoRoot, 'PandaStays-Price-List.pdf')
const previewArgIdx = process.argv.indexOf('--preview')
const previewPngPath = previewArgIdx !== -1 ? process.argv[previewArgIdx + 1] : null

async function loadPlaywright() {
  const candidates = [
    path.join(repoRoot, 'launch-video-studio', 'node_modules', 'playwright', 'index.mjs'),
    path.join(webRoot, 'node_modules', 'playwright', 'index.mjs')
  ]
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      return await import(pathToFileURL(candidate).href)
    }
  }
  return await import('playwright')
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

async function buildHtml() {
  const whatsappUrl = buildWhatsAppUrl(
    'Hi Zakir, I received the PandaStays Price List and would like to start my free first month for my boarding house.'
  )

  // Pure vector SVG QR code (infinite sharpness at any PDF zoom level)
  const qrSvgRaw = await QRCode.toString(whatsappUrl, {
    type: 'svg',
    margin: 1,
    errorCorrectionLevel: 'M',
    color: {
      dark: '#0B2416',
      light: '#FFFFFF'
    }
  })
  const qrSvg = qrSvgRaw.replace(
    '<svg ',
    '<svg width="70" height="70" style="display:block;border-radius:5px;" '
  )

  const checkSvg = (strokeColor, circleFill) => `
    <svg width="14" height="14" viewBox="0 0 20 20" fill="none" style="flex-shrink:0;margin-top:2px;">
      <circle cx="10" cy="10" r="9" fill="${circleFill}"/>
      <path d="M6.2 10.2L8.8 12.8L14 7.4" stroke="${strokeColor}" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"/>
    </svg>
  `

  const cardsHtml = PRICING_PLANS.map((plan) => {
    const isHero = Boolean(plan.popular)
    const checkStroke = isHero ? '#4ADE80' : '#144D2F'
    const checkCircle = isHero ? '#1B4B30' : '#E3F1E8'

    return `
      <div class="tier-card ${isHero ? 'tier-card--hero' : ''}">
        <div class="tier-top">
          <div class="tier-header">
            <div>
              <div class="tier-beds">${escapeHtml(plan.bedsLabel)}</div>
              <div class="tier-name">${escapeHtml(plan.name)}</div>
            </div>
            <span class="tier-badge ${isHero ? 'tier-badge--hero' : ''}">
              ${escapeHtml(plan.badge)}
            </span>
          </div>

          <div class="tier-price-block">
            <div class="tier-price-row">
              <span class="tier-price">${escapeHtml(plan.priceFormatted)}</span>
              <span class="tier-period">${escapeHtml(plan.period)}</span>
            </div>
            <div class="tier-trial-tag">
              <span class="trial-dot"></span>
              <span>Month 1 Free &bull; Pay from Month 2</span>
            </div>
            <p class="tier-summary">${escapeHtml(plan.summary)}</p>
          </div>

          <ul class="tier-features">
            ${plan.features
              .map(
                (feat) => `
              <li>
                ${checkSvg(checkStroke, checkCircle)}
                <span>${escapeHtml(feat)}</span>
              </li>`
              )
              .join('')}
          </ul>
        </div>

        <div class="tier-foot">
          <span>Ideal for ${escapeHtml(plan.bedsLabel.toLowerCase())}</span>
          <span class="tier-foot-price">ZMW ${plan.priceZmw.toLocaleString()}/mo</span>
        </div>
      </div>
    `
  }).join('')

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>PandaStays — Official Price List (ZMW)</title>
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link href="https://fonts.googleapis.com/css2?family=IBM+Plex+Sans:wght@400;500;600;700&family=JetBrains+Mono:wght@500;600;700&display=swap" rel="stylesheet" />
  <style>
    @page {
      size: A4 portrait;
      margin: 0;
    }

    * {
      box-sizing: border-box;
      margin: 0;
      padding: 0;
      -webkit-print-color-adjust: exact !important;
      print-color-adjust: exact !important;
    }

    html, body {
      width: 210mm;
      height: 297mm;
      overflow: hidden;
      background: #F2F5F3;
      color: #102016;
      font-family: 'IBM Plex Sans', 'Segoe UI', -apple-system, BlinkMacSystemFont, sans-serif;
    }

    .page {
      width: 210mm;
      height: 297mm;
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      padding: 9.5mm 11.5mm 9mm 11.5mm;
      background: #F2F5F3;
    }

    /* ─── TOP HERO HEADER (100% VECTOR) ─── */
    .hero {
      background: #0D2D1B;
      border-radius: 16px;
      padding: 15px 20px 14px 20px;
      color: #FFFFFF;
      position: relative;
      overflow: hidden;
      border: 1.5px solid #1F5B3A;
    }

    .hero-decor {
      position: absolute;
      inset: 0;
      width: 100%;
      height: 100%;
      pointer-events: none;
    }

    .hero-top {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      gap: 14px;
      position: relative;
      z-index: 2;
    }

    .brand {
      display: flex;
      align-items: center;
      gap: 12px;
    }

    .brand-icon {
      width: 40px;
      height: 40px;
      border-radius: 11px;
      background: #144D2F;
      border: 1.5px solid #2F7D50;
      display: flex;
      align-items: center;
      justify-content: center;
      color: #FFFFFF;
    }

    .brand-name {
      font-size: 22px;
      font-weight: 700;
      letter-spacing: -0.025em;
      line-height: 1.1;
    }

    .brand-sub {
      font-size: 11px;
      color: #B9D8C5;
      margin-top: 2px;
      font-weight: 500;
    }

    .doc-meta {
      text-align: right;
    }

    .doc-pill {
      display: inline-block;
      padding: 4px 11px;
      border-radius: 999px;
      background: #16442A;
      border: 1px solid #2F7D50;
      font-family: 'JetBrains Mono', 'Consolas', monospace;
      font-size: 9.5px;
      font-weight: 700;
      letter-spacing: 0.06em;
      text-transform: uppercase;
      color: #D7F5E2;
    }

    .doc-title {
      font-size: 17px;
      font-weight: 700;
      margin-top: 5px;
      letter-spacing: -0.02em;
    }

    .doc-subtitle {
      font-size: 10.5px;
      color: #B9D8C5;
      margin-top: 2px;
    }

    /* Promo Ribbon inside Hero */
    .promo-bar {
      margin-top: 11px;
      padding: 9px 13px;
      border-radius: 11px;
      background: #144028;
      border: 1px solid #2E8555;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      position: relative;
      z-index: 2;
    }

    .promo-left {
      display: flex;
      align-items: center;
      gap: 10px;
    }

    .promo-badge {
      padding: 4px 10px;
      border-radius: 999px;
      background: #4ADE80;
      color: #0B2416;
      font-size: 10px;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.05em;
      white-space: nowrap;
    }

    .promo-copy {
      font-size: 11px;
      line-height: 1.35;
      color: #E2F7EA;
    }

    .promo-copy strong {
      color: #FFFFFF;
    }

    .promo-right {
      font-family: 'JetBrains Mono', 'Consolas', monospace;
      font-size: 10px;
      font-weight: 700;
      color: #86EFAC;
      white-space: nowrap;
    }

    /* ─── SECTION LABEL ─── */
    .section-row {
      display: flex;
      align-items: baseline;
      justify-content: space-between;
      margin-top: 10px;
      margin-bottom: 7px;
      padding: 0 2px;
    }

    .section-title {
      font-size: 12.5px;
      font-weight: 700;
      color: #102016;
      letter-spacing: -0.01em;
    }

    .section-hint {
      font-size: 10px;
      color: #516358;
      font-weight: 500;
    }

    /* ─── 2x2 BENTO PRICING GRID (100% VECTOR) ─── */
    .tiers-grid {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 10px;
      flex: 1;
      min-height: 0;
    }

    .tier-card {
      background: #FFFFFF;
      border: 1.25px solid #CFDCD4;
      border-radius: 15px;
      padding: 13px 16px 11px 16px;
      display: flex;
      flex-direction: column;
      justify-content: space-between;
    }

    .tier-card--hero {
      background: #0E311E;
      border: 1.5px solid #2A7D4F;
      color: #FFFFFF;
    }

    .tier-header {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      gap: 8px;
    }

    .tier-beds {
      font-family: 'JetBrains Mono', 'Consolas', monospace;
      font-size: 10px;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.05em;
      color: #144D2F;
    }

    .tier-card--hero .tier-beds {
      color: #86EFAC;
    }

    .tier-name {
      font-size: 20px;
      font-weight: 700;
      letter-spacing: -0.02em;
      line-height: 1.15;
      margin-top: 1px;
      color: #102016;
    }

    .tier-card--hero .tier-name {
      color: #FFFFFF;
    }

    .tier-badge {
      padding: 3px 9px;
      border-radius: 999px;
      background: #E6F3EB;
      color: #144D2F;
      font-size: 9.5px;
      font-weight: 700;
      letter-spacing: 0.03em;
      text-transform: uppercase;
      white-space: nowrap;
    }

    .tier-badge--hero {
      background: #4ADE80;
      color: #0B2416;
    }

    .tier-price-block {
      margin-top: 8px;
      padding-bottom: 9px;
      border-bottom: 1px solid #E2EBE5;
    }

    .tier-card--hero .tier-price-block {
      border-bottom-color: #215236;
    }

    .tier-price-row {
      display: flex;
      align-items: baseline;
      gap: 4px;
    }

    .tier-price {
      font-family: 'JetBrains Mono', 'Consolas', monospace;
      font-size: 28px;
      font-weight: 700;
      letter-spacing: -0.03em;
      line-height: 1;
      color: #102016;
    }

    .tier-card--hero .tier-price {
      color: #FFFFFF;
    }

    .tier-period {
      font-size: 11px;
      font-weight: 600;
      color: #5A6B60;
    }

    .tier-card--hero .tier-period {
      color: #A8CBB6;
    }

    .tier-trial-tag {
      margin-top: 6px;
      display: inline-flex;
      align-items: center;
      gap: 5px;
      font-size: 10px;
      font-weight: 600;
      color: #144D2F;
    }

    .tier-card--hero .tier-trial-tag {
      color: #86EFAC;
    }

    .trial-dot {
      width: 6px;
      height: 6px;
      border-radius: 50%;
      background: #34A864;
    }

    .tier-card--hero .trial-dot {
      background: #4ADE80;
    }

    .tier-summary {
      margin-top: 5px;
      font-size: 10.5px;
      line-height: 1.38;
      color: #4E5F54;
    }

    .tier-card--hero .tier-summary {
      color: #C3DFCE;
    }

    .tier-features {
      list-style: none;
      margin-top: 8px;
      display: flex;
      flex-direction: column;
      gap: 5.5px;
    }

    .tier-features li {
      display: flex;
      align-items: flex-start;
      gap: 7px;
      font-size: 10.8px;
      line-height: 1.35;
      color: #203327;
      font-weight: 500;
    }

    .tier-card--hero .tier-features li {
      color: #EFF9F3;
    }

    .tier-foot {
      margin-top: 9px;
      padding-top: 7px;
      border-top: 1px dashed #D3E0D8;
      display: flex;
      justify-content: space-between;
      align-items: center;
      font-size: 9.8px;
      color: #627368;
      font-weight: 500;
    }

    .tier-card--hero .tier-foot {
      border-top-color: #265D3E;
      color: #A8CBB6;
    }

    .tier-foot-price {
      font-family: 'JetBrains Mono', 'Consolas', monospace;
      font-weight: 700;
      color: #144D2F;
    }

    .tier-card--hero .tier-foot-price {
      color: #86EFAC;
    }

    /* ─── TRANSPARENCY / VALUE STRIP ─── */
    .guarantees {
      margin-top: 10px;
      display: grid;
      grid-template-columns: repeat(3, 1fr);
      gap: 9px;
    }

    .guarantee-box {
      background: #FFFFFF;
      border: 1.25px solid #CFDCD4;
      border-radius: 12px;
      padding: 9px 11px;
    }

    .guarantee-kicker {
      font-family: 'JetBrains Mono', 'Consolas', monospace;
      font-size: 9px;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.05em;
      color: #144D2F;
      margin-bottom: 3px;
    }

    .guarantee-title {
      font-size: 11px;
      font-weight: 700;
      color: #102016;
      margin-bottom: 3px;
    }

    .guarantee-text {
      font-size: 9.8px;
      line-height: 1.38;
      color: #516358;
    }

    /* ─── CONTACT & QR FOOTER CARD ─── */
    .footer-card {
      margin-top: 10px;
      background: #FFFFFF;
      border: 1.5px solid #144D2F;
      border-radius: 15px;
      padding: 12px 16px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 16px;
    }

    .contact-left {
      flex: 1;
    }

    .contact-eyebrow {
      font-size: 9.5px;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.06em;
      color: #144D2F;
    }

    .contact-heading {
      font-size: 15px;
      font-weight: 700;
      color: #102016;
      margin-top: 2px;
      letter-spacing: -0.015em;
    }

    .contact-sub {
      font-size: 10.5px;
      color: #4E5F54;
      margin-top: 2px;
      line-height: 1.38;
    }

    .contact-grid {
      margin-top: 9px;
      display: flex;
      flex-wrap: wrap;
      gap: 10px 22px;
    }

    .contact-item-label {
      font-size: 8.8px;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.05em;
      color: #677A6E;
    }

    .contact-item-value {
      font-size: 12px;
      font-weight: 700;
      color: #102016;
      text-decoration: none;
      display: block;
      margin-top: 1px;
    }

    .contact-item-value.mono {
      font-family: 'JetBrains Mono', 'Consolas', monospace;
      color: #144D2F;
    }

    .qr-box {
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      padding: 7px 9px 6px 9px;
      border-radius: 12px;
      background: #F4F8F5;
      border: 1px solid #C8DDD0;
      flex-shrink: 0;
      text-decoration: none;
    }

    .qr-caption {
      margin-top: 4px;
      font-size: 8.5px;
      font-weight: 700;
      color: #144D2F;
      text-transform: uppercase;
      letter-spacing: 0.04em;
    }

    .legal-line {
      margin-top: 7px;
      display: flex;
      justify-content: space-between;
      align-items: center;
      font-size: 8.8px;
      color: #6B7D72;
      padding: 0 2px;
    }
  </style>
</head>
<body>
  <div class="page">
    <!-- TOP EXECUTIVE HERO -->
    <div>
      <header class="hero">
        <!-- Pure vector geometric accent arcs -->
        <svg class="hero-decor" viewBox="0 0 720 150" preserveAspectRatio="none" aria-hidden="true">
          <circle cx="660" cy="24" r="130" fill="#14452A" />
          <circle cx="660" cy="24" r="82" fill="#185333" />
          <circle cx="660" cy="24" r="175" fill="none" stroke="#1E5F3B" stroke-width="1" />
        </svg>

        <div class="hero-top">
          <div class="brand">
            <div class="brand-icon">
              <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="22" height="22" fill="currentColor">
                <path d="M12 3L2 12h3v8h6v-5h2v5h6v-8h3L12 3z" />
              </svg>
            </div>
            <div>
              <div class="brand-name">PandaStays</div>
              <div class="brand-sub">Student Housing Management &bull; Zambia</div>
            </div>
          </div>
          <div class="doc-meta">
            <span class="doc-pill">Official Price List &bull; ZMW</span>
            <div class="doc-title">Monthly Landlord Plans</div>
            <div class="doc-subtitle">Flat-rate tiers sized to your bed capacity</div>
          </div>
        </div>

        <div class="promo-bar">
          <div class="promo-left">
            <span class="promo-badge">${escapeHtml(LAUNCH_OFFER.badge)}</span>
            <div class="promo-copy">
              <strong>Start free — billing only begins in Month 2.</strong> Try every feature with real students at K0 for your first 30 days.
            </div>
          </div>
          <div class="promo-right">K0 SETUP FEE</div>
        </div>
      </header>

      <div class="section-row">
        <div class="section-title">Choose the Plan That Matches Your Boarding House</div>
        <div class="section-hint">All prices in Zambian Kwacha (ZMW) &bull; Month-to-month &bull; Upgrade anytime</div>
      </div>
    </div>

    <!-- 2x2 BENTO PRICING TIERS -->
    <section class="tiers-grid">
      ${cardsHtml}
    </section>

    <!-- VALUE STRIP + CONTACT FOOTER -->
    <div>
      <section class="guarantees">
        <div class="guarantee-box">
          <div class="guarantee-kicker">Mobile Money Ready</div>
          <div class="guarantee-title">Auto-Reconciled Rent</div>
          <div class="guarantee-text">
            Collect rent across MTN MoMo, Airtel Money, and Zamtel with instant ledger updates and verifiable QR payment receipts.
          </div>
        </div>
        <div class="guarantee-box">
          <div class="guarantee-kicker">Free Guided Setup</div>
          <div class="guarantee-title">Live in Under 15 Minutes</div>
          <div class="guarantee-text">
            We help configure your rooms, bed spaces, and initial student roster during your free first month at zero extra cost.
          </div>
        </div>
        <div class="guarantee-box">
          <div class="guarantee-kicker">Flexible Billing</div>
          <div class="guarantee-title">No Lock-In Contracts</div>
          <div class="guarantee-text">
            Pay your monthly plan easily via Mobile Money or Bank Transfer starting in Month 2. Pause or switch tiers between semesters.
          </div>
        </div>
      </section>

      <footer class="footer-card">
        <div class="contact-left">
          <div class="contact-eyebrow">Get Started Today &bull; Free First Month</div>
          <div class="contact-heading">Ready to digitise your boarding house?</div>
          <div class="contact-sub">
            Call or WhatsApp directly for a quick 5-minute walkthrough and instant activation of your free first month.
          </div>

          <div class="contact-grid">
            <div>
              <div class="contact-item-label">Contact Person</div>
              <div class="contact-item-value">${escapeHtml(CONTACT_INFO.name)}</div>
            </div>
            <div>
              <div class="contact-item-label">WhatsApp &amp; Direct Call</div>
              <a class="contact-item-value mono" href="${escapeHtml(whatsappUrl)}">${escapeHtml(CONTACT_INFO.phoneDisplay)}</a>
            </div>
            <div>
              <div class="contact-item-label">Support Email</div>
              <a class="contact-item-value mono" href="mailto:${escapeHtml(CONTACT_INFO.supportEmail)}">${escapeHtml(CONTACT_INFO.supportEmail)}</a>
            </div>
            <div>
              <div class="contact-item-label">Website</div>
              <a class="contact-item-value mono" href="${escapeHtml(CONTACT_INFO.websiteUrl)}">pandastays.net</a>
            </div>
          </div>
        </div>

        <a class="qr-box" href="${escapeHtml(whatsappUrl)}">
          ${qrSvg}
          <span class="qr-caption">Scan to WhatsApp</span>
        </a>
      </footer>

      <div class="legal-line">
        <span>&copy; 2026 PandaStays &bull; Serving Lusaka (UNZA corridor) &amp; Kitwe (CBU corridor), Zambia</span>
        <span>All plans include Month 1 Free &bull; Prices quoted in ZMW</span>
      </div>
    </div>
  </div>
</body>
</html>`
}

async function main() {
  const html = await buildHtml()
  const { chromium } = await loadPlaywright()

  const chromePath = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'
  const launchOpts = { headless: true }
  if (fs.existsSync(chromePath)) {
    launchOpts.executablePath = chromePath
  }

  const browser = await chromium.launch(launchOpts)
  try {
    const context = await browser.newContext({
      viewport: { width: 794, height: 1123 }, // Exact 96 DPI A4 portrait
      deviceScaleFactor: 3
    })
    const page = await context.newPage()
    await page.setContent(html, { waitUntil: 'networkidle' })
    await page.evaluate(async () => {
      if (document.fonts && document.fonts.ready) {
        await document.fonts.ready
      }
    })
    await page.waitForTimeout(300)

    await page.pdf({
      path: outPdfPath,
      format: 'A4',
      printBackground: true,
      margin: { top: '0mm', right: '0mm', bottom: '0mm', left: '0mm' },
      preferCSSPageSize: true
    })

    if (previewPngPath) {
      fs.mkdirSync(path.dirname(previewPngPath), { recursive: true })
      await page.screenshot({ path: previewPngPath, fullPage: true })
    }

    const buf = fs.readFileSync(outPdfPath)
    const rawStr = buf.toString('latin1')
    const rasterCount = (rawStr.match(/\/Subtype\s*\/Image/g) || []).length
    const fontCount = (rawStr.match(/\/Type\s*\/Font/g) || []).length
    console.log(
      `Generated ${outPdfPath} (${(buf.length / 1024).toFixed(1)} KB | raster images: ${rasterCount} | embedded fonts: ${fontCount})`
    )
  } finally {
    await browser.close()
  }
}

main().catch((err) => {
  console.error('Failed to generate PandaStays price list PDF:', err)
  process.exit(1)
})
