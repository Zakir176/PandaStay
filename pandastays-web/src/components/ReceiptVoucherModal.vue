<script setup>
import ReceiptVoucher from './ReceiptVoucher.vue'

const props = defineProps({
  isOpen: {
    type: Boolean,
    default: false
  },
  receipt: {
    type: Object,
    default: null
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
  }
})

const emit = defineEmits(['close'])

const handleClose = () => {
  emit('close')
}
</script>

<template>
  <div
    v-if="isOpen && receipt"
    class="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-hero-dark/65 backdrop-blur-xs"
    @click.self="handleClose"
  >
    <div class="relative w-full max-w-xl max-h-[92dvh] overflow-y-auto rounded-2xl bg-surface-dim/95 p-2.5 sm:p-4 shadow-2xl border border-border-card/80">
      <!-- Sticky Top Bar for reliable mobile close -->
      <div class="sticky top-0 z-20 flex items-center justify-between gap-2 pb-2 mb-1 print:hidden">
        <span class="badge-pill bg-surface text-on-surface-variant border border-border-card text-[11px] font-semibold">
          Digital Receipt Voucher
        </span>
        <button
          type="button"
          @click="handleClose"
          class="w-8 h-8 rounded-full bg-surface border border-border-card text-on-surface-variant hover:text-on-surface hover:border-primary/40 flex items-center justify-center shadow-xs cursor-pointer transition-colors"
          title="Close Receipt"
          aria-label="Close Receipt"
        >
          <span class="material-symbols-outlined text-[18px]">close</span>
        </button>
      </div>

      <ReceiptVoucher
        :receipt="receipt"
        :property-name="propertyName"
        :property-city="propertyCity"
        :property-logo-url="propertyLogoUrl"
        :use-custom-receipt-logo="useCustomReceiptLogo"
        :show-actions="true"
        @close="handleClose"
      />
    </div>
  </div>
</template>
