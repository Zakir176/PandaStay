# 🐼 PandaStays — Property, Boarding House & Lodge Operations SaaS

<div align="center">

[![Live Site](https://img.shields.io/badge/live-pandastays.net-144D2F?style=flat-square&logo=vercel)](https://pandastays.net)
[![Tests](https://img.shields.io/badge/tests-365%20passing-brightgreen?style=flat-square)](pandastays-web/package.json)
[![Node.js](https://img.shields.io/badge/node-22.x-339933?style=flat-square&logo=nodedotjs)](pandastays-web/package.json)
[![Security Audit](https://img.shields.io/badge/security-Multi--Tenant%20RLS%20%2B%20Anti--Leakage%20POS-0A6640?style=flat-square)](Docs/ARCHITECTURE.md)
[![Vue 3](https://img.shields.io/badge/frontend-Vue%203%20%2B%20Vite%208-4FC08D?style=flat-square&logo=vuedotjs)](pandastays-web)
[![Tailwind CSS](https://img.shields.io/badge/styling-Tailwind%20v4%20Bento-38B2AC?style=flat-square&logo=tailwind-css)](Design.md)
[![Supabase](https://img.shields.io/badge/database-Supabase%20PostgreSQL%20RLS-3ECF8E?style=flat-square&logo=supabase)](pandastays-web/supabase/README.md)
[![Payments](https://img.shields.io/badge/payments-Lenco%20Mobile%20Money-0A6640?style=flat-square)](Docs/API.md)

**PropTech & Hospitality Operations SaaS engineered for Zambia's Boarding Houses, Standalone Rental Properties, and Lodges & Guest Houses.**  
*Two purpose-built suites on one audited core: **Basic Suite** (bed-spaces & whole residential units, FIFO monthly rent & utility billing, lease renewals, deposit escrow, Resident Portal) and **Executive Suite** (nightly Lodge Front Office POS, overlap prevention, housekeeping board, anti-leakage receptionist logins, shift cash-ups, ADR/RevPAR analytics & dual QR receipts).*

[Live Site](https://pandastays.net) • [Pricing Plans](#-official-zmw-pricing-tiers) • [System Architecture](#-tri-portal-system-architecture) • [Platform Tour](#-platform-screenshots) • [Directory Map](#-repository-structure) • [Quick Start](#-quick-start--local-development) • [API Spec](Docs/API.md) • [Architecture](Docs/ARCHITECTURE.md) • [SRS](Docs/SRS.md)

</div>

---

## 🖼️ Platform Screenshots

### Public 3-Mode Landing Page & Live Workspace Preview
![PandaStays 3-Mode Landing Page](Docs/screenshots/landing-page.png)

### Basic Suite — Boarding Houses & Standalone Rental Units (`/app`)

| Landlord Command Dashboard | Rooms & Architectural Bed-Grid Floorplan |
| :---: | :---: |
| ![Landlord Dashboard](Docs/screenshots/landlord-dashboard.png) | ![Rooms and Bed-Space Floorplan](Docs/screenshots/rooms-bedgrid.png) |
| *Inverted hero revenue KPI, occupancy gauge, live Bed-Grid & Overdue Chaser* | *Room-by-room bed-space layout with occupied, reserved, vacant & 1-click vacate* |

| Monthly FIFO Billing & Financial Ledger | Standalone Rental Units & Tenant Directory |
| :---: | :---: |
| ![Financial Ledger and Monthly FIFO Billing](Docs/screenshots/financial-ledger.png) | ![Tenant Directory](Docs/screenshots/tenant-directory.png) |
| *FIFO rent & utility charges, Cash/Bank/MoMo ledger, CSV/PDF exports & QR vouchers* | *Whole-unit residential leases, NRC/contact CRUD, emergency dossiers & quick vacate* |

### Executive Suite — Lodge & Guest House POS (`/app/pos`, `/app/rooms`, `/app/staff`)

| Lodge Today at a Glance (Occupancy, ADR, RevPAR & Staff Cash-Up) | Walk-In Front Office POS Desk & Instant QR Check-In |
| :---: | :---: |
| ![Executive Lodge Dashboard](Docs/screenshots/lodge-dashboard.png) | ![Walk-In Lodge POS Desk](Docs/screenshots/lodge-pos-desk.png) |
| *Real-time Occupancy %, ADR, RevPAR, arrivals/departures & live shift cash-up per receptionist* | *Overlap-filtered room picker, Cash/MoMo/Bank collection & instant scannable QR stay receipt* |

| Live Room Status & Housekeeping Board | Anti-Leakage Staff & Receptionists (Owner-Only) |
| :---: | :---: |
| ![Lodge Room Status Board](Docs/screenshots/lodge-rooms-board.png) | ![Staff and Receptionists RBAC](Docs/screenshots/staff-management.png) |
| *Available, Checked-In, Checkout Today, Dirty & Maintenance toggles plus rack-rate editing* | *Dedicated receptionist logins blocked from deleting stays, altering receipts, or discounting rates* |

### Theme Studio Playground, Tenant Portal, Live QR Audit & Founder Superadmin

| Interactive Live Theme Studio Playground (`/app/playground`) | Student & Tenant Self-Service Portal (`/tenant/portal`) |
| :---: | :---: |
| ![Interactive Theme Playground](Docs/screenshots/interactive-playground.png) | ![Tenant Resident Portal](Docs/screenshots/tenant-portal.png) |
| *Full zero-DB sandbox with curated palettes, live dark mode & instant workspace preview* | *Allocated space, exact monthly balance, security deposit escrow & MoMo STK checkout* |

| Live Anti-Forgery QR Verification Certificate (`/verify/:token`) | Founder Superadmin 3-Way Command Center (`/admin`) |
| :---: | :---: |
| ![Live QR Verification Certificate](Docs/screenshots/qr-verification.png) | ![Superadmin 3-Way Overview](Docs/screenshots/superadmin-overview.png) |
| *Zero-auth 4/4 live server ledger verification with masked guest/tenant initials & stay dates* | *3-way portfolio split (Boarding, Rentals, Lodges), MRR, ARPU, trial conversion & agent cuts* |

---

## 💳 Official ZMW Pricing Tiers (Dual-Mode Basic Suite & Executive Lodge POS)

All plans include **First Month Free** (*billing begins in Month 2 • K0 setup fee • Founding launch rates locked for 12 months*).  
See the shareable pure-vector customer brochures generated from [`src/lib/pricingPlans.js`](pandastays-web/src/lib/pricingPlans.js): **[PandaStays-Price-List.pdf](PandaStays-Price-List.pdf)** & **[PandaStays-Residential-Price-List.pdf](PandaStays-Residential-Price-List.pdf)**.

| Tier | Boarding House (Beds) | Boarding Fee | Rental Houses / Flats (Units) | Rental Fee | Executive Lodge Fee | Key Highlights |
| :--- | :---: | :---: | :---: | :---: | :---: | :--- |
| **Bronze** *(Starter)* | 1 – 10 beds | **K120/mo** | 1 – 3 units | **K180/mo** | **K250/mo** *(1–6 rms)* | Visual occupancy map, Cash/Bank/MoMo ledger, custom receipt logos & Business Card Studio |
| **Silver** *(Most Popular)* | 11 – 25 beds | **K200/mo** | 4 – 8 units | **K300/mo** | **K450/mo** *(7–15 rms)* | Everything in Bronze + WhatsApp overdue chaser, deposit escrow, 14-day Tape Chart, CSV/PDF exports |
| **Gold** *(Multi-Property)* | 26 – 50 beds | **K320/mo** | 9 – 20 units | **K480/mo** | **K750/mo** *(16–30 rms)* | Everything in Silver + multi-property switcher & Receptionist/Manager/Housekeeping staff logins |
| **Platinum** *(Scale / Estate)* | 51+ beds | **K500/mo** | 21+ units | **K750/mo** | **K1,200/mo** *(31+ rms)* | Everything in Gold + unlimited properties, priority onboarding & custom lease templates |

*Sales Agent Referral Program:* **15% commission capped at 3 paid months** per referred property owner (Month 4+ is 100% founder revenue), with post-signup agent attribution, `Earned vs. Paid Out vs. Balance Owed` tracking, and 1-click WhatsApp Pitch Kits in `/admin/referrals`.  
**Direct Onboarding & Support:** Zakir Motala • `+260 961 822 797` (Call/WhatsApp) • `support@pandastays.net`

---

## 🏛️ Tri-Portal System Architecture

PandaStays enforces database-verified role separation across **Platform Superadmins**, **Property Landlords**, **Student Residents**, and **Public Verifiers**, deployed as an **all-in-one full-stack Vercel application** (`https://pandastays.net`) with Cloudflare DNS/Email Routing and Resend Custom SMTP:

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
- **Cycle-Free Kernel-Level Row-Level Security (RLS):** Every operational table is locked down by PostgreSQL RLS using `SECURITY DEFINER` scope helpers keyed strictly to `auth.uid()` (`anon` has zero table privileges). Column-level `UPDATE` grants prevent landlords from altering `lenco_subaccount_id`, `account_status`, or subscription fields.
- **Database-Verified Roles & Email-Confirmed Linking:** User-editable `user_metadata.role` never grants access; roles resolve strictly from `public.platform_admins`, `public.landlords`, and `public.tenants`. New landlord signups auto-provision via `on_auth_user_created`; student accounts link exclusively via verified email match (`on_auth_user_confirmed` / `link_tenant_profile()`).
- **Fail-Closed Express 5 Gateway (`server/app.js` + `api/index.js`):** Runs both as a Vercel Serverless Function (with `bodyParser: false` preserving `req.rawBody` for Lenco HMAC-SHA512 webhooks) and as a standalone Node server (`npm run server` / `npm start`). Refuses to operate outside `development` without `SUPABASE_SERVICE_ROLE_KEY`.
- **Cryptographic Webhook & Receipt Integrity:** Constant-time HMAC-SHA512 verification (`SHA256(LENCO_SECRET_KEY)` key) + Lenco status re-query + `needs_review` operator alerts + HTML-escaped DOM-XSS-safe QR vouchers with masked payer initials (`K. M. B.`).
- **Student Safety Shield:** Holding an unpaid landlord blocks `/app/*` and landlord API writes (`403 ACCOUNT_ON_HOLD`) while keeping existing student receipts safely verifiable.

---

## ✨ Key Features

### 👑 Superadmin Command Center (`/admin`)
- **6-Month Founder Net Profit & Break-Even Cockpit:** Visual 6-month revenue chart tracking **Gross SaaS Collected** vs. **15% Agent Commission Cuts** vs. **True Founder Net Take-Home**, MoM growth, and monthly hosting cost coverage.
- **30-Day "Month 1 Free" Trial Conversion Radar:** Live countdown on `pilot_free` landlords, automatic Month 2 tier & ZMW fee recommendation sized from actual bed/unit/room count, and **1-Click WhatsApp Trial-to-Paid Conversion Nudges**.
- **White-Glove 5-Step Landlord Workspace Inspector (`Inspect`):** Read-only drill-down in `/admin/landlords` showing any landlord's 5-step onboarding checklist (`Account → Property → Rooms/Units → Tenants/Staff → First QR Receipt`), configured rooms/rates, custom logo status, staff logins, and recent receipts, plus a 4-way portfolio filter (`Boarding | Rental | Executive Lodges | Mixed`).
- **Printable Official SaaS Subscription Receipts & Agent Payouts:** Generate printable/PDF **Official PandaStays Subscription Receipts** (with QR code + WhatsApp confirmation) on every payment in `/admin/subscriptions`, assign/fix `referred_by_code` post-signup, record MoMo/Bank disbursements to sales reps (`sales_agent_payouts` — `Earned vs. Paid Out vs. Balance Owed`), and send **1-Click WhatsApp Agent Pitch Kits**.
- **Landlord Access Governance:** Place unpaid accounts **On Hold** or **Suspended** with a visible reason, configure verified **Lenco Sub-Accounts**, monitor the cross-platform **`needs_review` Payment Radar**, and audit every mutation in **`admin_audit_log`**.

### 🏢 Landlord Operations Portal (`/app`)
- **Zero-Friction Onboarding, Interactive Spotlight Tour & Multi-Property Switcher:** New landlords are guided through `CreatePropertyModal` and an adaptive **Spotlight User Guide (`TourGuide.vue`)** tailored to their exact property mode and role, with seamless multi-property switching from the sidebar.
- **Custom Property/Lodge Receipt Logos & Interactive Business Card Studio (`/app/business-cards`):** Upload a custom property or lodge logo in **Settings** (client-side XSS-safe Canvas compression) and toggle whether digital vouchers, printed PDFs, and `/verify/:token` certificates display the custom property logo or the default **PandaStays (`PS`)** emblem. Design dual-sided **300-DPI Business Cards** across 4 executive templates with custom colors, WhatsApp/vCard/Website QR codes, **WhatsApp Softcopy PNG** downloads, and **A4 8-Card Print Cut Sheets (`88.9mm × 50.8mm`)**.
- **Architectural Bed-Grid Floorplan (`<BedGrid>`):** Live occupancy, payment status, persistent Supabase bed reservations, full tenant profile CRUD/1-click vacate, and **1-click WhatsApp Resident Portal Invites**.
- **Monthly FIFO Billing Engine (`rent_charges`):** Generates monthly bills & optional utility charges per active tenancy, allocates **only `status = 'success'` payments** FIFO against oldest charges first, and logs one-tap WhatsApp reminders to `public.reminder_log`.
- **Real Lease Lifecycle & Security Deposit Escrow (`/app/leases`, `/app/deposits`):** Persistent lease renewals, move-out terminations, security deposit intake, itemized move-out deductions, and refund tracking backed by Supabase.
- **Responsive Bento UX:** Lazy-loaded routes across all views/layouts, `@layer components`-scoped Tailwind v4 Bento utilities (`0px` overflow from `360px` phones to wide desktops), shimmer `<BentoSkeleton />` loaders, and 10 accent themes + Live Theme Playground (`/app/playground`).

### 🏨 Executive Suite — Lodge & Guest House POS (`/app/pos`, `/app/rooms`, `/app/staff`)
- **Walk-In Front Office POS (`/app/pos`):** Pick check-in/out dates → live overlap-filtered room picker → capture guest name, phone & NRC/Passport → collect Cash, Bank Transfer, Card, or MoMo → print a live scannable QR stay receipt (branded with the lodge's custom logo when enabled).
- **Dedicated Owner Executive vs. Front-Desk Staff Dashboards (`/app`):** Lodge owners see a private **Owner Executive Dashboard** (`HospitalityDashboard.vue`) with clickable KPI cards (**Occupancy Tonight**, **ADR**, **RevPAR**, **Collected Today**), payment-method splits, and multi-staff **Daily Shift Cash-Up**, while front-desk staff see their operational **Front-Desk Shift Workspace** (`StaffHospitalityDashboard.vue`) with zero exposure to owner financials.
- **2.5D Isometric Lodge Compound Map & 14-Day Booking Tape Chart (`/app/rooms`):** Switch between an interactive **2.5D Isometric Compound Map** (`LodgeCompoundMap.vue` — Chalets, Suites, Apartments & Reception walkways), a **14-Day Drag-to-Book Availability Tape Chart** (`LodgeTapeChart.vue`), and the **Quick Housekeeping Card Grid**.
- **3-Role Anti-Leakage Staff Accountability Hub (`/app/staff`, Owner-Only):** Authorize **Receptionists** (rack-rate locked), **Lodge Managers** (custom/corporate discount override authority), and **Housekeeping** (zero-finance, zero-guest-PII access restricted strictly to `/app/rooms` & `/app/maintenance` at router, API, and PostgreSQL RLS levels). Includes **1-Click WhatsApp `?staffInvite` Onboarding Links**, live per-staff Cash/MoMo shift totals, **Inspect Shift Audit Drawer**, 3-role promotion modal, safe delete with `Suspend Instead`, and a **Visual 4-Column RLS Role Permissions Matrix (`OWN | MGR | REC | HSK`)**.

### 🎓 Student & Tenant Resident Portal (`/tenant`)
- **Live Rent Balance & Due Dates:** Assigned room/bed details, balance due, overdue status, and live **Check Status** refresh on `/account-pending` if waiting for landlord assignment.
- **Transparent MoMo Checkout (`/tenant/checkout`):** MTN MoMo, Airtel Money, and Zamtel Kwacha STK push with honest `PAYMENTS_ENABLED=false` pre-activation handling.
- **Verifiable Digital Receipts & Maintenance:** Downloadable/printable QR vouchers (`/verify/:token`), lease rules, and maintenance ticket submission.

---

## 📁 Repository Structure

```
PandaStay/
├── .github/workflows/ci.yml           # Node 22 CI pipeline (10 automated suites + Vite build)
├── Docs/
│   ├── API.md                         # REST API, Webhook, Cron, /api/stays & /api/admin Reference (v3.2)
│   ├── ARCHITECTURE.md                # ADRs, Tri-Portal Topology, RLS Matrix & Audit History (v3.2)
│   ├── SRS.md                         # IEEE-830 Software Requirements Specification (v3.1)
│   └── screenshots/                   # Application screenshots for README
├── Design.md                          # Tactile Bento Grid Design System & Tokens
├── PandaStays-Price-List.pdf          # Branded pure-vector A4 customer price list (Boarding ZMW)
├── PandaStays-Residential-Price-List.pdf # Branded pure-vector A4 price list (Residential Houses/Flats)
├── pandastays-web/
│   ├── api/
│   │   └── index.js                   # Vercel Serverless entry point (bodyParser: false for HMAC)
│   ├── server/                        # Express 5 API Gateway
│   │   ├── config/supabase.js         # Service-role & auth Supabase clients
│   │   ├── middleware/auth.js         # requireUser, requireLandlord (hold check), requirePropertyAccess, requireSuperAdmin
│   │   ├── routes/                    # payments.js, stays.js, webhooks.js, receipts.js, admin.js
│   │   ├── services/                  # lenco.js, reconciliation.js, alerts.js
│   │   ├── app.js                     # Serverless-ready Express app (Vercel CORS, /api/health, /api/stays, /api/internal/reconcile)
│   │   └── index.js                   # Standalone Node runner & fail-closed startup (Port 3001)
│   ├── src/
│   │   ├── components/                # BedGrid, LodgeCompoundMap, LodgeTapeChart, TourGuide, PlaygroundTutorialModal, ReceiptVoucher, Modals
│   │   ├── layouts/                   # AppLayout.vue, TenantLayout.vue, AdminLayout.vue
│   │   ├── lib/                       # auth, store, hospitalityEngine, lodgeMapLayout, lodgeTapeChart, staffAccountability, propertyBranding, businessCardEngine, tourGuide, billingEngine, leaseDepositEngine, referralEngine, adminUtils, playgroundEngine, pricingPlans, receiptPrinter, theme
│   │   ├── router/                    # Lazy-loaded Vue Router index.js & pure unit-tested guard.js
│   │   ├── services/                  # propertyService, tenantService, stayService, paymentService, billingService, reportService, adminService
│   │   └── views/                     # Landing, Legal, Landlord, HospitalityDashboard, StaffHospitalityDashboard, LodgePosDesk, LodgeRoomsBoard, StaffManagement, BusinessCardStudio, InteractivePlayground, Resident, Superadmin, /verify/:id
│   ├── supabase/
│   │   ├── migrations/
│   │   │   └── 20261212_production_baseline.sql  # Consolidated idempotent production baseline (17 tables + RLS)
│   │   ├── email-templates/           # 4 branded Supabase Auth HTML templates (Confirm, Magic Link, Reset, Change Email)
│   │   ├── README.md                  # Safe live migration guide & reset warnings
│   │   └── schema.reset.sql           # DESTRUCTIVE local/throwaway reset only
│   ├── scripts/                       # 10 automated test suites + pure-vector PDF generators
│   ├── package.json                   # Node 22.x engine, start/dev/server/build/test scripts
│   └── vercel.json                    # Full-stack Vercel rewrites (/api/* -> /api/index.js, SPA -> /index.html)
└── README.md                          # Master repository documentation
```

---

## ⚡ Tech Stack & Production Infrastructure

| Layer | Technology | Version / Provider | Purpose |
| :--- | :--- | :--- | :--- |
| **Domain & DNS** | **Cloudflare** | `pandastays.net` | At-cost `.net` DNS (grey cloud for Vercel), free Email Routing (`support@` / `zakir@`) |
| **Hosting** | **Vercel (Full-Stack)** | Node `22.x` | Vue 3 SPA + Express 5 Serverless API (`/api/index.js`) on one domain |
| **Auth Email** | **Resend Custom SMTP** | `noreply@pandastays.net` | Branded Supabase Auth confirmation, magic link & password reset emails |
| **Frontend** | **Vue 3 + Vue Router** | `v3.5` / `v4.6` | Lazy-loaded Composition API SPA with Tri-Portal route & hold guards |
| **Build & Style** | **Vite 8 + Tailwind CSS v4** | `v8.2` / `v4.3` | Fast HMR, `@layer components` Tactile Bento Grid, shimmer skeletons |
| **Backend Gateway** | **Express 5** | `v5.2` | Service-role API, Lenco webhooks, cron reconciliation, `/api/admin/*` |
| **Database & Auth** | **Supabase (PostgreSQL)** | Cloud | Auth, cycle-free multi-tenant RLS, `security_invoker` FIFO views, triggers |
| **Payment Rail** | **Lenco API v2** | `v2` | MTN MoMo, Airtel Money, Zamtel Kwacha STK push & webhooks |
| **QR & PDFs** | **qrcode + Playwright** | `v1.5` | Offline-scannable SVG QR receipts & pure-vector A4 price list PDF |

---

## 🚀 Quick Start & Local Development

### 1. Prerequisites
- **Node.js `22.x`** (`node -v`)
- **npm `>=10.0.0`**
- A **Supabase** project with Custom SMTP (Resend recommended)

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
# Optional: leave unset on Vercel full-stack deploys (defaults to same-origin /api)

# Backend
# NODE_ENV=production           # set automatically on Vercel
PORT=3001
ALLOWED_ORIGINS=https://pandastays.net,https://www.pandastays.net
SUPABASE_SERVICE_ROLE_KEY=your-supabase-service-role-key
PAYMENTS_ENABLED=false          # flip to true when live Lenco keys arrive
LENCO_SECRET_KEY=your-lenco-api-secret
LENCO_MOCK=false
LENCO_API_BASE=https://api.lenco.co/access/v2
LENCO_FEE_BEARER=customer       # tenant pays collection fee
CRON_SECRET=                    # Bearer token for /api/internal/reconcile once Lenco is live
ALERT_WEBHOOK_URL=              # Slack/Discord webhook for needs_review alerts
```

### 3. Database Migration (Live Production)
> ⚠️ **Live database:** Only apply files from `pandastays-web/supabase/migrations/` in filename order (see [`pandastays-web/supabase/README.md`](pandastays-web/supabase/README.md)). Never run `schema.reset.sql` on live data.

1. Apply `pandastays-web/supabase/migrations/20261212_production_baseline.sql` in the Supabase SQL Editor.
2. Promote your founder account to Superadmin:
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

## 🧪 Automated Test & Verification Suites (365 Checks)

Run all 10 automated suites at once:
```bash
cd pandastays-web
npm test
```

| Command | Checks | What It Verifies |
| :--- | :---: | :--- |
| `npm run test:security` | 6 | Fail-closed startup, HMAC-SHA512 webhook buffers, receipt status, method allow-list, `MANUAL-` prefix, baseline SQL |
| `npm run test:round4` | 9 | Webhook signature rejection/acceptance, payment method validation, reference sanitization |
| `npm run test:round5` | 38 | `vercel.json` + `api/index.js` `bodyParser: false`, fabricated data audit, role guard isolation, `link_tenant_profile`, alerts |
| `npm run test:round6` | 25 | Demo string removal, property onboarding & multi-property, legal routes, `PAYMENTS_ENABLED=false` boot, `/api/health`, `/api/internal/reconcile` |
| `npm run test:billing` | 26 | FIFO multi-month allocation, off-by-one due dates, failed/pending isolation, fees, `wa.me` links, baseline SQL |
| `npm run test:superadmin` | 43 | `/admin` isolation, landlord hold enforcement, agent payouts & post-signup attribution, 30-day trial radar, 5-step workspace inspector, SaaS receipts & 6-month profit cockpit |
| `npm run test:leases` | 35 | Lease renewal/end date math, dynamic semester labels, deposit escrow & deduction validation, lazy route code-splitting |
| `npm run test:e2e` | 13 | Zambian phone normalization, mock MoMo collection, tampered webhook rejection, QR receipt & DOM XSS escaping |
| `npm run test:workflows` | 28 | Universal property mode, 10-province Zambia picker, referrals (15% × 3 mo), utility charges, tenant CRUD/vacate, Theme Studio Playground & Spotlight TourGuide |
| `npm run test:hospitality` | 142 | Overlap prevention, ADR/RevPAR/staff cash-up, 2.5D Isometric Compound Map, 14-Day Tape Chart, 3-role Staff Accountability (`Receptionist` / `Manager` / `Housekeeping`) & Permissions Matrix, custom receipt logos & Business Card Studio |
| `npm run build` | — | Full Vite production bundle compilation |

---

## 📚 Documentation Index

- 📄 [**Software Requirements Specification (SRS)**](Docs/SRS.md)
- 🔌 [**API & Webhook Specification (v3.2)**](Docs/API.md)
- 🏗️ [**Architecture & Security Specification (v3.2)**](Docs/ARCHITECTURE.md)
- 🗄️ [**Supabase Migration & Email Template Guide**](pandastays-web/supabase/README.md)
- 🎨 [**Tactile Bento Design System**](Design.md)
- 💼 [**Official Customer Price List PDF**](PandaStays-Price-List.pdf)

---

## 📄 License
Private & Proprietary — Developed for PandaStays Housing Solutions. All rights reserved.
