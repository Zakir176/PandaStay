<script setup>
import { ref, computed, watch, onMounted, onUnmounted } from 'vue'
import { useRouter, useRoute } from 'vue-router'
import { useAuth } from '../lib/auth'
import { normalizeReferralCode } from '../lib/referralEngine'
import { parseStaffInviteFromQuery } from '../lib/staffAccountability'

const props = defineProps({
  isOpen: {
    type: Boolean,
    default: false
  },
  initialRole: {
    type: String,
    default: 'landlord' // 'landlord' or 'tenant'
  }
})

const emit = defineEmits(['close', 'authSuccess'])
const router = useRouter()
const route = useRoute()
const { signInWithPassword, signUp, signInWithMagicLink, requestPasswordReset, isLoading, authError, currentRole, staffRole } = useAuth()

const activeRole = ref(props.initialRole || 'landlord')
const authMode = ref('signin') // 'signin' or 'signup'
const authMethod = ref('password') // 'password' | 'magiclink' | 'reset'

// Keep activeRole synchronized with incoming prop whenever modal opens
watch(() => props.initialRole, (newRole) => {
  if (newRole) {
    activeRole.value = newRole
  }
}, { immediate: true })

watch(() => props.isOpen, (open) => {
  if (open && props.initialRole) {
    activeRole.value = props.initialRole
  }
})

const form = ref({
  name: '',
  email: '',
  phone: '',
  password: '',
  referralCode: ''
})

const staffInvite = ref(null)

const loadStaffInviteFromRoute = () => {
  const parsed = parseStaffInviteFromQuery(route.query)
  staffInvite.value = parsed
  if (parsed) {
    activeRole.value = 'landlord'
    authMode.value = 'signup'
    authMethod.value = 'password'
    if (!form.value.email) {
      form.value.email = parsed.email
    }
  }
}

const loadSavedReferralCode = () => {
  try {
    const queryRef = normalizeReferralCode(String(route.query?.ref || ''))
    if (queryRef) {
      sessionStorage.setItem('pandastays_ref_code', queryRef)
      form.value.referralCode = queryRef
      return
    }
    const stored = normalizeReferralCode(sessionStorage.getItem('pandastays_ref_code') || '')
    if (stored && !form.value.referralCode) {
      form.value.referralCode = stored
    }
  } catch {}
}

onMounted(() => {
  loadSavedReferralCode()
  loadStaffInviteFromRoute()
})

watch(() => props.isOpen, (open) => {
  if (open) {
    loadSavedReferralCode()
    loadStaffInviteFromRoute()
  }
})

const successMessage = ref('')
const cooldownSeconds = ref(0)
let cooldownTimer = null

const startCooldown = (seconds) => {
  const secs = Math.max(0, Math.ceil(Number(seconds) || 0))
  if (secs <= 0) return
  cooldownSeconds.value = secs
  if (cooldownTimer) clearInterval(cooldownTimer)
  cooldownTimer = setInterval(() => {
    cooldownSeconds.value = Math.max(0, cooldownSeconds.value - 1)
    if (cooldownSeconds.value <= 0 && cooldownTimer) {
      clearInterval(cooldownTimer)
      cooldownTimer = null
    }
  }, 1000)
}

const formattedCooldown = computed(() => {
  const m = Math.floor(cooldownSeconds.value / 60)
  const s = String(cooldownSeconds.value % 60).padStart(2, '0')
  return `${m}:${s}`
})

onUnmounted(() => {
  if (cooldownTimer) clearInterval(cooldownTimer)
})

const handleClose = () => {
  successMessage.value = ''
  authError.value = null
  emit('close')
}

watch([authMode, activeRole, authMethod], () => {
  authError.value = null
  successMessage.value = ''
})

const handleSubmit = async () => {
  if (cooldownSeconds.value > 0) return
  successMessage.value = ''

  if (authMethod.value === 'reset') {
    const res = await requestPasswordReset(form.value.email)
    if (res.rateLimitSeconds) startCooldown(res.rateLimitSeconds)
    if (res.success) {
      successMessage.value = res.message || 'Check your inbox for your password reset link!'
    }
    return
  }

  if (authMethod.value === 'magiclink') {
    const res = await signInWithMagicLink(form.value.email)
    if (res.rateLimitSeconds) startCooldown(res.rateLimitSeconds)
    if (res.success) {
      successMessage.value = res.message || 'Check your email for the magic sign-in link!'
    }
    return
  }

  if (authMode.value === 'signin') {
    const res = await signInWithPassword(form.value.email, form.value.password)
    if (res.rateLimitSeconds) startCooldown(res.rateLimitSeconds)
    if (res.success) {
      // Determine destination strictly by verified profile role, falling back to selected tab
      const targetRole = currentRole.value || res.user?.user_metadata?.role || activeRole.value
      const destinationLabel =
        targetRole === 'superadmin'
          ? 'Superadmin Command Center'
          : targetRole === 'staff'
            ? (staffRole.value === 'housekeeping' ? 'Room Status Board' : 'Front Office POS Desk')
            : targetRole === 'tenant'
              ? 'Tenant Portal'
              : 'Landlord Dashboard'
      successMessage.value = `Welcome back! Redirecting to ${destinationLabel}...`
      setTimeout(() => {
        emit('authSuccess', res.user)
        handleClose()
        if (targetRole === 'superadmin') {
          router.push('/admin')
        } else if (targetRole === 'staff') {
          router.push(staffRole.value === 'housekeeping' ? '/app/rooms' : '/app/pos')
        } else if (targetRole === 'tenant') {
          router.push('/tenant/portal')
        } else {
          router.push('/app')
        }
      }, 400)
    }
  } else {
    // Sign Up (if invited as staff, pass role='staff' so no landlord row is created)
    const effectiveSignupRole = staffInvite.value ? 'staff' : activeRole.value
    const res = await signUp({
      email: form.value.email,
      password: form.value.password,
      name: form.value.name,
      phone: form.value.phone,
      role: effectiveSignupRole,
      referralCode: effectiveSignupRole === 'landlord' ? form.value.referralCode : ''
    })
    if (res.rateLimitSeconds) startCooldown(res.rateLimitSeconds)

    if (res.success) {
      if (res.requiresEmailConfirmation) {
        successMessage.value = `Account created! Check ${form.value.email.trim()} and click the confirmation link to activate your account, then switch to Sign In.`
        form.value.password = ''
        return
      }

      const targetRole = currentRole.value || res.user?.user_metadata?.role || effectiveSignupRole
      successMessage.value = 'Account created successfully! Proceeding to portal...'
      setTimeout(() => {
        emit('authSuccess', res.user)
        handleClose()
        if (targetRole === 'staff') {
          router.push(
            staffRole.value === 'housekeeping' || staffInvite.value?.role === 'housekeeping'
              ? '/app/rooms'
              : '/app/pos'
          )
        } else if (targetRole === 'tenant') {
          router.push('/tenant/portal')
        } else {
          router.push('/app')
        }
      }, 400)
    }
  }
}


</script>

<template>
  <div v-if="isOpen">
    <!-- Backdrop Overlay -->
    <div 
      class="fixed inset-0 bg-inverse-surface/50 backdrop-blur-xs z-50 transition-opacity"
      @click="handleClose"
    ></div>

    <!-- Modal Dialog -->
    <div class="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4">
      <div 
        class="card-tight w-full max-w-md max-h-[92vh] overflow-y-auto bg-surface-container-lowest p-4 sm:p-6 shadow-2xl space-y-4 border border-outline relative animate-in fade-in zoom-in-95 duration-150"
      >
        <!-- Modal Top Bar -->
        <div class="flex items-center justify-between border-b border-outline-variant pb-3">
          <div class="flex items-center gap-2">
            <div class="w-8 h-8 rounded bg-primary text-on-primary flex items-center justify-center font-bold text-xs">
              PS
            </div>
            <div>
              <h3 class="font-bold text-sm text-on-surface">PandaStays Authentication</h3>
              <p class="text-[10px] text-on-surface-variant">Property, Boarding House &amp; Lodge Operations</p>
            </div>
          </div>
          <button @click="handleClose" class="text-on-surface-variant hover:text-on-surface">
            <span class="material-symbols-outlined text-[20px]">close</span>
          </button>
        </div>

        <!-- Staff Onboarding Invite Banner (when opened via ?staffInvite=...) -->
        <div
          v-if="staffInvite"
          class="p-3 rounded-xl bg-primary-container/60 border border-primary/35 text-xs space-y-1"
        >
          <div class="flex items-center gap-1.5 font-extrabold text-primary">
            <span class="material-symbols-outlined text-[16px]">badge</span>
            <span>
              Staff Invitation{{ staffInvite.propertyName ? ` — ${staffInvite.propertyName}` : '' }}
            </span>
          </div>
          <p class="text-on-surface-variant leading-relaxed">
            You've been authorized as a <strong class="text-on-surface capitalize">{{ staffInvite.role }}</strong>.
            Create your password (or switch to <strong>Sign In</strong>) using
            <span class="font-data-mono font-bold text-on-surface">{{ staffInvite.email }}</span> to open the
            {{ staffInvite.role === 'housekeeping' ? 'Room Status &amp; Housekeeping Board' : 'Front Office POS Desk' }}.
          </p>
        </div>

        <!-- Role Toggle Tabs (hidden during Staff Invite flow to avoid confusion) -->
        <div v-if="!staffInvite" class="grid grid-cols-2 gap-2 bg-surface-container-low p-1 rounded-sm border border-outline-variant">
          <button 
            @click="activeRole = 'landlord'"
            class="py-1.5 px-3 text-xs font-semibold rounded-[3px] transition-colors flex items-center justify-center gap-1.5"
            :class="activeRole === 'landlord' ? 'bg-primary text-on-primary shadow-xs' : 'text-on-surface-variant hover:text-on-surface'"
          >
            <span class="material-symbols-outlined text-[16px]">real_estate_agent</span>
            <span>Landlord</span>
          </button>
          <button 
            @click="activeRole = 'tenant'"
            class="py-1.5 px-3 text-xs font-semibold rounded-[3px] transition-colors flex items-center justify-center gap-1.5"
            :class="activeRole === 'tenant' ? 'bg-primary text-on-primary shadow-xs' : 'text-on-surface-variant hover:text-on-surface'"
          >
            <span class="material-symbols-outlined text-[16px]">school</span>
            <span>Student Tenant</span>
          </button>
        </div>

        <!-- Mode Toggle: Sign In vs Sign Up -->
        <div class="flex items-center justify-between text-xs border-b border-outline-variant/60 pb-2">
          <div class="flex gap-4">
            <button 
              type="button"
              @click="authMode = 'signin'; if (authMethod === 'reset') authMethod = 'password'"
              class="font-semibold transition-colors pb-1 border-b-2 cursor-pointer"
              :class="authMode === 'signin' && authMethod !== 'reset' ? 'text-primary border-primary' : 'text-on-surface-variant border-transparent hover:text-on-surface'"
            >
              Sign In
            </button>
            <button 
              type="button"
              @click="authMode = 'signup'; authMethod = 'password'"
              class="font-semibold transition-colors pb-1 border-b-2 cursor-pointer"
              :class="authMode === 'signup' ? 'text-primary border-primary' : 'text-on-surface-variant border-transparent hover:text-on-surface'"
            >
              Create Account
            </button>
          </div>

          <!-- Method Toggle: Password vs Magic Link -->
          <div class="flex items-center gap-1 text-[11px] text-on-surface-variant">
            <button 
              type="button"
              @click="authMethod = authMethod === 'password' ? 'magiclink' : 'password'"
              class="text-primary hover:underline font-medium cursor-pointer"
            >
              {{ authMethod === 'password' ? 'Use Magic Link' : 'Use Password' }}
            </button>
          </div>
        </div>

        <!-- Alert Banners -->
        <div 
          v-if="authError" 
          class="p-2.5 rounded-sm bg-error-container text-error text-xs font-medium border border-error/30 flex items-center gap-2"
        >
          <span class="material-symbols-outlined text-[16px]">error</span>
          <span>{{ authError }}</span>
        </div>

        <div 
          v-if="successMessage" 
          class="p-2.5 rounded-sm bg-primary-container text-primary text-xs font-medium border border-primary/30 flex items-center gap-2"
        >
          <span class="material-symbols-outlined text-[16px]">check_circle</span>
          <span>{{ successMessage }}</span>
        </div>

        <!-- Auth Form -->
        <form @submit.prevent="handleSubmit" class="space-y-3 text-xs">
          <!-- Name (Sign Up only) -->
          <div v-if="authMode === 'signup'">
            <label class="block font-semibold text-on-surface-variant uppercase mb-1">Full Name</label>
            <input 
              v-model="form.name"
              type="text" 
              required
              :placeholder="activeRole === 'landlord' ? 'e.g. Chanda Mulenga' : 'e.g. Mutale Banda'"
              class="w-full px-3 py-2 border border-outline rounded-sm bg-surface-container-low text-on-surface focus:border-primary focus:outline-none"
            />
          </div>

          <!-- Email -->
          <div>
            <label class="block font-semibold text-on-surface-variant uppercase mb-1">Email Address</label>
            <input 
              v-model="form.email"
              type="email" 
              required
              placeholder="name@example.com"
              class="w-full px-3 py-2 border border-outline rounded-sm bg-surface-container-low text-on-surface focus:border-primary focus:outline-none font-data-mono"
            />
          </div>

          <!-- Phone (Sign Up only) -->
          <div v-if="authMode === 'signup'">
            <label class="block font-semibold text-on-surface-variant uppercase mb-1">Phone Number (WhatsApp)</label>
            <input 
              v-model="form.phone"
              type="text" 
              placeholder="+260 97 1234567"
              class="w-full px-3 py-2 border border-outline rounded-sm bg-surface-container-low text-on-surface focus:border-primary focus:outline-none font-data-mono"
            />
          </div>

          <!-- Optional Sales Agent / Referral Code (Landlord Sign Up only) -->
          <div v-if="authMode === 'signup' && activeRole === 'landlord'">
            <div class="flex items-center justify-between mb-1">
              <label class="block font-semibold text-on-surface-variant uppercase">Referral / Agent Code</label>
              <span class="text-[10px] text-on-surface-muted">Optional</span>
            </div>
            <input
              v-model="form.referralCode"
              type="text"
              maxlength="24"
              placeholder="e.g. CHANDA01 (leave blank if none)"
              class="w-full px-3 py-2 border border-outline rounded-sm bg-surface-container-low text-on-surface focus:border-primary focus:outline-none font-data-mono uppercase"
            />
          </div>

          <!-- Password (if password method) -->
          <div v-if="authMethod === 'password'">
            <div class="flex items-center justify-between mb-1">
              <label class="block font-semibold text-on-surface-variant uppercase">Password</label>
              <button
                v-if="authMode === 'signin'"
                type="button"
                @click="authMethod = 'reset'"
                class="text-[11px] font-semibold text-primary hover:underline cursor-pointer"
              >
                Forgot password?
              </button>
            </div>
            <input 
              v-model="form.password"
              type="password" 
              required
              placeholder="••••••••"
              class="w-full px-3 py-2 border border-outline rounded-sm bg-surface-container-low text-on-surface focus:border-primary focus:outline-none font-data-mono"
            />
          </div>

          <!-- Password Reset Context Banner -->
          <div v-if="authMethod === 'reset'" class="p-2.5 rounded-sm bg-surface-container-low border border-outline-variant/60 text-[11px] text-on-surface-variant flex items-center justify-between gap-2">
            <span>Enter your account email and we&rsquo;ll send a secure link to choose a new password.</span>
            <button
              type="button"
              @click="authMethod = 'password'"
              class="text-primary font-semibold hover:underline shrink-0 cursor-pointer"
            >
              Back
            </button>
          </div>

          <!-- Tenant Bed-Space Allocation Note (if Tenant Sign Up) -->
          <div v-if="authMode === 'signup' && activeRole === 'tenant'" class="p-2.5 rounded-sm bg-surface-container-low border border-outline-variant/60 text-[11px] text-on-surface-variant">
            <span class="font-semibold text-primary">Automatic Room Linking:</span>
            <span> Sign up using the exact email address your landlord registered on your bed so your resident portal links automatically.</span>
          </div>

          <!-- Submit Button -->
          <button 
            type="submit"
            :disabled="isLoading || cooldownSeconds > 0"
            class="w-full py-2.5 bg-primary text-on-primary font-semibold rounded-sm hover:bg-primary/90 transition-colors shadow-xs disabled:opacity-50 flex items-center justify-center gap-2 mt-4 cursor-pointer"
          >
            <span v-if="isLoading" class="material-symbols-outlined animate-spin text-[16px]">sync</span>
            <span v-else-if="cooldownSeconds > 0" class="font-data-mono">
              Please wait {{ formattedCooldown }} before trying again
            </span>
            <span v-else>
              {{
                authMethod === 'reset'
                  ? 'Send Password Reset Link'
                  : authMethod === 'magiclink'
                    ? 'Send Magic Sign-in Link'
                    : (authMode === 'signin' ? 'Sign In to ' + (activeRole === 'landlord' ? 'Landlord Portal' : 'Tenant Portal') : 'Create ' + (activeRole === 'landlord' ? 'Landlord' : 'Tenant') + ' Account')
              }}
            </span>
          </button>
        </form>


      </div>
    </div>
  </div>
</template>
