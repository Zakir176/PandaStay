<script setup>
import { ref } from 'vue'
import { useRouter } from 'vue-router'
import { useAuth } from '../lib/auth'
import { getInitials } from '../utils/formatters'
import BrandLogo from '../components/BrandLogo.vue'

const router = useRouter()
const { userProfile, signOut } = useAuth()
const isMobileMenuOpen = ref(false)

const navItems = [
  { name: 'Command Overview', path: '/admin', icon: 'monitoring' },
  { name: 'Landlords & Access', path: '/admin/landlords', icon: 'domain' },
  { name: 'My Income & Plans', path: '/admin/subscriptions', icon: 'payments' },
  { name: 'Sales Agents & Referrals', path: '/admin/referrals', icon: 'campaign' },
  { name: 'Radar & Audit Log', path: '/admin/reviews', icon: 'shield_lock' }
]

const handleSignOut = async () => {
  await signOut()
  router.push('/')
}
</script>

<template>
  <div class="relative min-h-screen bg-background text-on-surface antialiased flex">
    <!-- Mobile Backdrop -->
    <div
      v-if="isMobileMenuOpen"
      @click="isMobileMenuOpen = false"
      class="fixed inset-0 bg-hero-dark/50 z-40 md:hidden backdrop-blur-xs"
    ></div>

    <!-- Left Superadmin Sidebar -->
    <aside
      class="flex flex-col fixed left-0 top-0 h-full w-sidebar-width bg-hero-dark text-white border-r border-white/10 z-50 py-5 px-3.5 transition-transform duration-200 md:translate-x-0"
      :class="isMobileMenuOpen ? 'translate-x-0 shadow-2xl' : '-translate-x-full md:translate-x-0'"
    >
      <!-- Brand Header -->
      <div class="flex items-center justify-between px-2 mb-6">
        <div class="flex items-center gap-2.5">
          <div class="w-9 h-9 rounded-xl bg-primary flex items-center justify-center text-white border border-white/15 shadow-xs">
            <BrandLogo :size="20" />
          </div>
          <div>
            <h1 class="text-base font-bold tracking-tight leading-none text-white">PandaStays</h1>
            <span class="inline-block mt-1 px-2 py-0.5 rounded-full bg-primary-accent/20 text-primary-accent text-[10px] font-bold uppercase tracking-wider">
              Superadmin
            </span>
          </div>
        </div>
        <button @click="isMobileMenuOpen = false" class="md:hidden text-white/70 hover:text-white p-1">
          <span class="material-symbols-outlined text-[20px]">close</span>
        </button>
      </div>

      <!-- Navigation -->
      <div class="flex-1 space-y-1.5 overflow-y-auto">
        <p class="text-[10px] font-bold uppercase tracking-wider text-white/45 px-3 mb-2">
          Platform Authority
        </p>
        <nav class="flex flex-col gap-1">
          <router-link
            v-for="item in navItems"
            :key="item.path"
            :to="item.path"
            @click="isMobileMenuOpen = false"
            class="flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-sm font-medium transition-colors"
            :class="
              ($route.path === item.path || (item.path === '/admin' && $route.path === '/admin/'))
                ? 'bg-primary text-white font-semibold shadow-sm border border-white/10'
                : 'text-white/75 hover:bg-white/10 hover:text-white'
            "
          >
            <span class="material-symbols-outlined text-[19px]">{{ item.icon }}</span>
            <span class="truncate">{{ item.name }}</span>
          </router-link>
        </nav>
      </div>

      <!-- Bottom Founder Status Card -->
      <div class="mt-auto pt-4 border-t border-white/10 space-y-2.5">
        <div class="p-3 rounded-xl bg-white/5 border border-white/10 space-y-1">
          <div class="flex items-center justify-between">
            <span class="text-[10px] font-bold uppercase tracking-wider text-white/60">Control Room</span>
            <span class="w-2 h-2 rounded-full bg-primary-accent animate-pulse"></span>
          </div>
          <p class="text-xs font-semibold text-white truncate">{{ userProfile?.name || 'Platform Owner' }}</p>
          <p class="text-[11px] font-data-mono text-white/60 truncate">{{ userProfile?.email || '' }}</p>
        </div>

        <button
          @click="handleSignOut"
          class="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-xl bg-white/5 hover:bg-error/20 text-white/80 hover:text-white text-xs font-semibold transition-colors cursor-pointer"
        >
          <span class="material-symbols-outlined text-[16px]">logout</span>
          <span>Sign Out</span>
        </button>
      </div>
    </aside>

    <!-- Main Workspace -->
    <div class="flex flex-col min-h-screen flex-1 min-w-0 overflow-x-clip w-full md:ml-sidebar-width md:w-[calc(100%-250px)]">
      <!-- Top Bar -->
      <header class="sticky top-0 z-30 h-16 bg-surface border-b border-border-card px-4 md:px-6 flex items-center justify-between gap-3">
        <div class="flex items-center gap-3">
          <button
            @click="isMobileMenuOpen = true"
            class="md:hidden text-on-surface-variant hover:text-on-surface p-1"
            title="Open navigation"
          >
            <span class="material-symbols-outlined text-[22px]">menu</span>
          </button>
          <div class="flex items-center gap-2">
            <span class="badge-pill bg-hero-dark text-white text-[10px] font-bold uppercase tracking-wider">
              Owner Console
            </span>
            <span class="text-xs text-on-surface-variant hidden sm:inline">
              Landlord Subscriptions, Access Control &amp; Platform Telemetry
            </span>
          </div>
        </div>

        <div class="flex items-center gap-2.5">
          <router-link
            to="/"
            class="btn-pill-outline text-xs py-1.5 px-3 hidden sm:inline-flex"
          >
            <span class="material-symbols-outlined text-[15px]">public</span>
            <span>Public Site</span>
          </router-link>

          <div class="flex items-center gap-2 pl-2 border-l border-border-card">
            <div class="w-8 h-8 rounded-full bg-hero-dark text-white font-bold text-xs flex items-center justify-center">
              {{ getInitials(userProfile?.name || 'PO') }}
            </div>
          </div>
        </div>
      </header>

      <!-- Router Content -->
      <main class="flex-1 p-4 md:p-6 max-w-container-max mx-auto w-full">
        <router-view />
      </main>
    </div>
  </div>
</template>
