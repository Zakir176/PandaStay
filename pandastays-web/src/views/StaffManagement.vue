<script setup>
import { ref, computed } from 'vue'
import { useStore } from '../lib/store'
import { toIsoDateKey } from '../lib/hospitalityEngine'
import {
  computeStaffAccountability,
  buildStaffInviteUrl,
  buildStaffWhatsAppInviteUrl,
  STAFF_ROLE_DEFINITIONS,
  ROLE_PERMISSIONS_MATRIX,
  validateStaffEditInput
} from '../lib/staffAccountability'
import { formatCurrency } from '../utils/formatters'
import { BentoSkeleton } from '../components'

const { state, addStaffMember, updateStaffMember, deleteStaffMember } = useStore()

const form = ref({
  name: '',
  email: '',
  phone: '',
  role: 'receptionist'
})

const auditPeriod = ref('today') // 'today' | '7d' | 'month' | 'all'
const anchorDate = ref(toIsoDateKey(new Date()))
const inspectedStaffId = ref('')
const activityFilter = ref('all') // 'all' | 'payment' | 'check_in'

const isSubmitting = ref(false)
const staffError = ref('')
const staffToast = ref('')
const busyId = ref(null)
const copiedStaffId = ref('')
const lastInvitedStaff = ref(null)

// Edit Staff & Role Promotion Modal State
const editingStaff = ref(null)
const editForm = ref({
  name: '',
  email: '',
  phone: '',
  role: 'receptionist',
  status: 'active'
})
const editError = ref('')
const isSavingEdit = ref(false)

// Safe Delete / Remove Staff Confirmation Modal State
const deletingStaffRow = ref(null)
const isDeletingStaff = ref(false)

const selectedEditRoleMeta = computed(
  () => STAFF_ROLE_DEFINITIONS[editForm.value.role] || STAFF_ROLE_DEFINITIONS.receptionist
)

const accountability = computed(() =>
  computeStaffAccountability({
    staffList: state.propertyStaff,
    stays: state.stays,
    payments: state.payments,
    rooms: state.rooms,
    period: auditPeriod.value,
    anchorDate: anchorDate.value
  })
)

const inspectedStaff = computed(() => {
  if (!inspectedStaffId.value) return null
  return accountability.value.staffMetrics.find((m) => m.id === inspectedStaffId.value) || null
})

const filteredInspectedActivity = computed(() => {
  if (!inspectedStaff.value) return []
  if (activityFilter.value === 'all') return inspectedStaff.value.activityFeed
  return inspectedStaff.value.activityFeed.filter((item) => item.type === activityFilter.value)
})

const periodLabel = computed(() => {
  if (auditPeriod.value === 'today') return anchorDate.value === toIsoDateKey(new Date()) ? 'Today' : anchorDate.value
  if (auditPeriod.value === '7d') return 'Last 7 Days'
  if (auditPeriod.value === 'month') return 'This Month'
  return 'All Time'
})

const initialsOf = (name) =>
  String(name || 'S')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0].toUpperCase())
    .join('')

const formatMethodLabel = (method) => {
  const m = String(method || 'cash')
  if (m === 'cash') return 'Cash'
  if (m === 'momo_mtn') return 'MTN MoMo'
  if (m === 'momo_airtel') return 'Airtel Money'
  if (m === 'momo_zamtel') return 'Zamtel'
  if (m === 'bank_transfer') return 'Bank Transfer'
  return 'Card'
}

const formatTimestampShort = (ts) => {
  if (!ts) return 'No activity yet'
  const dt = new Date(ts)
  if (Number.isNaN(dt.getTime())) return String(ts).slice(0, 16)
  return dt.toLocaleString('en-GB', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit'
  })
}

const showToast = (msg) => {
  staffToast.value = msg
  setTimeout(() => {
    if (staffToast.value === msg) staffToast.value = ''
  }, 4200)
}

const handleAddStaff = async () => {
  staffError.value = ''
  if (!form.value.name.trim() || !form.value.email.trim()) {
    staffError.value = 'Please enter the staff member name and email address.'
    return
  }
  isSubmitting.value = true
  try {
    const created = await addStaffMember({
      name: form.value.name.trim(),
      email: form.value.email.trim(),
      phone: form.value.phone.trim(),
      role: form.value.role
    })
    lastInvitedStaff.value = created || {
      id: `new-${Date.now()}`,
      name: form.value.name.trim(),
      email: form.value.email.trim().toLowerCase(),
      phone: form.value.phone.trim(),
      role: form.value.role
    }
    showToast(`Authorized ${form.value.name.trim()} (${form.value.role}). Send their WhatsApp invite or copy their direct login link below.`)
    form.value = { name: '', email: '', phone: '', role: 'receptionist' }
  } catch (err) {
    staffError.value = err?.message || 'Could not add staff member.'
  } finally {
    isSubmitting.value = false
  }
}

const toggleStatus = async (member) => {
  busyId.value = member.id
  try {
    const nextStatus = member.status === 'active' ? 'suspended' : 'active'
    await updateStaffMember(member.id, { status: nextStatus })
    showToast(`${member.name} is now ${nextStatus}.`)
  } catch (err) {
    showToast(err?.message || 'Could not update staff status.')
  } finally {
    busyId.value = null
  }
}

const openEditModal = (member) => {
  if (!member) return
  editError.value = ''
  editingStaff.value = member
  const currentRole =
    member.role === 'manager' || member.role === 'housekeeping'
      ? member.role
      : 'receptionist'
  editForm.value = {
    name: member.name || '',
    email: member.email || '',
    phone: member.phone || '',
    role: currentRole,
    status: member.status === 'suspended' ? 'suspended' : 'active'
  }
}

const closeEditModal = () => {
  editingStaff.value = null
  editError.value = ''
}

const handleSaveEdit = async () => {
  if (!editingStaff.value) return
  editError.value = ''
  const check = validateStaffEditInput(editForm.value)
  if (!check.valid) {
    editError.value = check.error
    return
  }

  const prevRole = editingStaff.value.role
  isSavingEdit.value = true
  busyId.value = editingStaff.value.id
  try {
    await updateStaffMember(editingStaff.value.id, check.patch)
    const roleChanged = prevRole !== check.patch.role
    showToast(
      roleChanged
        ? `Updated ${check.patch.name} — role changed to ${STAFF_ROLE_DEFINITIONS[check.patch.role].label}.`
        : `Saved profile updates for ${check.patch.name}.`
    )
    closeEditModal()
  } catch (err) {
    editError.value = err?.message || 'Could not save staff changes.'
  } finally {
    isSavingEdit.value = false
    busyId.value = null
  }
}

const openDeleteConfirm = (row) => {
  if (!row) return
  deletingStaffRow.value = row
}

const closeDeleteConfirm = () => {
  deletingStaffRow.value = null
}

const suspendInsteadOfDelete = async () => {
  if (!deletingStaffRow.value?.staff) return
  const target = deletingStaffRow.value.staff
  closeDeleteConfirm()
  if (target.status !== 'suspended') {
    await toggleStatus(target)
  }
}

const confirmRemoveStaff = async () => {
  if (!deletingStaffRow.value?.staff) return
  const member = deletingStaffRow.value.staff
  isDeletingStaff.value = true
  busyId.value = member.id
  try {
    await deleteStaffMember(member.id)
    if (inspectedStaffId.value === member.id) inspectedStaffId.value = ''
    if (lastInvitedStaff.value?.id === member.id) lastInvitedStaff.value = null
    showToast(`Removed ${member.name} from ${state.currentProperty?.name || 'property'}. Past ledger receipts remain preserved.`)
    closeDeleteConfirm()
  } catch (err) {
    showToast(err?.message || 'Could not remove staff member.')
  } finally {
    isDeletingStaff.value = false
    busyId.value = null
  }
}

const openAuditDrawer = (memberId) => {
  activityFilter.value = 'all'
  inspectedStaffId.value = memberId
}

const getWhatsAppInviteHref = (staff) =>
  buildStaffWhatsAppInviteUrl({
    staff,
    propertyName: state.currentProperty?.name || 'our lodge'
  })

const copyInviteLink = async (staff) => {
  const url = buildStaffInviteUrl({
    email: staff?.email || '',
    propertyName: state.currentProperty?.name || '',
    role: staff?.role || 'receptionist'
  })
  try {
    if (navigator?.clipboard?.writeText) {
      await navigator.clipboard.writeText(url)
    } else {
      const ta = document.createElement('textarea')
      ta.value = url
      ta.style.position = 'fixed'
      ta.style.opacity = '0'
      document.body.appendChild(ta)
      ta.select()
      document.execCommand('copy')
      document.body.removeChild(ta)
    }
    copiedStaffId.value = staff.id
    showToast(`Copied direct onboarding invite link for ${staff.name}.`)
    setTimeout(() => {
      if (copiedStaffId.value === staff.id) copiedStaffId.value = ''
    }, 2400)
  } catch {
    showToast(`Invite link: ${url}`)
  }
}
</script>

<template>
  <BentoSkeleton v-if="state.isLoading" variant="table" :rows="4" />
  <div v-else class="space-y-5">
    <!-- Top Header + Audit Period Selector -->
    <div class="flex flex-col lg:flex-row lg:items-end justify-between gap-3">
      <div>
        <span class="badge-pill bg-primary-container text-primary text-[11px] font-bold uppercase tracking-wider">
          Owner-Only &bull; Anti-Leakage Staff Audit
        </span>
        <h1 class="text-xl sm:text-2xl font-extrabold text-on-surface tracking-tight mt-1">
          Staff &amp; Receptionist Accountability
        </h1>
        <p class="text-xs sm:text-sm text-on-surface-variant mt-0.5">
          Audit every kwacha collected, physical cash drawer share, and check-in activity per front-desk staff login.
        </p>
      </div>

      <!-- Audit Period & Date Controls -->
      <div class="flex flex-wrap items-center gap-2">
        <div class="inline-flex items-center p-1 rounded-full bg-surface-dim border border-border-card">
          <button
            v-for="opt in [
              { id: 'today', label: 'Today' },
              { id: '7d', label: '7 Days' },
              { id: 'month', label: 'This Month' },
              { id: 'all', label: 'All Time' }
            ]"
            :key="opt.id"
            type="button"
            @click="auditPeriod = opt.id"
            class="px-3 py-1.5 rounded-full text-xs font-bold transition-colors cursor-pointer"
            :class="auditPeriod === opt.id ? 'bg-hero-dark text-white' : 'text-on-surface-variant hover:text-on-surface'"
          >
            {{ opt.label }}
          </button>
        </div>

        <input
          v-if="auditPeriod === 'today'"
          v-model="anchorDate"
          type="date"
          aria-label="Audit date"
          class="px-3 py-1.5 rounded-full bg-surface border border-border-card text-xs font-data-mono font-semibold text-on-surface focus:outline-none focus:border-primary"
        />
      </div>
    </div>

    <!-- Executive Anti-Leakage KPI Strip -->
    <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
      <div class="card-bento-hero bg-topo-dark p-4 text-white">
        <div class="flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-white/70">
          <span>Staff Collected ({{ periodLabel }})</span>
          <span class="material-symbols-outlined text-[16px] text-primary-accent">payments</span>
        </div>
        <p class="text-2xl font-extrabold font-data-mono text-primary-accent mt-1.5">
          {{ formatCurrency(accountability.summary.totalCollectedInPeriod) }}
        </p>
        <p class="text-[11px] text-white/75 mt-1">
          {{ accountability.summary.totalReceiptsInPeriod }} QR receipts &bull; {{ accountability.summary.totalCheckInsInPeriod }} check-ins
        </p>
      </div>

      <div class="card-bento p-4">
        <div class="flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-on-surface-muted">
          <span>Cash Drawer ({{ periodLabel }})</span>
          <span class="badge-pill bg-tertiary-container text-tertiary text-[10px] font-data-mono font-bold">
            {{ accountability.summary.cashSharePct }}% Cash
          </span>
        </div>
        <p class="text-2xl font-extrabold font-data-mono text-on-surface mt-1.5">
          {{ formatCurrency(accountability.summary.totalCashInPeriod) }}
        </p>
        <p class="text-[11px] text-on-surface-variant mt-1">
          MoMo {{ formatCurrency(accountability.summary.totalMomoInPeriod) }} &bull; Bank {{ formatCurrency(accountability.summary.totalBankCardInPeriod) }}
        </p>
      </div>

      <div class="card-bento p-4">
        <div class="flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-on-surface-muted">
          <span>Top Shift Collector</span>
          <span class="material-symbols-outlined text-[16px] text-primary">workspace_premium</span>
        </div>
        <p class="text-lg font-extrabold text-on-surface truncate mt-1.5">
          {{ accountability.summary.topCollector?.name || 'No collections yet' }}
        </p>
        <p class="text-[11px] text-on-surface-variant font-data-mono mt-1">
          <template v-if="accountability.summary.topCollector">
            {{ formatCurrency(accountability.summary.topCollector.periodTotal) }} ({{ accountability.summary.topCollector.periodReceiptsCount }} receipts)
          </template>
          <template v-else>
            Awaiting staff shift payments
          </template>
        </p>
      </div>

      <div class="card-bento p-4">
        <div class="flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-on-surface-muted">
          <span>Team Access Health</span>
          <span class="material-symbols-outlined text-[16px] text-primary">shield_person</span>
        </div>
        <p class="text-2xl font-extrabold font-data-mono text-on-surface mt-1.5">
          {{ accountability.summary.activeStaffCount }}<span class="text-sm font-semibold text-on-surface-muted">/{{ accountability.summary.totalStaff }} Active</span>
        </p>
        <p class="text-[11px] text-on-surface-variant mt-1">
          {{ accountability.summary.linkedStaffCount }} verified login(s) &bull; {{ accountability.summary.suspendedStaffCount }} suspended
        </p>
      </div>
    </div>

    <div
      v-if="staffToast"
      class="px-4 py-3 rounded-2xl bg-primary-container border border-primary/30 text-primary text-xs sm:text-sm font-semibold flex items-center justify-between"
    >
      <span>{{ staffToast }}</span>
      <button type="button" @click="staffToast = ''" class="cursor-pointer">
        <span class="material-symbols-outlined text-[16px]">close</span>
      </button>
    </div>

    <!-- Instant Post-Add Staff Onboarding Invite Banner -->
    <div
      v-if="lastInvitedStaff"
      class="p-4 rounded-2xl bg-surface border-2 border-primary/40 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-3"
    >
      <div class="flex items-start gap-3 min-w-0">
        <div class="w-10 h-10 rounded-xl bg-primary text-white flex items-center justify-center shrink-0">
          <span class="material-symbols-outlined text-[20px]">send</span>
        </div>
        <div class="min-w-0">
          <p class="text-sm font-extrabold text-on-surface">
            Send Onboarding Invite to {{ lastInvitedStaff.name }}
          </p>
          <p class="text-xs text-on-surface-variant truncate">
            Their link pre-fills <span class="font-data-mono font-semibold text-on-surface">{{ lastInvitedStaff.email }}</span> and routes directly to the {{ lastInvitedStaff.role === 'housekeeping' ? 'Room Status & Housekeeping Board' : 'Front Office POS Desk' }}.
          </p>
        </div>
      </div>
      <div class="flex flex-wrap items-center gap-2 shrink-0">
        <a
          :href="getWhatsAppInviteHref(lastInvitedStaff)"
          target="_blank"
          rel="noopener noreferrer"
          class="px-4 py-2 rounded-full bg-[#16A34A] hover:bg-[#15803D] text-white text-xs font-bold inline-flex items-center gap-1.5 transition-colors"
        >
          <span class="material-symbols-outlined text-[16px]">chat</span>
          <span>Send WhatsApp Invite</span>
        </a>
        <button
          type="button"
          @click="copyInviteLink(lastInvitedStaff)"
          class="px-3.5 py-2 rounded-full border border-border-card bg-surface-dim hover:bg-surface text-xs font-bold text-on-surface inline-flex items-center gap-1.5 cursor-pointer"
        >
          <span class="material-symbols-outlined text-[15px]">
            {{ copiedStaffId === lastInvitedStaff.id ? 'check' : 'content_copy' }}
          </span>
          <span>{{ copiedStaffId === lastInvitedStaff.id ? 'Copied!' : 'Copy Invite Link' }}</span>
        </button>
        <button
          type="button"
          @click="lastInvitedStaff = null"
          class="w-7 h-7 rounded-full text-on-surface-muted hover:text-on-surface flex items-center justify-center cursor-pointer"
          title="Dismiss"
        >
          <span class="material-symbols-outlined text-[16px]">close</span>
        </button>
      </div>
    </div>

    <div class="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
      <!-- Left 4 Cols: Add Staff Form + Anti-Leakage Rules -->
      <div class="lg:col-span-4 space-y-4">
        <form @submit.prevent="handleAddStaff" class="card-bento p-5 space-y-3.5">
          <h2 class="text-sm font-bold text-on-surface flex items-center gap-2">
            <span class="material-symbols-outlined text-primary text-[19px]">person_add</span>
            Authorize Staff Account
          </h2>

          <div v-if="staffError" class="p-3 rounded-xl bg-error-container/50 text-error text-xs font-semibold">
            {{ staffError }}
          </div>

          <div>
            <label class="block text-[11px] font-bold uppercase tracking-wider text-on-surface-variant mb-1">Full Name *</label>
            <input v-model="form.name" type="text" required placeholder="e.g. Mutale Banda" class="w-full px-3.5 py-2.5 rounded-xl bg-surface-dim border border-border-card text-sm" />
          </div>

          <div>
            <label class="block text-[11px] font-bold uppercase tracking-wider text-on-surface-variant mb-1">Work Email *</label>
            <input v-model="form.email" type="email" required placeholder="desk@yourlodge.zm" class="w-full px-3.5 py-2.5 rounded-xl bg-surface-dim border border-border-card text-sm" />
          </div>

          <div class="grid grid-cols-2 gap-3">
            <div>
              <label class="block text-[11px] font-bold uppercase tracking-wider text-on-surface-variant mb-1">Phone</label>
              <input v-model="form.phone" type="tel" placeholder="097..." class="w-full px-3.5 py-2.5 rounded-xl bg-surface-dim border border-border-card text-sm font-data-mono" />
            </div>
            <div>
              <label class="block text-[11px] font-bold uppercase tracking-wider text-on-surface-variant mb-1">Role</label>
              <select v-model="form.role" class="w-full px-3.5 py-2.5 rounded-xl bg-surface-dim border border-border-card text-sm">
                <option value="receptionist">Receptionist</option>
                <option value="manager">Lodge Manager</option>
                <option value="housekeeping">Housekeeping (Rooms Only)</option>
              </select>
            </div>
          </div>

          <button
            type="submit"
            :disabled="isSubmitting"
            class="btn-pill-primary w-full justify-center py-2.5 text-xs font-bold cursor-pointer disabled:opacity-50"
          >
            <span class="material-symbols-outlined text-[16px]">badge</span>
            <span>{{ isSubmitting ? 'Authorizing...' : 'Add Staff Account' }}</span>
          </button>
        </form>

        <!-- Visual 4-Column Role Permissions Matrix Card -->
        <div
          data-permissions-matrix="true"
          class="card-bento-hero bg-topo-dark p-4 sm:p-5 text-white space-y-3"
        >
          <div class="flex items-center justify-between gap-2">
            <h3 class="text-xs font-bold uppercase tracking-wider text-primary-accent flex items-center gap-1.5">
              <span class="material-symbols-outlined text-[16px]">admin_panel_settings</span>
              Role Permissions Matrix
            </h3>
            <span class="text-[9px] font-data-mono uppercase tracking-wider px-2 py-0.5 rounded-full bg-white/10 text-white/80">
              RLS Enforced
            </span>
          </div>

          <div class="overflow-x-auto -mx-1 px-1">
            <table class="w-full text-left border-collapse text-[11px]">
              <thead>
                <tr class="border-b border-white/15 text-[9px] font-bold uppercase tracking-wider text-white/65">
                  <th class="pb-2 pr-2 font-bold">Capability</th>
                  <th class="pb-2 px-1 text-center">Own</th>
                  <th class="pb-2 px-1 text-center">Mgr</th>
                  <th class="pb-2 px-1 text-center">Rec</th>
                  <th class="pb-2 pl-1 text-center">Hsk</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-white/10">
                <tr v-for="perm in ROLE_PERMISSIONS_MATRIX" :key="perm.id">
                  <td class="py-1.5 pr-2 text-white/90 font-medium leading-tight">
                    {{ perm.capability }}
                  </td>
                  <td
                    v-for="roleCol in ['owner', 'manager', 'receptionist', 'housekeeping']"
                    :key="roleCol"
                    class="py-1.5 px-1 text-center"
                  >
                    <span
                      class="material-symbols-outlined text-[15px] align-middle"
                      :class="perm[roleCol] ? 'text-primary-accent' : 'text-white/25'"
                      :title="perm[roleCol] ? 'Allowed' : 'Locked'"
                    >
                      {{ perm[roleCol] ? 'check_circle' : 'lock' }}
                    </span>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>

          <p class="text-[10px] text-white/70 leading-relaxed pt-0.5 border-t border-white/10">
            <strong class="text-white/90">Own</strong> Owner &bull;
            <strong class="text-white/90">Mgr</strong> Manager &bull;
            <strong class="text-white/90">Rec</strong> Receptionist &bull;
            <strong class="text-white/90">Hsk</strong> Housekeeping. Clicking <em>Suspend</em> revokes access immediately.
          </p>
        </div>
      </div>

      <!-- Right 8 Cols: Live Accountability Staff Roster -->
      <div class="lg:col-span-8 space-y-4">
        <div class="card-bento p-5 space-y-4">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 class="text-sm font-bold text-on-surface">
                Authorized Staff &amp; Live Shift Metrics ({{ accountability.staffMetrics.length }})
              </h2>
              <p class="text-[11px] text-on-surface-variant">
                Showing accountability totals for <strong>{{ periodLabel }}</strong> &bull; Click <em>Inspect Shift</em> for full receipt log.
              </p>
            </div>
            <span
              v-if="accountability.summary.unattributedPeriodCount > 0"
              class="badge-pill bg-surface-dim border border-border-card text-on-surface-variant text-[10px] font-data-mono"
              title="Stay payments recorded directly by the property owner login"
            >
              Owner direct: {{ formatCurrency(accountability.summary.unattributedPeriodTotal) }} ({{ accountability.summary.unattributedPeriodCount }})
            </span>
          </div>

          <div
            v-if="accountability.staffMetrics.length === 0"
            class="py-10 text-center text-xs text-on-surface-variant bg-surface-dim/50 rounded-2xl border border-dashed border-border-card"
          >
            <span class="material-symbols-outlined text-3xl text-on-surface-muted block mb-1">group_add</span>
            No receptionists or managers added yet for {{ state.currentProperty?.name || 'this property' }}.
          </div>

          <div v-else class="space-y-3.5">
            <div
              v-for="row in accountability.staffMetrics"
              :key="row.id"
              data-staff-card="true"
              class="p-4 rounded-2xl bg-surface-dim/65 border border-border-card hover:border-primary/35 transition-colors space-y-3.5"
            >
              <!-- Card Header: Identity + Badges + Actions -->
              <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div class="flex items-start gap-3 min-w-0">
                  <div
                    class="w-10 h-10 rounded-xl font-extrabold text-xs flex items-center justify-center shrink-0 border"
                    :class="
                      row.status === 'active'
                        ? 'bg-primary-container text-primary border-primary/25'
                        : 'bg-error-container/50 text-error border-error/25'
                    "
                  >
                    {{ initialsOf(row.name) }}
                  </div>
                  <div class="min-w-0">
                    <div class="flex flex-wrap items-center gap-1.5">
                      <p class="text-sm font-extrabold text-on-surface">{{ row.name }}</p>
                      <span
                        class="badge-pill text-[10px] font-bold uppercase"
                        :class="
                          row.role === 'housekeeping'
                            ? 'bg-tertiary-container/60 text-tertiary'
                            : row.role === 'manager'
                              ? 'bg-hero-dark text-[#F5B942]'
                              : 'bg-primary-container text-primary'
                        "
                      >
                        {{ row.role }}
                      </span>
                      <span
                        class="badge-pill text-[10px] font-bold uppercase"
                        :class="row.status === 'active' ? 'bg-primary/12 text-primary' : 'bg-error-container text-error'"
                      >
                        {{ row.status }}
                      </span>
                      <span
                        class="badge-pill text-[10px] font-semibold"
                        :class="row.isLinked ? 'bg-surface border border-border-card text-on-surface-variant' : 'bg-tertiary-container/60 text-tertiary'"
                      >
                        {{ row.isLinked ? 'Verified Login' : 'Awaiting Sign-In' }}
                      </span>
                    </div>
                    <p class="text-xs font-data-mono text-on-surface-variant truncate mt-0.5">
                      {{ row.email }}{{ row.phone ? ` • ${row.phone}` : '' }}
                    </p>
                  </div>
                </div>

                <div class="flex flex-wrap items-center gap-2 shrink-0">
                  <a
                    :href="getWhatsAppInviteHref(row.staff)"
                    target="_blank"
                    rel="noopener noreferrer"
                    data-whatsapp-invite="true"
                    class="px-3 py-1.5 rounded-full text-xs font-bold inline-flex items-center gap-1 transition-colors"
                    :class="
                      !row.isLinked
                        ? 'bg-[#16A34A] text-white hover:bg-[#15803D]'
                        : 'border border-[#16A34A]/40 text-[#15803D] hover:bg-[#16A34A]/10'
                    "
                    :title="row.isLinked ? 'Resend login link on WhatsApp' : 'Send WhatsApp onboarding invite'"
                  >
                    <span class="material-symbols-outlined text-[15px]">chat</span>
                    <span>{{ row.isLinked ? 'WhatsApp' : 'WhatsApp Invite' }}</span>
                  </a>
                  <button
                    type="button"
                    data-copy-invite="true"
                    @click="copyInviteLink(row.staff)"
                    class="px-2.5 py-1.5 rounded-full border border-border-card bg-surface hover:bg-surface-dim text-xs font-semibold text-on-surface-variant hover:text-on-surface inline-flex items-center gap-1 cursor-pointer"
                    title="Copy direct sign-in link"
                  >
                    <span class="material-symbols-outlined text-[14px]">
                      {{ copiedStaffId === row.id ? 'check' : 'link' }}
                    </span>
                    <span>{{ copiedStaffId === row.id ? 'Copied' : 'Copy Link' }}</span>
                  </button>
                  <button
                    type="button"
                    data-inspect-staff="true"
                    @click="openAuditDrawer(row.id)"
                    class="px-3 py-1.5 rounded-full bg-hero-dark text-white text-xs font-bold hover:opacity-90 inline-flex items-center gap-1 cursor-pointer"
                  >
                    <span class="material-symbols-outlined text-[15px]">fact_check</span>
                    <span>Inspect Shift</span>
                  </button>
                  <button
                    type="button"
                    data-edit-staff="true"
                    :disabled="busyId === row.id"
                    @click="openEditModal(row.staff)"
                    class="px-3 py-1.5 rounded-full border border-border-card bg-surface hover:bg-surface-dim text-xs font-bold text-on-surface inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                    title="Edit profile or promote/demote role"
                  >
                    <span class="material-symbols-outlined text-[15px]">edit</span>
                    <span>Edit / Role</span>
                  </button>
                  <button
                    type="button"
                    :disabled="busyId === row.id"
                    @click="toggleStatus(row.staff)"
                    class="px-3 py-1.5 rounded-full text-xs font-bold border transition-colors cursor-pointer disabled:opacity-50"
                    :class="
                      row.status === 'active'
                        ? 'border-error/40 text-error hover:bg-error-container/30'
                        : 'border-primary/40 text-primary hover:bg-primary-container/30'
                    "
                  >
                    {{ row.status === 'active' ? 'Suspend' : 'Reactivate' }}
                  </button>
                  <button
                    type="button"
                    data-remove-staff="true"
                    :disabled="busyId === row.id"
                    @click="openDeleteConfirm(row)"
                    class="w-8 h-8 rounded-full border border-border-card flex items-center justify-center text-on-surface-muted hover:text-error hover:border-error/40 cursor-pointer"
                    title="Remove staff access"
                  >
                    <span class="material-symbols-outlined text-[16px]">delete</span>
                  </button>
                </div>
              </div>

              <!-- Housekeeping Zero-Finance Access Banner OR 4 Live Accountability Metric Boxes -->
              <div
                v-if="row.role === 'housekeeping' && row.periodTotal === 0 && row.periodCheckInsCount === 0"
                class="p-3 rounded-xl bg-surface border border-border-card/80 flex flex-wrap items-center justify-between gap-2 text-xs"
              >
                <div class="flex items-center gap-2 text-on-surface-variant">
                  <span class="material-symbols-outlined text-primary text-[17px]">cleaning_services</span>
                  <span>
                    <strong class="text-on-surface">Rooms &amp; Maintenance Only</strong> &bull;
                    Can mark rooms Clean, Dirty, or Maintenance and report repairs.
                  </span>
                </div>
                <span class="badge-pill bg-surface-dim border border-border-card text-[10px] font-data-mono font-bold text-on-surface-muted">
                  Zero POS / Zero Guest PII
                </span>
              </div>

              <div v-else class="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                <div class="p-2.5 rounded-xl bg-surface border border-border-card/80">
                  <span class="text-[9px] font-bold uppercase tracking-wider text-on-surface-muted block">
                    {{ periodLabel }} Total
                  </span>
                  <span class="font-data-mono text-sm font-extrabold text-primary mt-0.5 block">
                    {{ formatCurrency(row.periodTotal) }}
                  </span>
                  <span class="text-[10px] text-on-surface-variant">
                    {{ row.periodReceiptsCount }} receipt{{ row.periodReceiptsCount === 1 ? '' : 's' }}
                  </span>
                </div>

                <div class="p-2.5 rounded-xl bg-surface border border-border-card/80">
                  <span class="text-[9px] font-bold uppercase tracking-wider text-on-surface-muted block">
                    Cash vs MoMo
                  </span>
                  <span class="font-data-mono text-xs font-extrabold text-on-surface mt-0.5 block">
                    {{ formatCurrency(row.periodCash) }} <span class="text-on-surface-muted font-normal">cash</span>
                  </span>
                  <span class="text-[10px] font-data-mono text-primary">
                    {{ formatCurrency(row.periodMomo) }} MoMo ({{ row.cashRatioPct }}% cash)
                  </span>
                </div>

                <div class="p-2.5 rounded-xl bg-surface border border-border-card/80">
                  <span class="text-[9px] font-bold uppercase tracking-wider text-on-surface-muted block">
                    Check-Ins &amp; Month
                  </span>
                  <span class="font-data-mono text-sm font-extrabold text-on-surface mt-0.5 block">
                    {{ row.periodCheckInsCount }} <span class="text-[10px] font-semibold text-on-surface-variant">check-in{{ row.periodCheckInsCount === 1 ? '' : 's' }}</span>
                  </span>
                  <span class="text-[10px] font-data-mono text-on-surface-variant">
                    Month: {{ formatCurrency(row.monthTotal) }}
                  </span>
                </div>

                <div
                  class="p-2.5 rounded-xl border"
                  :class="
                    row.openBalanceOnCheckIns > 0
                      ? 'bg-tertiary-container/35 border-tertiary/40'
                      : 'bg-surface border-border-card/80'
                  "
                >
                  <span class="text-[9px] font-bold uppercase tracking-wider text-on-surface-muted block">
                    Open Stay Balances
                  </span>
                  <span
                    class="font-data-mono text-sm font-extrabold mt-0.5 block"
                    :class="row.openBalanceOnCheckIns > 0 ? 'text-tertiary' : 'text-primary'"
                  >
                    {{ row.openBalanceOnCheckIns > 0 ? formatCurrency(row.openBalanceOnCheckIns) : 'K0 Clear' }}
                  </span>
                  <span class="text-[10px] text-on-surface-variant truncate block">
                    {{ formatTimestampShort(row.lastActivityAt) }}
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>

    <!-- Staff Shift & Receipt Audit Drawer Modal -->
    <div
      v-if="inspectedStaff"
      class="fixed inset-0 z-50 flex items-center justify-center p-4 bg-hero-dark/60 backdrop-blur-xs"
      @click.self="inspectedStaffId = ''"
    >
      <div class="w-full max-w-2xl max-h-[88vh] flex flex-col bg-surface rounded-3xl border border-border-card shadow-2xl overflow-hidden">
        <!-- Modal Header -->
        <div class="p-5 bg-hero-dark text-white flex items-start justify-between gap-3">
          <div class="flex items-center gap-3 min-w-0">
            <div class="w-11 h-11 rounded-2xl bg-primary-accent/20 border border-primary-accent/40 text-primary-accent font-extrabold text-sm flex items-center justify-center shrink-0">
              {{ initialsOf(inspectedStaff.name) }}
            </div>
            <div class="min-w-0">
              <div class="flex flex-wrap items-center gap-2">
                <h3 class="text-base sm:text-lg font-extrabold truncate">{{ inspectedStaff.name }}</h3>
                <span class="badge-pill bg-white/15 text-primary-accent text-[10px] font-bold uppercase">
                  {{ inspectedStaff.role }}
                </span>
              </div>
              <p class="text-xs font-data-mono text-white/70 truncate">
                {{ inspectedStaff.email }} &bull; Audit Window: {{ periodLabel }}
              </p>
            </div>
          </div>
          <button
            type="button"
            @click="inspectedStaffId = ''"
            class="text-white/70 hover:text-white cursor-pointer"
          >
            <span class="material-symbols-outlined text-[22px]">close</span>
          </button>
        </div>

        <!-- Audit Body -->
        <div class="p-5 overflow-y-auto space-y-4">
          <!-- Summary Split + Visual Channel Bar -->
          <div class="grid grid-cols-3 gap-2.5">
            <div class="p-3 rounded-2xl bg-surface-dim border border-border-card">
              <span class="text-[10px] font-bold uppercase tracking-wider text-on-surface-muted block">Cash Drawer</span>
              <span class="font-data-mono text-base font-extrabold text-on-surface mt-0.5 block">
                {{ formatCurrency(inspectedStaff.periodCash) }}
              </span>
            </div>
            <div class="p-3 rounded-2xl bg-surface-dim border border-border-card">
              <span class="text-[10px] font-bold uppercase tracking-wider text-on-surface-muted block">Mobile Money</span>
              <span class="font-data-mono text-base font-extrabold text-primary mt-0.5 block">
                {{ formatCurrency(inspectedStaff.periodMomo) }}
              </span>
            </div>
            <div class="p-3 rounded-2xl bg-surface-dim border border-border-card">
              <span class="text-[10px] font-bold uppercase tracking-wider text-on-surface-muted block">Bank / Card</span>
              <span class="font-data-mono text-base font-extrabold text-on-surface mt-0.5 block">
                {{ formatCurrency(inspectedStaff.periodBankCard) }}
              </span>
            </div>
          </div>

          <!-- Anti-Leakage Balance Warning (if open unpaid stays exist) -->
          <div
            v-if="inspectedStaff.openBalanceOnCheckIns > 0"
            class="p-3.5 rounded-2xl bg-tertiary-container/40 border border-tertiary/40 text-xs flex items-start gap-2.5"
          >
            <span class="material-symbols-outlined text-tertiary text-[18px] shrink-0">warning</span>
            <div>
              <p class="font-bold text-on-surface">
                {{ formatCurrency(inspectedStaff.openBalanceOnCheckIns) }} unpaid balance across active stays checked in by {{ inspectedStaff.name }}
              </p>
              <p class="text-on-surface-variant mt-0.5">
                Verify pending guest settlements before closing shift handover.
              </p>
            </div>
          </div>

          <!-- Activity Filter Tabs -->
          <div class="flex items-center justify-between gap-2">
            <h4 class="text-xs font-extrabold uppercase tracking-wider text-on-surface-muted">
              Shift Audit Trail ({{ filteredInspectedActivity.length }})
            </h4>
            <div class="inline-flex items-center p-0.5 rounded-full bg-surface-dim border border-border-card text-[11px]">
              <button
                v-for="tab in [
                  { id: 'all', label: 'All' },
                  { id: 'payment', label: 'Receipts' },
                  { id: 'check_in', label: 'Check-Ins' }
                ]"
                :key="tab.id"
                type="button"
                @click="activityFilter = tab.id"
                class="px-2.5 py-1 rounded-full font-bold cursor-pointer transition-colors"
                :class="activityFilter === tab.id ? 'bg-hero-dark text-white' : 'text-on-surface-variant'"
              >
                {{ tab.label }}
              </button>
            </div>
          </div>

          <!-- Chronological Audit Feed -->
          <div
            v-if="filteredInspectedActivity.length === 0"
            class="py-8 text-center text-xs text-on-surface-variant bg-surface-dim/50 rounded-2xl border border-dashed border-border-card"
          >
            No recorded check-ins or receipts for {{ inspectedStaff.name }} during {{ periodLabel }}.
          </div>

          <div v-else class="space-y-2">
            <div
              v-for="item in filteredInspectedActivity"
              :key="item.id"
              class="p-3 rounded-2xl bg-surface-dim border border-border-card flex items-center justify-between gap-3 text-xs"
            >
              <div class="flex items-start gap-2.5 min-w-0">
                <div
                  class="w-8 h-8 rounded-xl flex items-center justify-center shrink-0"
                  :class="item.type === 'payment' ? 'bg-primary-container text-primary' : 'bg-hero-dark text-[#F5B942]'"
                >
                  <span class="material-symbols-outlined text-[17px]">
                    {{ item.type === 'payment' ? 'receipt_long' : 'key' }}
                  </span>
                </div>
                <div class="min-w-0">
                  <div class="flex flex-wrap items-center gap-1.5">
                    <span class="font-bold text-on-surface">{{ item.guestName }}</span>
                    <span class="text-[10px] font-semibold text-on-surface-muted">&bull; {{ item.roomLabel }}</span>
                    <span
                      v-if="item.type === 'payment'"
                      class="badge-pill bg-surface border border-border-card text-[10px] font-bold text-on-surface-variant"
                    >
                      {{ formatMethodLabel(item.method) }}
                    </span>
                    <span
                      v-else
                      class="badge-pill bg-primary-container text-primary text-[10px] font-bold uppercase"
                    >
                      Check-In
                    </span>
                  </div>
                  <p class="text-[11px] font-data-mono text-on-surface-variant truncate mt-0.5">
                    <template v-if="item.type === 'payment'">
                      {{ item.receiptNumber }} &bull; {{ formatTimestampShort(item.timestamp) }}
                    </template>
                    <template v-else>
                      {{ item.detail }} &bull; {{ formatTimestampShort(item.timestamp) }}
                    </template>
                  </p>
                </div>
              </div>

              <div class="text-right shrink-0">
                <p
                  class="font-data-mono text-sm font-extrabold"
                  :class="item.type === 'payment' ? 'text-primary' : 'text-on-surface'"
                >
                  {{ formatCurrency(item.amount) }}
                </p>
                <p
                  v-if="item.type === 'check_in' && item.balanceDue > 0"
                  class="text-[10px] font-data-mono font-bold text-tertiary"
                >
                  {{ formatCurrency(item.balanceDue) }} due
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>

    <!-- Edit Staff Profile & Role Promotion (Receptionist <-> Manager) Modal -->
    <div
      v-if="editingStaff"
      data-edit-staff-modal="true"
      class="fixed inset-0 z-50 flex items-center justify-center p-4 bg-hero-dark/60 backdrop-blur-xs"
      @click.self="closeEditModal"
    >
      <form
        @submit.prevent="handleSaveEdit"
        class="w-full max-w-2xl max-h-[90vh] overflow-y-auto bg-surface rounded-3xl border border-border-card shadow-2xl p-5 sm:p-6 space-y-4"
      >
        <div class="flex items-start justify-between gap-3">
          <div>
            <span class="badge-pill bg-primary-container text-primary text-[10px] font-bold uppercase tracking-wider">
              Owner-Only &bull; Role &amp; Access Controls
            </span>
            <h3 class="text-base sm:text-lg font-extrabold text-on-surface mt-1">
              Edit Staff Profile &amp; Role
            </h3>
          </div>
          <button
            type="button"
            @click="closeEditModal"
            class="text-on-surface-muted hover:text-on-surface cursor-pointer"
          >
            <span class="material-symbols-outlined text-[20px]">close</span>
          </button>
        </div>

        <div
          v-if="editError"
          class="p-3 rounded-xl bg-error-container/50 border border-error/30 text-error text-xs font-semibold"
        >
          {{ editError }}
        </div>

        <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label class="block text-[11px] font-bold uppercase tracking-wider text-on-surface-variant mb-1">
              Full Name *
            </label>
            <input
              v-model="editForm.name"
              type="text"
              required
              class="w-full px-3.5 py-2.5 rounded-xl bg-surface-dim border border-border-card text-sm text-on-surface focus:outline-none focus:border-primary"
            />
          </div>

          <div>
            <label class="block text-[11px] font-bold uppercase tracking-wider text-on-surface-variant mb-1">
              Phone Number
            </label>
            <input
              v-model="editForm.phone"
              type="tel"
              placeholder="097..."
              class="w-full px-3.5 py-2.5 rounded-xl bg-surface-dim border border-border-card text-sm font-data-mono text-on-surface focus:outline-none focus:border-primary"
            />
          </div>
        </div>

        <div>
          <label class="block text-[11px] font-bold uppercase tracking-wider text-on-surface-variant mb-1">
            Authorized Login Email (Audit-Locked)
          </label>
          <input
            :value="editForm.email"
            type="email"
            disabled
            class="w-full px-3.5 py-2 rounded-xl bg-surface-dim/60 border border-border-card text-xs font-data-mono text-on-surface-muted cursor-not-allowed"
          />
          <p class="text-[10px] text-on-surface-muted mt-1">
            Work email stays permanently tied to past QR receipts. To change email, remove and add a new staff account.
          </p>
        </div>

        <!-- Interactive 3-Card Role & Access Selector -->
        <div class="space-y-2">
          <label class="block text-[11px] font-bold uppercase tracking-wider text-on-surface-variant">
            Assigned Role &amp; Access Scope
          </label>
          <div class="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <button
              v-for="roleDef in [
                STAFF_ROLE_DEFINITIONS.receptionist,
                STAFF_ROLE_DEFINITIONS.manager,
                STAFF_ROLE_DEFINITIONS.housekeeping
              ]"
              :key="roleDef.id"
              type="button"
              @click="editForm.role = roleDef.id"
              class="p-3 rounded-2xl border text-left transition-all cursor-pointer space-y-1.5 flex flex-col justify-between"
              :class="
                editForm.role === roleDef.id
                  ? 'bg-primary-container/45 border-primary ring-1 ring-primary/40'
                  : 'bg-surface-dim border-border-card hover:border-primary/40'
              "
            >
              <div class="space-y-1">
                <div class="flex flex-wrap items-center justify-between gap-1">
                  <span class="text-xs font-extrabold text-on-surface">{{ roleDef.label }}</span>
                  <span
                    class="badge-pill text-[9px] font-bold uppercase"
                    :class="
                      roleDef.canApproveRateDiscount
                        ? 'bg-hero-dark text-[#F5B942]'
                        : !roleDef.canAccessPos
                          ? 'bg-tertiary-container/70 text-tertiary'
                          : 'bg-surface border border-border-card text-on-surface-variant'
                    "
                  >
                    {{ roleDef.badge }}
                  </span>
                </div>
                <p class="text-[11px] text-on-surface-variant leading-snug">
                  {{ roleDef.summary }}
                </p>
              </div>
            </button>
          </div>
        </div>

        <!-- Live Permission Preview for Selected Role -->
        <div class="p-3.5 rounded-2xl bg-surface-dim border border-border-card space-y-2">
          <p class="text-[10px] font-extrabold uppercase tracking-wider text-on-surface-muted">
            Effective Permissions for {{ selectedEditRoleMeta.label }}
          </p>
          <ul class="space-y-1.5 text-xs">
            <li
              v-for="perm in selectedEditRoleMeta.permissions"
              :key="perm.text"
              class="flex items-start gap-2"
            >
              <span
                class="material-symbols-outlined text-[16px] shrink-0 mt-0.5"
                :class="perm.allowed ? 'text-primary' : 'text-error'"
              >
                {{ perm.allowed ? 'check_circle' : 'lock' }}
              </span>
              <span :class="perm.allowed ? 'text-on-surface font-medium' : 'text-on-surface-variant'">
                {{ perm.text }}
              </span>
            </li>
          </ul>
        </div>

        <!-- Account Status Quick Selector -->
        <div class="flex items-center justify-between p-3 rounded-2xl bg-surface-dim border border-border-card">
          <div>
            <p class="text-xs font-bold text-on-surface">Portal Access Status</p>
            <p class="text-[11px] text-on-surface-variant">
              {{
                editForm.status === 'active'
                  ? editForm.role === 'housekeeping'
                    ? 'Staff member can sign in and update Room Status & Maintenance only.'
                    : 'Staff member can sign in and access Front Office POS.'
                  : 'All portal and API access is suspended.'
              }}
            </p>
          </div>
          <select
            v-model="editForm.status"
            class="px-3 py-1.5 rounded-full bg-surface border border-border-card text-xs font-bold text-on-surface cursor-pointer"
          >
            <option value="active">Active</option>
            <option value="suspended">Suspended</option>
          </select>
        </div>

        <div class="flex items-center justify-end gap-2 pt-2">
          <button
            type="button"
            @click="closeEditModal"
            class="px-4 py-2 rounded-full border border-border-card text-xs font-semibold text-on-surface-variant hover:text-on-surface cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="submit"
            :disabled="isSavingEdit"
            class="btn-pill-primary px-5 py-2 text-xs font-bold cursor-pointer disabled:opacity-50"
          >
            {{ isSavingEdit ? 'Saving...' : 'Save Changes' }}
          </button>
        </div>
      </form>
    </div>

    <!-- Safe Delete / Remove Staff Confirmation Modal -->
    <div
      v-if="deletingStaffRow"
      data-remove-staff-modal="true"
      class="fixed inset-0 z-50 flex items-center justify-center p-4 bg-hero-dark/60 backdrop-blur-xs"
      @click.self="closeDeleteConfirm"
    >
      <div class="w-full max-w-md bg-surface rounded-3xl border border-border-card shadow-2xl p-5 sm:p-6 space-y-4">
        <div class="flex items-start gap-3">
          <div class="w-11 h-11 rounded-2xl bg-error-container text-error flex items-center justify-center shrink-0">
            <span class="material-symbols-outlined text-[22px]">person_remove</span>
          </div>
          <div class="min-w-0">
            <h3 class="text-base font-extrabold text-on-surface">
              Remove {{ deletingStaffRow.name }}?
            </h3>
            <p class="text-xs font-data-mono text-on-surface-variant truncate mt-0.5">
              {{ deletingStaffRow.email }} &bull; <span class="uppercase font-semibold">{{ deletingStaffRow.role }}</span>
            </p>
          </div>
        </div>

        <div class="p-3.5 rounded-2xl bg-surface-dim border border-border-card text-xs space-y-1.5 text-on-surface-variant leading-relaxed">
          <p>
            <strong class="text-on-surface">Audit trail is safe:</strong>
            Any past check-ins and QR receipts ({{ deletingStaffRow.monthReceiptsCount }} this month) remain permanently preserved in your financial ledger.
          </p>
          <p v-if="deletingStaffRow.status === 'active'">
            <strong class="text-on-surface">Temporary leave?</strong>
            Use <em>Suspend Instead</em> to block portal access without removing their staff card.
          </p>
        </div>

        <div class="flex flex-wrap items-center justify-end gap-2 pt-1">
          <button
            type="button"
            @click="closeDeleteConfirm"
            class="px-4 py-2 rounded-full border border-border-card text-xs font-semibold text-on-surface-variant hover:text-on-surface cursor-pointer"
          >
            Cancel
          </button>
          <button
            v-if="deletingStaffRow.status === 'active'"
            type="button"
            @click="suspendInsteadOfDelete"
            class="px-4 py-2 rounded-full border border-tertiary/50 bg-tertiary-container/30 text-tertiary text-xs font-bold hover:bg-tertiary-container/50 cursor-pointer"
          >
            Suspend Instead
          </button>
          <button
            type="button"
            :disabled="isDeletingStaff"
            @click="confirmRemoveStaff"
            class="px-4 py-2 rounded-full bg-error text-white text-xs font-bold hover:opacity-90 cursor-pointer disabled:opacity-50"
          >
            {{ isDeletingStaff ? 'Removing...' : 'Remove Staff' }}
          </button>
        </div>
      </div>
    </div>
  </div>
</template>
