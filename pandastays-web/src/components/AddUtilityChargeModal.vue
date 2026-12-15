<script setup>
import { ref, computed, watch } from 'vue'
import { useStore, parseAmountInput } from '../lib/store'
import {
  UTILITY_CHARGE_CATEGORIES,
  validateUtilityCharge,
  buildDefaultChargeDescription
} from '../lib/utilityCharges'

const props = defineProps({
  isOpen: {
    type: Boolean,
    default: false
  }
})

const emit = defineEmits(['close', 'created'])
const { state, addUtilityCharge } = useStore()

const activeTenancies = computed(() => {
  return (state.tenancies || [])
    .filter((tc) => tc.status === 'active')
    .map((tc) => {
      const tenant = state.tenants.find((t) => t.id === tc.tenant_id)
      const bed = state.bedSpaces.find((b) => b.id === tc.bed_space_id)
      return {
        id: tc.id,
        tenantName: tc.tenant_name || tenant?.name || 'Tenant',
        unitLabel: tc.bed_label || bed?.label || 'Unit'
      }
    })
})

const todayIso = new Date().toISOString().slice(0, 10)
const currentMonthYm = todayIso.slice(0, 7)

const form = ref({
  tenancyId: '',
  category: 'water',
  amount: '150',
  billingMonth: currentMonthYm,
  dueDate: todayIso,
  description: ''
})

const errorMessage = ref('')
const isSaving = ref(false)

watch(
  () => props.isOpen,
  (open) => {
    if (open) {
      errorMessage.value = ''
      if (!form.value.tenancyId && activeTenancies.value.length > 0) {
        form.value.tenancyId = activeTenancies.value[0].id
      }
    }
  }
)

const selectCategory = (cat) => {
  form.value.category = cat.id
  form.value.amount = String(cat.suggestedZmw)
  form.value.description = buildDefaultChargeDescription(cat.id, form.value.billingMonth)
}

const handleClose = () => {
  if (isSaving.value) return
  emit('close')
}

const handleSubmit = async () => {
  errorMessage.value = ''
  const check = validateUtilityCharge({
    tenancyId: form.value.tenancyId,
    category: form.value.category,
    amount: parseAmountInput(form.value.amount, 0),
    billingMonth: form.value.billingMonth,
    dueDate: form.value.dueDate,
    description: form.value.description
  })

  if (!check.valid) {
    errorMessage.value = check.error
    return
  }

  isSaving.value = true
  try {
    const created = await addUtilityCharge(check.payload)
    form.value.description = ''
    emit('created', created)
    emit('close')
  } catch (err) {
    errorMessage.value =
      err?.message?.includes('idx_rent_charges_active_tenancy_month')
        ? 'Apply migrations/20261212_production_baseline.sql in Supabase so utility charges can sit alongside monthly rent.'
        : (err?.message || 'Could not save utility charge.')
  } finally {
    isSaving.value = false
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
        <div class="card-bento-hero bg-topo-dark p-5 text-white rounded-none border-0 flex items-start justify-between gap-3">
          <div>
            <p class="text-[11px] font-bold uppercase tracking-wider text-primary-accent">Utilities &amp; Extra Billing</p>
            <h3 class="text-lg font-bold tracking-tight mt-0.5">Add Utility or Extra Charge</h3>
            <p class="text-xs text-white/75 mt-1">
              Attaches Water, ZESCO, Garbage, or Security levies directly to the tenant's FIFO monthly balance.
            </p>
          </div>
          <button
            @click="handleClose"
            class="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center transition-colors cursor-pointer"
          >
            <span class="material-symbols-outlined text-[18px]">close</span>
          </button>
        </div>

        <form @submit.prevent="handleSubmit" class="p-5 space-y-4 text-xs">
          <div v-if="errorMessage" class="p-3 rounded-xl bg-error-container/60 border border-error/30 text-error font-medium flex items-center gap-2">
            <span class="material-symbols-outlined text-[16px] shrink-0">error</span>
            <span>{{ errorMessage }}</span>
          </div>

          <div v-if="activeTenancies.length === 0" class="p-3 rounded-xl bg-surface-dim text-on-surface-variant">
            No active tenancies found for this property yet. Assign a tenant to a unit or bed first.
          </div>

          <div>
            <label class="block font-bold uppercase text-on-surface-variant mb-1">Tenant &amp; Unit *</label>
            <select
              v-model="form.tenancyId"
              required
              class="w-full px-3 py-2.5 rounded-xl bg-surface-dim border border-border-card text-sm text-on-surface focus:outline-none focus:border-primary"
            >
              <option value="" disabled>Select an active tenant...</option>
              <option v-for="tc in activeTenancies" :key="tc.id" :value="tc.id">
                {{ tc.tenantName }} — {{ tc.unitLabel }}
              </option>
            </select>
          </div>

          <div>
            <label class="block font-bold uppercase text-on-surface-variant mb-1.5">Charge Category</label>
            <div class="grid grid-cols-2 sm:grid-cols-3 gap-2">
              <button
                v-for="cat in UTILITY_CHARGE_CATEGORIES"
                :key="cat.id"
                type="button"
                @click="selectCategory(cat)"
                class="flex items-center gap-1.5 px-2.5 py-2 rounded-xl border text-left transition-all cursor-pointer"
                :class="
                  form.category === cat.id
                    ? 'border-primary bg-primary-container/50 text-primary font-bold'
                    : 'border-border-card bg-surface-dim/50 text-on-surface-variant hover:border-primary/40'
                "
              >
                <span class="material-symbols-outlined text-[16px]">{{ cat.icon }}</span>
                <span class="truncate">{{ cat.shortLabel }}</span>
              </button>
            </div>
          </div>

          <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label class="block font-bold uppercase text-on-surface-variant mb-1">Amount (ZMW) *</label>
              <input
                v-model="form.amount"
                type="text"
                inputmode="decimal"
                placeholder="e.g. 150 or 1,500"
                required
                class="w-full px-3 py-2 rounded-xl bg-surface-dim border border-border-card text-sm font-data-mono text-on-surface focus:outline-none focus:border-primary"
              />
            </div>
            <div>
              <label class="block font-bold uppercase text-on-surface-variant mb-1">Billing Month</label>
              <input
                v-model="form.billingMonth"
                type="month"
                required
                class="w-full px-3 py-2 rounded-xl bg-surface-dim border border-border-card text-sm font-data-mono text-on-surface focus:outline-none focus:border-primary"
              />
            </div>
            <div>
              <label class="block font-bold uppercase text-on-surface-variant mb-1">Due Date</label>
              <input
                v-model="form.dueDate"
                type="date"
                required
                class="w-full px-3 py-2 rounded-xl bg-surface-dim border border-border-card text-sm font-data-mono text-on-surface focus:outline-none focus:border-primary"
              />
            </div>
          </div>

          <div>
            <label class="block font-bold uppercase text-on-surface-variant mb-1">Description (Shown on Ledger)</label>
            <input
              v-model="form.description"
              type="text"
              placeholder="e.g. Water Bill — Dec 2026"
              class="w-full px-3 py-2 rounded-xl bg-surface-dim border border-border-card text-sm text-on-surface focus:outline-none focus:border-primary"
            />
          </div>

          <div class="flex items-center justify-end gap-2.5 pt-2 border-t border-border-card">
            <button type="button" @click="handleClose" class="btn-pill-outline text-xs cursor-pointer">Cancel</button>
            <button
              type="submit"
              :disabled="isSaving || activeTenancies.length === 0"
              class="btn-pill-primary text-xs cursor-pointer disabled:opacity-50"
            >
              <span class="material-symbols-outlined text-[16px]">add_circle</span>
              <span>{{ isSaving ? 'Saving Charge...' : 'Add to Ledger' }}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  </transition>
</template>
