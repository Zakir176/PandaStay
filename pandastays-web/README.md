# 🐼 PandaStays Web Application Package

The core full-stack web application package for **PandaStays** (`https://pandastays.net`). Contains the Vue 3 + Tailwind v4 SPA and the Express 5 API gateway deployed together on Vercel (`api/index.js` + `dist/`).

---

## 🏗️ Architecture & Modular Structure

```
pandastays-web/
├── api/
│   └── index.js         # Vercel Serverless entry point (bodyParser: false for Lenco HMAC)
├── server/              # Express 5 API Gateway (Node 22.x)
│   ├── config/          # Supabase service-role & auth clients
│   ├── middleware/      # requireUser, requireLandlord (hold check), requirePropertyAccess (owner/staff), requireSuperAdmin
│   ├── routes/          # payments.js, stays.js (Lodge POS & staff), webhooks.js, receipts.js (dual QR), admin.js (3-way split)
│   ├── services/        # lenco.js, reconciliation.js, alerts.js
│   ├── app.js           # Serverless-ready Express app (Vercel CORS, /api/health, /api/stays, /api/internal/reconcile)
│   └── index.js         # Standalone runner & fail-closed startup (Port 3001)
├── src/
│   ├── components/      # BedGrid, LodgeCompoundMap (2.5D isometric), LodgeTapeChart, TourGuide, PlaygroundTutorialModal, BentoSkeleton, BrandLogo, CreatePropertyModal, ReceiptVoucher, Modals
│   ├── layouts/         # AppLayout (Owner Executive vs. Front-Desk Staff vs. Housekeeping), TenantLayout (Resident), AdminLayout (Superadmin)
│   ├── lib/             # auth, store, hospitalityEngine, lodgeMapLayout, lodgeTapeChart, staffAccountability, propertyBranding, businessCardEngine, tourGuide, billingEngine, leaseDepositEngine, referralEngine, adminUtils, playgroundEngine, pricingPlans, workspaceSearchAndAlerts, receiptPrinter, theme
│   ├── router/          # Lazy-loaded Vue Router & pure unit-tested guard.js (role + 3-tier staff RBAC + account hold isolation)
│   ├── services/        # propertyService, tenantService, stayService, paymentService, billingService, reportService, adminService
│   ├── utils/           # ZMW formatting, NRC/phone helpers
│   └── views/           # Landing, Legal, Landlord (/app), Executive Lodge POS (HospitalityDashboard, StaffHospitalityDashboard, LodgePosDesk, LodgeRoomsBoard, StaffManagement), Business Card Studio (/app/business-cards), Theme Playground (/app/playground), Resident (/tenant), Superadmin (/admin), /verify/:id
├── supabase/
│   ├── migrations/      # Single unified self-contained 20261212_production_baseline.sql (all 17 tables + RLS)
│   ├── email-templates/ # 4 branded Supabase Auth HTML email templates
│   └── schema.reset.sql # DESTRUCTIVE local/throwaway reset only (never run on live DB)
└── scripts/             # 374 automated tests (10 suites) + pure-vector PDF price list generators
```

---

## 🛠️ Development, Production & Testing

**Prerequisite:** Node.js `22.x`.

```bash
# Install dependencies
npm install

# Run Vite frontend (http://localhost:5173)
npm run dev

# Run Express API gateway locally (http://localhost:3001)
npm run server          # development
npm start               # standalone production start command

# Production bundle
npm run build
npm run preview

# Regenerate pure-vector customer PDF price list (../PandaStays-Price-List.pdf)
node scripts/generate-price-list-pdf.mjs
```

### Automated Test Suites (374 Checks)
```bash
npm test                  # Runs all 10 automated verification suites below
npm run test:security     # Fail-closed startup, HMAC-SHA512 webhooks, receipt status, baseline SQL
npm run test:round4       # Signature validation, payment method allow-list, MANUAL- ref safety
npm run test:round5       # Vercel api/index.js config, fabricated data audit, role guard, link_tenant_profile, alerts
npm run test:round6       # Zero demo data, property onboarding, legal routes, PAYMENTS_ENABLED=false, /api/health, /api/internal/reconcile
npm run test:billing      # FIFO multi-month allocation, due-date boundaries, fees, wa.me reminders, baseline SQL
npm run test:superadmin   # Superadmin isolation, hold enforcement, agent payouts, 30-day trial radar, workspace inspector, SaaS receipts & 6-month profit cockpit
npm run test:leases       # Lease renewal/end date math, security deposit escrow & deductions, lazy route code-splitting
npm run test:e2e          # Phone normalization, mock MoMo, webhook tampering, QR & XSS sanitization
npm run test:workflows    # Universal property modes, Zambia 10-province picker, 15% referrals, utility charges, Playground & Spotlight TourGuide
npm run test:hospitality  # Lodge POS, 2.5D Compound Map, 14-Day Tape Chart, 3-role Staff Accountability & Permissions Matrix, custom receipt logos & Business Card Studio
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
- [Software Requirements Specification (SRS v3.1)](../Docs/SRS.md)
- [API & Webhook Specification (v3.2)](../Docs/API.md)
- [Architecture & Security Specification (v3.2)](../Docs/ARCHITECTURE.md)
- [Supabase Migration & Email Templates Guide](supabase/README.md)
- [Tactile Bento Design System](../Design.md)
