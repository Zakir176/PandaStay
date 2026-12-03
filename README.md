# 🐼 PandaStays — Zambian Student Housing & Boarding SaaS Platform

<div align="center">

[![Tests](https://img.shields.io/badge/tests-142%20passing-brightgreen?style=flat-square)](pandastays-web/package.json)
[![Node.js](https://img.shields.io/badge/node-%3E%3D22.0.0-339933?style=flat-square&logo=nodedotjs)](pandastays-web/package.json)
[![Security Audit](https://img.shields.io/badge/security-Rounds%201--6%20%2B%20Superadmin-0A6640?style=flat-square)](Docs/ARCHITECTURE.md)
[![Vue 3](https://img.shields.io/badge/frontend-Vue%203%20%2B%20Vite%208-4FC08D?style=flat-square&logo=vuedotjs)](pandastays-web)
[![Tailwind CSS](https://img.shields.io/badge/styling-Tailwind%20v4%20Bento-38B2AC?style=flat-square&logo=tailwind-css)](Design.md)
[![Supabase](https://img.shields.io/badge/database-Supabase%20PostgreSQL%20RLS-3ECF8E?style=flat-square&logo=supabase)](pandastays-web/supabase/README.md)
[![Payments](https://img.shields.io/badge/payments-Lenco%20Mobile%20Money-0A6640?style=flat-square)](Docs/API.md)

**PropTech SaaS engineered specifically for Zambian student boarding houses and private hostels (UNZA & CBU corridors).**  
*Tracks individual bed-spaces, FIFO monthly rent billing, MTN/Airtel/Zamtel Mobile Money collections, cryptographic QR receipts, WhatsApp reminders, and founder-level landlord subscription governance.*

[System Architecture](#-tri-portal-system-architecture) • [Platform Tour](#-platform-screenshots) • [Key Features](#-key-features) • [Directory Map](#-repository-structure) • [Quick Start](#-quick-start--local-development) • [API Spec](Docs/API.md) • [Architecture](Docs/ARCHITECTURE.md) • [SRS](Docs/SRS.md)

</div>

---

## 🖼️ Platform Screenshots

### Public Landing Page & Live Bento Preview
![PandaStays Landing Page](Docs/screenshots/landing-page.png)

### Landlord Operations Portal (`/app`)

| Landlord Command Dashboard | Rooms & Architectural Bed-Grid Floorplan |
| :---: | :---: |
| ![Landlord Dashboard](Docs/screenshots/landlord-dashboard.png) | ![Rooms and Bed-Space Floorplan](Docs/screenshots/rooms-bedgrid.png) |
| *Inverted hero revenue KPI, occupancy gauge, live Bed-Grid & Overdue Chaser* | *Room-by-room bed-space layout with occupied, reserved & overdue statuses* |

| Monthly FIFO Rent Charges & Financial Ledger | Active Tenant Directory & WhatsApp Nudges |
| :---: | :---: |
| ![Financial Ledger and Monthly FIFO Billing](Docs/screenshots/financial-ledger.png) | ![Tenant Directory](Docs/screenshots/tenant-directory.png) |
| *FIFO-allocated monthly charges, one-tap WhatsApp reminders & QR receipts* | *Allocated student dossiers, NRC IDs, emergency contacts & payment triggers* |

---

## 🏛️ Tri-Portal System Architecture

PandaStays enforces database-verified role separation across **Platform Superadmins**, **Property Landlords**, **Student Residents**, and **Public Verifiers**:

```
                                   ┌────────────────────────────────────────────┐
                                   │     Public Site & Compliance Routes        │
                                   │  /  •  /privacy  •  /terms  •  /contact    │
                                   │  /verify/:token (Zero-Auth QR Receipts)    │
                                   └─────────────────────┬──────────────────────┘
                                                         │
             ┌───────────────────────────────────────────┼───────────────────────────────────────────┐
             ▼                                           ▼                                           ▼
┌────────────────────────────┐         ┌───────────────────────────────────┐        ┌───────────────────────────────────┐
│ Superadmin Console (/admin)│         │  Landlord Operations Portal (/app)│        │ Student Resident Portal (/tenant) │
│  [Layout: AdminLayout.vue] │         │     [Layout: AppLayout.vue]       │        │   [Layout: TenantLayout.vue]      │
│  Auth: platform_admins     │         │  Auth: landlords (status=active)  │        │   Auth: tenants                   │
└─────────────┬──────────────┘         └─────────────────┬─────────────────┘        └─────────────────┬─────────────────┘
              │                                          │                                            │
 ├── /admin (Founder MRR, Users, GMV)   ├── /app (KPI Dashboard & Chaser)            ├── /tenant/portal (Bed & Balance)
 ├── /admin/landlords (Hold/Unlock)     ├── /app/rooms (Bed-Grid & Reservations)     ├── /tenant/payments (QR Receipts)
 ├── /admin/subscriptions (Income/CSV)  ├── /app/financials (FIFO Bills & Ledger)    ├── /tenant/checkout (MoMo + Fee)
 └── /admin/reviews (Radar & Audit)     ├── /app/tenants, /maintenance, /leases,     ├── /tenant/maintenance (Tickets)
                                        │   /deposits, /settings                     └── /tenant/lease (Digital Rules)
                                        └── /account-held (If placed on hold)
```

### 🔒 Security & Multi-Tenancy Highlights
- **Kernel-Level Row-Level Security (RLS):** Every table is locked down by PostgreSQL RLS tied to `auth.uid()` plus column-level `UPDATE` revocations preventing landlords from tampering with `lenco_subaccount_id`, `account_status`, or subscription fields.
- **Database-Verified Roles Only:** User-editable `user_metadata.role` never grants access; roles resolve strictly from `public.platform_admins`, `public.landlords`, and `public.tenants` (falling back to `/account-pending`).
- **Fail-Closed Express 5 Gateway (`server/`):** Refuses to boot in production without `SUPABASE_SERVICE_ROLE_KEY` (and `LENCO_SECRET_KEY` unless `PAYMENTS_ENABLED=false` review mode is explicitly enabled).
- **Cryptographic Webhook & Receipt Integrity:** Constant-time HMAC-SHA512 verification (`SHA256(LENCO_SECRET_KEY)` key) + Lenco status re-query + `needs_review` operator alerts + HTML-escaped DOM-XSS-safe QR vouchers with masked payer initials (`K. M. B.`).
- **Student Safety Shield:** Holding an unpaid landlord blocks `/app/*` and landlord API writes (`403 ACCOUNT_ON_HOLD`) while keeping existing student receipts safely verifiable.

---

## ✨ Key Features

### 👑 Superadmin Command Center (`/admin`)
- **Founder Income & Subscriptions:** Tracks monthly landlord subscription payments collected, expected MRR, active paid vs. pilot accounts, and exports income ledgers to CSV.
- **Landlord Account Hold & Reactivation:** Place unpaid landlord accounts **On Hold** or **Suspended** with a visible reason, or record a monthly payment with **Auto-Unlock & Paid-Until Extension**.
- **Platform Telemetry Breakdown:** Live counts of Landlords, Student Tenants (active vs. unassigned), Registered Boarding Houses, Tracked Bed-Spaces (occupancy %), and Platform Student Rent GMV.
- **Founder Ops Tools:** Verified **Lenco Sub-Account Configurator**, cross-platform **`needs_review` Payment Radar**, one-tap **WhatsApp Landlord Billing Nudges (`wa.me`)**, and an immutable **`admin_audit_log`**.

### 🏢 Landlord Operations Portal (`/app`)
- **Zero-Friction Onboarding & Multi-Property Switcher:** Brand-new landlords are guided through `CreatePropertyModal` and can manage multiple boarding houses from the sidebar switcher.
- **Architectural Bed-Grid Floorplan (`<BedGrid>`):** Visual bed-space matrix showing real-time occupancy, payment status, and **persistent Supabase bed reservations** (with optional hold-until date).
- **Monthly FIFO Billing Engine (`rent_charges`):** Generates monthly bills per active tenancy, allocates **only `status = 'success'` payments** FIFO against oldest charges first, and computes exact overdue days without off-by-one errors.
- **One-Tap WhatsApp Reminders:** Opens pre-filled Zambian `wa.me` messages with exact overdue days, balance due, and payment link, automatically logged to `public.reminder_log`.
- **Tactile Bento UX:** Inverted dark hero cards, instant inline SVG `<BrandLogo />`, global route progress bar, `<BentoSkeleton />` shimmer loaders across every view, and 10 curated accent themes.

### 🎓 Student Resident Portal (`/tenant`)
- **Live Rent Balance & Due Dates:** Real-time view of assigned bed-space, monthly balance due, overdue alerts, and upcoming due date.
- **Transparent MoMo Checkout (`/tenant/checkout`):** MTN MoMo, Airtel Money, and Zamtel Kwacha STK push with clear **Tenant-Paid Collection Fee Breakdown** (`Monthly Rent + Est. MoMo Fee + ZMW 0.00 Pilot Fee`) and honest `PAYMENTS_ENABLED=false` activation-pending handling.
- **Verifiable Digital Receipts & Leases:** Downloadable/printable QR vouchers (`/verify/:token`), digital boarding house rules, and maintenance ticket submission.

---

## 📁 Repository Structure

```
PandaStay/
├── .github/workflows/ci.yml           # Node 22 CI pipeline (142 automated tests + Vite build)
├── Docs/
│   ├── API.md                         # REST API, Webhook & /api/admin/* Reference (v2.0)
│   ├── ARCHITECTURE.md                # ADRs, Tri-Portal Topology, RLS Matrix & Audit History (v2.0)
│   ├── SRS.md                         # IEEE-830 Software Requirements Specification (v2.0)
│   └── screenshots/                   # Application screenshots for README
├── Design.md                          # Tactile Bento Grid Design System & Tokens
├── pandastays-web/
│   ├── server/                        # Express 5 API Gateway (Port 3001)
│   │   ├── config/supabase.js         # Service-role & auth Supabase clients
│   │   ├── middleware/auth.js         # requireUser, requireLandlord (hold check), requireSuperAdmin
│   │   ├── routes/                    # payments.js, webhooks.js, receipts.js, admin.js
│   │   ├── services/                  # lenco.js, reconciliation.js, alerts.js
│   │   └── index.js                   # Fail-closed entry point & PAYMENTS_ENABLED mode
│   ├── src/
│   │   ├── components/                # BedGrid, BedIcon, BentoSkeleton, BrandLogo, CreatePropertyModal, Modals
│   │   ├── layouts/                   # AppLayout.vue, TenantLayout.vue, AdminLayout.vue
│   │   ├── lib/                       # auth.js, store.js, billingEngine.js, adminUtils.js, paymentsStatus.js, receiptPrinter.js, theme.js
│   │   ├── router/                    # index.js & pure unit-tested guard.js
│   │   ├── services/                  # propertyService, tenantService, paymentService, billingService, reportService, adminService
│   │   └── views/                     # Landing, Legal (/privacy,/terms,/contact), Landlord, Resident, Superadmin, AccountHeld, PublicVerification
│   ├── supabase/
│   │   ├── migrations/                # 6 sequential production SQL migrations (20261020 -> 20261204)
│   │   ├── README.md                  # Safe live migration order & reset warnings
│   │   ├── schema.reset.sql           # DESTRUCTIVE local/throwaway reset only
│   │   └── seed.sql                   # Local demo seed only
│   ├── scripts/                       # 7 automated test suites (142 checks) + live DB diagnostics
│   ├── package.json                   # Node >=22 engine, start/dev/server/build/test scripts
│   └── vercel.json                    # External backend /api rewrite + SPA fallback
└── README.md                          # Master repository documentation
```

---

## ⚡ Tech Stack Summary

| Layer | Technology | Version | Purpose |
| :--- | :--- | :--- | :--- |
| **Runtime** | **Node.js** | `>=22.0.0` | Native `WebSocket` support for Supabase SDK & Express 5 |
| **Frontend** | **Vue 3 + Vue Router** | `v3.5` / `v4.6` | Composition API SPA with Tri-Portal route & hold guards |
| **Build Tooling** | **Vite** | `v8.2` | Fast HMR dev server & production bundling |
| **Styling** | **Tailwind CSS v4** | `v4.3` | Tactile Bento Grid, capsule pills, shimmer skeletons, HSL themes |
| **Backend Gateway** | **Express** | `v5.2` | Port `3001` service-role API, webhooks, reconciliation, `/api/admin` |
| **Database & Auth** | **Supabase (PostgreSQL 15)** | Cloud | Auth, RLS, `security_invoker` FIFO billing views, RPCs |
| **Payment Rail** | **Lenco API v2** | `v2` | MTN MoMo, Airtel Money, Zamtel Kwacha STK push & webhooks |
| **QR Receipts** | **qrcode** | `v1.5` | Offline-scannable SVG/PNG receipt verification codes |

---

## 🚀 Quick Start & Local Development

### 1. Prerequisites
- **Node.js `>=22.0.0`** (`node -v`)
- **npm `>=10.0.0`**
- A **Supabase** project (with custom SMTP such as Resend or Brevo recommended for production auth emails)

### 2. Environment Configuration
```bash
cd pandastays-web
cp .env.example .env
```

Key environment variables (see [`pandastays-web/.env.example`](pandastays-web/.env.example)):
```ini
# Frontend (build-time)
VITE_SUPABASE_URL=https://your-project.supabase.co
VITE_SUPABASE_ANON_KEY=your-supabase-anon-key
VITE_API_BASE_URL=https://your-backend.example.com/api

# Backend
# NODE_ENV=production
PORT=3001
ALLOWED_ORIGINS=http://localhost:5173
SUPABASE_SERVICE_ROLE_KEY=your-supabase-service-role-key
PAYMENTS_ENABLED=true         # set false for Lenco review deploy before live keys arrive
LENCO_SECRET_KEY=your-lenco-api-secret
LENCO_MOCK=false
LENCO_API_BASE=https://api.lenco.co/access/v2
LENCO_FEE_BEARER=customer     # tenant pays collection fee
ALERT_WEBHOOK_URL=            # Slack/Discord webhook for needs_review alerts
```

### 3. Database Migrations (Live Production Order)
> ⚠️ **Live database:** Only apply files from `pandastays-web/supabase/migrations/` in filename order (see [`pandastays-web/supabase/README.md`](pandastays-web/supabase/README.md)). Never run `schema.reset.sql` on live data.

1. `20261020_security_round_3.sql`
2. `20261021_security_round_4.sql`
3. `20261022_security_round_5.sql`
4. `20261202_billing_monthly.sql`
5. `20261203_reservations_and_reminders.sql`
6. `20261204_superadmin_subscriptions.sql`

To promote your founder account to Superadmin after applying migration #6:
```sql
INSERT INTO public.platform_admins (user_id, email, name)
SELECT id, email, 'Founder'
FROM auth.users
WHERE LOWER(email) = LOWER('your-founder-email@example.com')
ON CONFLICT (user_id) DO NOTHING;
```

### 4. Install & Run Locally
```bash
cd pandastays-web
npm install

# Terminal 1 — Vite Frontend (http://localhost:5173)
npm run dev

# Terminal 2 — Express Backend Gateway (http://localhost:3001)
npm run server
```

---

## 🧪 Automated Test & Verification Suites (142 Checks)

Run all automated suites at once:
```bash
cd pandastays-web
npm test
```

| Command | Checks | What It Verifies |
| :--- | :---: | :--- |
| `npm run test:security` | 6 | Fail-closed startup, HMAC-SHA512 webhook buffers, receipt status, method allow-list, `MANUAL-` prefix, R4 SQL |
| `npm run test:round4` | 9 | Webhook signature rejection/acceptance, payment method validation, reference sanitization |
| `npm run test:round5` | 37 | `vercel.json` rewrites, fabricated data audit, role guard isolation, `link_tenant_profile`, `needs_review` alerts |
| `npm run test:round6` | 23 | Demo string removal, property onboarding & multi-property, `/privacy`/`/terms`/`/contact`, `PAYMENTS_ENABLED=false` boot |
| `npm run test:billing` | 26 | FIFO multi-month allocation, off-by-one due dates, failed/pending isolation, voiding, credit carry-forward, fees, `wa.me` links |
| `npm run test:superadmin` | 28 | `/admin` isolation, landlord hold enforcement (`/account-held` + `ACCOUNT_ON_HOLD`), CSV export, migration grants |
| `npm run test:e2e` | 13 | Zambian phone normalization, mock MoMo collection, tampered webhook rejection, QR receipt & DOM XSS escaping |
| `npm run build` | — | Full Vite production bundle compilation |

---

## 📚 Documentation Index

- 📄 [**Software Requirements Specification (SRS v2.0)**](Docs/SRS.md)
- 🔌 [**API & Webhook Specification (v2.0)**](Docs/API.md)
- 🏗️ [**Architecture & Security Specification (v2.0)**](Docs/ARCHITECTURE.md)
- 🗄️ [**Supabase Migration Guide**](pandastays-web/supabase/README.md)
- 🎨 [**Tactile Bento Design System**](Design.md)

---

## 📄 License
Private & Proprietary — Developed for PandaStays Housing Solutions. All rights reserved.
