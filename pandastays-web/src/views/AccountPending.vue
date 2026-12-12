<script setup>
import { ref, computed } from 'vue'
import { useRouter } from 'vue-router'
import { useAuth } from '../lib/auth'
import { useStore } from '../lib/store'
import BrandLogo from '../components/BrandLogo.vue'

const router = useRouter()
const { userProfile, currentRole, accountStatus, signOut, refreshProfile } = useAuth()
const { syncWithSupabase } = useStore()

const isChecking = ref(false)
const statusNote = ref('')

// user_metadata only picks which message is shown; it never grants access.
const isTenantHint = computed(() => userProfile.value?.pendingHint === 'tenant')

const checkAccountReady = async () => {
  isChecking.value = true
  statusNote.value = ''
  try {
    await refreshProfile()
    await syncWithSupabase()

    if (currentRole.value === 'superadmin') {
      router.push('/admin')
      return
    }
    if (currentRole.value === 'tenant') {
      router.push('/tenant/portal')
      return
    }
    if (currentRole.value === 'landlord') {
      if (accountStatus.value === 'on_hold' || accountStatus.value === 'suspended') {
        router.push('/account-held')
      } else {
        router.push('/app')
      }
      return
    }

    statusNote.value = isTenantHint.value
      ? `Still waiting — ask your landlord to assign ${userProfile.value?.email || 'your email'} to your bed, then tap Check Status again.`
      : 'Your landlord profile is still being finalized. Please try again in a moment or contact support.'
  } finally {
    isChecking.value = false
  }
}

const handleSignOut = async () => {
  await signOut()
  router.push('/')
}
</script>

<template>
  <main class="min-h-screen flex items-center justify-center bg-background p-4 sm:p-6">
    <section
      id="account-pending"
      class="w-full max-w-md rounded-2xl border border-border-card bg-surface p-6 sm:p-8 text-center shadow-lg space-y-5"
    >
      <div class="w-12 h-12 rounded-2xl bg-primary-container text-primary flex items-center justify-center mx-auto">
        <BrandLogo :size="24" />
      </div>

      <div class="space-y-2">
        <h1 class="text-2xl font-bold text-on-surface tracking-tight">Account pending</h1>
        <p v-if="isTenantHint" class="text-sm text-on-surface-variant leading-relaxed">
          Your landlord hasn&rsquo;t added you yet. Once they add your email to a room, tap <strong>Check Status</strong> below and your resident portal will open immediately.
        </p>
        <p v-else class="text-sm text-on-surface-variant leading-relaxed">
          Setting up your landlord account&hellip; Tap <strong>Check Status</strong> in a moment, or reach out to PandaStays support if this persists.
        </p>
      </div>

      <div
        v-if="userProfile?.email"
        class="p-3 rounded-xl bg-surface-dim border border-border-card text-xs text-on-surface-variant"
      >
        Signed in as <span class="font-data-mono font-bold text-on-surface">{{ userProfile.email }}</span>
      </div>

      <p
        v-if="statusNote"
        class="p-3 rounded-xl bg-tertiary-container/60 border border-tertiary/20 text-xs text-tertiary font-medium text-left leading-relaxed"
      >
        {{ statusNote }}
      </p>

      <div class="flex flex-col sm:flex-row items-center justify-center gap-2.5 pt-1">
        <button
          id="pending-check-status"
          type="button"
          :disabled="isChecking"
          @click="checkAccountReady"
          class="btn-pill-primary w-full sm:flex-1 justify-center text-xs py-2.5 cursor-pointer disabled:opacity-60"
        >
          <span class="material-symbols-outlined text-[16px]" :class="{ 'animate-spin': isChecking }">
            {{ isChecking ? 'progress_activity' : 'refresh' }}
          </span>
          <span>{{ isChecking ? 'Checking...' : 'Check Status' }}</span>
        </button>

        <button
          id="pending-signout"
          type="button"
          class="btn-pill-outline w-full sm:w-auto justify-center text-xs py-2.5 cursor-pointer"
          @click="handleSignOut"
        >
          Sign out
        </button>
      </div>
    </section>
  </main>
</template>
