<script setup>
import BrandLogo from '../components/BrandLogo.vue'
const supportEmail = 'support@pandastays.zm'
</script>

<template>
  <div class="min-h-screen bg-background text-on-surface antialiased flex flex-col">
    <!-- Top Bar -->
    <header class="sticky top-0 z-30 bg-surface/95 backdrop-blur-xs border-b border-border-card px-6 md:px-12 py-4">
      <div class="max-w-4xl mx-auto flex items-center justify-between">
        <router-link to="/" class="flex items-center gap-2.5">
          <div class="w-8 h-8 rounded-xl bg-primary flex items-center justify-center text-white">
            <BrandLogo :size="18" />
          </div>
          <span class="font-bold text-base tracking-tight text-on-surface">PandaStays</span>
        </router-link>

        <div class="flex items-center gap-4 text-xs font-medium text-on-surface-variant">
          <router-link to="/privacy" class="hover:text-primary transition-colors">Privacy</router-link>
          <router-link to="/terms" class="hover:text-primary transition-colors">Terms</router-link>
          <router-link to="/" class="btn-pill-primary text-xs py-1.5 px-3.5">Back to Home</router-link>
        </div>
      </div>
    </header>

    <!-- Main Content -->
    <main class="flex-1 max-w-4xl mx-auto w-full px-6 md:px-12 py-10 space-y-8">
      <div class="space-y-2 border-b border-border-card pb-6">
        <span class="badge-pill bg-primary-container text-primary text-xs font-bold uppercase tracking-wider">
          Support &amp; Onboarding
        </span>
        <h1 class="text-3xl font-bold tracking-tight text-on-surface">Contact PandaStays</h1>
        <p class="text-sm text-on-surface-variant max-w-2xl">
          Serving student boarding houses around the University of Zambia (Lusaka) and the Copperbelt University (Kitwe). Reach out for landlord onboarding, payment support, or partner inquiries.
        </p>
      </div>

      <div class="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div class="card-bento p-6 bg-surface space-y-3">
          <div class="w-10 h-10 rounded-xl bg-primary-container text-primary flex items-center justify-center">
            <span class="material-symbols-outlined text-[20px]">mail</span>
          </div>
          <h2 class="font-bold text-sm text-on-surface">General &amp; Pilot Support</h2>
          <p class="text-xs text-on-surface-variant leading-relaxed">
            Boarding house onboarding, account setup, and payment reconciliation assistance.
          </p>
          <a :href="`mailto:${supportEmail}`" class="inline-block text-xs font-bold font-data-mono text-primary hover:underline">
            {{ supportEmail }}
          </a>
        </div>

        <div class="card-bento p-6 bg-surface space-y-3">
          <div class="w-10 h-10 rounded-xl bg-primary-container text-primary flex items-center justify-center">
            <span class="material-symbols-outlined text-[20px]">location_on</span>
          </div>
          <h2 class="font-bold text-sm text-on-surface">Service Regions</h2>
          <p class="text-xs text-on-surface-variant leading-relaxed">
            Lusaka (UNZA / Northmead / Great East Road corridor) and Kitwe (CBU / Riverside corridor), Zambia.
          </p>
          <span class="inline-block text-xs font-semibold text-on-surface">Republic of Zambia</span>
        </div>

        <div class="card-bento p-6 bg-surface space-y-3">
          <div class="w-10 h-10 rounded-xl bg-primary-container text-primary flex items-center justify-center">
            <span class="material-symbols-outlined text-[20px]">schedule</span>
          </div>
          <h2 class="font-bold text-sm text-on-surface">Support Hours</h2>
          <p class="text-xs text-on-surface-variant leading-relaxed">
            Monday to Saturday, 08:00 – 18:00 CAT (Central Africa Time). Urgent payment reconciliation tickets are monitored daily.
          </p>
          <span class="inline-block text-xs font-semibold text-primary">CAT (UTC+2)</span>
        </div>
      </div>

      <div class="card-bento p-6 bg-surface-dim/50 border border-border-card flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h3 class="font-bold text-sm text-on-surface">Student Resident Inquiry?</h3>
          <p class="text-xs text-on-surface-variant mt-1">
            For room allocations, lease renewals, or security deposits, contact your boarding house landlord directly. For digital receipt or Mobile Money reference checks, email us with your receipt number.
          </p>
        </div>
        <a :href="`mailto:${supportEmail}?subject=PandaStays%20Support%20Inquiry`" class="btn-pill-primary text-xs shrink-0 justify-center">
          <span class="material-symbols-outlined text-[16px]">send</span>
          <span>Email Support</span>
        </a>
      </div>
    </main>

    <!-- Footer -->
    <footer class="border-t border-border-card py-6 px-6 text-center text-xs text-on-surface-muted bg-surface">
      <div class="max-w-4xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-3">
        <span>&copy; 2026 PandaStays. Built for Zambia.</span>
        <div class="flex items-center gap-4">
          <router-link to="/privacy" class="hover:text-primary transition-colors">Privacy Policy</router-link>
          <router-link to="/terms" class="hover:text-primary transition-colors">Terms of Service</router-link>
          <router-link to="/contact" class="text-primary font-semibold">Contact</router-link>
        </div>
      </div>
    </footer>
  </div>
</template>
