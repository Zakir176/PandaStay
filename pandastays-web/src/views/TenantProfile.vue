<script setup>
import { ref, computed } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useStore } from '../lib/store'
import { getPropertyTerms } from '../lib/propertyTerminology'
import RecordPaymentModal from '../components/RecordPaymentModal.vue'
import EditTenantModal from '../components/EditTenantModal.vue'
import BentoSkeleton from '../components/BentoSkeleton.vue'

const route = useRoute()
const router = useRouter()
const { state, triggerWhatsAppReminder, vacateTenant, deleteTenantProfile } = useStore()
const terms = computed(() => getPropertyTerms(state.currentProperty))

const isPaymentModalOpen = ref(false)
const isEditModalOpen = ref(false)
const isVacateModalOpen = ref(false)
const isDeleteModalOpen = ref(false)
const isWorking = ref(false)
const actionError = ref('')
const toastMessage = ref('')

const showToast = (msg) => {
  toastMessage.value = msg
  setTimeout(() => {
    toastMessage.value = ''
  }, 3800)
}

const tenant = computed(() => {
  const t = state.tenants.find((item) => item.id === route.params.id)
  return t || state.tenants[0] || null
})

const tenantBed = computed(() => {
  if (!tenant.value) return null
  return state.bedSpaces.find(
    (b) => b.tenantId === tenant.value.id || b.tenantName === tenant.value.name
  )
})

const activeTenancy = computed(() => {
  if (!tenant.value) return null
  return (
    state.tenancies.find((tc) => tc.tenant_id === tenant.value.id && tc.status === 'active') ||
    (tenant.value.tenancy_id
      ? state.tenancies.find((tc) => tc.id === tenant.value.tenancy_id && tc.status === 'active')
      : null)
  )
})

const hasActiveAssignment = computed(() => Boolean(activeTenancy.value || tenantBed.value))

const tenantPayments = computed(() => {
  if (!tenant.value) return []
  return state.payments.filter((p) => p.tenant_name === tenant.value.name)
})

const sendReminder = async () => {
  if (!tenant.value) return
  await triggerWhatsAppReminder(tenant.value)
  showToast(`WhatsApp reminder opened & logged for ${tenant.value.name}`)
}

const handleTenantSaved = () => {
  showToast('Tenant profile updated successfully.')
}

const confirmVacate = async () => {
  if (!tenant.value) return
  isWorking.value = true
  actionError.value = ''
  try {
    await vacateTenant({
      tenancyId: activeTenancy.value?.id || tenant.value.tenancy_id,
      bedSpaceId: tenantBed.value?.id || tenant.value.bed_id,
      tenantId: tenant.value.id
    })
    isVacateModalOpen.value = false
    showToast(`${tenant.value.name} has been vacated and the ${terms.value.unitSingular.toLowerCase()} is now vacant.`)
  } catch (err) {
    actionError.value = err?.message || 'Could not vacate this tenant right now.'
  } finally {
    isWorking.value = false
  }
}

const confirmDelete = async () => {
  if (!tenant.value) return
  isWorking.value = true
  actionError.value = ''
  try {
    const deletedName = tenant.value.name
    await deleteTenantProfile(tenant.value.id)
    isDeleteModalOpen.value = false
    showToast(`${deletedName} removed from tenant records.`)
    router.push('/app/tenants')
  } catch (err) {
    actionError.value = err?.message || 'Could not delete tenant record.'
  } finally {
    isWorking.value = false
  }
}
</script>

<template>
  <BentoSkeleton v-if="state.isLoading" variant="card" />
  <div v-else-if="!tenant" class="card-bento p-10 text-center bg-surface space-y-3">
    <span class="material-symbols-outlined text-[36px] text-on-surface-variant">person_off</span>
    <p class="font-bold text-on-surface">Tenant not found</p>
    <router-link to="/app/tenants" class="btn-pill-primary text-xs inline-flex">
      Back to Directory
    </router-link>
  </div>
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
      :is-open="isEditModalOpen"
      :tenant="tenant"
      @close="isEditModalOpen = false"
      @saved="handleTenantSaved"
    />

    <!-- Header Navigation Back -->
    <div class="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-outline-variant/60 pb-4">
      <div class="flex flex-wrap items-center gap-3">
        <router-link
          to="/app/tenants"
          class="btn-pill-outline text-xs inline-flex items-center gap-1.5 py-1.5 px-3"
        >
          <span class="material-symbols-outlined text-[16px]">arrow_back</span>
          <span>Back to {{ terms.occupantPlural }}</span>
        </router-link>
        <span class="text-outline hidden sm:inline">&bull;</span>
        <h2 class="text-xl font-bold text-on-surface">{{ tenant.name }}</h2>
      </div>

      <div class="flex flex-wrap items-center gap-2">
        <button
          @click="isEditModalOpen = true"
          class="btn-pill-outline text-xs inline-flex items-center gap-1.5 cursor-pointer"
        >
          <span class="material-symbols-outlined text-[16px]">edit</span>
          Edit Profile
        </button>

        <button
          @click="sendReminder"
          class="btn-pill-outline text-xs inline-flex items-center gap-1.5 cursor-pointer"
        >
          <span class="material-symbols-outlined text-[16px] text-primary">chat</span>
          WhatsApp Nudge
        </button>

        <button
          @click="isPaymentModalOpen = true"
          class="btn-pill-primary text-xs inline-flex items-center gap-1.5 cursor-pointer"
        >
          <span class="material-symbols-outlined text-[16px]">add_card</span>
          Record Payment
        </button>

        <button
          v-if="hasActiveAssignment"
          @click="actionError = ''; isVacateModalOpen = true"
          class="btn-pill-outline text-xs text-error border-error/40 hover:bg-error/10 inline-flex items-center gap-1.5 cursor-pointer"
        >
          <span class="material-symbols-outlined text-[16px]">logout</span>
          Vacate {{ terms.unitSingular }}
        </button>

        <button
          v-else
          @click="actionError = ''; isDeleteModalOpen = true"
          class="btn-pill-outline text-xs text-error border-error/40 hover:bg-error/10 inline-flex items-center gap-1.5 cursor-pointer"
        >
          <span class="material-symbols-outlined text-[16px]">delete</span>
          Delete Record
        </button>
      </div>
    </div>

    <!-- Tenant Details Grid -->
    <div class="grid grid-cols-1 lg:grid-cols-3 gap-5">
      <!-- Profile Card -->
      <div class="card-bento p-5 bg-surface-container-lowest space-y-5">
        <div class="flex items-center gap-4 border-b border-outline-variant/50 pb-4">
          <div class="w-14 h-14 rounded-full bg-primary/10 text-primary font-bold text-xl flex items-center justify-center border border-primary/20 shrink-0">
            {{ tenant.name.split(' ').map((n) => n[0]).join('').substring(0, 2).toUpperCase() }}
          </div>
          <div class="min-w-0">
            <h3 class="font-bold text-base text-on-surface truncate">{{ tenant.name }}</h3>
            <p class="text-xs sm:text-sm text-on-surface-variant font-data-mono">{{ tenant.phone }}</p>
            <p v-if="tenant.email" class="text-xs text-on-surface-variant truncate">{{ tenant.email }}</p>
            <span
              class="badge-pill text-xs mt-1.5 inline-flex font-bold"
              :class="hasActiveAssignment ? 'bg-primary/15 text-primary' : 'bg-surface-dim text-on-surface-variant'"
            >
              {{ hasActiveAssignment ? 'Active Tenancy' : 'Vacated / Unassigned' }}
            </span>
          </div>
        </div>

        <div class="space-y-3.5 text-xs sm:text-sm">
          <div class="p-3 bg-surface-container-low rounded-xl">
            <span class="block text-xs uppercase font-bold text-on-surface-variant mb-0.5">
              Allocated {{ terms.unitSingular }}
            </span>
            <span class="font-bold text-base text-primary">
              {{ hasActiveAssignment ? (tenantBed?.label || tenant.bed_label || terms.unitSingular) : 'Vacated' }}
            </span>
            <span class="text-on-surface-variant text-xs block mt-0.5">
              <template v-if="tenant.room_number && !terms.isResidential">Room {{ tenant.room_number }} &bull; </template>
              {{ state.currentProperty?.name || 'Property' }}
            </span>
          </div>

          <div>
            <span class="block text-xs uppercase font-bold text-on-surface-variant mb-0.5">Monthly Rent</span>
            <span class="font-data-mono font-bold text-sm text-on-surface">
              ZMW {{ Number(tenantBed?.rent_amount || tenant.rent_amount || 0).toLocaleString() }}
            </span>
          </div>

          <div>
            <span class="block text-xs uppercase font-bold text-on-surface-variant mb-0.5">
              {{ terms.isResidential ? 'NRC / Passport ID' : 'NRC / Student Identification' }}
            </span>
            <span class="font-data-mono text-on-surface">{{ tenant.id_number || '—' }}</span>
          </div>

          <div>
            <span class="block text-xs uppercase font-bold text-on-surface-variant mb-0.5">Emergency Contact</span>
            <span class="font-medium text-on-surface block">{{ tenant.emergency_contact_name || '—' }}</span>
            <span class="font-data-mono text-on-surface-variant">{{ tenant.emergency_contact_phone || '—' }}</span>
          </div>
        </div>
      </div>

      <!-- Payment History & Ledger Paper -->
      <div class="card-bento p-5 bg-surface-container-lowest lg:col-span-2 space-y-4">
        <div class="flex items-center justify-between border-b border-outline-variant/50 pb-3">
          <div>
            <h3 class="font-bold text-base text-on-surface">Tenancy Payment Ledger</h3>
            <p class="text-xs sm:text-sm text-on-surface-variant">Recorded payments and official receipts for {{ tenant.name }}</p>
          </div>
          <span class="badge-pill bg-surface-container text-on-surface-variant text-xs font-data-mono font-semibold">
            {{ tenantPayments.length }} Receipts
          </span>
        </div>

        <div v-if="tenantPayments.length > 0" class="overflow-x-auto">
          <table class="w-full text-left text-sm font-data-mono">
            <thead>
              <tr class="border-b border-outline-variant/60 text-xs uppercase font-bold text-on-surface-variant bg-surface-container-low/60">
                <th class="py-2.5 px-3">Receipt No</th>
                <th class="py-2.5 px-3">Date</th>
                <th class="py-2.5 px-3">Channel</th>
                <th class="py-2.5 px-3">Gateway Ref</th>
                <th class="py-2.5 px-3 text-right">Amount</th>
                <th class="py-2.5 px-3 text-right">Status</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-outline-variant/40">
              <tr v-for="p in tenantPayments" :key="p.id" class="hover:bg-surface-container-lowest transition-colors">
                <td class="py-2.5 px-3 font-bold text-primary">{{ p.receipt_number }}</td>
                <td class="py-2.5 px-3 text-on-surface-variant">{{ p.paid_at }}</td>
                <td class="py-2.5 px-3">{{ p.method_label || 'Mobile Money' }}</td>
                <td class="py-2.5 px-3 text-xs text-on-surface-variant">{{ p.gateway_reference }}</td>
                <td class="py-2.5 px-3 font-bold text-right text-on-surface">ZMW {{ Number(p.amount).toLocaleString() }}</td>
                <td class="py-2.5 px-3 text-right">
                  <span class="badge-pill bg-primary/15 text-primary text-xs font-bold">Paid</span>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        <div v-else class="text-center py-8 text-on-surface-variant text-xs">
          No past payments recorded for this tenancy yet.
        </div>
      </div>
    </div>

    <!-- Vacate Confirmation Modal -->
    <div
      v-if="isVacateModalOpen"
      class="fixed inset-0 z-50 flex items-center justify-center p-4 bg-hero-dark/60 backdrop-blur-xs"
      @click.self="isVacateModalOpen = false"
    >
      <div class="card-bento w-full max-w-md p-6 bg-surface shadow-2xl space-y-4 border border-border-card">
        <div class="flex items-start gap-3">
          <div class="w-10 h-10 rounded-full bg-error/10 text-error flex items-center justify-center shrink-0">
            <span class="material-symbols-outlined text-[20px]">logout</span>
          </div>
          <div>
            <h3 class="font-bold text-base text-on-surface">Vacate {{ tenant.name }}?</h3>
            <p class="text-xs text-on-surface-variant mt-0.5">
              Ends their active tenancy today and marks <strong>{{ tenantBed?.label || tenant.bed_label }}</strong> as <strong>Vacant</strong> immediately. All historical payment receipts stay preserved.
            </p>
          </div>
        </div>

        <div v-if="actionError" class="p-3 rounded-xl bg-error/10 border border-error/25 text-error text-xs font-medium">
          {{ actionError }}
        </div>

        <div class="flex items-center justify-end gap-2.5 pt-3 border-t border-border-card">
          <button type="button" @click="isVacateModalOpen = false" class="btn-pill-outline text-xs cursor-pointer">
            Cancel
          </button>
          <button
            type="button"
            @click="confirmVacate"
            :disabled="isWorking"
            class="btn-pill-primary text-xs bg-error hover:bg-error/90 text-white cursor-pointer disabled:opacity-50"
          >
            <span v-if="isWorking" class="material-symbols-outlined animate-spin text-[15px]">sync</span>
            <span v-else class="material-symbols-outlined text-[15px]">logout</span>
            <span>{{ isWorking ? 'Vacating...' : `Confirm Vacate ${terms.unitSingular}` }}</span>
          </button>
        </div>
      </div>
    </div>

    <!-- Delete Confirmation Modal -->
    <div
      v-if="isDeleteModalOpen"
      class="fixed inset-0 z-50 flex items-center justify-center p-4 bg-hero-dark/60 backdrop-blur-xs"
      @click.self="isDeleteModalOpen = false"
    >
      <div class="card-bento w-full max-w-md p-6 bg-surface shadow-2xl space-y-4 border border-border-card">
        <div class="flex items-start gap-3">
          <div class="w-10 h-10 rounded-full bg-error/10 text-error flex items-center justify-center shrink-0">
            <span class="material-symbols-outlined text-[20px]">delete_forever</span>
          </div>
          <div>
            <h3 class="font-bold text-base text-on-surface">Delete {{ tenant.name }}?</h3>
            <p class="text-xs text-on-surface-variant mt-0.5">
              Permanently removes this unassigned tenant profile if it was entered by mistake. Profiles with historical payment receipts are protected from deletion.
            </p>
          </div>
        </div>

        <div v-if="actionError" class="p-3 rounded-xl bg-error/10 border border-error/25 text-error text-xs font-medium">
          {{ actionError }}
        </div>

        <div class="flex items-center justify-end gap-2.5 pt-3 border-t border-border-card">
          <button type="button" @click="isDeleteModalOpen = false" class="btn-pill-outline text-xs cursor-pointer">
            Cancel
          </button>
          <button
            type="button"
            @click="confirmDelete"
            :disabled="isWorking"
            class="btn-pill-primary text-xs bg-error hover:bg-error/90 text-white cursor-pointer disabled:opacity-50"
          >
            <span v-if="isWorking" class="material-symbols-outlined animate-spin text-[15px]">sync</span>
            <span v-else class="material-symbols-outlined text-[15px]">delete</span>
            <span>{{ isWorking ? 'Deleting...' : 'Delete Permanently' }}</span>
          </button>
        </div>
      </div>
    </div>
  </div>
</template>
