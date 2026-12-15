<script setup>
import { ref, watch } from 'vue'
import { useStore } from '../lib/store'

const props = defineProps({
  isOpen: {
    type: Boolean,
    default: false
  },
  tenant: {
    type: Object,
    default: null
  }
})

const emit = defineEmits(['close', 'saved'])
const { updateTenantProfile } = useStore()

const form = ref({
  name: '',
  email: '',
  phone: '',
  idNumber: '',
  emergencyName: '',
  emergencyPhone: ''
})

const isSaving = ref(false)
const errorMessage = ref('')

watch(
  () => [props.isOpen, props.tenant],
  ([open, t]) => {
    if (open && t) {
      errorMessage.value = ''
      form.value = {
        name: t.name || '',
        email: t.email || '',
        phone: t.phone || '',
        idNumber: t.id_number || '',
        emergencyName: t.emergency_contact_name || '',
        emergencyPhone: t.emergency_contact_phone || ''
      }
    }
  },
  { immediate: true }
)

const handleClose = () => {
  if (isSaving.value) return
  errorMessage.value = ''
  emit('close')
}

const handleSave = async () => {
  if (!props.tenant?.id) return
  errorMessage.value = ''
  isSaving.value = true
  try {
    const updated = await updateTenantProfile(props.tenant.id, {
      name: form.value.name,
      email: form.value.email,
      phone: form.value.phone,
      idNumber: form.value.idNumber,
      emergencyName: form.value.emergencyName,
      emergencyPhone: form.value.emergencyPhone
    })
    emit('saved', updated)
    emit('close')
  } catch (err) {
    errorMessage.value = err?.message || 'Could not update tenant details.'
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
      <div class="w-full max-w-lg max-h-[92vh] overflow-y-auto bg-surface rounded-3xl border border-border-card shadow-2xl">
        <div class="card-bento-hero bg-topo-dark p-5 text-white rounded-none border-0 flex items-start justify-between gap-3">
          <div>
            <p class="text-[11px] font-bold uppercase tracking-wider text-primary-accent">Tenant Profile CRUD</p>
            <h3 class="text-lg font-bold tracking-tight mt-0.5">Edit Tenant Details</h3>
            <p class="text-xs text-white/75 mt-0.5">
              Correct typos in name, phone, email, NRC, or next-of-kin details.
            </p>
          </div>
          <button
            type="button"
            @click="handleClose"
            class="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center transition-colors cursor-pointer shrink-0"
          >
            <span class="material-symbols-outlined text-[18px]">close</span>
          </button>
        </div>

        <form @submit.prevent="handleSave" class="p-5 space-y-4 text-xs">
          <div
            v-if="errorMessage"
            class="p-3 rounded-xl bg-error-container/60 border border-error/30 text-error font-medium flex items-start gap-2"
          >
            <span class="material-symbols-outlined text-[16px] shrink-0 mt-0.5">error</span>
            <span>{{ errorMessage }}</span>
          </div>

          <div class="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div class="sm:col-span-2">
              <label class="block font-bold uppercase text-on-surface-variant mb-1">Full Name *</label>
              <input
                v-model="form.name"
                type="text"
                required
                placeholder="e.g. Chanda Mwila"
                class="w-full px-3.5 py-2.5 rounded-xl bg-surface-dim border border-border-card text-sm text-on-surface focus:outline-none focus:border-primary"
              />
            </div>

            <div>
              <label class="block font-bold uppercase text-on-surface-variant mb-1">Email Address *</label>
              <input
                v-model="form.email"
                type="email"
                required
                placeholder="tenant@example.com"
                class="w-full px-3.5 py-2.5 rounded-xl bg-surface-dim border border-border-card text-sm text-on-surface focus:outline-none focus:border-primary"
              />
            </div>

            <div>
              <label class="block font-bold uppercase text-on-surface-variant mb-1">Phone / WhatsApp *</label>
              <input
                v-model="form.phone"
                type="text"
                required
                placeholder="+260 97 ..."
                class="w-full px-3.5 py-2.5 rounded-xl bg-surface-dim border border-border-card text-sm font-data-mono text-on-surface focus:outline-none focus:border-primary"
              />
            </div>

            <div class="sm:col-span-2">
              <label class="block font-bold uppercase text-on-surface-variant mb-1">NRC / Student ID</label>
              <input
                v-model="form.idNumber"
                type="text"
                placeholder="e.g. 245671/10/1"
                class="w-full px-3.5 py-2.5 rounded-xl bg-surface-dim border border-border-card text-sm font-data-mono text-on-surface focus:outline-none focus:border-primary"
              />
            </div>

            <div>
              <label class="block font-bold uppercase text-on-surface-variant mb-1">Emergency Contact Name</label>
              <input
                v-model="form.emergencyName"
                type="text"
                placeholder="Parent / Next of Kin"
                class="w-full px-3.5 py-2.5 rounded-xl bg-surface-dim border border-border-card text-sm text-on-surface focus:outline-none focus:border-primary"
              />
            </div>

            <div>
              <label class="block font-bold uppercase text-on-surface-variant mb-1">Emergency Phone</label>
              <input
                v-model="form.emergencyPhone"
                type="text"
                placeholder="+260 96 ..."
                class="w-full px-3.5 py-2.5 rounded-xl bg-surface-dim border border-border-card text-sm font-data-mono text-on-surface focus:outline-none focus:border-primary"
              />
            </div>
          </div>

          <div class="flex items-center justify-end gap-2.5 pt-3 border-t border-border-card">
            <button type="button" @click="handleClose" class="btn-pill-outline text-xs cursor-pointer">
              Cancel
            </button>
            <button
              type="submit"
              :disabled="isSaving"
              class="btn-pill-primary text-xs cursor-pointer disabled:opacity-50"
            >
              <span v-if="isSaving" class="material-symbols-outlined animate-spin text-[16px]">sync</span>
              <span v-else class="material-symbols-outlined text-[16px]">save</span>
              <span>{{ isSaving ? 'Saving...' : 'Save Tenant Details' }}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  </transition>
</template>
