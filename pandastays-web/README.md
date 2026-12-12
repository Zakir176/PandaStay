# 🐼 PandaStays Web Application Package

The core web application package for the PandaStays Student Housing SaaS Platform. Contains the Vue 3 + Tailwind v4 SPA and the Express 5 backend API gateway.

---

## 🏗️ Architecture & Modular Structure

```
pandastays-web/
├── server/              # Express 5 API Gateway (Port 3001, Node >=22)
│   ├── config/          # Supabase service-role & auth clients
│   ├── middleware/      # requireUser, requireLandlord (with hold check), requireSuperAdmin
│   ├── routes/          # payments.js, webhooks.js, receipts.js, admin.js
│   ├── services/        # lenco.js, reconciliation.js, alerts.js
│   └── index.js         # Fail-closed entry point & PAYMENTS_ENABLED review mode
├── src/
│   ├── components/      # BedGrid, BedIcon, BentoSkeleton, BrandLogo, CreatePropertyModal, Modals
│   ├── constants/       # Domain enumerations
│   ├── layouts/         # AppLayout (Landlord), TenantLayout (Resident), AdminLayout (Superadmin)
│   ├── lib/             # auth.js, store.js, billingEngine.js, adminUtils.js, paymentsStatus.js, receiptPrinter.js, theme.js
│   ├── router/          # Vue Router & pure unit-tested guard.js (role + account hold isolation)
│   ├── services/        # propertyService, tenantService, paymentService, billingService, reportService, adminService
│   ├── utils/           # ZMW formatting, NRC/phone helpers
│   └── views/           # Landing, Legal (/privacy, /terms, /contact), Landlord (/app), Resident (/tenant), Superadmin (/admin), /account-held, /verify/:id
├── supabase/
│   ├── migrations/      # Consolidated production SQL baseline + future sequential migrations
│   ├── email-templates/ # Branded Supabase Auth HTML email templates
│   └── schema.reset.sql # DESTRUCTIVE local/throwaway reset only (never run on live DB)
└── scripts/             # 180 automated security, billing, superadmin, go-live & E2E tests
```

---

## 🛠️ Development, Production & Testing

**Prerequisite:** Node.js `>=22.0.0`.

```bash
# Install dependencies
npm install

# Run Vite frontend (http://localhost:5173)
npm run dev

# Run Express API gateway (http://localhost:3001)
npm run server          # development
npm start               # production start command (Railway / Render)

# Production bundle
npm run build
npm run preview
```

### Automated Test Suites (142 Checks)
```bash
npm test                # Runs all 7 automated verification suites below
npm run test:security   # Fail-closed startup, HMAC-SHA512 webhooks, receipt status, R4 SQL
npm run test:round4     # Signature validation, payment method allow-list, MANUAL- ref safety
npm run test:round5     # Vercel config, fabricated data audit, role guard, link_tenant_profile, alerts
npm run test:round6     # Zero demo data, property onboarding, legal routes, PAYMENTS_ENABLED=false boot
npm run test:billing    # FIFO multi-month allocation, due-date boundaries, fees, wa.me reminders, migrations
npm run test:superadmin # Superadmin isolation, landlord hold enforcement, WhatsApp nudges, CSV export
npm run test:e2e        # Phone normalization, mock MoMo, webhook tampering, QR & XSS sanitization
```

Live Supabase diagnostics (require `.env` credentials):
```bash
npm run test:supabase   # Database connectivity check
npm run test:rls        # Live Row-Level Security multi-tenant test
npm run test:roles      # Live role isolation check
```

---

## 📚 Documentation Links
- [Master Repository README](../README.md)
- [Software Requirements Specification (SRS)](../Docs/SRS.md)
- [API & Webhook Specification](../Docs/API.md)
- [Architecture & Security Specification](../Docs/ARCHITECTURE.md)
- [Supabase Migration Guide](supabase/README.md)
- [Tactile Bento Design System](../Design.md)
