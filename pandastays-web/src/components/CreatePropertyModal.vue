<script setup>
import { ref, watch } from 'vue'
import { useStore } from '../lib/store'

const props = defineProps({
  isOpen: {
    type: Boolean,
    default: false
  },
  required: {
    type: Boolean,
    default: false
  }
})

const emit = defineEmits(['close', 'created'])
const { createProperty } = useStore()

const name = ref('')
const address = ref('')
const city = ref('Lusaka')
const isSubmitting = ref(false)
const errorMessage = ref('')

const zambianCities = ['Lusaka', 'Kitwe', 'Ndola', 'Livingstone', 'Kabwe', 'Chingola', 'Mufulira', 'Solwezi', 'Chipata', 'Other']

watch(() => props.isOpen, (open) => {
  if (open) {
    errorMessage.value = ''
  }
})

const handleClose = () => {
  if (props.required || isSubmitting.value) return
  emit('close')
}

const handleSubmit = async () => {
  errorMessage.value = ''
  const trimmedName = name.value.trim()
  const trimmedAddress = address.value.trim()

  if (!trimmedName) {
    errorMessage.value = 'Please enter your boarding house or property name.'
    return
  }
  if (!trimmedAddress) {
    errorMessage.value = 'Please enter the street address or area.'
    return
  }

  const fullAddress =
    city.value && city.value !== 'Other' && !trimmedAddress.toLowerCase().includes(city.value.toLowerCase())
      ? `${trimmedAddress}, ${city.value}, Zambia`
      : trimmedAddress

  isSubmitting.value = true
  try {
    const created = await createProperty({
      name: trimmedName,
      address: fullAddress
    })
    name.value = ''
    address.value = ''
    emit('created', created)
    emit('close')
  } catch (err) {
    errorMessage.value = err?.message || 'Could not create property. Please check your connection and try again.'
  } finally {
    isSubmitting.value = false
  }
}
</script>

<template>
  <transition
    enter-active-class="transition duration-200 ease-out"
    enter-from-class="opacity-0"
    enter-to-class="opacity-100"
    leave-active-class="transition duration-150 ease-in"
    leave-from-class="opacity-100"
    leave-to-class="opacity-0"
  >
    <div
      v-if="isOpen"
      class="fixed inset-0 z-50 flex items-center justify-center p-4 bg-hero-dark/60 backdrop-blur-xs"
      @click.self="handleClose"
    >
      <div class="w-full max-w-lg max-h-[90vh] overflow-y-auto bg-surface rounded-3xl border border-border-card shadow-2xl">
        <!-- Header -->
        <div class="card-bento-hero bg-topo-dark p-6 text-white rounded-none border-0">
          <div class="flex items-start justify-between gap-3">
            <div class="flex items-center gap-3">
              <div class="w-11 h-11 rounded-2xl bg-white/15 flex items-center justify-center shrink-0">
                <span class="material-symbols-outlined text-[24px] text-primary-accent">domain_add</span>
              </div>
              <div>
                <p class="text-xs font-bold uppercase tracking-wider text-primary-accent">
                  {{ required ? 'Welcome to PandaStays' : 'Multi-Property Portfolio' }}
                </p>
                <h2 class="text-xl font-bold tracking-tight mt-0.5">
                  {{ required ? 'Create your property' : 'Add another property' }}
                </h2>
              </div>
            </div>
            <button
              v-if="!required"
              @click="handleClose"
              class="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center transition-colors"
              title="Close"
            >
              <span class="material-symbols-outlined text-[18px]">close</span>
            </button>
          </div>
          <p class="text-xs text-white/75 mt-3 leading-relaxed">
            {{
              required
                ? 'Set up your boarding house details first so you can add rooms, allocate bed spaces, and track rent.'
                : 'Each property gets its own rooms, bed-space grid, tenants, financial ledger, and maintenance queue.'
            }}
          </p>
        </div>

        <!-- Form -->
        <form @submit.prevent="handleSubmit" class="p-6 space-y-4">
          <div v-if="errorMessage" class="p-3 rounded-xl bg-error-container/50 border border-error/30 text-error text-xs font-medium flex items-center gap-2">
            <span class="material-symbols-outlined text-[16px] shrink-0">error</span>
            <span>{{ errorMessage }}</span>
          </div>

          <div class="space-y-1.5">
            <label class="block text-xs font-bold uppercase tracking-wider text-on-surface-variant">
              Property / Boarding House Name <span class="text-error">*</span>
            </label>
            <input
              v-model="name"
              type="text"
              required
              placeholder="e.g. Greenview Boarding House"
              class="w-full px-3.5 py-2.5 rounded-xl bg-surface-dim border border-border-card text-sm text-on-surface placeholder:text-on-surface-muted focus:outline-none focus:border-primary focus:bg-surface transition-colors"
            />
          </div>

          <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div class="sm:col-span-2 space-y-1.5">
              <label class="block text-xs font-bold uppercase tracking-wider text-on-surface-variant">
                Street Address / Plot <span class="text-error">*</span>
              </label>
              <input
                v-model="address"
                type="text"
                required
                placeholder="e.g. Plot 14, Independence Avenue, Lusaka"
                class="w-full px-3.5 py-2.5 rounded-xl bg-surface-dim border border-border-card text-sm text-on-surface placeholder:text-on-surface-muted focus:outline-none focus:border-primary focus:bg-surface transition-colors"
              />
            </div>

            <div class="space-y-1.5">
              <label class="block text-xs font-bold uppercase tracking-wider text-on-surface-variant">
                City / Town
              </label>
              <select
                v-model="city"
                class="w-full px-3 py-2.5 rounded-xl bg-surface-dim border border-border-card text-sm text-on-surface focus:outline-none focus:border-primary focus:bg-surface transition-colors"
              >
                <option v-for="c in zambianCities" :key="c" :value="c">{{ c }}</option>
              </select>
            </div>
          </div>

          <div class="pt-2 flex items-center justify-end gap-2.5">
            <button
              v-if="!required"
              type="button"
              @click="handleClose"
              class="px-4 py-2 rounded-full border border-border-card text-xs font-semibold text-on-surface-variant hover:bg-surface-dim transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              :disabled="isSubmitting"
              class="btn-pill-primary px-5 py-2.5 text-xs font-semibold disabled:opacity-60"
            >
              <span class="material-symbols-outlined text-[16px]">
                {{ isSubmitting ? 'progress_activity' : 'check_circle' }}
              </span>
              <span>{{ isSubmitting ? 'Creating Property...' : (required ? 'Create Property & Continue' : 'Save Property') }}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  </transition>
</template>
