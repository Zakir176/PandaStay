<script setup>
import { ref, computed, watch, onMounted, nextTick } from 'vue'
import QRCode from 'qrcode'
import { useStore } from '../lib/store'
import {
  CARD_WIDTH_PX,
  CARD_HEIGHT_PX,
  BUSINESS_CARD_TEMPLATES,
  createDefaultBusinessCardConfig,
  buildBusinessCardQrPayload,
  paintBusinessCardSide,
  generatePrintableBusinessCardSheetHtml
} from '../lib/businessCardEngine'
import { compressImageFileToLogoDataUrl, isSafeLogoUrl } from '../lib/propertyBranding'
import BentoSkeleton from '../components/BentoSkeleton.vue'

const { state, updateCurrentPropertyBranding } = useStore()

const cardConfig = ref(
  createDefaultBusinessCardConfig({
    property: state.currentProperty,
    landlord: state.currentLandlord
  })
)

const previewMode = ref('both') // 'both' | 'front' | 'back'
const includeBackOnPrint = ref(true)
const isSaving = ref(false)
const toastMessage = ref('')
const errorMessage = ref('')
const logoUploadRef = ref(null)

const frontCanvasRef = ref(null)
const backCanvasRef = ref(null)

let cachedQrImg = null
let cachedQrPayload = ''
let cachedLogoImg = null
let cachedLogoSrc = ''

const showToast = (msg) => {
  toastMessage.value = msg
  setTimeout(() => {
    if (toastMessage.value === msg) toastMessage.value = ''
  }, 3800)
}

const activeLogoUrl = computed(() => {
  const url = state.currentProperty?.logo_url || ''
  return isSafeLogoUrl(url) ? url : ''
})

function loadImageElement(src) {
  return new Promise((resolve) => {
    if (!src) {
      resolve(null)
      return
    }
    const img = new Image()
    img.crossOrigin = 'anonymous'
    img.onload = () => resolve(img)
    img.onerror = () => resolve(null)
    img.src = src
  })
}

const redrawCanvases = async () => {
  await nextTick()
  const cfg = cardConfig.value
  const qrPayload = buildBusinessCardQrPayload(cfg)

  if (qrPayload !== cachedQrPayload) {
    cachedQrPayload = qrPayload
    if (!qrPayload) {
      cachedQrImg = null
    } else {
      try {
        const dataUrl = await QRCode.toDataURL(qrPayload, {
          width: 360,
          margin: 1,
          errorCorrectionLevel: 'M',
          color: { dark: '#0B2416', light: '#FFFFFF' }
        })
        cachedQrImg = await loadImageElement(dataUrl)
      } catch {
        cachedQrImg = null
      }
    }
  }

  const desiredLogoSrc = cfg.logoMode === 'custom' ? activeLogoUrl.value : ''
  if (desiredLogoSrc !== cachedLogoSrc) {
    cachedLogoSrc = desiredLogoSrc
    cachedLogoImg = desiredLogoSrc ? await loadImageElement(desiredLogoSrc) : null
  }

  if (frontCanvasRef.value) {
    const fCtx = frontCanvasRef.value.getContext('2d')
    paintBusinessCardSide(fCtx, cfg, {
      side: 'front',
      qrImg: cachedQrImg,
      logoImg: cachedLogoImg
    })
  }
  if (backCanvasRef.value) {
    const bCtx = backCanvasRef.value.getContext('2d')
    paintBusinessCardSide(bCtx, cfg, {
      side: 'back',
      qrImg: cachedQrImg,
      logoImg: cachedLogoImg
    })
  }
}

watch(
  () => [state.currentProperty?.id, state.currentLandlord?.id],
  () => {
    cardConfig.value = createDefaultBusinessCardConfig({
      property: state.currentProperty,
      landlord: state.currentLandlord
    })
    redrawCanvases()
  }
)

watch(
  [cardConfig, activeLogoUrl, previewMode],
  () => {
    redrawCanvases()
  },
  { deep: true }
)

onMounted(() => {
  redrawCanvases()
})

const selectTemplate = (tpl) => {
  cardConfig.value.templateId = tpl.id
  cardConfig.value.bgColor = tpl.bgColor
  cardConfig.value.accentColor = tpl.accentColor
  cardConfig.value.textColor = tpl.textColor
}

const handleUploadLogoHere = async (event) => {
  const file = event.target?.files?.[0]
  if (!file) return
  errorMessage.value = ''
  try {
    const dataUrl = await compressImageFileToLogoDataUrl(file, 240)
    await updateCurrentPropertyBranding({ logo_url: dataUrl })
    cardConfig.value.logoMode = 'custom'
    showToast('Logo uploaded & applied to your business card!')
    await redrawCanvases()
  } catch (err) {
    errorMessage.value = err?.message || 'Could not upload logo.'
  } finally {
    if (event.target) event.target.value = ''
  }
}

const saveDesign = async () => {
  if (!state.currentProperty?.id) {
    showToast('Design updated in studio preview!')
    return
  }
  isSaving.value = true
  errorMessage.value = ''
  try {
    await updateCurrentPropertyBranding({
      business_card_config: { ...cardConfig.value }
    })
    showToast(`Saved business card design for ${state.currentProperty.name}!`)
  } catch (err) {
    errorMessage.value = err?.message || 'Failed to save card design.'
  } finally {
    isSaving.value = false
  }
}

const slugifyName = (str) =>
  String(str || 'pandastays-card')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '') || 'business-card'

const buildOffscreenSideCanvas = async (side) => {
  await redrawCanvases()
  const c = document.createElement('canvas')
  c.width = CARD_WIDTH_PX
  c.height = CARD_HEIGHT_PX
  const ctx = c.getContext('2d')
  paintBusinessCardSide(ctx, cardConfig.value, {
    side,
    qrImg: cachedQrImg,
    logoImg: cachedLogoImg
  })
  return c
}

const triggerCanvasDownload = (canvas, filename) => {
  const url = canvas.toDataURL('image/png')
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  document.body.removeChild(a)
}

const downloadSingleSidePng = async (side) => {
  const canvas = await buildOffscreenSideCanvas(side)
  triggerCanvasDownload(canvas, `${slugifyName(cardConfig.value.businessName)}-${side}-300dpi.png`)
  showToast(`Downloaded 300-DPI ${side} business card softcopy PNG!`)
}

const downloadDualSoftcopyShowcase = async () => {
  const [frontC, backC] = await Promise.all([
    buildOffscreenSideCanvas('front'),
    buildOffscreenSideCanvas('back')
  ])
  const showcase = document.createElement('canvas')
  showcase.width = 2260
  showcase.height = 760
  const ctx = showcase.getContext('2d')

  // Studio soft backdrop
  ctx.fillStyle = '#E8EFEA'
  ctx.fillRect(0, 0, showcase.width, showcase.height)

  ctx.save()
  ctx.shadowColor = 'rgba(12, 43, 26, 0.18)'
  ctx.shadowBlur = 28
  ctx.shadowOffsetY = 12
  ctx.drawImage(frontC, 60, 80)
  ctx.drawImage(backC, 1150, 80)
  ctx.restore()

  triggerCanvasDownload(showcase, `${slugifyName(cardConfig.value.businessName)}-digital-business-card.png`)
  showToast('Downloaded Dual-Sided Digital Softcopy PNG (ready for WhatsApp & social media)!')
}

const handlePrintA4Sheet = async () => {
  const [frontC, backC] = await Promise.all([
    buildOffscreenSideCanvas('front'),
    buildOffscreenSideCanvas('back')
  ])
  const printCfg = { ...cardConfig.value, cornerStyle: 'sharp' }
  const sharpFront = document.createElement('canvas')
  sharpFront.width = CARD_WIDTH_PX
  sharpFront.height = CARD_HEIGHT_PX
  paintBusinessCardSide(sharpFront.getContext('2d'), printCfg, {
    side: 'front',
    qrImg: cachedQrImg,
    logoImg: cachedLogoImg
  })

  const sharpBack = document.createElement('canvas')
  sharpBack.width = CARD_WIDTH_PX
  sharpBack.height = CARD_HEIGHT_PX
  paintBusinessCardSide(sharpBack.getContext('2d'), printCfg, {
    side: 'back',
    qrImg: cachedQrImg,
    logoImg: cachedLogoImg
  })

  const html = generatePrintableBusinessCardSheetHtml(printCfg, {
    frontDataUrl: sharpFront.toDataURL('image/png'),
    backDataUrl: sharpBack.toDataURL('image/png'),
    includeBackSheet: includeBackOnPrint.value
  })

  const blob = new Blob([html], { type: 'text/html;charset=utf-8' })
  const blobUrl = URL.createObjectURL(blob)
  window.open(blobUrl, '_blank')
  setTimeout(() => URL.revokeObjectURL(blobUrl), 60000)
}
</script>

<template>
  <BentoSkeleton v-if="state.isLoading" variant="dashboard" />
  <div v-else data-business-card-studio="true" class="space-y-5">
    <!-- Toast -->
    <div
      v-if="toastMessage"
      class="fixed top-20 right-6 z-50 flex items-center gap-2.5 px-4 py-3 bg-primary text-white rounded-full shadow-lg text-xs font-semibold"
    >
      <span class="material-symbols-outlined text-[18px]">check_circle</span>
      <span>{{ toastMessage }}</span>
    </div>

    <!-- Top Studio Header + Export Actions -->
    <div class="flex flex-col xl:flex-row xl:items-end justify-between gap-4">
      <div>
        <span class="badge-pill bg-primary-container text-primary text-[11px] font-bold uppercase tracking-wider">
          Brand &amp; Marketing Studio &bull; 300-DPI Softcopy &amp; Print
        </span>
        <h1 class="text-xl sm:text-2xl font-extrabold text-on-surface tracking-tight mt-1">
          Interactive Business Card Studio
        </h1>
        <p class="text-xs sm:text-sm text-on-surface-variant mt-0.5">
          Design executive business cards for your lodge, boarding house, or rental portfolio—download crisp WhatsApp softcopies or print 8-card A4 sheets.
        </p>
      </div>

      <div class="flex flex-wrap items-center gap-2">
        <button
          type="button"
          :disabled="isSaving"
          @click="saveDesign"
          class="btn-pill-outline text-xs py-2 px-4 cursor-pointer"
        >
          <span class="material-symbols-outlined text-[16px]">save</span>
          <span>{{ isSaving ? 'Saving...' : 'Save Design' }}</span>
        </button>

        <button
          type="button"
          data-download-softcopy="true"
          @click="downloadDualSoftcopyShowcase"
          class="px-4 py-2 rounded-full bg-[#16A34A] hover:bg-[#15803D] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
        >
          <span class="material-symbols-outlined text-[16px]">share</span>
          <span>Download WhatsApp Softcopy (PNG)</span>
        </button>

        <button
          type="button"
          data-print-cards-sheet="true"
          @click="handlePrintA4Sheet"
          class="btn-pill-primary text-xs py-2 px-4 cursor-pointer"
        >
          <span class="material-symbols-outlined text-[16px]">print</span>
          <span>Print A4 8-Card Sheet (PDF)</span>
        </button>
      </div>
    </div>

    <div
      v-if="errorMessage"
      class="p-3.5 rounded-2xl bg-error-container/50 border border-error/30 text-error text-xs font-semibold"
    >
      {{ errorMessage }}
    </div>

    <div class="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
      <!-- LEFT 5 COLS: Interactive Card Editor Controls -->
      <div class="lg:col-span-5 space-y-4">
        <!-- 1. Template & Colors -->
        <div class="card-bento p-5 bg-surface space-y-4">
          <h2 class="text-sm font-bold text-on-surface flex items-center gap-2">
            <span class="material-symbols-outlined text-primary text-[19px]">palette</span>
            1. Card Template &amp; Brand Palette
          </h2>

          <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <button
              v-for="tpl in BUSINESS_CARD_TEMPLATES"
              :key="tpl.id"
              type="button"
              @click="selectTemplate(tpl)"
              class="p-3 rounded-2xl border text-left transition-all cursor-pointer flex items-center justify-between gap-2"
              :class="
                cardConfig.templateId === tpl.id
                  ? 'border-primary bg-primary-container/35 ring-1 ring-primary/35'
                  : 'border-border-card bg-surface-dim hover:border-primary/40'
              "
            >
              <div class="min-w-0">
                <p class="text-xs font-extrabold text-on-surface truncate">{{ tpl.name }}</p>
                <p class="text-[10px] text-on-surface-variant">{{ tpl.badge }}</p>
              </div>
              <div class="flex items-center gap-1 shrink-0">
                <span class="w-4 h-4 rounded-full border border-black/15" :style="{ backgroundColor: tpl.bgColor }"></span>
                <span class="w-4 h-4 rounded-full border border-black/15" :style="{ backgroundColor: tpl.accentColor }"></span>
              </div>
            </button>
          </div>

          <!-- Custom Color Overrides + Corner Style -->
          <div class="grid grid-cols-3 gap-2.5 pt-1 text-xs">
            <label class="p-2 rounded-xl bg-surface-dim border border-border-card flex items-center gap-2 cursor-pointer">
              <input v-model="cardConfig.bgColor" type="color" class="w-6 h-6 rounded border-0 cursor-pointer bg-transparent" />
              <span class="text-[11px] font-bold text-on-surface">Card Bg</span>
            </label>
            <label class="p-2 rounded-xl bg-surface-dim border border-border-card flex items-center gap-2 cursor-pointer">
              <input v-model="cardConfig.accentColor" type="color" class="w-6 h-6 rounded border-0 cursor-pointer bg-transparent" />
              <span class="text-[11px] font-bold text-on-surface">Accent</span>
            </label>
            <label class="p-2 rounded-xl bg-surface-dim border border-border-card flex items-center gap-2 cursor-pointer">
              <input v-model="cardConfig.textColor" type="color" class="w-6 h-6 rounded border-0 cursor-pointer bg-transparent" />
              <span class="text-[11px] font-bold text-on-surface">Text</span>
            </label>
          </div>
        </div>

        <!-- 2. Logo Emblem & Smart Scannable QR Code -->
        <div class="card-bento p-5 bg-surface space-y-4 text-xs">
          <div class="flex items-center justify-between">
            <h2 class="text-sm font-bold text-on-surface flex items-center gap-2">
              <span class="material-symbols-outlined text-primary text-[19px]">qr_code_2</span>
              2. Logo &amp; Smart QR Action
            </h2>

            <input
              ref="logoUploadRef"
              type="file"
              accept="image/png,image/jpeg,image/webp,image/svg+xml,image/gif"
              class="hidden"
              @change="handleUploadLogoHere"
            />
            <button
              type="button"
              @click="logoUploadRef?.click()"
              class="text-xs font-bold text-primary hover:underline inline-flex items-center gap-1 cursor-pointer"
            >
              <span class="material-symbols-outlined text-[15px]">upload</span>
              <span>{{ activeLogoUrl ? 'Change Logo' : 'Upload Logo' }}</span>
            </button>
          </div>

          <div class="grid grid-cols-3 gap-2">
            <button
              v-for="opt in [
                { id: 'custom', label: 'My Logo', disabled: !activeLogoUrl },
                { id: 'monogram', label: 'Monogram', disabled: false },
                { id: 'pandastays', label: 'PandaStays', disabled: false }
              ]"
              :key="opt.id"
              type="button"
              :disabled="opt.disabled"
              @click="cardConfig.logoMode = opt.id"
              class="py-2 px-2.5 rounded-xl border font-bold text-center cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
              :class="
                cardConfig.logoMode === opt.id
                  ? 'bg-hero-dark text-white border-hero-dark'
                  : 'bg-surface-dim text-on-surface-variant border-border-card'
              "
            >
              {{ opt.label }}
            </button>
          </div>

          <div>
            <label class="block text-[10px] font-bold uppercase tracking-wider text-on-surface-muted mb-1.5">
              When Someone Scans Your Card QR Code:
            </label>
            <div class="grid grid-cols-2 gap-2">
              <button
                v-for="qrOpt in [
                  { id: 'whatsapp', label: 'Open WhatsApp Chat', icon: 'chat' },
                  { id: 'vcard', label: 'Save Phone Contact (vCard)', icon: 'contact_phone' },
                  { id: 'website', label: 'Open Website URL', icon: 'language' },
                  { id: 'none', label: 'Hide QR Code', icon: 'visibility_off' }
                ]"
                :key="qrOpt.id"
                type="button"
                @click="cardConfig.qrMode = qrOpt.id"
                class="p-2.5 rounded-xl border text-left inline-flex items-center gap-1.5 font-semibold cursor-pointer"
                :class="
                  cardConfig.qrMode === qrOpt.id
                    ? 'border-primary bg-primary-container/40 text-primary font-bold'
                    : 'border-border-card bg-surface-dim text-on-surface-variant'
                "
              >
                <span class="material-symbols-outlined text-[15px]">{{ qrOpt.icon }}</span>
                <span class="truncate">{{ qrOpt.label }}</span>
              </button>
            </div>
          </div>
        </div>

        <!-- 3. Text & Contact Details -->
        <div class="card-bento p-5 bg-surface space-y-3 text-xs">
          <h2 class="text-sm font-bold text-on-surface flex items-center gap-2">
            <span class="material-symbols-outlined text-primary text-[19px]">edit_note</span>
            3. Card Text &amp; Contact Lines
          </h2>

          <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div class="sm:col-span-2">
              <label class="block text-[10px] font-bold uppercase text-on-surface-muted mb-1">Property / Lodge / Company Name</label>
              <input v-model="cardConfig.businessName" type="text" class="w-full px-3 py-2 rounded-xl bg-surface-dim border border-border-card text-sm font-semibold" />
            </div>

            <div class="sm:col-span-2">
              <label class="block text-[10px] font-bold uppercase text-on-surface-muted mb-1">Tagline / Specialty</label>
              <input v-model="cardConfig.tagline" type="text" class="w-full px-3 py-2 rounded-xl bg-surface-dim border border-border-card text-xs" />
            </div>

            <div>
              <label class="block text-[10px] font-bold uppercase text-on-surface-muted mb-1">Your Full Name</label>
              <input v-model="cardConfig.personName" type="text" class="w-full px-3 py-2 rounded-xl bg-surface-dim border border-border-card text-xs font-semibold" />
            </div>

            <div>
              <label class="block text-[10px] font-bold uppercase text-on-surface-muted mb-1">Title / Role</label>
              <input v-model="cardConfig.jobTitle" type="text" class="w-full px-3 py-2 rounded-xl bg-surface-dim border border-border-card text-xs" />
            </div>

            <div>
              <label class="block text-[10px] font-bold uppercase text-on-surface-muted mb-1">Primary Phone / WhatsApp</label>
              <input v-model="cardConfig.phonePrimary" type="text" class="w-full px-3 py-2 rounded-xl bg-surface-dim border border-border-card text-xs font-data-mono" />
            </div>

            <div>
              <label class="block text-[10px] font-bold uppercase text-on-surface-muted mb-1">Second Phone (Optional)</label>
              <input v-model="cardConfig.phoneSecondary" type="text" placeholder="+260..." class="w-full px-3 py-2 rounded-xl bg-surface-dim border border-border-card text-xs font-data-mono" />
            </div>

            <div>
              <label class="block text-[10px] font-bold uppercase text-on-surface-muted mb-1">Email Address</label>
              <input v-model="cardConfig.email" type="email" class="w-full px-3 py-2 rounded-xl bg-surface-dim border border-border-card text-xs font-data-mono" />
            </div>

            <div>
              <label class="block text-[10px] font-bold uppercase text-on-surface-muted mb-1">Website</label>
              <input v-model="cardConfig.website" type="text" class="w-full px-3 py-2 rounded-xl bg-surface-dim border border-border-card text-xs font-data-mono" />
            </div>

            <div class="sm:col-span-2">
              <label class="block text-[10px] font-bold uppercase text-on-surface-muted mb-1">Physical Address / Location</label>
              <input v-model="cardConfig.address" type="text" class="w-full px-3 py-2 rounded-xl bg-surface-dim border border-border-card text-xs" />
            </div>

            <div class="sm:col-span-2">
              <label class="block text-[10px] font-bold uppercase text-on-surface-muted mb-1">Back Side Call-to-Action</label>
              <input v-model="cardConfig.backHeadline" type="text" class="w-full px-3 py-2 rounded-xl bg-surface-dim border border-border-card text-xs" />
            </div>
          </div>
        </div>
      </div>

      <!-- RIGHT 7 COLS: Live 300-DPI Dual-Sided Studio Preview Stage -->
      <div class="lg:col-span-7 space-y-4 lg:sticky lg:top-20">
        <div class="card-bento p-5 bg-surface space-y-4">
          <div class="flex flex-wrap items-center justify-between gap-2 border-b border-border-card pb-3">
            <div class="flex items-center gap-2">
              <span class="w-2.5 h-2.5 rounded-full bg-primary animate-pulse"></span>
              <h2 class="text-sm font-bold text-on-surface">
                Live 300-DPI Preview (Standard 3.5&Prime; &times; 2.0&Prime; / 89mm &times; 51mm)
              </h2>
            </div>

            <div class="inline-flex items-center p-1 rounded-full bg-surface-dim border border-border-card text-xs">
              <button
                v-for="tab in [
                  { id: 'both', label: 'Front + Back' },
                  { id: 'front', label: 'Front Only' },
                  { id: 'back', label: 'Back Only' }
                ]"
                :key="tab.id"
                type="button"
                @click="previewMode = tab.id"
                class="px-3 py-1 rounded-full font-bold cursor-pointer transition-colors"
                :class="previewMode === tab.id ? 'bg-hero-dark text-white' : 'text-on-surface-variant'"
              >
                {{ tab.label }}
              </button>
            </div>
          </div>

          <!-- Studio Backdrop Canvas Stage -->
          <div class="p-4 sm:p-6 rounded-3xl bg-hatch-diagonal border border-border-card space-y-5">
            <!-- FRONT CARD -->
            <div v-show="previewMode !== 'back'" class="space-y-2">
              <div class="flex items-center justify-between px-1">
                <span class="text-[11px] font-bold uppercase tracking-wider text-on-surface-muted font-data-mono">
                  Front Side &bull; Contact &amp; Identity
                </span>
                <button
                  type="button"
                  @click="downloadSingleSidePng('front')"
                  class="text-xs font-bold text-primary hover:underline inline-flex items-center gap-1 cursor-pointer"
                >
                  <span class="material-symbols-outlined text-[15px]">download</span>
                  <span>Front PNG</span>
                </button>
              </div>
              <canvas
                ref="frontCanvasRef"
                :width="CARD_WIDTH_PX"
                :height="CARD_HEIGHT_PX"
                class="w-full h-auto rounded-2xl shadow-xl block mx-auto max-w-[560px]"
              ></canvas>
            </div>

            <!-- BACK CARD -->
            <div v-show="previewMode !== 'front'" class="space-y-2">
              <div class="flex items-center justify-between px-1">
                <span class="text-[11px] font-bold uppercase tracking-wider text-on-surface-muted font-data-mono">
                  Back Side &bull; Brand Crest &amp; Scannable QR
                </span>
                <button
                  type="button"
                  @click="downloadSingleSidePng('back')"
                  class="text-xs font-bold text-primary hover:underline inline-flex items-center gap-1 cursor-pointer"
                >
                  <span class="material-symbols-outlined text-[15px]">download</span>
                  <span>Back PNG</span>
                </button>
              </div>
              <canvas
                ref="backCanvasRef"
                :width="CARD_WIDTH_PX"
                :height="CARD_HEIGHT_PX"
                class="w-full h-auto rounded-2xl shadow-xl block mx-auto max-w-[560px]"
              ></canvas>
            </div>
          </div>

          <!-- Print & Softcopy Export Footer Options -->
          <div class="p-4 rounded-2xl bg-surface-dim border border-border-card flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
            <label class="inline-flex items-center gap-2 cursor-pointer select-none">
              <input v-model="includeBackOnPrint" type="checkbox" class="w-4 h-4 accent-primary" />
              <span class="font-semibold text-on-surface">
                Include Page 2 (Back Side) when printing A4 8-Card Cut Sheet
              </span>
            </label>

            <div class="flex items-center gap-2">
              <button
                type="button"
                @click="cardConfig.cornerStyle = cardConfig.cornerStyle === 'rounded' ? 'sharp' : 'rounded'"
                class="px-3 py-1.5 rounded-full bg-surface border border-border-card font-semibold text-on-surface cursor-pointer"
              >
                Corners: {{ cardConfig.cornerStyle === 'rounded' ? 'Rounded Digital' : 'Sharp Print' }}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>
