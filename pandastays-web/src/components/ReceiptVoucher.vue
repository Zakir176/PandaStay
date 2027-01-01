<script setup>
import { ref, computed, watch, onMounted } from 'vue'
import QRCode from 'qrcode'
import { openPrintReceipt } from '../lib/receiptPrinter.js'
import { resolveReceiptBrand } from '../lib/propertyBranding.js'
import { useStore } from '../lib/store.js'

const { state } = useStore()

const props = defineProps({
  receipt: {
    type: Object,
    required: true
  },
  propertyName: {
    type: String,
    default: 'Property'
  },
  propertyCity: {
    type: String,
    default: 'Republic of Zambia'
  },
  propertyLogoUrl: {
    type: String,
    default: ''
  },
  useCustomReceiptLogo: {
    type: Boolean,
    default: null
  },
  showActions: {
    type: Boolean,
    default: true
  },
  title: {
    type: String,
    default: 'Official Rent Payment Receipt'
  }
})

const emit = defineEmits(['close'])

const qrDataUrl = ref('')
const isCopied = ref(false)
const isPrinting = ref(false)

const recordId = computed(() => {
  return props.receipt?.receipt_number || props.receipt?.reference || props.receipt?.id || 'REC-UNKNOWN'
})

const formattedAmount = computed(() => {
  return Number(props.receipt?.amount || 0).toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  })
})

const verificationToken = computed(() => {
  return props.receipt?.verification_token || ''
})

const isPaid = computed(() => {
  const s = (props.receipt?.status || 'success').toLowerCase()
  return s === 'success' || s === 'paid'
})

const statusLabel = computed(() => {
  const s = (props.receipt?.status || 'success').toLowerCase()
  if (s === 'success' || s === 'paid') return 'VERIFIED PAID'
  return s.toUpperCase().replace(/_/g, ' ')
})

const isStayReceipt = computed(() => {
  return Boolean(props.receipt?.stay_id || (props.receipt?.check_in_date && props.receipt?.check_out_date))
})

const receiptBrand = computed(() =>
  resolveReceiptBrand({
    property: state.currentProperty || { name: props.propertyName },
    receipt: props.receipt,
    explicitLogoUrl: props.propertyLogoUrl,
    explicitUseCustom: typeof props.useCustomReceiptLogo === 'boolean' ? props.useCustomReceiptLogo : null
  })
)

const effectiveTitle = computed(() => {
  if (isStayReceipt.value && props.title === 'Official Rent Payment Receipt') {
    return 'Official Lodge Stay Receipt'
  }
  return props.title
})

const billingPeriodLabel = computed(() => {
  if (isStayReceipt.value) {
    return `${props.receipt.check_in_date} → ${props.receipt.check_out_date}`
  }
  const raw = props.receipt?.paid_at || ''
  const parsed = raw ? new Date(raw) : new Date()
  if (!Number.isNaN(parsed.getTime())) {
    return parsed.toLocaleDateString('en-ZM', { month: 'long', year: 'numeric' })
  }
  return 'Current Billing Cycle'
})

const verificationCode = computed(() => {
  const token = verificationToken.value
  if (token) return `TOKEN: ${token.slice(0, 8).toUpperCase()}-${token.slice(-4).toUpperCase()}`
  return `REF: ${recordId.value}`
})

const verifyUrl = computed(() => {
  const origin = typeof window !== 'undefined' ? window.location.origin : 'https://pandastays.net'
  const token = verificationToken.value
  if (token) {
    return `${origin}/verify/${token}`
  }
  return `${origin}/verify/${encodeURIComponent(recordId.value)}`
})

const generateQRCode = async () => {
  if (!props.receipt) return
  try {
    qrDataUrl.value = await QRCode.toDataURL(verifyUrl.value, {
      width: 240,
      margin: 1,
      color: {
        dark: '#0A6640',
        light: '#FFFFFF'
      },
      errorCorrectionLevel: 'M'
    })
  } catch (err) {
    console.error('Failed to generate receipt QR code:', err)
  }
}

watch(() => props.receipt, generateQRCode, { immediate: true })
onMounted(generateQRCode)

const copyReceiptNumber = () => {
  if (!recordId.value) return
  navigator.clipboard?.writeText(recordId.value)
  isCopied.value = true
  setTimeout(() => {
    isCopied.value = false
  }, 2000)
}

const handleDownloadPdf = async () => {
  isPrinting.value = true
  try {
    await openPrintReceipt(props.receipt, {
      propertyName: props.propertyName,
      property: state.currentProperty || null,
      propertyLogoUrl: props.propertyLogoUrl || '',
      useCustomReceiptLogo: typeof props.useCustomReceiptLogo === 'boolean' ? props.useCustomReceiptLogo : null,
      type: isStayReceipt.value ? 'STAY' : 'RECEIPT'
    })
  } finally {
    isPrinting.value = false
  }
}
</script>

<template>
  <div class="receipt-executive-wrapper w-full max-w-xl mx-auto text-left">
    <!-- Top Success State Header -->
    <div class="text-center pb-2.5 pt-0.5 px-2">
      <div class="w-10 h-10 sm:w-11 sm:h-11 rounded-full bg-emerald-100 text-emerald-700 mx-auto flex items-center justify-center mb-1.5 shadow-xs">
        <span class="material-symbols-outlined text-xl sm:text-2xl font-bold">verified</span>
      </div>
      <h3 class="font-bold text-sm sm:text-base text-on-surface">Payment Reconciled &amp; Confirmed</h3>
      <p class="text-xs text-on-surface-variant mt-0.5">
        {{ isStayReceipt ? 'Official Lodge Stay Voucher' : 'Official Rent Payment Voucher' }}
      </p>
    </div>

    <!-- Executive Printable Voucher Card -->
    <div class="bg-surface rounded-2xl border border-border-card shadow-xl overflow-hidden print:shadow-none print:border-black/30">
      <!-- Branded Header Banner -->
      <div class="relative bg-linear-to-br from-[#0A6640] to-[#064E3B] text-white p-4 sm:p-6 overflow-hidden">
        <div class="absolute -top-8 -right-8 w-32 h-32 rounded-full bg-white/10 pointer-events-none"></div>
        <div class="absolute -bottom-10 right-14 w-24 h-24 rounded-full bg-white/5 pointer-events-none"></div>

        <div class="relative z-10 flex flex-wrap items-center justify-between gap-2 mb-2.5">
          <div class="flex items-center gap-2 min-w-0">
            <div
              v-if="receiptBrand.useCustomLogo"
              class="w-8 h-8 sm:w-9 sm:h-9 rounded-lg bg-white border border-white/40 p-1 flex items-center justify-center shrink-0 overflow-hidden"
            >
              <img :src="receiptBrand.logoUrl" :alt="`${propertyName} Logo`" class="w-full h-full object-contain" />
            </div>
            <div
              v-else
              class="w-7 h-7 sm:w-8 sm:h-8 rounded-lg bg-white/15 border border-white/25 text-white flex items-center justify-center font-bold text-xs shrink-0"
            >
              PS
            </div>
            <span class="text-[11px] sm:text-xs font-bold uppercase tracking-wider text-emerald-200 truncate">
              {{ receiptBrand.brandKicker }}
            </span>
          </div>

          <span
            class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold uppercase tracking-wide shrink-0"
            :class="isPaid ? 'bg-emerald-500/20 border border-emerald-400/40 text-emerald-200' : 'bg-amber-500/20 border border-amber-400/40 text-amber-200'"
          >
            <span class="w-1.5 h-1.5 rounded-full" :class="isPaid ? 'bg-emerald-400 animate-pulse' : 'bg-amber-400'"></span>
            <span>{{ statusLabel }}</span>
          </span>
        </div>

        <h2 class="text-lg sm:text-2xl font-bold tracking-tight text-white relative z-10 leading-snug">
          {{ effectiveTitle }}
        </h2>
        <p class="text-xs sm:text-sm text-emerald-100/90 mt-0.5 relative z-10 truncate">
          {{ propertyName }} &bull; {{ propertyCity }}
        </p>
      </div>

      <!-- Reference Code Strip -->
      <div class="bg-emerald-50 border-b border-emerald-100 px-3.5 sm:px-6 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs sm:text-sm font-data-mono">
        <div class="flex items-center gap-1.5 min-w-0">
          <span class="text-emerald-900 font-bold tracking-wide break-all">#{{ recordId }}</span>
          <button
            type="button"
            @click="copyReceiptNumber"
            class="text-emerald-700 hover:text-emerald-900 transition-colors p-0.5 rounded cursor-pointer shrink-0"
            title="Copy Reference Code"
          >
            <span class="material-symbols-outlined text-[15px]">
              {{ isCopied ? 'done' : 'content_copy' }}
            </span>
          </button>
        </div>
        <span class="text-emerald-700 text-[11px] sm:text-xs shrink-0">
          Issued: {{ receipt?.paid_at || new Date().toISOString().replace('T', ' ').slice(0, 16) }}
        </span>
      </div>

      <!-- Content Body -->
      <div class="p-3.5 sm:p-6 space-y-3.5 sm:space-y-4">
        <!-- Highlight Space / Period Card -->
        <div class="bg-surface-container-low border border-border-card rounded-xl p-3 sm:p-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2.5 sm:gap-4">
          <div class="flex-1 min-w-0 w-full">
            <span class="text-[11px] uppercase font-bold text-on-surface-muted tracking-wider block">
              {{ isStayReceipt ? 'Assigned Room' : 'Allocated Space' }}
            </span>
            <div class="font-bold text-sm sm:text-base text-on-surface mt-0.5 truncate">{{ receipt?.bed_label || 'Assigned Unit / Space' }}</div>
            <div class="text-xs text-on-surface-variant truncate">{{ propertyName }}</div>
          </div>
          <div class="hidden sm:block w-px h-9 bg-border-card shrink-0"></div>
          <div class="block sm:hidden w-full h-px bg-border-card/60"></div>
          <div class="sm:text-right w-full sm:w-auto shrink-0">
            <span class="text-[11px] uppercase font-bold text-on-surface-muted tracking-wider block">
              {{ isStayReceipt ? 'Stay Dates' : 'Billing Period' }}
            </span>
            <div class="font-bold text-sm text-primary mt-0.5">{{ billingPeriodLabel }}</div>
            <div class="text-[11px] text-on-surface-muted">
              {{ isStayReceipt ? `${receipt?.nights || 1} Night${Number(receipt?.nights || 1) === 1 ? '' : 's'} Hospitality Folio` : 'Verified Lease Entry' }}
            </div>
          </div>
        </div>

        <!-- Structured Data Sections -->
        <div>
          <span class="text-[11px] font-bold uppercase tracking-wider text-on-surface-muted block mb-2">
            {{ isStayReceipt ? 'Lodge Stay & Payment Record' : 'Tenancy & Payment Record' }}
          </span>
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-2 sm:gap-2.5 text-xs sm:text-sm">
            <div class="p-2.5 sm:p-3 rounded-lg bg-surface-container border border-border-card min-w-0">
              <span class="text-[11px] uppercase font-bold text-on-surface-muted block">
                {{ isStayReceipt ? 'Checked-In Guest' : 'Tenant / Payer' }}
              </span>
              <span class="font-bold text-on-surface mt-0.5 block truncate">
                {{ receipt?.tenant_name || receipt?.tenant?.name || 'Resident' }}
              </span>
            </div>
            <div class="p-2.5 sm:p-3 rounded-lg bg-surface-container border border-border-card min-w-0">
              <span class="text-[11px] uppercase font-bold text-on-surface-muted block">Payment Channel</span>
              <span class="font-semibold text-on-surface mt-0.5 block truncate">
                {{ receipt?.method_label || 'Mobile Money' }}
              </span>
            </div>
            <div class="p-2.5 sm:p-3 rounded-lg bg-surface-container border border-border-card min-w-0">
              <span class="text-[11px] uppercase font-bold text-on-surface-muted block">Gateway Reference</span>
              <span class="font-data-mono text-xs text-on-surface mt-0.5 block break-all sm:truncate">
                {{ receipt?.gateway_reference || 'MANUAL-REC' }}
              </span>
            </div>
            <div class="p-2.5 sm:p-3 rounded-lg bg-surface-container border border-border-card min-w-0">
              <span class="text-[11px] uppercase font-bold text-on-surface-muted block">Verification Status</span>
              <span class="font-semibold text-primary mt-0.5 block">Cleared &amp; Reconciled</span>
            </div>
          </div>
        </div>

        <!-- High-Contrast Total Box -->
        <div class="bg-hero-dark text-white rounded-xl p-3.5 sm:p-5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2 shadow-xs">
          <div class="min-w-0">
            <span class="text-[11px] font-bold uppercase tracking-wider text-neutral-400 block mb-0.5">
              Total Kwacha Amount Paid
            </span>
            <div class="text-xs text-emerald-400 font-medium">Reconciled on PandaStays Ledger</div>
          </div>
          <div class="text-xl sm:text-3xl font-bold font-data-mono text-white break-all">
            <span class="text-xs sm:text-sm text-neutral-400 font-semibold mr-1">ZMW</span>{{ formattedAmount }}
          </div>
        </div>

        <!-- Dedicated "Scan to Verify" Card -->
        <div class="p-3 sm:p-4 rounded-xl bg-surface-container border border-border-card flex flex-col sm:flex-row items-center sm:items-start text-center sm:text-left gap-3 sm:gap-4 overflow-hidden w-full">
          <div class="shrink-0 w-24 h-24 sm:w-22 sm:h-22 bg-white p-1.5 rounded-lg border border-border-card flex items-center justify-center mx-auto sm:mx-0 shadow-2xs">
            <img v-if="qrDataUrl" :src="qrDataUrl" alt="Scannable Verification QR Code" class="w-full h-full object-contain" />
            <span v-else class="material-symbols-outlined animate-spin text-primary">sync</span>
          </div>
          <div class="flex-1 space-y-1.5 w-full min-w-0 overflow-hidden">
            <div class="flex items-center justify-center sm:justify-start gap-1.5 text-sm font-bold text-[#0A6640]">
              <span class="material-symbols-outlined text-[18px]">qr_code_scanner</span>
              <span>Scan to Verify Online</span>
            </div>
            <p class="text-xs text-on-surface-variant leading-relaxed">
              Scan with any phone camera to open the live PandaStays Registry Certificate and confirm this receipt has not been altered.
            </p>
            <div class="bg-surface p-2 rounded-lg border border-border-card/80 space-y-0.5">
              <a
                :href="verifyUrl"
                target="_blank"
                class="font-data-mono text-[11px] sm:text-xs text-[#0A6640] hover:underline font-semibold block truncate"
                :title="verifyUrl"
              >
                {{ verifyUrl }}
              </a>
              <div class="font-data-mono text-[10px] sm:text-[11px] text-on-surface-muted truncate" :title="verificationCode">
                {{ verificationCode }}
              </div>
            </div>
          </div>
        </div>

        <!-- Official Footer -->
        <div class="pt-1 text-center text-[11px] sm:text-xs text-on-surface-muted leading-relaxed">
          <p>
            Official payment voucher issued via
            <a href="https://pandastays.net" target="_blank" class="text-primary font-medium hover:underline">pandastays.net</a>.
          </p>
          <p>&copy; 2026 PandaStays Technologies Ltd.</p>
        </div>
      </div>

      <!-- Action Buttons -->
      <div v-if="showActions" class="p-3 sm:p-4 bg-surface-container border-t border-border-card flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2 sm:gap-3 print:hidden">
        <button
          type="button"
          @click="handleDownloadPdf"
          :disabled="isPrinting"
          class="btn-pill-primary text-xs sm:text-sm py-2.5 px-4 flex-1 justify-center cursor-pointer shadow-xs w-full sm:w-auto"
        >
          <span v-if="isPrinting" class="material-symbols-outlined animate-spin text-[16px]">sync</span>
          <span v-else class="material-symbols-outlined text-[16px]">download</span>
          <span>Download Receipt (PDF)</span>
        </button>

        <button
          type="button"
          @click="$emit('close')"
          class="btn-pill-outline text-xs sm:text-sm py-2.5 px-5 justify-center cursor-pointer w-full sm:w-auto"
        >
          <span>Done</span>
        </button>
      </div>
    </div>
  </div>
</template>
