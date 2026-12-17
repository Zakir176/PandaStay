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
          <router-link to="/terms" class="hover:text-primary transition-colors">Terms</router-link>
          <router-link to="/contact" class="hover:text-primary transition-colors">Contact</router-link>
          <router-link to="/" class="btn-pill-primary text-xs py-1.5 px-3.5">Back to Home</router-link>
        </div>
      </div>
    </header>

    <!-- Main Content -->
    <main class="flex-1 max-w-4xl mx-auto w-full px-6 md:px-12 py-10 space-y-8">
      <div class="space-y-2 border-b border-border-card pb-6">
        <span class="badge-pill bg-primary-container text-primary text-xs font-bold uppercase tracking-wider">
          Legal &amp; Data Protection
        </span>
        <h1 class="text-3xl font-bold tracking-tight text-on-surface">Privacy Policy</h1>
        <p class="text-xs text-on-surface-variant">Last updated: {{ lastUpdated }}</p>
      </div>

      <div class="card-bento p-6 sm:p-8 bg-surface space-y-6 text-sm leading-relaxed text-on-surface-variant">
        <section class="space-y-2">
          <h2 class="text-base font-bold text-on-surface">1. Who We Are</h2>
          <p>
            PandaStays provides Property, Boarding House &amp; Lodge Operations and Payment Software in Zambia, enabling landlords, property managers, and hospitality operators to manage bed-space allocations, residential units, nightly lodge check-ins, rent and stay collections, staff shift cash-ups, verified QR digital receipts, and maintenance requests.
          </p>
        </section>

        <section class="space-y-2">
          <h2 class="text-base font-bold text-on-surface">2. Information We Collect</h2>
          <ul class="list-disc pl-5 space-y-1.5">
            <li><strong class="text-on-surface">Property owner &amp; staff account information:</strong> Name, email address, phone number, authorized receptionist/manager roles, property names, addresses, room layouts, bed-space pricing, and nightly rack rates.</li>
            <li><strong class="text-on-surface">Resident, tenant &amp; lodge guest information:</strong> Name, email address, mobile phone number, optional NRC, passport, or student ID number, emergency contact details, tenancy or stay check-in/out dates, and maintenance reports.</li>
            <li><strong class="text-on-surface">Payment records:</strong> Rent and stay amounts, payment timestamps, payment channel (Cash, Mobile Money, Bank Transfer, or Card), receipt numbers, recording staff ID, and payment gateway transaction references. <strong class="text-on-surface">PandaStays never collects, sees, or stores Mobile Money PINs or bank card credentials.</strong></li>
          </ul>
        </section>

        <section class="space-y-2">
          <h2 class="text-base font-bold text-on-surface">3. How We Use Information</h2>
          <ul class="list-disc pl-5 space-y-1.5">
            <li>Operate landlord and resident portals, authenticate users, and enforce account isolation.</li>
            <li>Process and reconcile monthly rent collections via our licensed payment infrastructure partner (Lenco).</li>
            <li>Generate tamper-evident digital receipts with scannable QR verification codes.</li>
            <li>Facilitate rent reminders and maintenance dispatch between landlords and residents.</li>
          </ul>
        </section>

        <section class="space-y-2">
          <h2 class="text-base font-bold text-on-surface">4. Data Security &amp; Access Controls</h2>
          <p>
            All accounts are protected by authenticated sessions and database-level Row-Level Security (RLS). Landlords can only view and manage properties, rooms, tenants, and ledgers belonging to their own account. Student residents can only access their own tenancy, receipts, and maintenance tickets.
          </p>
          <p>
            Public receipt verification pages (<code class="text-xs font-data-mono">/verify/:token</code>) display only minimal verification metadata (receipt number, payment status, masked initials, room or unit label, stay dates where applicable, amount, and timestamp) and never expose full tenant or guest phone numbers, emails, or NRC/passport numbers.
          </p>
        </section>

        <section class="space-y-2">
          <h2 class="text-base font-bold text-on-surface">5. Data Sharing &amp; Third Parties</h2>
          <p>
            We do not sell personal data. We share data only with essential infrastructure providers required to deliver the service: Supabase (database and authentication), Lenco (payment collections and settlement), and transactional email delivery providers for account verification and notifications.
          </p>
        </section>

        <section class="space-y-2">
          <h2 class="text-base font-bold text-on-surface">6. Data Retention &amp; Your Rights</h2>
          <p>
            Financial and receipt records are retained for audit and statutory accounting periods. In accordance with applicable Zambian data protection principles, you may request access to, correction of, or deletion of your personal information (subject to statutory financial record-keeping obligations) by contacting us through our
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
          <router-link to="/privacy" class="text-primary font-semibold">Privacy Policy</router-link>
          <router-link to="/terms" class="hover:text-primary transition-colors">Terms of Service</router-link>
          <router-link to="/contact" class="hover:text-primary transition-colors">Contact</router-link>
        </div>
      </div>
    </footer>
  </div>
</template>
