<script setup>
import { ref, computed, watch } from 'vue'
import { useStore, parseAmountInput } from '../lib/store'
import { paymentService } from '../services/paymentService'

const props = defineProps({
  isOpen: {
    type: Boolean,
    default: false
  }
})

const emit = defineEmits(['close', 'paymentSuccess'])
const { state, recordPayment } = useStore()

const PAYMENT_CHANNELS = [
  { id: 'cash', label: 'Cash', shortLabel: 'Cash', icon: 'payments', isMomo: false, operator: null },
  { id: 'bank_transfer', label: 'Bank Transfer', shortLabel: 'Bank / EFT', icon: 'account_balance', isMomo: false, operator: null },
  { id: 'momo_mtn', label: 'MTN Mobile Money', shortLabel: 'MTN MoMo', icon: 'smartphone', isMomo: true, operator: 'mtn' },
  { id: 'momo_airtel', label: 'Airtel Money', shortLabel: 'Airtel Money', icon: 'smartphone', isMomo: true, operator: 'airtel' },
  { id: 'momo_zamtel', label: 'Zamtel Kwacha', shortLabel: 'Zamtel', icon: 'smartphone', isMomo: true, operator: 'zamtel' }
]

const paymentForm = ref({
  tenantId: '',
  phoneNumber: '',
  amount: '',
  paymentMethod: 'cash',
  manualReference: '',
  generateReceipt: true
})

const selectedChannel = computed(() => {
  return PAYMENT_CHANNELS.find((c) => c.id === paymentForm.value.paymentMethod) || PAYMENT_CHANNELS[0]
})

const isMomoMethod = computed(() => Boolean(selectedChannel.value?.isMomo))

const selectedTenant = computed(() => {
  return state.tenants.find((t) => t.id === paymentForm.value.tenantId) || state.tenants[0] || null
})

const syncSelectedTenantDefaults = () => {
  const tenant = selectedTenant.value
  if (!tenant) return
  if (!paymentForm.value.tenantId) {
    paymentForm.value.tenantId = tenant.id
  }
  paymentForm.value.phoneNumber = tenant.phone || ''
  const targetBed = state.bedSpaces.find(
    (b) => b.tenantId === tenant.id || b.tenantName === tenant.name
  )
  if (targetBed) {
    paymentForm.value.amount = String(targetBed.balanceDue || targetBed.rent_amount || '')
  } else if (tenant.rent_amount) {
    paymentForm.value.amount = String(tenant.rent_amount)
  }
}

watch(
  () => props.isOpen,
  (open) => {
    if (open) {
      statusMessage.value = ''
      isError.value = false
      generatedReceipt.value = null
      paymentForm.value.manualReference = ''
      if (state.tenants.length > 0) {
        if (!state.tenants.some((t) => t.id === paymentForm.value.tenantId)) {
          paymentForm.value.tenantId = state.tenants[0].id
        }
        syncSelectedTenantDefaults()
      }
    }
  },
  { immediate: true }
)

const onTenantChange = () => {
  syncSelectedTenantDefaults()
}

const isSubmitting = ref(false)
const statusMessage = ref('')
const isError = ref(false)
const generatedReceipt = ref(null)

const submitButtonLabel = computed(() => {
  if (paymentForm.value.paymentMethod === 'cash') return 'Record Cash Payment'
  if (paymentForm.value.paymentMethod === 'bank_transfer') return 'Record Bank Transfer'
  return `Send ${selectedChannel.value.shortLabel} STK Push`
})

const handleClose = () => {
  if (isSubmitting.value) return
  statusMessage.value = ''
  isError.value = false
  generatedReceipt.value = null
  emit('close')
}

const submitPayment = async () => {
  isSubmitting.value = true
  statusMessage.value = ''
  isError.value = false

  try {
    const tenant = selectedTenant.value
    if (!tenant) {
      statusMessage.value = 'Please assign at least one tenant before recording a payment.'
      isError.value = true
      return
    }

    const parsedAmount = parseAmountInput(paymentForm.value.amount, 0)
    if (parsedAmount <= 0) {
      statusMessage.value = 'Please enter a valid payment amount greater than 0.'
      isError.value = true
      return
    }

    const channel = selectedChannel.value
    let refNum = ''

    if (channel.isMomo) {
      refNum = `PS-MOMO-${Date.now().toString(36)}`
      if (tenant?.tenancy_id) {
        try {
          const pushRes = await paymentService.triggerMoMoPush({
            tenancyId: tenant.tenancy_id,
            phone: paymentForm.value.phoneNumber,
            amount: parsedAmount,
            operator: channel.operator
          })
          if (pushRes?.reference) {
            refNum = pushRes.reference
          }
        } catch (pushErr) {
          console.warn('STK push notice:', pushErr.message)
        }
      }
    } else {
      const cleanRef = String(paymentForm.value.manualReference || '').trim()
      const prefix = channel.id === 'cash' ? 'CASH' : 'BANK'
      refNum = cleanRef || `${prefix}-${Date.now().toString(36).toUpperCase()}`
    }

    const paymentRecord = await recordPayment({
      tenancyId: tenant.tenancy_id,
      tenantId: tenant.id,
      tenantName: tenant.name,
      bedLabel: tenant.bed_label || 'Assigned Space',
      amount: parsedAmount,
      paymentMethod: channel.id,
      paymentMethodLabel: channel.label,
      reference: refNum
    })

    generatedReceipt.value = paymentRecord
    statusMessage.value = channel.isMomo
      ? `STK prompt sent to ${paymentForm.value.phoneNumber}! Receipt ${paymentRecord?.receipt_number || 'issued'} created.`
      : `${channel.label} payment of ZMW ${parsedAmount.toLocaleString()} recorded! Receipt ${paymentRecord?.receipt_number || 'issued'} ready.`

    setTimeout(() => {
      emit('paymentSuccess', paymentRecord)
      handleClose()
    }, 1600)
  } catch (err) {
    console.error('Error recording payment:', err)
    statusMessage.value = err?.message || 'Failed to record payment.'
    isError.value = true
  } finally {
    isSubmitting.value = false
  }
}
</script>

<template>
  <div>
    <!-- Backdrop Overlay -->
    <div
      class="fixed inset-0 bg-inverse-surface/40 z-50 transition-opacity duration-200"
      :class="isOpen ? 'opacity-100 block' : 'opacity-0 hidden'"
      @click="handleClose"
    ></div>

    <!-- Payment Slide-over Panel -->
    <div
      class="fixed inset-y-0 right-0 w-full sm:w-110 bg-surface-container-lowest z-50 transform transition-transform duration-300 shadow-xl border-l border-outline-variant flex flex-col"
      :class="isOpen ? 'translate-x-0' : 'translate-x-full'"
    >
      <!-- Header -->
      <div class="flex items-center justify-between p-4 border-b border-outline-variant bg-surface-container-lowest">
        <div>
          <h2 class="font-bold text-base text-on-surface">Record Rent Payment</h2>
          <p class="text-xs text-on-surface-variant">Cash, Bank Transfer, or Mobile Money collection</p>
        </div>
        <button type="button" @click="handleClose" class="text-on-surface-variant hover:text-on-surface cursor-pointer">
          <span class="material-symbols-outlined">close</span>
        </button>
      </div>

      <!-- Form Body -->
      <div class="flex-1 overflow-y-auto p-5 space-y-4">
        <!-- Status Notification -->
        <div
          v-if="statusMessage"
          class="p-3 rounded-xl text-xs font-medium border"
          :class="isError ? 'bg-error-container text-error border-error/30' : 'bg-primary-container text-primary border-primary/30'"
        >
          {{ statusMessage }}
        </div>

        <!-- Tenant Selector -->
        <div>
          <label class="block text-xs font-semibold text-on-surface-variant uppercase mb-1">Select Tenant</label>
          <select
            v-model="paymentForm.tenantId"
            @change="onTenantChange"
            class="w-full h-10 px-3 bg-surface-container-low border border-outline rounded-xl text-on-surface text-sm focus:border-primary focus:outline-none"
          >
            <option v-if="state.tenants.length === 0" value="">No active tenants yet</option>
            <option v-for="t in state.tenants" :key="t.id" :value="t.id">
              {{ t.name }} — {{ t.bed_label }}<template v-if="t.room_number"> (Room {{ t.room_number }})</template>
            </option>
          </select>
        </div>

        <!-- Payment Method Selection (Cash, Bank Transfer, MTN, Airtel, Zamtel) -->
        <div>
          <label class="block text-xs font-semibold text-on-surface-variant uppercase mb-1.5">Payment Method</label>
          <div class="grid grid-cols-2 sm:grid-cols-3 gap-2">
            <label
              v-for="ch in PAYMENT_CHANNELS"
              :key="ch.id"
              class="flex items-center justify-center gap-1.5 p-2.5 rounded-xl border cursor-pointer transition-colors text-center"
              :class="
                paymentForm.paymentMethod === ch.id
                  ? 'border-primary bg-primary-container/50 text-primary font-bold shadow-2xs'
                  : 'border-outline-variant bg-surface-container-low text-on-surface-variant hover:border-primary/40'
              "
            >
              <input type="radio" :value="ch.id" v-model="paymentForm.paymentMethod" class="sr-only" />
              <span class="material-symbols-outlined text-[16px]">{{ ch.icon }}</span>
              <span class="text-xs">{{ ch.shortLabel }}</span>
            </label>
          </div>
        </div>

        <!-- Amount -->
        <div>
          <label class="block text-xs font-semibold text-on-surface-variant uppercase mb-1">Payment Amount (ZMW)</label>
          <div class="relative">
            <span class="absolute left-3 top-2.5 font-data-mono text-xs font-semibold text-on-surface-variant">ZMW</span>
            <input
              v-model="paymentForm.amount"
              type="text"
              inputmode="decimal"
              placeholder="e.g. 1,500"
              class="w-full h-10 pl-14 pr-3 bg-surface-container-low border border-outline rounded-xl text-on-surface font-data-mono font-bold text-sm focus:border-primary focus:outline-none"
            />
          </div>
        </div>

        <!-- Mobile Money Phone Number (MoMo methods only) -->
        <div v-if="isMomoMethod">
          <label class="block text-xs font-semibold text-on-surface-variant uppercase mb-1">Mobile Money Number</label>
          <input
            v-model="paymentForm.phoneNumber"
            type="text"
            placeholder="+260 97 1234567"
            class="w-full h-10 px-3 bg-surface-container-low border border-outline rounded-xl text-on-surface font-data-mono text-sm focus:border-primary focus:outline-none"
          />
        </div>

        <!-- Optional Reference / Receipt Note (Cash & Bank Transfer) -->
        <div v-else>
          <label class="block text-xs font-semibold text-on-surface-variant uppercase mb-1">
            {{ paymentForm.paymentMethod === 'cash' ? 'Cash Receipt Note (Optional)' : 'Bank / EFT Reference (Optional)' }}
          </label>
          <input
            v-model="paymentForm.manualReference"
            type="text"
            :placeholder="paymentForm.paymentMethod === 'cash' ? 'e.g. Cash paid to caretaker' : 'e.g. FNB EFT 904112'"
            class="w-full h-10 px-3 bg-surface-container-low border border-outline rounded-xl text-on-surface font-data-mono text-sm focus:border-primary focus:outline-none"
          />
          <p class="text-[11px] text-on-surface-variant mt-1">
            Recorded immediately as a cleared payment with an official QR-verified receipt.
          </p>
        </div>

        <!-- Digital Receipt Checkbox -->
        <div class="pt-1">
          <label class="flex items-center gap-2 cursor-pointer text-xs text-on-surface select-none">
            <input
              v-model="paymentForm.generateReceipt"
              type="checkbox"
              class="w-4 h-4 text-primary rounded-xs border-outline focus:ring-primary"
            />
            <span class="font-medium">Generate official downloadable PDF &amp; QR receipt</span>
          </label>
        </div>

        <!-- Receipt Preview Box -->
        <div class="receipt-paper p-3.5 rounded-xl text-xs font-data-mono space-y-1.5 mt-3">
          <div class="flex justify-between text-on-surface-variant border-b border-outline-variant pb-1.5">
            <span>{{ state.currentProperty?.name || 'PandaStays Ledger' }}</span>
            <span>{{ selectedChannel.shortLabel }}</span>
          </div>
          <div class="flex justify-between pt-1">
            <span class="text-on-surface-variant">Payer:</span>
            <span class="font-semibold text-on-surface">{{ selectedTenant?.name || '—' }}</span>
          </div>
          <div class="flex justify-between">
            <span class="text-on-surface-variant">Space:</span>
            <span>{{ selectedTenant?.bed_label || '—' }}</span>
          </div>
          <div class="flex justify-between">
            <span class="text-on-surface-variant">Channel:</span>
            <span>{{ selectedChannel.label }}</span>
          </div>
          <div class="flex justify-between font-bold text-primary pt-1.5 border-t border-outline-variant/60">
            <span>Total:</span>
            <span>ZMW {{ parseAmountInput(paymentForm.amount, 0).toLocaleString() }}</span>
          </div>
        </div>
      </div>

      <!-- Footer Buttons -->
      <div class="p-4 border-t border-border-card bg-surface flex items-center justify-end gap-3">
        <button
          type="button"
          @click="handleClose"
          class="btn-pill-outline text-xs cursor-pointer"
        >
          Cancel
        </button>
        <button
          type="button"
          @click="submitPayment"
          :disabled="isSubmitting || !paymentForm.amount || state.tenants.length === 0"
          class="btn-pill-primary text-xs disabled:opacity-50 cursor-pointer"
        >
          <span v-if="isSubmitting" class="material-symbols-outlined animate-spin text-[16px]">sync</span>
          <span v-else class="material-symbols-outlined text-[16px]">{{ selectedChannel.icon }}</span>
          <span>{{ submitButtonLabel }}</span>
        </button>
      </div>
    </div>
  </div>
</template>
