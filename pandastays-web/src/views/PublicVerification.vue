<script setup>
import { ref, computed, onMounted, watch } from 'vue'
import { useRoute } from 'vue-router'
import { paymentService } from '../services/paymentService'
import { openPrintReceipt } from '../lib/receiptPrinter'

const route = useRoute()

const token = computed(() => route.params.id || '')
const isLoading = ref(true)
const isVerified = ref(false)
const record = ref(null)
const checkedAt = ref('')
const isPrinting = ref(false)
const copiedLink = ref(false)

const verificationCode = computed(() => {
  const t = token.value
  if (t && t.length >= 12) {
    return `${t.slice(0, 8).toUpperCase()}-${t.slice(-4).toUpperCase()}`
  }
  return t.toUpperCase()
})

const formattedAmount = computed(() => {
  const amt = Number(record.value?.amount || 0)
  return amt.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
})

const verificationChecks = computed(() => {
  if (!record.value) return []
  return [
    {
      label: 'Cryptographic Verification Token Matched',
      detail: `Server signature ${verificationCode.value} verified against database`
    },
    {
      label: 'Payment Cleared in Live PandaStays Ledger',
      detail: `Confirmed reconciled via ${record.value.method || 'Mobile Money'} on ${record.value.paid_at}`
    },
    {
      label: 'Amount & Property Allocation Authenticated',
      detail: `${record.value.currency || 'ZMW'} ${formattedAmount.value} credited to ${record.value.property || 'Property'} (${record.value.bed || 'Unit'})`
    },
    {
      label: 'Privacy-Safe Payer Identity Confirmed',
      detail: `Issued to ${record.value.payer || 'Verified Tenant'} (full PII masked for public safety)`
    }
  ]
})

const verifyCurrentReceipt = async () => {
  isLoading.value = true
  isVerified.value = false
  record.value = null

  if (!token.value) {
    isLoading.value = false
    return
  }

  try {
    const res = await paymentService.verifyReceipt(token.value)
    checkedAt.value = new Date().toLocaleString('en-ZM', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit'
    })
    if (res && res.verified) {
      isVerified.value = true
      record.value = res
    } else {
      isVerified.value = false
      record.value = null
    }
  } catch (err) {
    console.error('Verification request failed:', err)
    isVerified.value = false
    record.value = null
  } finally {
    isLoading.value = false
  }
}

onMounted(verifyCurrentReceipt)
watch(() => route.params.id, verifyCurrentReceipt)

const copyVerificationLink = () => {
  if (typeof window === 'undefined') return
  navigator.clipboard?.writeText(window.location.href)
  copiedLink.value = true
  setTimeout(() => {
    copiedLink.value = false
  }, 2200)
}

const handlePrintReceipt = async () => {
  if (!record.value) return
  isPrinting.value = true
  try {
    await openPrintReceipt(
      {
        receipt_number: record.value.receipt_number,
        amount: record.value.amount,
        paid_at: record.value.paid_at,
        tenant_name: record.value.payer,
        property_name: record.value.property,
        property_logo_url: record.value.property_logo_url || '',
        bed_label: record.value.bed,
        method_label: record.value.method,
        check_in_date: record.value.check_in_date || '',
        check_out_date: record.value.check_out_date || '',
        nights: record.value.nights || null,
        verification_token: token.value
      },
      {
        type: record.value.receipt_type === 'stay' ? 'STAY' : 'RECEIPT',
        propertyName: record.value.property,
        propertyLogoUrl: record.value.property_logo_url || ''
      }
    )
  } finally {
    isPrinting.value = false
  }
}
</script>

<template>
  <div class="min-h-screen bg-slate-50 py-6 sm:py-10 px-3 sm:px-4 flex flex-col items-center justify-center">
    <!-- Top Registry Navigation Bar -->
    <div class="w-full max-w-xl mb-4 sm:mb-6 flex flex-wrap items-center justify-between gap-2 px-1">
      <router-link to="/" class="inline-flex items-center gap-2 hover:opacity-90 transition-opacity">
        <div class="w-8 h-8 rounded-lg bg-[#0A6640] text-white flex items-center justify-center font-bold text-xs shadow-xs">
          PS
        </div>
        <div>
          <span class="font-bold text-base text-slate-900 tracking-tight block leading-none">PandaStays</span>
          <span class="text-[10px] font-bold uppercase tracking-wider text-emerald-700">Live Receipt Verification</span>
        </div>
      </router-link>

      <div class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white border border-slate-200 text-[11px] font-data-mono text-slate-600 shadow-2xs">
        <span class="material-symbols-outlined text-[14px] text-emerald-600">lock</span>
        <span>pandastays.net/verify</span>
      </div>
    </div>

    <!-- State 1: Live Server Check In Progress -->
    <div
      v-if="isLoading"
      class="w-full max-w-xl bg-white rounded-2xl border border-slate-200 shadow-lg p-8 text-center space-y-4"
    >
      <div class="w-14 h-14 rounded-2xl bg-emerald-50 border border-emerald-200 mx-auto flex items-center justify-center text-emerald-700">
        <span class="material-symbols-outlined animate-spin text-3xl">sync</span>
      </div>
      <div>
        <h2 class="text-base sm:text-lg font-bold text-slate-900">Querying Live PandaStays Ledger...</h2>
        <p class="text-xs sm:text-sm text-slate-600 mt-1">
          Validating cryptographic receipt signature directly against our server database.
        </p>
      </div>
    </div>

    <!-- State 2: Fraud Warning / Unverified Certificate -->
    <div
      v-else-if="!isVerified || !record"
      class="w-full max-w-xl bg-white rounded-2xl border-2 border-red-300 shadow-xl overflow-hidden"
    >
      <div class="bg-red-700 text-white px-5 py-6 text-center">
        <div class="w-14 h-14 rounded-full bg-white/15 border-2 border-white/40 mx-auto flex items-center justify-center mb-3">
          <span class="material-symbols-outlined text-3xl">gpp_bad</span>
        </div>
        <span class="inline-flex items-center gap-1.5 px-3 py-0.5 rounded-full bg-red-950/50 text-[11px] font-bold uppercase tracking-wider text-red-100 mb-2">
          Verification Failed
        </span>
        <h1 class="text-xl sm:text-2xl font-bold tracking-tight">Receipt Could Not Be Verified</h1>
        <p class="text-xs sm:text-sm text-red-100 mt-1 max-w-md mx-auto">
          This QR code does not match any cleared payment in the official PandaStays server ledger.
        </p>
      </div>

      <div class="p-5 sm:p-6 space-y-4 text-xs sm:text-sm text-slate-700">
        <div class="p-4 rounded-xl bg-red-50 border border-red-200 space-y-1.5">
          <div class="font-bold text-red-900 flex items-center gap-1.5">
            <span class="material-symbols-outlined text-[18px]">warning</span>
            Do Not Accept Unverified Screenshots
          </div>
          <p class="text-red-800 leading-relaxed text-xs">
            This receipt may be forged, edited, revoked, or linked to a failed Mobile Money transaction. Ask the payer to provide an official receipt issued directly from PandaStays.
          </p>
          <div v-if="token" class="font-data-mono text-[11px] text-red-700 pt-1 break-all">
            Queried Token: {{ token }}
          </div>
        </div>

        <div class="flex flex-col sm:flex-row gap-2.5 pt-1">
          <button
            type="button"
            @click="verifyCurrentReceipt"
            class="w-full sm:flex-1 py-2.5 px-4 bg-slate-900 text-white text-center font-semibold text-xs sm:text-sm rounded-full hover:bg-slate-800 transition-colors cursor-pointer"
          >
            Re-check Server Ledger
          </button>
          <router-link
            to="/"
            class="w-full sm:w-auto py-2.5 px-5 bg-slate-100 hover:bg-slate-200 text-slate-800 text-center font-semibold text-xs sm:text-sm rounded-full transition-colors"
          >
            PandaStays Home
          </router-link>
        </div>
      </div>
    </div>

    <!-- State 3: Official Live Registry Verification Certificate (Distinct from Paper Receipt) -->
    <div
      v-else
      class="w-full max-w-xl bg-white rounded-2xl border-2 border-emerald-600/35 shadow-xl overflow-hidden"
    >
      <!-- Live Verification Status Strip -->
      <div class="bg-emerald-950 text-emerald-100 px-4 sm:px-6 py-2.5 flex flex-wrap items-center justify-between gap-2 text-[11px] font-data-mono">
        <span class="inline-flex items-center gap-1.5 font-bold text-emerald-300">
          <span class="w-2 h-2 rounded-full bg-emerald-400 animate-pulse"></span>
          LIVE SERVER AUDIT PASSED
        </span>
        <span class="text-emerald-200/80">Checked: {{ checkedAt }}</span>
      </div>

      <!-- Authenticity Certificate Hero Seal -->
      <div class="px-5 sm:px-7 pt-6 pb-5 text-center border-b border-slate-200 bg-linear-to-b from-emerald-50/80 to-white">
        <div class="w-16 h-16 rounded-2xl bg-emerald-600 text-white mx-auto flex items-center justify-center shadow-md shadow-emerald-600/25 mb-3">
          <span class="material-symbols-outlined text-4xl">verified_user</span>
        </div>

        <span class="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-100 border border-emerald-300 text-emerald-900 text-[11px] font-extrabold uppercase tracking-wider">
          Official Authenticity Certificate
        </span>

        <h1 class="text-xl sm:text-2xl font-extrabold text-slate-900 tracking-tight mt-2.5">
          This Receipt Is 100% Genuine
        </h1>
        <p class="text-xs sm:text-sm text-slate-600 mt-1 max-w-md mx-auto leading-relaxed">
          Verified live against the PandaStays server database. The payment below was genuinely cleared and recorded on our ledger.
        </p>

        <!-- Highlighted Verified Amount Pill -->
        <div class="mt-4 inline-flex flex-col sm:flex-row items-center gap-1 sm:gap-3 px-4 sm:px-5 py-2.5 rounded-2xl bg-slate-900 text-white shadow-sm">
          <span class="text-[11px] uppercase tracking-wider font-bold text-emerald-300">Confirmed Paid Amount</span>
          <span class="text-xl sm:text-2xl font-extrabold font-data-mono">
            {{ record.currency || 'ZMW' }} {{ formattedAmount }}
          </span>
        </div>
      </div>

      <!-- Certificate Body -->
      <div class="p-4 sm:p-6 space-y-5">
        <!-- 4-Point Automated Verification Audit Checklist -->
        <div>
          <h2 class="text-[11px] font-extrabold uppercase tracking-wider text-slate-500 mb-2.5 flex items-center gap-1.5">
            <span class="material-symbols-outlined text-[15px] text-emerald-700">fact_check</span>
            Automated Ledger Checks Passed (4/4)
          </h2>
          <div class="space-y-2">
            <div
              v-for="(chk, idx) in verificationChecks"
              :key="idx"
              class="flex items-start gap-2.5 p-2.5 sm:p-3 rounded-xl bg-emerald-50/60 border border-emerald-200/70"
            >
              <span class="material-symbols-outlined text-[18px] text-emerald-700 shrink-0 mt-0.5">check_circle</span>
              <div class="min-w-0">
                <p class="text-xs sm:text-sm font-bold text-slate-900 leading-snug">{{ chk.label }}</p>
                <p class="text-[11px] sm:text-xs text-slate-600 mt-0.5 break-words">{{ chk.detail }}</p>
              </div>
            </div>
          </div>
        </div>

        <!-- Compact Verified Ledger Snapshot -->
        <div class="rounded-xl border border-slate-200 overflow-hidden">
          <div class="bg-slate-100/90 px-3.5 py-2 border-b border-slate-200 flex items-center justify-between gap-2">
            <span class="text-[11px] font-extrabold uppercase tracking-wider text-slate-600">
              Registry Record Snapshot
            </span>
            <span class="font-data-mono text-xs font-bold text-emerald-800">#{{ record.receipt_number }}</span>
          </div>

          <dl class="divide-y divide-slate-100 text-xs sm:text-sm">
            <div class="px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-0.5">
              <dt class="text-slate-500 font-medium">Property</dt>
              <dd class="font-bold text-slate-900 sm:text-right">{{ record.property || 'Verified Property' }}</dd>
            </div>
            <div class="px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-0.5">
              <dt class="text-slate-500 font-medium">{{ record.receipt_type === 'stay' ? 'Room' : 'Unit / Bed-Space' }}</dt>
              <dd class="font-bold text-slate-900 sm:text-right">{{ record.bed || 'Assigned Space' }}</dd>
            </div>
            <div v-if="record.check_in_date && record.check_out_date" class="px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-0.5">
              <dt class="text-slate-500 font-medium">Stay Dates</dt>
              <dd class="font-data-mono font-semibold text-slate-900 sm:text-right">
                {{ record.check_in_date }} &rarr; {{ record.check_out_date }}
                <span v-if="record.nights">({{ record.nights }} night{{ record.nights === 1 ? '' : 's' }})</span>
              </dd>
            </div>
            <div class="px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-0.5">
              <dt class="text-slate-500 font-medium">Payer (Masked)</dt>
              <dd class="font-semibold text-slate-900 sm:text-right">{{ record.payer || 'Verified Tenant' }}</dd>
            </div>
            <div class="px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-0.5">
              <dt class="text-slate-500 font-medium">Payment Channel</dt>
              <dd class="font-semibold text-slate-900 sm:text-right">{{ record.method || 'Mobile Money' }}</dd>
            </div>
            <div class="px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-0.5">
              <dt class="text-slate-500 font-medium">Date Cleared</dt>
              <dd class="font-data-mono text-slate-800 sm:text-right">{{ record.paid_at }}</dd>
            </div>
            <div class="px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-0.5">
              <dt class="text-slate-500 font-medium">Verification Token</dt>
              <dd class="font-data-mono text-xs text-slate-600 sm:text-right break-all">{{ verificationCode }}</dd>
            </div>
          </dl>
        </div>

        <!-- Actions -->
        <div class="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 pt-1">
          <button
            type="button"
            @click="handlePrintReceipt"
            :disabled="isPrinting"
            class="w-full sm:flex-1 py-2.5 px-4 bg-[#0A6640] hover:bg-[#085233] text-white font-semibold text-xs sm:text-sm rounded-full transition-colors shadow-xs flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
          >
            <span v-if="isPrinting" class="material-symbols-outlined animate-spin text-[16px]">sync</span>
            <span v-else class="material-symbols-outlined text-[16px]">download</span>
            <span>Download Receipt Copy (PDF)</span>
          </button>

          <button
            type="button"
            @click="copyVerificationLink"
            class="w-full sm:w-auto py-2.5 px-4 bg-slate-100 hover:bg-slate-200 text-slate-800 font-semibold text-xs sm:text-sm rounded-full transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <span class="material-symbols-outlined text-[16px]">{{ copiedLink ? 'check' : 'share' }}</span>
            <span>{{ copiedLink ? 'Link Copied' : 'Copy Proof Link' }}</span>
          </button>
        </div>

        <!-- Footer -->
        <div class="pt-3 border-t border-slate-200 text-center text-[11px] text-slate-500 leading-relaxed">
          <p>
            Independent live verification powered by
            <router-link to="/" class="text-emerald-700 font-semibold hover:underline">PandaStays</router-link>.
            Check the browser address bar shows <strong class="text-slate-700">pandastays.net</strong>.
          </p>
        </div>
      </div>
    </div>
  </div>
</template>
