<script setup>
import { ref, computed, watch } from 'vue'
import { useStore } from '../lib/store'
import { PROPERTY_TYPES } from '../lib/propertyTerminology'
import {
  ZAMBIA_PROVINCES,
  OTHER_CITY_VALUE,
  getCitiesForProvince,
  formatZambianPropertyAddress
} from '../lib/zambiaLocations'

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
const province = ref('Lusaka')
const city = ref('Lusaka')
const customCity = ref('')
const propertyType = ref('boarding_house')
const isSubmitting = ref(false)
const errorMessage = ref('')

const availableCities = computed(() => getCitiesForProvince(province.value))
const isOtherCity = computed(() => city.value === OTHER_CITY_VALUE)

watch(province, (nextProvince) => {
  const cities = getCitiesForProvince(nextProvince)
  if (!cities.includes(city.value)) {
    city.value = cities[0] || OTHER_CITY_VALUE
  }
  if (city.value !== OTHER_CITY_VALUE) {
    customCity.value = ''
  }
})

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
  const trimmedCustomCity = customCity.value.trim()

  if (!trimmedName) {
    errorMessage.value = 'Please enter your boarding house or property name.'
    return
  }
  if (!trimmedAddress) {
    errorMessage.value = 'Please enter the street address or area.'
    return
  }
  if (isOtherCity.value && !trimmedCustomCity) {
    errorMessage.value = 'Please enter the town or area name since "Other" is selected.'
    return
  }

  const fullAddress = formatZambianPropertyAddress({
    streetAddress: trimmedAddress,
    province: province.value,
    city: city.value,
    customCity: trimmedCustomCity
  })

  isSubmitting.value = true
  try {
    const created = await createProperty({
      name: trimmedName,
      address: fullAddress,
      propertyType: propertyType.value
    })
    name.value = ''
    address.value = ''
    customCity.value = ''
    propertyType.value = 'boarding_house'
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
              type="button"
              @click="handleClose"
              class="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center transition-colors cursor-pointer"
              title="Close"
            >
              <span class="material-symbols-outlined text-[18px]">close</span>
            </button>
          </div>
          <p class="text-xs text-white/75 mt-3 leading-relaxed">
            {{
              required
                ? 'Choose Basic Suite (Boarding House or Residential Units) or Executive Suite (Lodge / Guest House POS) to tailor your workspace.'
                : 'Each property gets its own inventory, ledger, receipts, and operations under one login.'
            }}
          </p>
        </div>

        <!-- Form -->
        <form @submit.prevent="handleSubmit" class="p-6 space-y-4">
          <div v-if="errorMessage" class="p-3 rounded-xl bg-error-container/50 border border-error/30 text-error text-xs font-medium flex items-center gap-2">
            <span class="material-symbols-outlined text-[16px] shrink-0">error</span>
            <span>{{ errorMessage }}</span>
          </div>

          <!-- Property Mode Picker -->
          <div class="space-y-1.5">
            <label class="block text-xs font-bold uppercase tracking-wider text-on-surface-variant">
              Property Type <span class="text-error">*</span>
            </label>
            <div class="grid grid-cols-1 gap-2.5">
              <button
                v-for="pt in PROPERTY_TYPES"
                :key="pt.id"
                type="button"
                @click="propertyType = pt.id"
                class="p-3 rounded-2xl border text-left transition-all cursor-pointer"
                :class="
                  propertyType === pt.id
                    ? 'border-primary bg-primary-container/45 ring-2 ring-primary/20'
                    : 'border-border-card bg-surface-dim/50 hover:border-primary/40'
                "
              >
                <div class="flex items-center justify-between gap-2">
                  <span class="flex items-center gap-1.5 text-xs font-bold text-on-surface">
                    <span class="material-symbols-outlined text-[17px] text-primary">{{ pt.icon }}</span>
                    <span>{{ pt.label }}</span>
                    <span
                      class="text-[9px] font-extrabold uppercase tracking-wider px-1.5 py-0.5 rounded-full"
                      :class="pt.id === 'hospitality' ? 'bg-hero-dark text-primary-accent' : 'bg-surface border border-border-card text-on-surface-muted'"
                    >
                      {{ pt.suite }}
                    </span>
                  </span>
                  <span
                    v-if="propertyType === pt.id"
                    class="material-symbols-outlined text-[16px] text-primary"
                  >check_circle</span>
                </div>
                <p class="text-[11px] text-on-surface-variant mt-1 leading-snug">
                  {{ pt.description }}
                </p>
              </button>
            </div>
          </div>

          <div class="space-y-1.5">
            <label class="block text-xs font-bold uppercase tracking-wider text-on-surface-variant">
              {{ propertyType === 'hospitality' ? 'Lodge / Guest House Name' : (propertyType === 'residential' ? 'Property / Complex Name' : 'Boarding House / Property Name') }} <span class="text-error">*</span>
            </label>
            <input
              v-model="name"
              type="text"
              required
              :placeholder="propertyType === 'hospitality' ? 'e.g. Zambezi Palms Lodge' : (propertyType === 'residential' ? 'e.g. Kabulonga Executive Houses' : 'e.g. Greenview Boarding House')"
              class="w-full px-3.5 py-2.5 rounded-xl bg-surface-dim border border-border-card text-sm text-on-surface placeholder:text-on-surface-muted focus:outline-none focus:border-primary focus:bg-surface transition-colors"
            />
          </div>

          <!-- Cascading Province -> City / Town Picker -->
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div class="space-y-1.5">
              <label class="block text-xs font-bold uppercase tracking-wider text-on-surface-variant">
                Province <span class="text-error">*</span>
              </label>
              <select
                v-model="province"
                class="w-full px-3 py-2.5 rounded-xl bg-surface-dim border border-border-card text-sm text-on-surface focus:outline-none focus:border-primary focus:bg-surface transition-colors"
              >
                <option v-for="p in ZAMBIA_PROVINCES" :key="p.name" :value="p.name">
                  {{ p.name }} Province
                </option>
              </select>
            </div>

            <div class="space-y-1.5">
              <label class="block text-xs font-bold uppercase tracking-wider text-on-surface-variant">
                City / Town <span class="text-error">*</span>
              </label>
              <select
                v-model="city"
                class="w-full px-3 py-2.5 rounded-xl bg-surface-dim border border-border-card text-sm text-on-surface focus:outline-none focus:border-primary focus:bg-surface transition-colors"
              >
                <option v-for="c in availableCities" :key="c" :value="c">
                  {{ c === OTHER_CITY_VALUE ? 'Other (Enter manually)' : c }}
                </option>
              </select>
            </div>
          </div>

          <!-- Custom Town Input when "Other" is selected -->
          <div v-if="isOtherCity" class="space-y-1.5">
            <label class="block text-xs font-bold uppercase tracking-wider text-on-surface-variant">
              Enter Your Town / Area <span class="text-error">*</span>
            </label>
            <input
              v-model="customCity"
              type="text"
              required
              :placeholder="`e.g. Town or district in ${province} Province`"
              class="w-full px-3.5 py-2.5 rounded-xl bg-surface-dim border border-primary/50 text-sm text-on-surface placeholder:text-on-surface-muted focus:outline-none focus:border-primary focus:bg-surface transition-colors"
            />
          </div>

          <div class="space-y-1.5">
            <label class="block text-xs font-bold uppercase tracking-wider text-on-surface-variant">
              Street Address / Plot / Area <span class="text-error">*</span>
            </label>
            <input
              v-model="address"
              type="text"
              required
              placeholder="e.g. Plot 14, Independence Avenue, Woodlands"
              class="w-full px-3.5 py-2.5 rounded-xl bg-surface-dim border border-border-card text-sm text-on-surface placeholder:text-on-surface-muted focus:outline-none focus:border-primary focus:bg-surface transition-colors"
            />
          </div>

          <div class="pt-2 flex items-center justify-end gap-2.5">
            <button
              v-if="!required"
              type="button"
              @click="handleClose"
              class="px-4 py-2 rounded-full border border-border-card text-xs font-semibold text-on-surface-variant hover:bg-surface-dim transition-colors cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              :disabled="isSubmitting"
              class="btn-pill-primary px-5 py-2.5 text-xs font-semibold disabled:opacity-60 cursor-pointer"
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
