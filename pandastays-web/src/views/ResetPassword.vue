<script setup>
import { ref, onMounted } from 'vue'
import { useRouter } from 'vue-router'
import { supabase } from '../lib/supabaseClient'
import { useAuth } from '../lib/auth'
import BrandLogo from '../components/BrandLogo.vue'

const router = useRouter()
const { updatePassword, currentRole, accountStatus, isLoading, authError } = useAuth()

const newPassword = ref('')
const confirmPassword = ref('')
const localError = ref('')
const successMessage = ref('')
const hasRecoverySession = ref(false)
const checkingSession = ref(true)

onMounted(async () => {
  try {
    const { data: { session } } = await supabase.auth.getSession()
    hasRecoverySession.value = Boolean(session?.user)
  } finally {
    checkingSession.value = false
  }

  supabase.auth.onAuthStateChange((event, session) => {
    if (event === 'PASSWORD_RECOVERY' || session?.user) {
      hasRecoverySession.value = true
      checkingSession.value = false
    }
  })
})

const handleResetSubmit = async () => {
  localError.value = ''
  successMessage.value = ''

  if (newPassword.value.length < 6) {
    localError.value = 'Password must be at least 6 characters long.'
    return
  }
  if (newPassword.value !== confirmPassword.value) {
    localError.value = 'Passwords do not match. Please re-enter them.'
    return
  }

  const res = await updatePassword(newPassword.value)
  if (res.success) {
    successMessage.value = 'Your password has been updated! Redirecting you now...'
    newPassword.value = ''
    confirmPassword.value = ''
    setTimeout(() => {
      if (currentRole.value === 'superadmin') {
        router.push('/admin')
      } else if (currentRole.value === 'tenant') {
        router.push('/tenant/portal')
      } else if (currentRole.value === 'landlord') {
        router.push(accountStatus.value === 'on_hold' || accountStatus.value === 'suspended' ? '/account-held' : '/app')
      } else {
        router.push('/')
      }
    }, 1000)
  }
}
</script>

<template>
  <main class="min-h-screen bg-background flex items-center justify-center p-4 sm:p-6">
    <div class="w-full max-w-md card-bento bg-surface overflow-hidden shadow-xl">
      <!-- Top Emerald Header -->
      <div class="card-bento-hero bg-topo-dark p-6 text-white rounded-none border-0">
        <div class="flex items-center gap-3">
          <div class="w-10 h-10 rounded-xl bg-primary flex items-center justify-center text-white border border-white/15">
            <BrandLogo :size="20" />
          </div>
          <div>
            <p class="text-[11px] font-bold uppercase tracking-wider text-primary-accent">Account Security</p>
            <h1 class="text-xl font-bold tracking-tight">Set a New Password</h1>
          </div>
        </div>
        <p class="text-xs text-white/75 mt-2.5 leading-relaxed">
          Choose a strong new password for your PandaStays account.
        </p>
      </div>

      <div class="p-6 space-y-4">
        <div v-if="checkingSession" class="py-6 text-center text-xs text-on-surface-variant flex items-center justify-center gap-2">
          <span class="material-symbols-outlined text-[18px] animate-spin text-primary">progress_activity</span>
          <span>Verifying your recovery link...</span>
        </div>

        <template v-else-if="!hasRecoverySession && !successMessage">
          <div class="p-4 rounded-xl bg-tertiary-container/60 border border-tertiary/25 text-xs text-on-surface leading-relaxed space-y-1.5">
            <p class="font-bold text-tertiary flex items-center gap-1.5">
              <span class="material-symbols-outlined text-[17px]">info</span>
              Recovery session not detected
            </p>
            <p class="text-on-surface-variant">
              Please open the password reset link directly from your email inbox. Reset links expire automatically — you can request a fresh one from the Sign In modal.
            </p>
          </div>

          <router-link to="/?auth_required=1" class="btn-pill-primary w-full justify-center text-xs py-2.5">
            <span>Return to Sign In</span>
          </router-link>
        </template>

        <form v-else @submit.prevent="handleResetSubmit" class="space-y-4 text-xs">
          <div
            v-if="localError || authError"
            class="p-3 rounded-xl bg-error-container text-error font-medium border border-error/25 flex items-center gap-2"
          >
            <span class="material-symbols-outlined text-[16px]">error</span>
            <span>{{ localError || authError }}</span>
          </div>

          <div
            v-if="successMessage"
            class="p-3 rounded-xl bg-primary-container text-primary font-semibold border border-primary/25 flex items-center gap-2"
          >
            <span class="material-symbols-outlined text-[16px]">check_circle</span>
            <span>{{ successMessage }}</span>
          </div>

          <div class="space-y-1.5">
            <label class="block font-bold uppercase tracking-wider text-on-surface-variant">New Password</label>
            <input
              v-model="newPassword"
              type="password"
              required
              minlength="6"
              placeholder="At least 6 characters"
              class="w-full px-3.5 py-2.5 rounded-xl bg-surface-dim border border-border-card text-sm text-on-surface font-data-mono focus:outline-none focus:border-primary"
            />
          </div>

          <div class="space-y-1.5">
            <label class="block font-bold uppercase tracking-wider text-on-surface-variant">Confirm New Password</label>
            <input
              v-model="confirmPassword"
              type="password"
              required
              minlength="6"
              placeholder="Re-enter your new password"
              class="w-full px-3.5 py-2.5 rounded-xl bg-surface-dim border border-border-card text-sm text-on-surface font-data-mono focus:outline-none focus:border-primary"
            />
          </div>

          <button
            type="submit"
            :disabled="isLoading || Boolean(successMessage)"
            class="btn-pill-primary w-full justify-center text-xs py-2.5 cursor-pointer disabled:opacity-60"
          >
            <span v-if="isLoading" class="material-symbols-outlined text-[16px] animate-spin">progress_activity</span>
            <span>{{ isLoading ? 'Updating Password...' : 'Save New Password' }}</span>
          </button>

          <div class="text-center pt-1">
            <router-link to="/" class="text-xs font-semibold text-on-surface-variant hover:text-primary">
              Back to Home
            </router-link>
          </div>
        </form>
      </div>
    </div>
  </main>
</template>
