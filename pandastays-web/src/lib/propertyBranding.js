/**
 * Property & Lodge Custom Brand Identity Engine
 * Validates custom property logos (XSS-safe raster data URIs or HTTPS URLs),
 * resolves whether receipts should display the property's custom logo or the
 * default PandaStays emblem, and compresses uploaded logo files via HTML5 Canvas.
 */

export const MAX_LOGO_DATA_URL_LENGTH = 260000 // ~190 KB max encoded image size

const SAFE_RASTER_DATA_URI_RE = /^data:image\/(?:png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=\s]+$/i

/**
 * Strictly validates that a logo URL is either a clean HTTPS image URL or a
 * base64 raster data URI within size limits (blocks javascript:, http:, raw SVG script injection, etc.).
 */
export function isSafeLogoUrl(url) {
  if (!url || typeof url !== 'string') return false
  const trimmed = url.trim()
  if (!trimmed || trimmed.length > MAX_LOGO_DATA_URL_LENGTH) return false

  if (SAFE_RASTER_DATA_URI_RE.test(trimmed)) {
    return true
  }

  if (/^https:\/\/[^\s<>"'`]+$/i.test(trimmed)) {
    return true
  }

  return false
}

/**
 * Resolves the effective branding for any receipt (in-app voucher, printed PDF, or public QR certificate).
 * Falls back cleanly to the default PandaStays 'PS' emblem whenever:
 *  - the owner turned off `use_custom_receipt_logo` (`false`), OR
 *  - no valid `logo_url` has been uploaded/configured.
 */
export function resolveReceiptBrand({
  property = null,
  receipt = null,
  explicitLogoUrl = '',
  explicitUseCustom = null
} = {}) {
  const propName =
    property?.name ||
    receipt?.property_name ||
    receipt?.property ||
    'Official Property'

  const toggleEnabled =
    typeof explicitUseCustom === 'boolean'
      ? explicitUseCustom
      : typeof receipt?.use_custom_receipt_logo === 'boolean'
        ? receipt.use_custom_receipt_logo
        : property?.use_custom_receipt_logo !== false

  const candidateUrl =
    String(explicitLogoUrl || '').trim() ||
    String(receipt?.property_logo_url || '').trim() ||
    String(property?.logo_url || '').trim()

  if (toggleEnabled && isSafeLogoUrl(candidateUrl)) {
    return {
      useCustomLogo: true,
      logoUrl: candidateUrl,
      fallbackMonogram: 'PS',
      brandKicker: `${propName} • Verified via PandaStays`
    }
  }

  return {
    useCustomLogo: false,
    logoUrl: '',
    fallbackMonogram: 'PS',
    brandKicker: 'PandaStays • Official Property Ledger'
  }
}

const BRAND_CACHE_PREFIX = 'pandastays_prop_brand_v1_'

export function loadCachedPropertyBranding(propertyId) {
  if (!propertyId || typeof localStorage === 'undefined') return null
  try {
    const raw = localStorage.getItem(`${BRAND_CACHE_PREFIX}${propertyId}`)
    if (!raw) return null
    const parsed = JSON.parse(raw)
    return parsed && typeof parsed === 'object' ? parsed : null
  } catch {
    return null
  }
}

export function saveCachedPropertyBranding(propertyId, patch = {}) {
  if (!propertyId || typeof localStorage === 'undefined') return
  try {
    const existing = loadCachedPropertyBranding(propertyId) || {}
    const merged = { ...existing, ...patch }
    localStorage.setItem(`${BRAND_CACHE_PREFIX}${propertyId}`, JSON.stringify(merged))
  } catch {}
}

/**
 * Browser-side logo file optimizer: renders any uploaded PNG/JPG/WebP/SVG onto an
 * offscreen canvas (max 240x240) and exports a safe, lightweight PNG/JPEG data URI.
 */
export function compressImageFileToLogoDataUrl(file, maxDim = 240) {
  return new Promise((resolve, reject) => {
    if (!file) {
      reject(new Error('No image file selected.'))
      return
    }
    if (!String(file.type || '').startsWith('image/')) {
      reject(new Error('Please select a valid PNG, JPG, WebP, or SVG image file.'))
      return
    }
    if (file.size > 6 * 1024 * 1024) {
      reject(new Error('Logo file is too large (max 6 MB before compression).'))
      return
    }

    const reader = new FileReader()
    reader.onerror = () => reject(new Error('Could not read the selected image file.'))
    reader.onload = () => {
      const img = new Image()
      img.onerror = () => reject(new Error('Invalid or corrupted image file.'))
      img.onload = () => {
        try {
          const srcW = img.naturalWidth || img.width || 240
          const srcH = img.naturalHeight || img.height || 240
          const scale = Math.min(1, maxDim / Math.max(srcW, srcH))
          const outW = Math.max(1, Math.round(srcW * scale))
          const outH = Math.max(1, Math.round(srcH * scale))

          const canvas = document.createElement('canvas')
          canvas.width = outW
          canvas.height = outH
          const ctx = canvas.getContext('2d')
          ctx.clearRect(0, 0, outW, outH)
          ctx.drawImage(img, 0, 0, outW, outH)

          let dataUrl = canvas.toDataURL('image/png')
          if (dataUrl.length > MAX_LOGO_DATA_URL_LENGTH) {
            // Fall back to white-backed crisp JPEG if PNG exceeds size ceiling
            const jpgCanvas = document.createElement('canvas')
            jpgCanvas.width = outW
            jpgCanvas.height = outH
            const jctx = jpgCanvas.getContext('2d')
            jctx.fillStyle = '#FFFFFF'
            jctx.fillRect(0, 0, outW, outH)
            jctx.drawImage(img, 0, 0, outW, outH)
            dataUrl = jpgCanvas.toDataURL('image/jpeg', 0.86)
          }

          if (!isSafeLogoUrl(dataUrl)) {
            reject(new Error('Optimized logo image is still too large. Try a simpler logo.'))
            return
          }
          resolve(dataUrl)
        } catch (err) {
          reject(new Error(err?.message || 'Failed to optimize logo image.'))
        }
      }
      img.src = String(reader.result || '')
    }
    reader.readAsDataURL(file)
  })
}
