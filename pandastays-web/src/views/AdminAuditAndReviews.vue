<script setup>
import { ref, onMounted } from 'vue'
import { adminService } from '../services/adminService'
import { BentoSkeleton } from '../components'

const isLoading = ref(true)
const errorMessage = ref('')
const toastMessage = ref('')
const activeTab = ref('reviews') // 'reviews' | 'audit'
const reviews = ref([])
const auditLogs = ref([])
const busyId = ref(null)

const loadAll = async () => {
  isLoading.value = true
  errorMessage.value = ''
  try {
    const [revRes, logRes] = await Promise.all([
      adminService.getReviews(),
      adminService.getAuditLog()
    ])
    reviews.value = revRes.reviews || []
    auditLogs.value = logRes.logs || []
  } catch (err) {
    errorMessage.value = err?.message || 'Failed to load payment radar and audit trail.'
  } finally {
    isLoading.value = false
  }
}

onMounted(loadAll)

const resolveFlaggedPayment = async (payment, decision) => {
  busyId.value = payment.id
  errorMessage.value = ''
  try {
    await adminService.resolveReview(payment.id, {
      decision,
      note: decision === 'approve' ? 'Verified against Lenco dashboard' : 'Rejected mismatched transaction'
    })
    toastMessage.value =
      decision === 'approve'
        ? `Payment ${payment.gateway_reference} approved and marked VERIFIED.`
        : `Payment ${payment.gateway_reference} rejected and marked FAILED.`
    setTimeout(() => { toastMessage.value = '' }, 4000)
    await loadAll()
  } catch (err) {
    errorMessage.value = err?.message || 'Failed to resolve flagged payment.'
  } finally {
    busyId.value = null
  }
}
</script>

<template>
  <BentoSkeleton v-if="isLoading" variant="list" :rows="4" />
  <div v-else class="space-y-6">
    <!-- Toast -->
    <transition enter-active-class="transition duration-200 ease-out" enter-from-class="opacity-0 -translate-y-2" enter-to-class="opacity-100 translate-y-0" leave-active-class="transition duration-150 ease-in" leave-from-class="opacity-100 translate-y-0" leave-to-class="opacity-0 -translate-y-2">
      <div
        v-if="toastMessage"
        class="fixed top-20 right-6 z-50 flex items-center gap-2 px-4 py-3 bg-primary text-white rounded-full shadow-lg text-xs font-semibold"
      >
        <span class="material-symbols-outlined text-[18px]">verified</span>
        <span>{{ toastMessage }}</span>
      </div>
    </transition>

    <!-- Header -->
    <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-2">
      <div>
        <span class="text-xs font-semibold text-primary">Risk &amp; Accountability</span>
        <h1 class="text-2xl font-bold text-on-surface tracking-tight mt-0.5">Payment Review Radar &amp; Audit Log</h1>
        <p class="text-xs text-on-surface-variant mt-0.5">
          Inspect flagged <code class="font-data-mono">needs_review</code> Lenco payments across all boarding houses and review every Superadmin action.
        </p>
      </div>
      <button @click="loadAll" class="btn-pill-outline text-xs py-2 px-3.5 cursor-pointer self-start sm:self-auto">
        <span class="material-symbols-outlined text-[16px]">refresh</span>
        <span>Refresh</span>
      </button>
    </div>

    <div v-if="errorMessage" class="p-3.5 rounded-xl bg-error-container/60 border border-error/30 text-error text-xs font-medium">
      {{ errorMessage }}
    </div>

    <!-- Tabs -->
    <div class="flex items-center gap-2">
      <button
        @click="activeTab = 'reviews'"
        class="badge-pill py-2 px-4 text-xs cursor-pointer transition-colors"
        :class="activeTab === 'reviews' ? 'bg-primary text-white font-bold' : 'bg-surface border border-border-card text-on-surface-variant'"
      >
        needs_review Radar ({{ reviews.length }})
      </button>
      <button
        @click="activeTab = 'audit'"
        class="badge-pill py-2 px-4 text-xs cursor-pointer transition-colors"
        :class="activeTab === 'audit' ? 'bg-primary text-white font-bold' : 'bg-surface border border-border-card text-on-surface-variant'"
      >
        Admin Audit Log ({{ auditLogs.length }})
      </button>
    </div>

    <!-- TAB 1: NEEDS_REVIEW PAYMENT RADAR -->
    <div v-if="activeTab === 'reviews'" class="space-y-3">
      <div v-if="reviews.length === 0" class="card-bento p-10 bg-surface bg-hatch-diagonal text-center space-y-2">
        <div class="w-12 h-12 rounded-2xl bg-primary-container text-primary flex items-center justify-center mx-auto">
          <span class="material-symbols-outlined text-[24px]">verified</span>
        </div>
        <p class="text-sm font-bold text-on-surface">Zero flagged payments across the platform</p>
        <p class="text-xs text-on-surface-variant max-w-md mx-auto">
          Any Lenco webhook or reconciliation amount mismatch will automatically surface here for founder review.
        </p>
      </div>

      <div
        v-for="p in reviews"
        :key="p.id"
        class="card-bento p-5 bg-surface border-l-4 border-l-error flex flex-col md:flex-row md:items-center justify-between gap-4"
      >
        <div class="space-y-1">
          <div class="flex items-center gap-2 flex-wrap">
            <span class="badge-pill bg-error-container text-error text-[10px] font-bold uppercase">Under Review</span>
            <span class="font-data-mono text-xs font-bold text-on-surface">{{ p.gateway_reference }}</span>
            <span class="text-xs text-on-surface-muted">&bull; {{ p.receipt_number }}</span>
          </div>
          <p class="text-sm font-bold text-on-surface">
            {{ p.tenant_name }} &mdash; ZMW {{ Number(p.amount).toLocaleString() }}
          </p>
          <p class="text-xs text-on-surface-variant">
            Property: <strong>{{ p.property_name }}</strong> ({{ p.bed_label }}) &bull; Landlord: <strong>{{ p.landlord_name }}</strong>
          </p>
        </div>

        <div class="flex items-center gap-2 shrink-0">
          <button
            @click="resolveFlaggedPayment(p, 'reject')"
            :disabled="busyId === p.id"
            class="px-3.5 py-2 rounded-full border border-error/30 text-error hover:bg-error hover:text-white text-xs font-semibold transition-colors cursor-pointer disabled:opacity-60"
          >
            Mark Failed
          </button>
          <button
            @click="resolveFlaggedPayment(p, 'approve')"
            :disabled="busyId === p.id"
            class="btn-pill-primary text-xs py-2 px-4 cursor-pointer disabled:opacity-60"
          >
            Approve as Paid
          </button>
        </div>
      </div>
    </div>

    <!-- TAB 2: ADMIN AUDIT LOG -->
    <div v-else class="card-bento p-5 bg-surface overflow-x-auto">
      <table class="w-full text-left text-xs font-data-mono">
        <thead>
          <tr class="border-b border-border-card text-on-surface-muted uppercase text-[10px] font-bold bg-surface-dim/50">
            <th class="py-2.5 px-3">Timestamp</th>
            <th class="py-2.5 px-3">Admin</th>
            <th class="py-2.5 px-3">Action</th>
            <th class="py-2.5 px-3">Target Landlord</th>
            <th class="py-2.5 px-3">Reason / Details</th>
          </tr>
        </thead>
        <tbody class="divide-y divide-border-card/60">
          <tr v-for="entry in auditLogs" :key="entry.id" class="hover:bg-surface-dim/30">
            <td class="py-2.5 px-3 text-on-surface-variant">{{ String(entry.created_at || '').slice(0, 16).replace('T', ' ') }}</td>
            <td class="py-2.5 px-3 text-on-surface">{{ entry.admin_email || 'Superadmin' }}</td>
            <td class="py-2.5 px-3">
              <span class="badge-pill bg-surface-dim text-on-surface text-[10px] font-bold">
                {{ entry.action }}
              </span>
            </td>
            <td class="py-2.5 px-3 font-sans text-on-surface">{{ entry.target_landlord_name || '—' }}</td>
            <td class="py-2.5 px-3 font-sans text-on-surface-variant">{{ entry.reason || '—' }}</td>
          </tr>
          <tr v-if="auditLogs.length === 0">
            <td colspan="5" class="py-10 text-center font-sans text-on-surface-variant">
              No superadmin audit entries recorded yet.
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  </div>
</template>
