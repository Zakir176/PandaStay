<script setup>
import { ref, computed, watch } from 'vue'
import { useStore } from '../lib/store'
import { supabase } from '../lib/supabaseClient'
import { currentAccent, customColor, applyTheme, ACCENT_THEMES } from '../lib/theme'
import {
  isSafeLogoUrl,
  resolveReceiptBrand,
  compressImageFileToLogoDataUrl
} from '../lib/propertyBranding'
import BentoSkeleton from '../components/BentoSkeleton.vue'

const { state, updateCurrentPropertyBranding } = useStore()

const logoUrlInput = ref(state.currentProperty?.logo_url || '')
const useCustomReceiptLogo = ref(state.currentProperty?.use_custom_receipt_logo !== false)
const logoError = ref('')
const isSavingBranding = ref(false)
const logoFileInputRef = ref(null)

watch(
  () => state.currentProperty,
  (prop) => {
    logoUrlInput.value = prop?.logo_url || ''
    useCustomReceiptLogo.value = prop?.use_custom_receipt_logo !== false
  },
  { immediate: true }
)

const liveReceiptBrandPreview = computed(() =>
  resolveReceiptBrand({
    property: {
      name: state.currentProperty?.name || 'Your Property',
      logo_url: logoUrlInput.value,
      use_custom_receipt_logo: useCustomReceiptLogo.value
    }
  })
)

const handleLogoFileSelected = async (event) => {
  const file = event.target?.files?.[0]
  if (!file) return
  logoError.value = ''
  try {
    const optimizedDataUrl = await compressImageFileToLogoDataUrl(file, 240)
    logoUrlInput.value = optimizedDataUrl
    useCustomReceiptLogo.value = true
    await savePropertyBranding('Uploaded & activated your custom property logo on receipts!')
  } catch (err) {
    logoError.value = err?.message || 'Could not process logo image.'
  } finally {
    if (event.target) event.target.value = ''
  }
}

const savePropertyBranding = async (customToast = '') => {
  if (!state.currentProperty?.id) return
  logoError.value = ''
  const trimmed = String(logoUrlInput.value || '').trim()
  if (trimmed && !isSafeLogoUrl(trimmed)) {
    logoError.value = 'Please upload an image file or enter a valid https:// logo image URL.'
    return
  }
  isSavingBranding.value = true
  try {
    await updateCurrentPropertyBranding({
      logo_url: trimmed || null,
      use_custom_receipt_logo: Boolean(useCustomReceiptLogo.value)
    })
    toastMessage.value =
      customToast ||
      (useCustomReceiptLogo.value && trimmed
        ? 'Custom property logo enabled for receipts & business cards!'
        : 'Receipts set to use the default PandaStays logo.')
    setTimeout(() => {
      toastMessage.value = ''
    }, 3200)
  } catch (err) {
    logoError.value = err?.message || 'Could not save property logo settings.'
  } finally {
    isSavingBranding.value = false
  }
}

const clearPropertyLogo = async () => {
  logoUrlInput.value = ''
  useCustomReceiptLogo.value = false
  await savePropertyBranding('Reverted receipts back to the default PandaStays logo.')
}

const toastMessage = ref('')
const weekStart = ref('Monday')
const customHexInput = ref(customColor.value || '#2563EB')
const selectedCategory = ref('All')

const categories = ['All', 'Nature', 'Corporate', 'Modern', 'Warm', 'Luxury']

const filteredThemes = () => {
  if (selectedCategory.value === 'All') return ACCENT_THEMES
  return ACCENT_THEMES.filter(t => t.category === selectedCategory.value)
}

const handleSelectAccent = (themeName) => {
  applyTheme(themeName)
  toastMessage.value = `Accent theme updated to ${themeName}!`
  setTimeout(() => {
    toastMessage.value = ''
  }, 2500)
}

const handleApplyCustomColor = () => {
  if (!/^#[0-9A-Fa-f]{6}$/.test(customHexInput.value)) {
    toastMessage.value = 'Please enter a valid 6-digit hex code (e.g. #2563EB)'
    setTimeout(() => {
      toastMessage.value = ''
    }, 3000)
    return
  }
  applyTheme('Custom', customHexInput.value)
  toastMessage.value = `Custom color ${customHexInput.value.toUpperCase()} applied!`
  setTimeout(() => {
    toastMessage.value = ''
  }, 2500)
}

const settingsForm = ref({
  landlordName: state.currentLandlord?.name || '',
  email: state.currentLandlord?.email || '',
  phone: state.currentLandlord?.phone || '',
  whatsappDaysBefore: state.currentLandlord?.whatsapp_reminder_days_before || 3,
  enableOverdueEscalation: true,
  smsFallback: false
})

watch(() => state.currentLandlord, (landlord) => {
  if (!landlord) return
  settingsForm.value.landlordName = landlord.name || ''
  settingsForm.value.email = landlord.email || ''
  settingsForm.value.phone = landlord.phone || ''
  settingsForm.value.whatsappDaysBefore = landlord.whatsapp_reminder_days_before || 3
})

const saveSettings = async () => {
  if (state.currentLandlord) {
    state.currentLandlord.name = settingsForm.value.landlordName
    state.currentLandlord.phone = settingsForm.value.phone
    state.currentLandlord.whatsapp_reminder_days_before = Number(settingsForm.value.whatsappDaysBefore)

    if (state.currentLandlord.id) {
      await supabase
        .from('landlords')
        .update({
          name: settingsForm.value.landlordName,
          phone: settingsForm.value.phone,
          whatsapp_reminder_days_before: Number(settingsForm.value.whatsappDaysBefore)
        })
        .eq('id', state.currentLandlord.id)
    }
  }

  toastMessage.value = 'Settings and WhatsApp reminder rules updated successfully!'
  setTimeout(() => {
    toastMessage.value = ''
  }, 3000)
}
</script>

<template>
  <BentoSkeleton v-if="state.isLoading" variant="card" />
  <div v-else class="space-y-6 max-w-3xl">
    <!-- Save Toast Notification -->
    <transition enter-active-class="transition duration-200 ease-out" enter-from-class="opacity-0 -translate-y-2" enter-to-class="opacity-100 translate-y-0" leave-active-class="transition duration-150 ease-in" leave-from-class="opacity-100 translate-y-0" leave-to-class="opacity-0 -translate-y-2">
      <div 
        v-if="toastMessage" 
        class="fixed top-20 right-6 z-50 flex items-center gap-3 px-4 py-3 bg-primary text-white rounded-full shadow-lg text-xs font-semibold border border-white/20"
      >
        <span class="material-symbols-outlined text-[18px]">check_circle</span>
        <span>{{ toastMessage }}</span>
      </div>
    </transition>

    <!-- Header -->
    <div class="pb-2">
      <div class="flex items-center gap-2 text-xs text-on-surface-variant mb-1 font-medium">
        <span>{{ state.currentProperty?.name || 'Your Property' }}</span>
        <span>&bull;</span>
        <span class="text-primary font-semibold">Account & Gateway Configuration</span>
      </div>
      <h2 class="text-2xl font-bold text-on-surface tracking-tight">Settings & Automations</h2>
      <p class="text-xs text-on-surface-variant mt-0.5">
        Configure custom receipt logos, business cards, rules-based WhatsApp rent reminders, and workspace appearance.
      </p>
    </div>

    <!-- Custom Property / Lodge Logo & Business Card Identity Card -->
    <div data-property-logo-settings="true" class="card-bento p-5 bg-surface space-y-4">
      <div class="border-b border-border-card pb-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div>
          <h3 class="font-bold text-sm text-on-surface flex items-center gap-2">
            <span class="material-symbols-outlined text-primary text-[20px]">verified</span>
            Property Logo &amp; Receipt Branding
          </h3>
          <p class="text-xs text-on-surface-variant">
            Upload your Lodge, Boarding House, or Estate logo to appear on digital &amp; printed QR receipts—or toggle off anytime to use the default PandaStays logo.
          </p>
        </div>

        <router-link
          to="/app/business-cards"
          class="btn-pill-outline text-xs py-1.5 px-3.5 shrink-0 self-start sm:self-auto"
        >
          <span class="material-symbols-outlined text-[16px]">badge</span>
          <span>Business Card Studio</span>
        </router-link>
      </div>

      <div
        v-if="logoError"
        class="p-3 rounded-xl bg-error-container/50 border border-error/30 text-error text-xs font-semibold"
      >
        {{ logoError }}
      </div>

      <div class="grid grid-cols-1 md:grid-cols-12 gap-4 items-center">
        <!-- Live Mini Receipt Header Preview -->
        <div class="md:col-span-6 rounded-2xl bg-linear-to-br from-[#0A6640] to-[#064E3B] text-white p-4 space-y-2 shadow-sm">
          <div class="flex items-center justify-between gap-2">
            <div class="flex items-center gap-2.5 min-w-0">
              <div
                v-if="liveReceiptBrandPreview.useCustomLogo"
                class="w-10 h-10 rounded-xl bg-white border border-white/40 p-1 flex items-center justify-center shrink-0 overflow-hidden"
              >
                <img
                  :src="liveReceiptBrandPreview.logoUrl"
                  alt="Property Logo Preview"
                  class="w-full h-full object-contain"
                />
              </div>
              <div
                v-else
                class="w-9 h-9 rounded-xl bg-white/15 border border-white/25 text-white flex items-center justify-center font-bold text-xs shrink-0"
              >
                PS
              </div>
              <div class="min-w-0">
                <p class="text-[10px] font-bold uppercase tracking-wider text-emerald-200 truncate">
                  {{ liveReceiptBrandPreview.brandKicker }}
                </p>
                <p class="text-sm font-extrabold text-white truncate">
                  {{ state.currentProperty?.property_type === 'hospitality' ? 'Official Lodge Stay Receipt' : 'Official Rent Payment Receipt' }}
                </p>
              </div>
            </div>
            <span class="px-2 py-0.5 rounded-full bg-emerald-500/20 border border-emerald-300/35 text-[9px] font-bold uppercase text-emerald-200 shrink-0">
              Live Preview
            </span>
          </div>
          <p class="text-[11px] text-emerald-100/85">
            {{ state.currentProperty?.name || 'Your Property' }} &bull; Cryptographic QR Verification Active
          </p>
        </div>

        <!-- Upload, Toggle & URL Controls -->
        <div class="md:col-span-6 space-y-3 text-xs">
          <div class="flex flex-wrap items-center gap-2">
            <input
              ref="logoFileInputRef"
              type="file"
              accept="image/png,image/jpeg,image/webp,image/svg+xml,image/gif"
              class="hidden"
              @change="handleLogoFileSelected"
            />
            <button
              type="button"
              :disabled="isSavingBranding"
              @click="logoFileInputRef?.click()"
              class="btn-pill-primary text-xs py-2 px-4 cursor-pointer disabled:opacity-60"
            >
              <span class="material-symbols-outlined text-[16px]">upload</span>
              <span>{{ logoUrlInput ? 'Replace Logo' : 'Upload Property Logo' }}</span>
            </button>

            <button
              v-if="logoUrlInput"
              type="button"
              :disabled="isSavingBranding"
              @click="clearPropertyLogo"
              class="px-3 py-2 rounded-full border border-border-card text-xs font-semibold text-on-surface-variant hover:text-error hover:border-error/40 cursor-pointer"
            >
              Use Default PandaStays Logo
            </button>
          </div>

          <!-- Toggle Custom Logo vs Default PandaStays Logo -->
          <label class="flex items-center justify-between gap-3 p-3 rounded-xl bg-surface-dim border border-border-card cursor-pointer select-none">
            <div>
              <span class="font-bold text-on-surface block">Show custom logo on receipts</span>
              <span class="text-[11px] text-on-surface-variant">
                {{ useCustomReceiptLogo && logoUrlInput ? 'Active: Receipts display your property logo.' : 'Off: Receipts display the default PandaStays logo.' }}
              </span>
            </div>
            <input
              v-model="useCustomReceiptLogo"
              type="checkbox"
              class="w-4 h-4 accent-primary cursor-pointer shrink-0"
              @change="savePropertyBranding()"
            />
          </label>
        </div>
      </div>
    </div>

    <!-- Appearance & Accent Theme Studio -->
    <div class="card-bento p-5 bg-surface space-y-5">
      <div class="border-b border-border-card pb-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div>
          <h3 class="font-bold text-sm text-on-surface flex items-center gap-2">
            <span class="material-symbols-outlined text-primary text-[20px]">palette</span>
            Workspace Appearance & Color Themes
          </h3>
          <p class="text-xs text-on-surface-variant">
            Select from 10 curated architectural themes or define your own custom brand color.
          </p>
        </div>

        <div class="flex items-center gap-1.5 self-start sm:self-auto">
          <span 
            v-if="currentAccent === 'Custom'"
            class="badge-pill bg-primary text-white text-[10px]"
          >
            Custom Theme Active
          </span>
          <span 
            v-else
            class="badge-pill bg-primary-container text-primary text-[10px]"
          >
            {{ currentAccent }} Active
          </span>
        </div>
      </div>

      <!-- Category Filter Pills -->
      <div class="flex items-center gap-1.5 overflow-x-auto pb-1">
        <button 
          v-for="cat in categories" 
          :key="cat"
          @click="selectedCategory = cat"
          class="badge-pill py-1 px-3 text-xs transition-colors cursor-pointer"
          :class="selectedCategory === cat 
            ? 'bg-primary text-white font-bold shadow-2xs' 
            : 'bg-surface-dim hover:bg-surface-dim/80 text-on-surface-variant'"
        >
          {{ cat }}
        </button>
      </div>

      <!-- Presets Swatches Grid (10 Themes) -->
      <div class="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-2.5 text-xs">
        <div 
          v-for="accent in filteredThemes()" 
          :key="accent.name"
          @click="handleSelectAccent(accent.name)"
          class="p-3 rounded-2xl border transition-all cursor-pointer flex flex-col justify-between group hover:shadow-sm"
          :class="currentAccent === accent.name 
            ? 'border-primary ring-2 ring-primary/20 bg-primary/8 font-bold' 
            : 'border-border-card bg-surface-dim hover:bg-surface hover:border-border-card/80'"
        >
          <div class="flex items-center justify-between mb-2">
            <!-- Dual Swatch: Primary dot & Mini Dark Pill -->
            <div class="flex items-center gap-1.5">
              <span 
                class="w-4 h-4 rounded-full shadow-xs inline-block" 
                :style="{ backgroundColor: accent.color }"
              ></span>
              <span 
                class="w-2.5 h-4 rounded-full inline-block opacity-80" 
                :style="{ backgroundColor: accent.vars['--color-hero-dark'] }"
                title="Hero Card Tint"
              ></span>
            </div>

            <span 
              v-if="currentAccent === accent.name" 
              class="w-4 h-4 rounded-full bg-primary text-white flex items-center justify-center text-[11px]"
            >
              ✓
            </span>
          </div>

          <div>
            <p class="font-bold text-on-surface text-xs leading-tight group-hover:text-primary transition-colors">
              {{ accent.name }}
            </p>
            <p class="text-[10px] text-on-surface-variant truncate mt-0.5">
              {{ accent.description }}
            </p>
          </div>
        </div>
      </div>

      <!-- Custom Color Generator Section -->
      <div class="p-4 rounded-2xl bg-surface-dim/60 border border-border-card space-y-3">
        <div class="flex items-center justify-between">
          <div>
            <h4 class="font-bold text-xs text-on-surface flex items-center gap-1.5">
              <span class="material-symbols-outlined text-[16px] text-primary">colorize</span>
              Custom Brand Accent
            </h4>
            <p class="text-[11px] text-on-surface-variant">
              Pick any color: the system automatically generates matching dark hero tints, hover states, and background canvas.
            </p>
          </div>
        </div>

        <div class="flex flex-wrap items-center gap-3">
          <!-- Color Picker Swatch Input -->
          <div class="flex items-center gap-2 p-1.5 bg-surface rounded-full border border-border-card shadow-2xs">
            <input 
              v-model="customHexInput"
              type="color" 
              class="w-7 h-7 rounded-full border-0 cursor-pointer overflow-hidden p-0 bg-transparent"
              title="Pick color"
            />
            <input 
              v-model="customHexInput"
              type="text" 
              placeholder="#2563EB"
              maxlength="7"
              class="w-20 px-2 py-0.5 text-xs font-data-mono font-bold uppercase bg-transparent text-on-surface focus:outline-none"
            />
          </div>

          <!-- Live Mini Preview Chips -->
          <div class="flex items-center gap-1.5 text-[10px] font-semibold text-on-surface-variant">
            <span>Preview:</span>
            <span 
              class="px-2.5 py-1 rounded-full text-white font-bold" 
              :style="{ backgroundColor: customHexInput }"
            >
              Button
            </span>
          </div>

          <!-- Apply Button -->
          <button 
            @click="handleApplyCustomColor"
            class="btn-pill-primary text-xs py-1.5 px-3.5"
          >
            Apply Custom Color
          </button>
        </div>
      </div>

      <!-- Enter Live Playground Banner -->
      <div class="card-bento-hero bg-topo-dark p-4 sm:p-5 text-white flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div class="space-y-1.5 min-w-0">
          <div class="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-white/12 border border-white/15 text-[10px] font-bold uppercase tracking-wider text-primary-accent">
            <span class="w-1.5 h-1.5 rounded-full bg-primary-accent animate-pulse"></span>
            Interactive Theme &amp; Workflow Sandbox
          </div>
          <h4 class="text-sm sm:text-base font-bold text-white tracking-tight">
            Want to preview colors, shapes &amp; workflows live before saving?
          </h4>
          <p class="text-xs text-white/75 leading-relaxed max-w-xl">
            Enter the <span class="font-semibold text-white">Live Playground</span> to test-drive the full Landlord &amp; Tenant portals with demo data, customize every color &amp; corner style in real time, and apply your favorite look straight to your workspace.
          </p>
        </div>
        <router-link
          to="/app/playground"
          class="w-full md:w-auto inline-flex items-center justify-center gap-2 rounded-full bg-white text-hero-dark hover:bg-primary-container hover:text-primary font-bold text-xs px-4 py-2.5 shadow-md transition-all shrink-0 cursor-pointer"
        >
          <span class="material-symbols-outlined text-[17px]">play_circle</span>
          <span>Enter Live Playground</span>
          <span class="material-symbols-outlined text-[16px]">arrow_forward</span>
        </router-link>
      </div>

      <!-- Calendar Setting -->
      <div class="pt-3 border-t border-border-card/60 flex items-center justify-between text-xs">
        <div>
          <label class="block font-bold text-on-surface text-xs">Week Starts On</label>
          <p class="text-[11px] text-on-surface-variant">Controls bed occupancy calendar columns</p>
        </div>
        <div class="flex items-center gap-2">
          <button 
            v-for="d in ['Monday', 'Sunday']" 
            :key="d"
            @click="weekStart = d"
            class="badge-pill py-1 px-3 text-xs transition-colors cursor-pointer"
            :class="weekStart === d ? 'bg-primary text-white font-bold' : 'bg-surface-dim text-on-surface-variant'"
          >
            {{ d }}
          </button>
        </div>
      </div>
    </div>

    <!-- WhatsApp Rent Reminders Engine Configuration -->
    <div class="card-bento p-5 bg-surface space-y-4">
      <div class="border-b border-border-card pb-3">
        <h3 class="font-bold text-sm text-on-surface flex items-center gap-2">
          <span class="material-symbols-outlined text-primary text-[20px]">chat</span>
          Rules-Based WhatsApp Rent Reminders (Section 4.5)
        </h3>
        <p class="text-xs text-on-surface-variant">
          Driven by scheduled jobs checking tenancy due dates against payment records.
        </p>
      </div>

      <div class="space-y-4 text-xs">
        <div>
          <label class="block font-bold text-on-surface-muted uppercase text-[10px] tracking-wider mb-1.5">
            Dispatch Reminder N Days Before Due Date
          </label>
          <div class="flex items-center gap-3">
            <input 
              v-model="settingsForm.whatsappDaysBefore"
              type="number" 
              min="1" 
              max="14"
              class="w-20 px-3 py-1.5 border border-border-card rounded-xl bg-surface-dim font-data-mono font-bold text-sm text-on-surface focus:border-primary focus:outline-none"
            />
            <span class="text-on-surface-variant">days prior to rent cycle due date (default: 3 days)</span>
          </div>
        </div>

        <div class="pt-2 border-t border-border-card/60 space-y-2">
          <label class="flex items-center gap-2 cursor-pointer select-none">
            <input 
              v-model="settingsForm.enableOverdueEscalation"
              type="checkbox" 
              class="w-4 h-4 text-primary rounded border-border-card focus:ring-primary accent-primary"
            />
            <span class="font-semibold text-on-surface">Enable Escalating Reminders Once Overdue</span>
          </label>
          <p class="text-[11px] text-on-surface-variant pl-6">
            Automatically sends gentle reminder on Day 1 overdue, and formal notice on Day 5 overdue.
          </p>
        </div>

        <div class="pt-2 border-t border-border-card/60 space-y-2">
          <label class="flex items-center gap-2 cursor-pointer select-none">
            <input 
              v-model="settingsForm.smsFallback"
              type="checkbox" 
              class="w-4 h-4 text-primary rounded border-border-card focus:ring-primary accent-primary"
            />
            <span class="font-semibold text-on-surface">SMS Fallback Channel</span>
          </label>
          <p class="text-[11px] text-on-surface-variant pl-6">
            Sends standard SMS if WhatsApp delivery fails or recipient is offline.
          </p>
        </div>
      </div>
    </div>

    <!-- Lenco Payment Gateway Sub-Account Routing -->
    <div class="card-bento p-5 bg-surface space-y-4">
      <div class="border-b border-border-card pb-3">
        <h3 class="font-bold text-sm text-on-surface flex items-center gap-2">
          <span class="material-symbols-outlined text-primary text-[20px]">account_balance</span>
          Lenco Payout Sub-Account Routing
        </h3>
        <p class="text-xs text-on-surface-variant">
          Each landlord has their own payout routing rather than pooling into one shared account.
        </p>
      </div>

      <div class="space-y-3 text-xs">
        <div>
          <label class="block font-bold text-on-surface-muted uppercase text-[10px] tracking-wider mb-1.5">
            Lenco Landlord Sub-Account ID
          </label>
          <div class="relative">
            <input 
              :value="settingsForm.lencoSubaccount || 'Not activated yet'"
              type="text" 
              readonly
              class="w-full px-3.5 py-2 border border-border-card rounded-xl bg-surface-dim/70 font-data-mono text-sm text-on-surface-variant cursor-not-allowed focus:outline-none"
            />
            <span v-if="settingsForm.lencoSubaccount" class="absolute right-3 top-2.5 flex items-center gap-1 text-[11px] font-semibold text-primary">
              <span class="material-symbols-outlined text-[14px]">lock</span>
              Gateway sub-account
            </span>
          </div>
          <p class="text-[11px] text-on-surface-variant mt-1.5">
            {{ settingsForm.lencoSubaccount
              ? 'Collected rent is settled into this Lenco account.'
              : 'Payout account not activated yet. PandaStays will contact you to set up settlement.' }}
          </p>
        </div>
      </div>
    </div>

    <!-- Landlord Profile Information -->
    <div class="card-bento p-5 bg-surface space-y-4">
      <div class="border-b border-border-card pb-3">
        <h3 class="font-bold text-sm text-on-surface flex items-center gap-2">
          <span class="material-symbols-outlined text-primary text-[20px]">badge</span>
          Landlord Account Details
        </h3>
      </div>

      <div class="space-y-3 text-xs">
        <div>
          <label class="block font-bold text-on-surface-muted uppercase text-[10px] tracking-wider mb-1.5">Landlord Name</label>
          <input 
            v-model="settingsForm.landlordName"
            type="text" 
            class="w-full px-3.5 py-2 border border-border-card rounded-xl bg-surface-dim text-sm text-on-surface focus:border-primary focus:outline-none"
          />
        </div>

        <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label class="block font-bold text-on-surface-muted uppercase text-[10px] tracking-wider mb-1.5">Email</label>
            <input 
              v-model="settingsForm.email"
              type="email" 
              class="w-full px-3.5 py-2 border border-border-card rounded-xl bg-surface-dim text-sm text-on-surface focus:border-primary focus:outline-none"
            />
          </div>
          <div>
            <label class="block font-bold text-on-surface-muted uppercase text-[10px] tracking-wider mb-1.5">Phone Number</label>
            <input 
              v-model="settingsForm.phone"
              type="text" 
              class="w-full px-3.5 py-2 border border-border-card rounded-xl bg-surface-dim font-data-mono text-sm text-on-surface focus:border-primary focus:outline-none"
            />
          </div>
        </div>
      </div>
    </div>

    <!-- Save Button -->
    <div class="flex justify-end gap-3 pt-2">
      <button 
        @click="saveSettings"
        class="btn-pill-primary px-6 py-2.5 text-xs"
      >
        Save Configuration
      </button>
    </div>
  </div>
</template>
