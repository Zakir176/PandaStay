<script setup>
import { ref, computed } from 'vue'
import { useRouter } from 'vue-router'
import { useStore } from '../lib/store'
import { getPropertyTerms } from '../lib/propertyTerminology'
import RecordPaymentModal from '../components/RecordPaymentModal.vue'
import EditTenantModal from '../components/EditTenantModal.vue'
import BentoSkeleton from '../components/BentoSkeleton.vue'

const router = useRouter()
const { state, triggerWhatsAppReminder, vacateTenant } = useStore()
const terms = computed(() => getPropertyTerms(state.currentProperty))

const searchQuery = ref('')
const isPaymentModalOpen = ref(false)
const editingTenant = ref(null)
const vacatingTenant = ref(null)
const isVacating = ref(false)
const vacateError = ref('')
const toastMessage = ref('')

const showToast = (msg) => {
  toastMessage.value = msg
  setTimeout(() => {
    toastMessage.value = ''
  }, 3600)
}

const filteredTenants = computed(() => {
  if (!searchQuery.value) return state.tenants
  const q = searchQuery.value.toLowerCase()
  return state.tenants.filter(
    (t) =>
      t.name?.toLowerCase().includes(q) ||
      t.email?.toLowerCase().includes(q) ||
      t.phone?.toLowerCase().includes(q) ||
      t.bed_label?.toLowerCase().includes(q) ||
      t.room_number?.includes(q)
  )
})

const sendReminder = async (tenant) => {
  await triggerWhatsAppReminder(tenant)
  showToast(`WhatsApp reminder opened & logged for ${tenant.name}`)
}

const goToProfile = (tenantId) => {
  router.push(`/app/tenants/${tenantId}`)
}

const openEdit = (tenant) => {
  editingTenant.value = tenant
}

const openVacate = (tenant) => {
  vacateError.value = ''
  vacatingTenant.value = tenant
}

const confirmVacate = async () => {
  if (!vacatingTenant.value) return
  isVacating.value = true
  vacateError.value = ''
  try {
    const t = vacatingTenant.value
    const matchedBed = state.bedSpaces.find((b) => b.tenantId === t.id || b.tenantName === t.name)
    await vacateTenant({
      tenancyId: t.tenancy_id,
      bedSpaceId: matchedBed?.id || t.bed_id,
      tenantId: t.id
    })
    showToast(`${t.name} has been vacated — ${terms.value.unitSingular.toLowerCase()} is now vacant.`)
    vacatingTenant.value = null
  } catch (err) {
    vacateError.value = err?.message || 'Could not vacate tenant right now.'
  } finally {
    isVacating.value = false
  }
}
</script>

<template>
  <BentoSkeleton v-if="state.isLoading" variant="table" :rows="5" />
  <div v-else class="space-y-6">
    <!-- Live Toast -->
    <transition enter-active-class="transition duration-200 ease-out" enter-from-class="opacity-0 -translate-y-2" enter-to-class="opacity-100 translate-y-0" leave-active-class="transition duration-150 ease-in" leave-from-class="opacity-100 translate-y-0" leave-to-class="opacity-0 -translate-y-2">
      <div
        v-if="toastMessage"
        class="fixed top-20 right-4 sm:right-6 z-50 flex items-center gap-3 px-4 py-3 bg-primary text-on-primary rounded-xl shadow-lg text-xs font-medium max-w-sm"
      >
        <span class="material-symbols-outlined text-[18px]">check_circle</span>
        <span>{{ toastMessage }}</span>
      </div>
    </transition>

    <RecordPaymentModal
      :is-open="isPaymentModalOpen"
      @close="isPaymentModalOpen = false"
    />

    <EditTenantModal
      :is-open="Boolean(editingTenant)"
      :tenant="editingTenant"
      @close="editingTenant = null"
      @saved="showToast('Tenant profile updated successfully.')"
    />

    <!-- Header -->
    <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-outline-variant/60 pb-4">
      <div>
        <div class="flex items-center gap-2 text-xs text-on-surface-variant mb-1 font-medium">
          <span>{{ state.currentProperty?.name || 'Your Property' }}</span>
          <span>&bull;</span>
          <span class="text-primary font-semibold">Active {{ terms.occupantPlural }}</span>
        </div>
        <h2 class="text-2xl font-bold text-on-surface tracking-tight">{{ terms.occupantSingular }} Directory</h2>
        <p class="text-xs text-on-surface-variant mt-0.5">
          Edit profiles, send WhatsApp rent nudges, or vacate {{ terms.unitPlural.toLowerCase() }} with one click.
        </p>
      </div>

      <div class="flex items-center gap-3">
        <router-link
          to="/app/rooms"
          class="btn-pill-primary text-xs"
        >
          <span class="material-symbols-outlined text-[16px]">person_add</span>
          Assign {{ terms.unitSingular }}
        </router-link>
      </div>
    </div>

    <!-- Search & Filters -->
    <div class="flex flex-wrap items-center justify-between gap-3 bg-surface-container-lowest p-3.5 card-bento">
      <div class="relative flex-1 min-w-52 max-w-md">
        <span class="material-symbols-outlined absolute left-3.5 top-2.5 text-on-surface-variant text-[18px]">search</span>
        <input
          v-model="searchQuery"
          type="text"
          :placeholder="`Search by name, email, ${terms.unitSingular.toLowerCase()}, or phone...`"
          class="w-full pl-10 pr-4 py-2 text-xs rounded-full border border-outline-variant bg-surface-container-low text-on-surface focus:border-primary focus:outline-none transition-all"
        />
      </div>

      <div class="text-xs text-on-surface-variant font-data-mono flex items-center gap-2">
        <span class="w-2 h-2 rounded-full bg-primary inline-block"></span>
        <span>{{ filteredTenants.length }} Active Tenancies</span>
      </div>
    </div>

    <!-- Empty state -->
    <div v-if="filteredTenants.length === 0" class="card-bento p-10 text-center bg-surface space-y-2">
      <span class="material-symbols-outlined text-[32px] text-on-surface-variant">group_off</span>
      <p class="font-bold text-sm text-on-surface">No {{ terms.occupantPlural.toLowerCase() }} match your search</p>
      <p class="text-xs text-on-surface-variant">
        Assign a tenant from {{ terms.navUnitsLabel }} to populate this directory.
      </p>
    </div>

    <!-- Tenant Cards Grid -->
    <div v-else class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
      <div
        v-for="tenant in filteredTenants"
        :key="tenant.id"
        class="card-bento p-5 bg-surface-container-lowest flex flex-col justify-between hover:border-primary/50 hover:shadow-md transition-all cursor-pointer group"
        @click="goToProfile(tenant.id)"
      >
        <div>
          <!-- Top Row: Avatar & Room/Unit Pill -->
          <div class="flex items-start justify-between gap-2 border-b border-outline-variant/50 pb-3 mb-3">
            <div class="flex items-center gap-3 min-w-0">
              <div class="w-10 h-10 rounded-full bg-primary/10 text-primary font-bold text-sm flex items-center justify-center border border-primary/20 shrink-0">
                {{ tenant.name.split(' ').map((n) => n[0]).join('').substring(0, 2).toUpperCase() }}
              </div>
              <div class="min-w-0">
                <h3 class="font-bold text-base text-on-surface group-hover:text-primary transition-colors truncate">
                  {{ tenant.name }}
                </h3>
                <p class="text-xs text-on-surface-variant font-data-mono truncate">
                  {{ tenant.phone }}
                </p>
              </div>
            </div>

            <span class="badge-pill bg-surface-container-high text-on-surface-variant text-xs font-bold shrink-0">
              {{ terms.isResidential ? (tenant.bed_label || 'Unit') : `Room ${tenant.room_number || '—'}` }}
            </span>
          </div>

          <!-- Tenancy Specs -->
          <div class="space-y-2 text-xs sm:text-sm">
            <div class="flex items-center justify-between gap-2">
              <span class="text-on-surface-variant">Allocated {{ terms.unitSingular }}:</span>
              <span class="font-bold text-primary truncate">{{ tenant.bed_label }}</span>
            </div>

            <div class="flex items-center justify-between gap-2">
              <span class="text-on-surface-variant">{{ terms.isResidential ? 'NRC / ID:' : 'NRC / Student ID:' }}</span>
              <span class="font-data-mono text-on-surface-variant truncate">{{ tenant.id_number || '—' }}</span>
            </div>

            <div class="flex items-center justify-between gap-2">
              <span class="text-on-surface-variant">Emergency:</span>
              <span class="text-on-surface font-medium truncate max-w-36">{{ tenant.emergency_contact_name || '—' }}</span>
            </div>
          </div>
        </div>

        <!-- Card Footer Actions -->
        <div class="mt-4 pt-3 border-t border-outline-variant/50 flex flex-wrap items-center justify-between gap-2">
          <div class="flex items-center gap-1">
            <button
              @click.stop="sendReminder(tenant)"
              class="flex items-center gap-1 text-xs font-semibold text-primary hover:bg-primary/10 px-2.5 py-1.5 rounded-full transition-colors cursor-pointer"
              title="Send WhatsApp rent reminder"
            >
              <span class="material-symbols-outlined text-[15px]">send</span>
              Nudge
            </button>
            <button
              @click.stop="openEdit(tenant)"
              class="flex items-center gap-1 text-xs font-semibold text-on-surface-variant hover:text-primary hover:bg-surface-dim px-2.5 py-1.5 rounded-full transition-colors cursor-pointer"
              title="Edit tenant details"
            >
              <span class="material-symbols-outlined text-[15px]">edit</span>
              Edit
            </button>
            <button
              @click.stop="openVacate(tenant)"
              class="flex items-center gap-1 text-xs font-semibold text-error hover:bg-error/10 px-2.5 py-1.5 rounded-full transition-colors cursor-pointer"
              :title="`Vacate ${terms.unitSingular}`"
            >
              <span class="material-symbols-outlined text-[15px]">logout</span>
              Vacate
            </button>
          </div>

          <span class="text-xs font-semibold text-on-surface-variant group-hover:text-primary transition-colors flex items-center gap-0.5">
            <span>Profile</span>
            <span class="material-symbols-outlined text-[15px]">arrow_forward</span>
          </span>
        </div>
      </div>
    </div>

    <!-- Quick Vacate Modal -->
    <div
      v-if="vacatingTenant"
      class="fixed inset-0 z-50 flex items-center justify-center p-4 bg-hero-dark/60 backdrop-blur-xs"
      @click.self="vacatingTenant = null"
    >
      <div class="card-bento w-full max-w-md p-6 bg-surface shadow-2xl space-y-4 border border-border-card">
        <div class="flex items-start gap-3">
          <div class="w-10 h-10 rounded-full bg-error/10 text-error flex items-center justify-center shrink-0">
            <span class="material-symbols-outlined text-[20px]">logout</span>
          </div>
          <div>
            <h3 class="font-bold text-base text-on-surface">Vacate {{ vacatingTenant.name }}?</h3>
            <p class="text-xs text-on-surface-variant mt-0.5">
              This ends their active tenancy today and marks <strong>{{ vacatingTenant.bed_label }}</strong> as <strong>Vacant</strong> immediately. Payment history remains safe.
            </p>
          </div>
        </div>

        <div v-if="vacateError" class="p-3 rounded-xl bg-error/10 border border-error/25 text-error text-xs font-medium">
          {{ vacateError }}
        </div>

        <div class="flex items-center justify-end gap-2.5 pt-3 border-t border-border-card">
          <button type="button" @click="vacatingTenant = null" class="btn-pill-outline text-xs cursor-pointer">
            Cancel
          </button>
          <button
            type="button"
            @click="confirmVacate"
            :disabled="isVacating"
            class="btn-pill-primary text-xs bg-error hover:bg-error/90 text-white cursor-pointer disabled:opacity-50"
          >
            <span v-if="isVacating" class="material-symbols-outlined animate-spin text-[15px]">sync</span>
            <span v-else class="material-symbols-outlined text-[15px]">logout</span>
            <span>{{ isVacating ? 'Vacating...' : `Confirm Vacate ${terms.unitSingular}` }}</span>
          </button>
        </div>
      </div>
    </div>
  </div>
</template>
