<script setup>
import { ref, onMounted } from 'vue'
import { adminService } from '../services/adminService'
import { AnimatedNumber, BentoSkeleton } from '../components'

const isLoading = ref(true)
const errorMessage = ref('')
const overview = ref(null)
const actionToast = ref('')
const busyLandlordId = ref(null)

const loadOverview = async () => {
  isLoading.value = true
  errorMessage.value = ''
  try {
    overview.value = await adminService.getOverview()
  } catch (err) {
    errorMessage.value = err?.message || 'Unable to load platform overview.'
  } finally {
    isLoading.value = false
  }
}

onMounted(loadOverview)

const quickReactivate = async (landlord) => {
  busyLandlordId.value = landlord.id
  try {
    await adminService.updateLandlordStatus(landlord.id, { account_status: 'active' })
    actionToast.value = `${landlord.name}'s landlord account has been reactivated.`
    await loadOverview()
    setTimeout(() => { actionToast.value = '' }, 3500)
  } catch (err) {
    errorMessage.value = err?.message || 'Could not reactivate landlord.'
  } finally {
    busyLandlordId.value = null
  }
}

const nudgeLandlordWhatsApp = (landlord) => {
  const url = adminService.buildLandlordWhatsAppNudgeLink(landlord)
  if (url) {
    window.open(url, '_blank', 'noopener,noreferrer')
  }
}

const maxSeriesGross = (series) => {
  const months = series?.months || []
  const maxVal = Math.max(...months.map((m) => Number(m.grossCollected || 0)), 1)
  return maxVal
}
</script>

<template>
  <BentoSkeleton v-if="isLoading" variant="dashboard" />
  <div v-else class="space-y-6">
    <!-- Toast -->
    <transition enter-active-class="transition duration-200 ease-out" enter-from-class="opacity-0 -translate-y-2" enter-to-class="opacity-100 translate-y-0" leave-active-class="transition duration-150 ease-in" leave-from-class="opacity-100 translate-y-0" leave-to-class="opacity-0 -translate-y-2">
      <div
        v-if="actionToast"
        class="fixed top-20 right-6 z-50 flex items-center gap-2 px-4 py-3 bg-primary text-white rounded-full shadow-lg text-xs font-semibold"
      >
        <span class="material-symbols-outlined text-[18px]">check_circle</span>
        <span>{{ actionToast }}</span>
      </div>
    </transition>

    <!-- Header -->
    <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-2 animate-bento-in">
      <div>
        <div class="flex items-center gap-2 text-xs text-on-surface-variant font-medium mb-1">
          <span class="font-semibold text-primary">Founder Command Center</span>
          <span>&bull;</span>
          <span class="font-data-mono">{{ overview?.currentMonth?.slice(0, 7) || 'Current Month' }}</span>
        </div>
        <h1 class="text-2xl sm:text-3xl font-bold text-on-surface tracking-tight">Platform Overview</h1>
        <p class="text-xs sm:text-sm text-on-surface-variant mt-0.5">
          Monitor founder SaaS income, Boarding Houses, Standalone Rental Units, Executive Lodges, conversion analytics, and landlord authority.
        </p>
      </div>

      <div class="flex items-center gap-2.5">
        <button @click="loadOverview" class="btn-pill-outline text-xs py-2 px-3.5 cursor-pointer">
          <span class="material-symbols-outlined text-[16px]">refresh</span>
          <span>Refresh</span>
        </button>
        <router-link to="/admin/subscriptions" class="btn-pill-primary text-xs py-2 px-4">
          <span class="material-symbols-outlined text-[16px]">add_card</span>
          <span>Record Landlord Payment</span>
        </router-link>
      </div>
    </div>

    <!-- Error Banner -->
    <div v-if="errorMessage" class="p-4 rounded-2xl bg-error-container/60 border border-error/30 text-error text-xs font-medium flex items-center gap-2">
      <span class="material-symbols-outlined text-[18px]">error</span>
      <span>{{ errorMessage }}</span>
    </div>

    <template v-if="overview">
      <!-- TIER 1: 4 EXECUTIVE BENTO KPI CARDS -->
      <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <!-- 1. Hero Dark Card: Founder Monthly Revenue -->
        <div class="card-bento-hero bg-topo-dark p-5 flex flex-col justify-between animate-bento-in">
          <div>
            <div class="flex items-center justify-between text-white/80">
              <span class="text-xs font-bold uppercase tracking-wider">My Income (This Month)</span>
              <router-link to="/admin/subscriptions" class="btn-circle-action" title="Open Income Ledger">
                <span class="material-symbols-outlined text-[18px]">north_east</span>
              </router-link>
            </div>
            <div class="mt-3">
              <span class="text-3xl font-bold font-data-mono text-white tracking-tight">
                <AnimatedNumber :value="overview.revenue.collectedThisMonth" prefix="ZMW " :duration="1100" />
              </span>
            </div>
            <p class="text-xs text-white/70 mt-1 font-data-mono">
              Expected MRR: ZMW {{ Number(overview.revenue.expectedMrr).toLocaleString() }}
            </p>
          </div>
          <div class="mt-4 pt-3 border-t border-white/15 flex items-center justify-between text-xs text-white/75">
            <span>All-time SaaS income</span>
            <span class="font-data-mono font-bold text-primary-accent">
              ZMW {{ Number(overview.revenue.totalCollectedAllTime).toLocaleString() }}
            </span>
          </div>
        </div>

        <!-- 2. Active Subscriptions -->
        <div class="card-bento p-5 bg-surface flex flex-col justify-between border-t-3 border-t-primary animate-bento-in animate-delay-1">
          <div>
            <div class="flex items-center justify-between">
              <span class="text-xs font-bold uppercase tracking-wider text-on-surface-muted">Active Subscriptions</span>
              <span class="badge-pill bg-primary-container text-primary text-[11px] font-bold">
                {{ overview.revenue.paidLandlordsCount }} Paid
              </span>
            </div>
            <div class="mt-3 flex items-baseline gap-2">
              <span class="text-3xl font-bold font-data-mono text-on-surface">
                <AnimatedNumber :value="overview.users.landlordsActive" :duration="900" />
              </span>
              <span class="text-xs text-on-surface-variant">active landlords</span>
            </div>
          </div>
          <div class="mt-4 pt-3 border-t border-border-card flex items-center justify-between text-xs text-on-surface-variant">
            <span>{{ overview.revenue.pilotLandlordsCount }} Pilot Free</span>
            <span :class="overview.revenue.unpaidDueCount > 0 ? 'text-error font-bold' : 'text-primary font-semibold'">
              {{ overview.revenue.unpaidDueCount }} due &bull; {{ overview.users.landlordsOnHold }} on hold
            </span>
          </div>
        </div>

        <!-- 3. Platform Users Breakdown -->
        <div class="card-bento p-5 bg-surface flex flex-col justify-between animate-bento-in animate-delay-2">
          <div>
            <div class="flex items-center justify-between">
              <span class="text-xs font-bold uppercase tracking-wider text-on-surface-muted">Platform Users</span>
              <span class="badge-pill bg-surface-dim text-on-surface-variant text-[11px] font-semibold">
                All Roles
              </span>
            </div>
            <div class="mt-3 flex items-baseline gap-2">
              <span class="text-3xl font-bold font-data-mono text-on-surface">
                <AnimatedNumber :value="overview.users.totalUsers" :duration="950" />
              </span>
              <span class="text-xs text-on-surface-variant">total accounts</span>
            </div>
          </div>
          <div class="mt-4 pt-3 border-t border-border-card grid grid-cols-2 gap-2 text-xs">
            <div>
              <p class="text-on-surface-muted text-[10px] uppercase font-bold">Landlords</p>
              <p class="font-data-mono font-bold text-on-surface">{{ overview.users.landlordsTotal }}</p>
            </div>
            <div>
              <p class="text-on-surface-muted text-[10px] uppercase font-bold">Tenants &amp; Residents</p>
              <p class="font-data-mono font-bold text-primary">
                {{ overview.users.tenantsTotal }} <span class="text-[10px] text-on-surface-muted font-normal">({{ overview.users.tenantsActive }} active)</span>
              </p>
            </div>
          </div>
        </div>

        <!-- 4. Tracked Portfolio Overview -->
        <div class="card-bento p-5 bg-surface flex flex-col justify-between animate-bento-in animate-delay-3">
          <div>
            <div class="flex items-center justify-between">
              <span class="text-xs font-bold uppercase tracking-wider text-on-surface-muted">Total Inventory</span>
              <span class="badge-pill bg-primary-container text-primary text-[11px] font-bold">
                {{ overview.inventory.occupancyPercent }}% Occupied
              </span>
            </div>
            <div class="mt-3 flex items-baseline gap-2">
              <span class="text-3xl font-bold font-data-mono text-on-surface">
                <AnimatedNumber :value="overview.inventory.propertiesTotal" :duration="1000" />
              </span>
              <span class="text-xs text-on-surface-variant">properties tracked</span>
            </div>
          </div>
          <div class="mt-4 pt-3 border-t border-border-card flex items-center justify-between text-xs text-on-surface-variant">
            <span class="font-semibold text-on-surface truncate">
              {{ overview.inventory.boarding?.properties ?? 0 }} Boarding &bull; {{ overview.inventory.residential?.properties ?? 0 }} Rental &bull; {{ overview.inventory.hospitality?.properties ?? 0 }} Lodges
            </span>
            <span class="font-data-mono text-[11px] shrink-0">{{ overview.inventory.bedsOccupied }}/{{ overview.inventory.bedSpacesTotal }}</span>
          </div>
        </div>
      </div>

      <!-- TIER 1B: 3-WAY PORTFOLIO SPLIT (BOARDING, RENTAL, EXECUTIVE LODGES) + FOUNDER ANALYTICS -->
      <div class="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
        <!-- Boarding Houses Segment Card -->
        <div class="card-bento p-5 bg-surface space-y-3 border-l-4 border-l-primary">
          <div class="flex items-center justify-between">
            <div class="flex items-center gap-2">
              <span class="w-8 h-8 rounded-xl bg-primary-container text-primary flex items-center justify-center">
                <span class="material-symbols-outlined text-[18px]">bed</span>
              </span>
              <div>
                <p class="text-[10px] font-bold uppercase tracking-wider text-primary">Basic Suite 1</p>
                <h3 class="text-sm font-bold text-on-surface">Boarding Houses</h3>
              </div>
            </div>
            <span class="badge-pill bg-primary-container text-primary text-[11px] font-data-mono font-bold">
              {{ overview.inventory.boarding?.occupancyPercent ?? 0 }}% Full
            </span>
          </div>

          <div class="grid grid-cols-3 gap-2 pt-1 text-xs">
            <div class="p-2.5 rounded-xl bg-surface-dim/70 border border-border-card">
              <p class="text-[10px] uppercase font-bold text-on-surface-muted">Houses</p>
              <p class="font-data-mono font-bold text-base text-on-surface mt-0.5">{{ overview.inventory.boarding?.properties ?? 0 }}</p>
            </div>
            <div class="p-2.5 rounded-xl bg-surface-dim/70 border border-border-card">
              <p class="text-[10px] uppercase font-bold text-on-surface-muted">Beds</p>
              <p class="font-data-mono font-bold text-base text-primary mt-0.5">
                {{ overview.inventory.boarding?.occupied ?? 0 }}<span class="text-[11px] text-on-surface-muted">/{{ overview.inventory.boarding?.beds ?? 0 }}</span>
              </p>
            </div>
            <div class="p-2.5 rounded-xl bg-surface-dim/70 border border-border-card">
              <p class="text-[10px] uppercase font-bold text-on-surface-muted">Mo. GMV</p>
              <p class="font-data-mono font-bold text-sm text-on-surface mt-1">K{{ Number(overview.gmv.boardingThisMonth || 0).toLocaleString() }}</p>
            </div>
          </div>
        </div>

        <!-- Standalone Rental Houses & Flats Segment Card -->
        <div class="card-bento p-5 bg-surface space-y-3 border-l-4 border-l-secondary">
          <div class="flex items-center justify-between">
            <div class="flex items-center gap-2">
              <span class="w-8 h-8 rounded-xl bg-secondary-container text-secondary flex items-center justify-center">
                <span class="material-symbols-outlined text-[18px]">home</span>
              </span>
              <div>
                <p class="text-[10px] font-bold uppercase tracking-wider text-secondary">Basic Suite 2</p>
                <h3 class="text-sm font-bold text-on-surface">Rental Houses &amp; Flats</h3>
              </div>
            </div>
            <span class="badge-pill bg-secondary-container text-secondary text-[11px] font-data-mono font-bold">
              {{ overview.inventory.residential?.occupancyPercent ?? 0 }}% Leased
            </span>
          </div>

          <div class="grid grid-cols-3 gap-2 pt-1 text-xs">
            <div class="p-2.5 rounded-xl bg-surface-dim/70 border border-border-card">
              <p class="text-[10px] uppercase font-bold text-on-surface-muted">Properties</p>
              <p class="font-data-mono font-bold text-base text-on-surface mt-0.5">{{ overview.inventory.residential?.properties ?? 0 }}</p>
            </div>
            <div class="p-2.5 rounded-xl bg-surface-dim/70 border border-border-card">
              <p class="text-[10px] uppercase font-bold text-on-surface-muted">Units/Doors</p>
              <p class="font-data-mono font-bold text-base text-secondary mt-0.5">
                {{ overview.inventory.residential?.occupied ?? 0 }}<span class="text-[11px] text-on-surface-muted">/{{ overview.inventory.residential?.units ?? 0 }}</span>
              </p>
            </div>
            <div class="p-2.5 rounded-xl bg-surface-dim/70 border border-border-card">
              <p class="text-[10px] uppercase font-bold text-on-surface-muted">Mo. GMV</p>
              <p class="font-data-mono font-bold text-sm text-on-surface mt-1">K{{ Number(overview.gmv.residentialThisMonth || 0).toLocaleString() }}</p>
            </div>
          </div>
        </div>

        <!-- Executive Suite: Lodges & Guest Houses Segment Card -->
        <div class="card-bento p-5 bg-surface space-y-3 border-l-4 border-l-tertiary">
          <div class="flex items-center justify-between">
            <div class="flex items-center gap-2">
              <span class="w-8 h-8 rounded-xl bg-tertiary-container text-tertiary flex items-center justify-center">
                <span class="material-symbols-outlined text-[18px]">hotel</span>
              </span>
              <div>
                <p class="text-[10px] font-bold uppercase tracking-wider text-tertiary">Executive Suite</p>
                <h3 class="text-sm font-bold text-on-surface">Lodges &amp; Guest Houses</h3>
              </div>
            </div>
            <span class="badge-pill bg-tertiary-container text-tertiary text-[11px] font-data-mono font-bold">
              {{ overview.inventory.hospitality?.occupancyPercent ?? 0 }}% Tonight
            </span>
          </div>

          <div class="grid grid-cols-3 gap-2 pt-1 text-xs">
            <div class="p-2.5 rounded-xl bg-surface-dim/70 border border-border-card">
              <p class="text-[10px] uppercase font-bold text-on-surface-muted">Lodges</p>
              <p class="font-data-mono font-bold text-base text-on-surface mt-0.5">{{ overview.inventory.hospitality?.properties ?? 0 }}</p>
            </div>
            <div class="p-2.5 rounded-xl bg-surface-dim/70 border border-border-card">
              <p class="text-[10px] uppercase font-bold text-on-surface-muted">Rooms</p>
              <p class="font-data-mono font-bold text-base text-tertiary mt-0.5">
                {{ overview.inventory.hospitality?.occupied ?? 0 }}<span class="text-[11px] text-on-surface-muted">/{{ overview.inventory.hospitality?.rooms ?? 0 }}</span>
              </p>
            </div>
            <div class="p-2.5 rounded-xl bg-surface-dim/70 border border-border-card">
              <p class="text-[10px] uppercase font-bold text-on-surface-muted">Mo. GMV</p>
              <p class="font-data-mono font-bold text-sm text-on-surface mt-1">K{{ Number(overview.gmv.hospitalityThisMonth || 0).toLocaleString() }}</p>
            </div>
          </div>
        </div>

        <!-- Founder SaaS Growth & Efficiency Analytics -->
        <div class="card-bento p-5 bg-surface space-y-3">
          <div class="flex items-center justify-between">
            <div>
              <p class="text-[10px] font-bold uppercase tracking-wider text-on-surface-muted">Founder SaaS Metrics</p>
              <h3 class="text-sm font-bold text-on-surface">Unit Economics &amp; Growth</h3>
            </div>
            <router-link to="/admin/referrals" class="text-[11px] font-semibold text-primary hover:underline">
              Agents &rarr;
            </router-link>
          </div>

          <div class="grid grid-cols-2 gap-2 text-xs">
            <div class="p-2.5 rounded-xl bg-surface-dim/70 border border-border-card">
              <p class="text-[10px] uppercase font-bold text-on-surface-muted">ARPU (Paid)</p>
              <p class="font-data-mono font-bold text-base text-on-surface mt-0.5">K{{ Number(overview.analytics?.arpu || 0).toLocaleString() }}</p>
            </div>
            <div class="p-2.5 rounded-xl bg-surface-dim/70 border border-border-card">
              <p class="text-[10px] uppercase font-bold text-on-surface-muted">Trial &rarr; Paid</p>
              <p class="font-data-mono font-bold text-base text-primary mt-0.5">{{ overview.analytics?.trialToPaidPercent ?? 0 }}%</p>
            </div>
            <div class="p-2.5 rounded-xl bg-surface-dim/70 border border-border-card">
              <p class="text-[10px] uppercase font-bold text-on-surface-muted">MRR Collected</p>
              <p class="font-data-mono font-bold text-sm text-on-surface mt-0.5">{{ overview.analytics?.mrrCollectionRatePercent ?? 100 }}%</p>
            </div>
            <div class="p-2.5 rounded-xl bg-surface-dim/70 border border-border-card">
              <p class="text-[10px] uppercase font-bold text-on-surface-muted">Agent Cut (15%)</p>
              <p class="font-data-mono font-bold text-sm text-tertiary mt-0.5">
                K{{ Number(overview.analytics?.estimatedAgentCommissionThisMonth || 0).toLocaleString() }}
                <span class="text-[10px] text-on-surface-muted font-normal">({{ overview.analytics?.referredLandlordsCount ?? 0 }})</span>
              </p>
            </div>
          </div>
        </div>
      </div>

      <!-- TIER 1C: 6-MONTH FOUNDER NET PROFIT COCKPIT + 30-DAY FREE TRIAL CONVERSION RADAR -->
      <div class="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <!-- 6-Month Founder Revenue, Agent Cut & Hosting Break-Even Cockpit -->
        <div
          v-if="overview.revenueSeries"
          data-founder-profit-cockpit="true"
          class="card-bento p-5 bg-surface lg:col-span-7 flex flex-col justify-between space-y-4"
        >
          <div class="flex flex-wrap items-start justify-between gap-2 border-b border-border-card pb-3">
            <div>
              <p class="text-[10px] font-bold uppercase tracking-wider text-primary">6-Month Financial Cockpit</p>
              <h2 class="text-sm sm:text-base font-bold text-on-surface">
                Gross SaaS Income vs. True Founder Net (After 15% Agent Cuts)
              </h2>
            </div>
            <div class="flex items-center gap-2">
              <span
                class="badge-pill text-[10px] font-data-mono font-bold"
                :class="overview.revenueSeries.momGrowthPct >= 0 ? 'bg-primary-container text-primary' : 'bg-tertiary-container text-tertiary'"
              >
                {{ overview.revenueSeries.momGrowthPct >= 0 ? '+' : '' }}{{ overview.revenueSeries.momGrowthPct }}% MoM
              </span>
              <span
                class="badge-pill text-[10px] font-bold"
                :class="overview.revenueSeries.isBreakEvenReached ? 'bg-hero-dark text-[#F5B942]' : 'bg-surface-dim text-on-surface-variant'"
              >
                {{ overview.revenueSeries.isBreakEvenReached ? 'Profitable Above Hosting' : `${overview.revenueSeries.currentHostingCoveredPct}% Hosting Covered` }}
              </span>
            </div>
          </div>

          <!-- 6-Month Visual Bar Chart -->
          <div class="grid grid-cols-6 gap-2.5 items-end pt-2 h-40">
            <div
              v-for="m in overview.revenueSeries.months"
              :key="m.monthKey"
              class="flex flex-col items-center justify-end h-full gap-1.5"
            >
              <span class="text-[10px] font-data-mono font-bold text-on-surface">
                {{ m.founderNet > 0 ? `K${Math.round(m.founderNet).toLocaleString()}` : 'K0' }}
              </span>
              <div class="w-full max-w-[44px] h-24 bg-surface-dim rounded-xl border border-border-card/80 p-1 flex flex-col justify-end overflow-hidden">
                <!-- Agent 15% Cut Cap Segment -->
                <div
                  v-if="m.agentCommission > 0"
                  class="w-full bg-[#F5B942] rounded-t-md transition-all"
                  :style="{ height: `${Math.max(8, Math.round((m.agentCommission / maxSeriesGross(overview.revenueSeries)) * 100))}%` }"
                  :title="`Agent 15% Cut: ZMW ${m.agentCommission}`"
                ></div>
                <!-- Founder Net Retained Segment -->
                <div
                  class="w-full bg-primary rounded-b-md transition-all"
                  :class="m.agentCommission === 0 ? 'rounded-t-md' : ''"
                  :style="{ height: `${m.founderNet > 0 ? Math.max(10, Math.round((m.founderNet / maxSeriesGross(overview.revenueSeries)) * 100)) : 3}%` }"
                  :title="`Founder Net: ZMW ${m.founderNet}`"
                ></div>
              </div>
              <span class="text-[10px] font-data-mono text-on-surface-muted font-semibold">{{ m.label }}</span>
            </div>
          </div>

          <!-- Break-Even Hosting Cost Progress Strip -->
          <div class="p-3 rounded-2xl bg-surface-dim border border-border-card space-y-1.5 text-xs">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <span class="font-semibold text-on-surface">
                This Month Net Take-Home: <strong class="font-data-mono text-primary">ZMW {{ Number(overview.revenueSeries.currentMonthNet || 0).toLocaleString() }}</strong>
                <span class="text-on-surface-muted font-normal text-[11px]">
                  (Gross K{{ Number(overview.revenueSeries.currentMonthGross || 0).toLocaleString() }} &minus; Agent K{{ Number(overview.revenueSeries.currentMonthAgentCut || 0).toLocaleString() }})
                </span>
              </span>
              <span class="text-[11px] font-data-mono text-on-surface-variant">
                Pro Hosting Benchmark: K{{ overview.revenueSeries.serverMonthlyCostZmw }}/mo
              </span>
            </div>
            <div class="w-full h-2 rounded-full bg-surface border border-border-card overflow-hidden">
              <div
                class="h-full bg-primary transition-all"
                :style="{ width: `${overview.revenueSeries.currentHostingCoveredPct}%` }"
              ></div>
            </div>
          </div>
        </div>

        <!-- 30-Day "Month 1 Free" Pilot Trial Conversion Radar -->
        <div
          data-trial-conversion-radar="true"
          class="card-bento p-5 bg-surface lg:col-span-5 flex flex-col justify-between space-y-3.5"
        >
          <div class="flex items-start justify-between gap-2 border-b border-border-card pb-3">
            <div>
              <p class="text-[10px] font-bold uppercase tracking-wider text-tertiary">Month 1 Free &rarr; Month 2 Paid</p>
              <h2 class="text-sm sm:text-base font-bold text-on-surface">
                30-Day Free Trial Conversion Radar
              </h2>
            </div>
            <span class="badge-pill bg-tertiary-container/60 text-tertiary text-[10px] font-data-mono font-bold">
              {{ (overview.trialRadar || []).length }} Pilot(s)
            </span>
          </div>

          <div
            v-if="!overview.trialRadar || overview.trialRadar.length === 0"
            class="py-8 text-center text-xs text-on-surface-variant bg-surface-dim/50 rounded-2xl border border-dashed border-border-card"
          >
            <span class="material-symbols-outlined text-2xl text-primary block mb-1">rocket_launch</span>
            No accounts currently on free pilot trial — all active landlords are on paid plans.
          </div>

          <div v-else class="space-y-2.5 max-h-60 overflow-y-auto pr-1">
            <div
              v-for="pilot in overview.trialRadar.slice(0, 6)"
              :key="pilot.id"
              class="p-3 rounded-2xl bg-surface-dim/75 border border-border-card flex items-center justify-between gap-2.5 text-xs"
            >
              <div class="min-w-0">
                <div class="flex flex-wrap items-center gap-1.5">
                  <span class="font-bold text-on-surface truncate">{{ pilot.name }}</span>
                  <span
                    class="badge-pill text-[9px] font-data-mono font-bold"
                    :class="
                      pilot.trial_status?.isExpired
                        ? 'bg-error-container text-error'
                        : pilot.trial_status?.isExpiringSoon
                          ? 'bg-tertiary-container text-tertiary'
                          : 'bg-primary-container text-primary'
                    "
                  >
                    {{ pilot.trial_status?.badgeLabel || '30d Trial' }}
                  </span>
                </div>
                <p class="text-[11px] text-on-surface-variant truncate mt-0.5">
                  Setup {{ pilot.onboarding_health?.percent ?? 20 }}% &bull; Rec: <strong class="text-primary font-data-mono">{{ pilot.trial_status?.recommendedLabel }}</strong>
                </p>
              </div>

              <div class="flex items-center gap-1.5 shrink-0">
                <button
                  v-if="pilot.phone"
                  type="button"
                  @click="nudgeLandlordWhatsApp(pilot)"
                  class="px-2.5 py-1.5 rounded-full bg-[#16A34A] hover:bg-[#15803D] text-white text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                  title="Send Month 2 plan WhatsApp conversion message"
                >
                  <span class="material-symbols-outlined text-[13px]">chat</span>
                  <span>Convert</span>
                </button>
                <router-link
                  to="/admin/landlords"
                  class="px-2.5 py-1.5 rounded-full border border-border-card bg-surface text-[11px] font-semibold text-on-surface hover:bg-surface-dim"
                >
                  Plan
                </router-link>
              </div>
            </div>
          </div>

          <router-link
            to="/admin/landlords"
            class="text-xs font-semibold text-primary hover:underline inline-flex items-center gap-1 pt-1"
          >
            <span>Open full Landlords Directory &amp; Workspace Inspector</span>
            <span>&rarr;</span>
          </router-link>
        </div>
      </div>

      <!-- TIER 2: PLATFORM GMV & HEALTH + LANDLORDS NEEDING ACTION -->
      <div class="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <!-- GMV & Payment Health Card -->
        <div class="card-bento p-5 bg-surface space-y-4">
          <div class="flex items-center justify-between border-b border-border-card pb-3">
            <h2 class="text-sm font-bold text-on-surface uppercase tracking-wider font-data-mono">
              Platform Rent Volume (GMV)
            </h2>
            <span
              class="badge-pill text-[10px] font-bold"
              :class="overview.gateway.paymentsEnabled ? 'bg-primary-container text-primary' : 'bg-tertiary-container text-tertiary'"
            >
              {{ overview.gateway.paymentsEnabled ? 'MoMo Active' : 'Review Mode' }}
            </span>
          </div>

          <div class="space-y-3">
            <div class="p-3.5 rounded-xl bg-surface-dim border border-border-card">
              <p class="text-[10px] uppercase font-bold text-on-surface-muted">Student Rent Processed (This Month)</p>
              <p class="text-2xl font-bold font-data-mono text-primary mt-1">
                ZMW {{ Number(overview.gmv.studentRentThisMonth).toLocaleString() }}
              </p>
            </div>

            <div class="grid grid-cols-2 gap-3 text-xs">
              <div class="p-3 rounded-xl bg-surface-dim/60 border border-border-card">
                <p class="text-[10px] uppercase font-bold text-on-surface-muted">All-Time GMV</p>
                <p class="font-data-mono font-bold text-on-surface mt-1">
                  ZMW {{ Number(overview.gmv.studentRentAllTime).toLocaleString() }}
                </p>
              </div>
              <div class="p-3 rounded-xl bg-surface-dim/60 border border-border-card">
                <p class="text-[10px] uppercase font-bold text-on-surface-muted">Verified Txns</p>
                <p class="font-data-mono font-bold text-on-surface mt-1">
                  {{ overview.gmv.verifiedTransactionsCount }}
                </p>
              </div>
            </div>

            <!-- Needs Review Radar Alert -->
            <router-link
              to="/admin/reviews"
              class="flex items-center justify-between p-3.5 rounded-xl border transition-colors"
              :class="
                overview.gmv.needsReviewCount > 0
                  ? 'bg-error-container/50 border-error/30 text-error hover:bg-error-container/70'
                  : 'bg-primary-container/35 border-primary/15 text-primary hover:bg-primary-container/55'
              "
            >
              <div class="flex items-center gap-2.5">
                <span class="material-symbols-outlined text-[20px]">
                  {{ overview.gmv.needsReviewCount > 0 ? 'warning' : 'verified' }}
                </span>
                <div class="text-xs">
                  <p class="font-bold">Payment Review Radar</p>
                  <p class="opacity-85">
                    {{
                      overview.gmv.needsReviewCount > 0
                        ? `${overview.gmv.needsReviewCount} flagged payment(s) require inspection`
                        : 'Zero mismatched payments across platform'
                    }}
                  </p>
                </div>
              </div>
              <span class="material-symbols-outlined text-[18px]">chevron_right</span>
            </router-link>
          </div>
        </div>

        <!-- Landlords Needing Attention (Held / Overdue) -->
        <div class="card-bento p-5 bg-surface lg:col-span-2 flex flex-col justify-between space-y-4">
          <div class="flex items-center justify-between border-b border-border-card pb-3">
            <div>
              <h2 class="text-sm font-bold text-on-surface uppercase tracking-wider font-data-mono">
                Landlords Needing Action
              </h2>
              <p class="text-xs text-on-surface-variant mt-0.5">
                Accounts currently on hold, suspended, or with unpaid monthly subscriptions.
              </p>
            </div>
            <router-link to="/admin/landlords" class="text-xs font-semibold text-primary hover:underline">
              Manage All Landlords &rarr;
            </router-link>
          </div>

          <div v-if="overview.landlordsNeedingAction.length === 0" class="py-10 text-center bg-hatch-diagonal rounded-2xl border border-border-card/60 space-y-2">
            <div class="w-11 h-11 rounded-2xl bg-primary-container text-primary flex items-center justify-center mx-auto">
              <span class="material-symbols-outlined text-[22px]">verified_user</span>
            </div>
            <p class="text-sm font-bold text-on-surface">All landlord accounts are in good standing</p>
            <p class="text-xs text-on-surface-variant">
              No overdue subscriptions or accounts on hold right now.
            </p>
          </div>

          <div v-else class="divide-y divide-border-card/60">
            <div
              v-for="l in overview.landlordsNeedingAction"
              :key="l.id"
              class="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
            >
              <div class="min-w-0">
                <div class="flex items-center gap-2 flex-wrap">
                  <p class="font-bold text-sm text-on-surface truncate">{{ l.name }}</p>
                  <span
                    class="badge-pill text-[10px] font-bold uppercase"
                    :class="
                      l.account_status === 'on_hold' || l.account_status === 'suspended'
                        ? 'bg-error-container text-error'
                        : 'bg-tertiary-container text-tertiary'
                    "
                  >
                    {{ l.account_status === 'active' ? 'Subscription Due' : l.account_status.replace('_', ' ') }}
                  </span>
                </div>
                <p class="text-xs text-on-surface-variant font-data-mono truncate mt-0.5">
                  {{ l.email }} &bull; {{ l.properties_count }} houses &bull; {{ l.bed_spaces_count }} beds &bull; ZMW {{ Number(l.monthly_subscription_fee).toLocaleString() }}/mo
                </p>
                <p v-if="l.hold_reason" class="text-xs text-error mt-0.5">
                  Hold reason: {{ l.hold_reason }}
                </p>
              </div>

              <div class="flex items-center gap-2 shrink-0">
                <button
                  v-if="l.phone"
                  @click="nudgeLandlordWhatsApp(l)"
                  class="btn-pill-outline text-xs py-1.5 px-3 cursor-pointer"
                  title="Send WhatsApp billing reminder"
                >
                  <span class="material-symbols-outlined text-[15px] text-primary">chat</span>
                  <span>WhatsApp</span>
                </button>
                <button
                  v-if="l.account_status !== 'active'"
                  @click="quickReactivate(l)"
                  :disabled="busyLandlordId === l.id"
                  class="btn-pill-primary text-xs py-1.5 px-3 cursor-pointer disabled:opacity-60"
                >
                  <span class="material-symbols-outlined text-[15px]">lock_open</span>
                  <span>Reactivate</span>
                </button>
                <router-link
                  v-else
                  to="/admin/landlords"
                  class="btn-pill-primary text-xs py-1.5 px-3"
                >
                  Manage
                </router-link>
              </div>
            </div>
          </div>
        </div>
      </div>
    </template>
  </div>
</template>
