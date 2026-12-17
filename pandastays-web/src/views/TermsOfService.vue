<script setup>
import BrandLogo from '../components/BrandLogo.vue'
const lastUpdated = 'December 2026'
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
          <router-link to="/contact" class="hover:text-primary transition-colors">Contact</router-link>
          <router-link to="/" class="btn-pill-primary text-xs py-1.5 px-3.5">Back to Home</router-link>
        </div>
      </div>
    </header>

    <!-- Main Content -->
    <main class="flex-1 max-w-4xl mx-auto w-full px-6 md:px-12 py-10 space-y-8">
      <div class="space-y-2 border-b border-border-card pb-6">
        <span class="badge-pill bg-primary-container text-primary text-xs font-bold uppercase tracking-wider">
          Legal Agreement
        </span>
        <h1 class="text-3xl font-bold tracking-tight text-on-surface">Terms of Service</h1>
        <p class="text-xs text-on-surface-variant">Last updated: {{ lastUpdated }}</p>
      </div>

      <div class="card-bento p-6 sm:p-8 bg-surface space-y-6 text-sm leading-relaxed text-on-surface-variant">
        <section class="space-y-2">
          <h2 class="text-base font-bold text-on-surface">1. Scope of Service</h2>
          <p>
            PandaStays is a Property, Boarding House &amp; Lodge Operations and Payment Software platform in Zambia. PandaStays provides digital tools for boarding house bed-space inventory, standalone residential unit management, nightly lodge Front Office POS, staff shift cash-up reconciliation, QR receipt issuance, and maintenance logging. PandaStays is not a landlord, lodge operator, property owner, or party to any residential lease or guest stay agreement.
          </p>
        </section>

        <section class="space-y-2">
          <h2 class="text-base font-bold text-on-surface">2. Accounts &amp; Acceptable Use</h2>
          <ul class="list-disc pl-5 space-y-1.5">
            <li>Landlords are responsible for maintaining accurate property, room, rent pricing, and tenant tenancy records.</li>
            <li>Users must keep login credentials confidential and immediately report any unauthorized account access.</li>
            <li>Accounts may be suspended or terminated if used for fraudulent transactions, false receipts, or unlawful activity.</li>
          </ul>
        </section>

        <section class="space-y-2">
          <h2 class="text-base font-bold text-on-surface">3. Monthly Rent Payments &amp; Collection Fees</h2>
          <ul class="list-disc pl-5 space-y-1.5">
            <li><strong class="text-on-surface">Payment processing:</strong> Electronic Mobile Money collections (MTN MoMo, Airtel Money, Zamtel Kwacha) are processed via our licensed payment gateway partner, Lenco.</li>
            <li><strong class="text-on-surface">Collection fees:</strong> Payment gateway collection fees are borne by the paying tenant and are displayed clearly before payment confirmation.</li>
            <li><strong class="text-on-surface">Pilot program pricing:</strong> During the pilot phase, PandaStays charges no monthly platform subscription fee to participating boarding houses. Any future pricing changes will be communicated to landlords with advance written notice.</li>
            <li><strong class="text-on-surface">Manual payments:</strong> Landlords may also record verified cash or bank-transfer payments in the ledger for complete audit continuity.</li>
          </ul>
        </section>

        <section class="space-y-2">
          <h2 class="text-base font-bold text-on-surface">4. Landlord Settlements &amp; Payment Verification</h2>
          <p>
            Electronic rent collections are settled to landlords either directly via configured payment-partner sub-accounts or on an agreed settlement schedule communicated during landlord onboarding, subject to payment partner clearing timelines and verification checks.
          </p>
          <p>
            If a payment amount or confirmation from the payment gateway disagrees with the expected ledger record, PandaStays automatically flags the transaction as <strong class="text-on-surface">Under Review</strong> and pauses automatic receipt verification until reconciled.
          </p>
        </section>

        <section class="space-y-2">
          <h2 class="text-base font-bold text-on-surface">5. Refunds, Deposits &amp; Tenancy / Stay Disputes</h2>
          <p>
            All lease terms, security deposits, nightly stay cancellations, rent or room refunds, room allocations, and house rules are strictly between the property or lodge owner and the resident or guest. Residents or guests seeking an adjustment or refund must contact their landlord or lodge directly.
          </p>
        </section>

        <section class="space-y-2">
          <h2 class="text-base font-bold text-on-surface">6. Limitation of Liability &amp; Contact</h2>
          <p>
            PandaStays is provided on an "as available" basis and is not liable for third-party mobile network outages, USSD delays, or disputes arising under landlord-tenant leases. Questions regarding these Terms can be directed via our
            <router-link to="/contact" class="text-primary font-semibold hover:underline">Contact page</router-link>.
          </p>
        </section>
      </div>
    </main>

    <!-- Footer -->
    <footer class="border-t border-border-card py-6 px-6 text-center text-xs text-on-surface-muted bg-surface">
      <div class="max-w-4xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-3">
        <span>&copy; 2026 PandaStays. Built for Zambia.</span>
        <div class="flex items-center gap-4">
          <router-link to="/privacy" class="hover:text-primary transition-colors">Privacy Policy</router-link>
          <router-link to="/terms" class="text-primary font-semibold">Terms of Service</router-link>
          <router-link to="/contact" class="hover:text-primary transition-colors">Contact</router-link>
        </div>
      </div>
    </footer>
  </div>
</template>
