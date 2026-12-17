<script setup>
import { ref } from 'vue'
import { useStore } from '../lib/store'
import { BentoSkeleton } from '../components'

const { state, addStaffMember, updateStaffMember, deleteStaffMember } = useStore()

const form = ref({
  name: '',
  email: '',
  phone: '',
  role: 'receptionist'
})

const isSubmitting = ref(false)
const staffError = ref('')
const staffToast = ref('')
const busyId = ref(null)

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
    await addStaffMember({
      name: form.value.name.trim(),
      email: form.value.email.trim(),
      phone: form.value.phone.trim(),
      role: form.value.role
    })
    showToast(`Added ${form.value.name.trim()} (${form.value.role}). They can now sign up or sign in with ${form.value.email.trim()} to open the POS desk.`)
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

const handleRemove = async (member) => {
  busyId.value = member.id
  try {
    await deleteStaffMember(member.id)
    showToast(`Removed ${member.name} from ${state.currentProperty?.name || 'property'}.`)
  } catch (err) {
    showToast(err?.message || 'Could not remove staff member.')
  } finally {
    busyId.value = null
  }
}
</script>

<template>
  <BentoSkeleton v-if="state.isLoading" variant="table" :rows="4" />
  <div v-else class="space-y-5">
    <div>
      <span class="badge-pill bg-primary-container text-primary text-[11px] font-bold uppercase tracking-wider">
        Owner-Only • Anti-Leakage Access Control
      </span>
      <h1 class="text-xl sm:text-2xl font-extrabold text-on-surface tracking-tight mt-1">
        Staff & Receptionists
      </h1>
      <p class="text-xs sm:text-sm text-on-surface-variant mt-0.5">
        Give front-desk receptionists their own login so every check-in and cash receipt is audited under their name.
      </p>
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

    <div class="grid grid-cols-1 lg:grid-cols-12 gap-5">
      <!-- Left 5 Cols: Add Staff Form + Anti-Leakage Rules -->
      <div class="lg:col-span-5 space-y-4">
        <form @submit.prevent="handleAddStaff" class="card-bento p-5 space-y-3.5">
          <h2 class="text-sm font-bold text-on-surface flex items-center gap-2">
            <span class="material-symbols-outlined text-primary text-[19px]">person_add</span>
            Authorize Receptionist or Manager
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
              <select v-model="form.role" class="w-full px-3 py-2.5 rounded-xl bg-surface-dim border border-border-card text-sm">
                <option value="receptionist">Receptionist</option>
                <option value="manager">Lodge Manager</option>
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

        <!-- Anti-Leakage Guardrails Card -->
        <div class="card-bento-hero bg-topo-dark p-5 text-white space-y-2.5">
          <h3 class="text-xs font-bold uppercase tracking-wider text-primary-accent flex items-center gap-1.5">
            <span class="material-symbols-outlined text-[16px]">shield_lock</span>
            Anti-Leakage Guardrails Enforced by Database
          </h3>
          <ul class="text-xs text-white/85 space-y-1.5 leading-relaxed">
            <li>&bull; <strong>Can do:</strong> Check-in walk-in guests, collect Cash/MoMo payments, print QR receipts, check out guests &amp; update housekeeping.</li>
            <li>&bull; <strong>Blocked from:</strong> Deleting stays, editing or deleting ledger payments, discounting rack rates, or accessing Settings &amp; Staff controls.</li>
            <li>&bull; <strong>Instant revocation:</strong> Clicking <em>Suspend</em> immediately blocks all API and portal access on their next request.</li>
          </ul>
        </div>
      </div>

      <!-- Right 7 Cols: Staff Roster -->
      <div class="lg:col-span-7">
        <div class="card-bento p-5">
          <div class="flex items-center justify-between mb-4">
            <h2 class="text-sm font-bold text-on-surface">
              Authorized Staff Roster ({{ state.propertyStaff.length }})
            </h2>
          </div>

          <div v-if="state.propertyStaff.length === 0" class="py-10 text-center text-xs text-on-surface-variant bg-surface-dim/50 rounded-2xl border border-dashed border-border-card">
            <span class="material-symbols-outlined text-3xl text-on-surface-muted block mb-1">group_add</span>
            No receptionists or managers added yet for {{ state.currentProperty?.name || 'this property' }}.
          </div>

          <div v-else class="space-y-2.5">
            <div
              v-for="member in state.propertyStaff"
              :key="member.id"
              class="p-3.5 rounded-2xl bg-surface-dim border border-border-card flex flex-col sm:flex-row sm:items-center justify-between gap-3"
            >
              <div class="min-w-0">
                <div class="flex flex-wrap items-center gap-2">
                  <p class="text-sm font-bold text-on-surface">{{ member.name }}</p>
                  <span class="badge-pill bg-primary-container text-primary text-[10px] font-bold uppercase">
                    {{ member.role }}
                  </span>
                  <span
                    class="badge-pill text-[10px] font-bold uppercase"
                    :class="member.status === 'active' ? 'bg-primary-container text-primary' : 'bg-error-container text-error'"
                  >
                    {{ member.status }}
                  </span>
                </div>
                <p class="text-xs font-data-mono text-on-surface-variant truncate mt-0.5">
                  {{ member.email }}{{ member.phone ? ` • ${member.phone}` : '' }}
                </p>
                <p class="text-[11px] text-on-surface-muted mt-0.5">
                  {{ member.auth_user_id ? 'Account linked & verified' : 'Pending first sign-up / login with this email' }}
                </p>
              </div>

              <div class="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  :disabled="busyId === member.id"
                  @click="toggleStatus(member)"
                  class="px-3 py-1.5 rounded-full text-xs font-bold border transition-colors cursor-pointer disabled:opacity-50"
                  :class="
                    member.status === 'active'
                      ? 'border-error/40 text-error hover:bg-error-container/30'
                      : 'border-primary/40 text-primary hover:bg-primary-container/30'
                  "
                >
                  {{ member.status === 'active' ? 'Suspend' : 'Reactivate' }}
                </button>
                <button
                  type="button"
                  :disabled="busyId === member.id"
                  @click="handleRemove(member)"
                  class="w-8 h-8 rounded-full border border-border-card flex items-center justify-center text-on-surface-muted hover:text-error cursor-pointer"
                  title="Remove staff"
                >
                  <span class="material-symbols-outlined text-[16px]">delete</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>
