<script setup>
import { ref } from 'vue'
import { useRouter } from 'vue-router'
import { useAuth } from '../lib/auth'
import BrandLogo from '../components/BrandLogo.vue'
import { CONTACT_INFO, formatSubscriptionPlanLabel, buildWhatsAppUrl } from '../lib/pricingPlans'

const router = useRouter()
const { userProfile, accountStatus, signOut, refreshProfile } = useAuth()
const isChecking = ref(false)
const statusMessage = ref('')

const checkAccountStatus = async () => {
  isChecking.value = true
  statusMessage.value = ''
  try {
    await refreshProfile()
    if (accountStatus.value === 'active') {
      router.push('/app')
    } else {
      statusMessage.value = 'Your account is still on hold. Once PandaStays confirms payment, refresh again.'
    }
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
  <div class="min-h-screen bg-background flex items-center justify-center p-4 sm:p-6">
    <div class="w-full max-w-lg card-bento bg-surface overflow-hidden shadow-xl">
      <!-- Top Hero Strip -->
      <div class="card-bento-hero bg-topo-dark p-6 text-white rounded-none border-0">
        <div class="flex items-center gap-3 mb-3">
          <div class="w-10 h-10 rounded-xl bg-primary flex items-center justify-center text-white border border-white/15">
            <BrandLogo :size="20" />
          </div>
          <div>
            <p class="text-xs font-bold uppercase tracking-wider text-amber-300">Account Access Paused</p>
            <h1 class="text-xl font-bold tracking-tight">Landlord Account On Hold</h1>
          </div>
        </div>
        <p class="text-xs text-white/75 leading-relaxed">
          Signed in as <span class="font-data-mono font-semibold text-white">{{ userProfile?.email }}</span>
        </p>
      </div>

      <!-- Details Body -->
      <div class="p-6 space-y-5">
        <div class="p-4 rounded-2xl bg-error-container/50 border border-error/25 space-y-1.5">
          <p class="text-xs font-bold uppercase tracking-wider text-error flex items-center gap-1.5">
            <span class="material-symbols-outlined text-[16px]">lock</span>
            Reason for Hold
          </p>
          <p class="text-sm font-medium text-on-surface leading-relaxed">
            {{ userProfile?.hold_reason || 'Your monthly PandaStays subscription payment is pending. Please settle your monthly balance to restore dashboard access.' }}
          </p>
        </div>

        <div class="grid grid-cols-2 gap-3 text-xs">
          <div class="p-3.5 rounded-xl bg-surface-dim border border-border-card">
            <p class="text-[10px] font-bold uppercase tracking-wider text-on-surface-muted">Plan</p>
            <p class="font-bold text-on-surface mt-1">
              {{ formatSubscriptionPlanLabel(userProfile?.subscription_plan) }}
            </p>
          </div>
          <div class="p-3.5 rounded-xl bg-surface-dim border border-border-card">
            <p class="text-[10px] font-bold uppercase tracking-wider text-on-surface-muted">Monthly Fee</p>
            <p class="font-data-mono font-bold text-primary mt-1">
              ZMW {{ Number(userProfile?.monthly_subscription_fee || 0).toLocaleString() }}
            </p>
          </div>
        </div>

        <div class="p-3.5 rounded-xl bg-primary-container/40 border border-primary/15 text-xs text-on-surface-variant flex items-start gap-2.5">
          <span class="material-symbols-outlined text-primary text-[18px] shrink-0 mt-0.5">verified_user</span>
          <p class="leading-relaxed">
            <strong class="text-on-surface">Student Safety Shield:</strong> Your property data, tenant records, and already-issued QR rent receipts remain safely stored and verifiable while your account is on hold.
          </p>
        </div>

        <p v-if="statusMessage" class="text-xs font-medium text-tertiary bg-tertiary-container/60 p-3 rounded-xl">
          {{ statusMessage }}
        </p>

        <div class="flex flex-col sm:flex-row items-center gap-2.5 pt-2">
          <a
            :href="buildWhatsAppUrl(`Hi ${CONTACT_INFO.name.split(' ')[0]}, my PandaStays landlord account (${userProfile?.email || ''}) is on hold and I would like to reactivate it.`)"
            target="_blank"
            rel="noopener noreferrer"
            class="btn-pill-primary w-full sm:flex-1 justify-center text-xs py-2.5"
          >
            <span class="material-symbols-outlined text-[16px]">chat</span>
            <span>WhatsApp {{ CONTACT_INFO.name.split(' ')[0] }} ({{ CONTACT_INFO.phoneDisplay }})</span>
          </a>

          <button
            @click="checkAccountStatus"
            :disabled="isChecking"
            class="btn-pill-outline w-full sm:w-auto justify-center text-xs py-2.5 cursor-pointer disabled:opacity-60"
          >
            <span class="material-symbols-outlined text-[16px]" :class="{ 'animate-spin': isChecking }">
              {{ isChecking ? 'progress_activity' : 'refresh' }}
            </span>
            <span>{{ isChecking ? 'Checking...' : 'Check Status' }}</span>
          </button>
        </div>

        <div class="pt-3 border-t border-border-card flex justify-center">
          <button
            @click="handleSignOut"
            class="text-xs font-semibold text-on-surface-variant hover:text-error transition-colors cursor-pointer"
          >
            Sign out of this account
          </button>
        </div>
      </div>
    </div>
  </div>
</template>
