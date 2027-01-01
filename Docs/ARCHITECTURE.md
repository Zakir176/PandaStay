# PandaStays Architecture & Security Specification

**Document Version:** 3.2.0 (3-Tier Staff RBAC, Owner/Staff Dashboards, Custom Branding, Business Card Studio & Founder Profit Cockpit)  
**Production Domain:** `https://pandastays.net`  
**Standard:** C4 Model / ISO 27001 Security Architecture Guidelines  
**Status:** Production-Hardened (Automated Regression Suites Passing)  
**Security Classification:** Confidential / Proprietary

---

## 1. Architectural Philosophy & Core Decisions (ADRs)

PandaStays is engineered for **Property, Boarding House & Lodge Operations** across all of Zambia. Eleven architectural decisions govern the platform:

### ADR-1: Universal Property Mode (`boarding_house` | `residential` | `hospitality`)
One adaptive codebase powers three operational modes via `properties.property_type` and `src/lib/propertyTerminology.js`:
- **Basic Suite (`boarding_house` | `residential`):** Bed-space and whole-unit inventory anchored to `bed_spaces.id` and `tenancies.id` with FIFO monthly billing (`rent_charges`), utility charges, lease renewals, and deposit escrow.
- **Executive Suite (`hospitality`):** Nightly Lodges, Guest Houses & Serviced Apartments anchored to `rooms` (`room_category`, `nightly_rate`, `housekeeping_status`) and `stays` with walk-in Front Office POS, overlap prevention, anti-leakage receptionist logins (`property_staff`), **dedicated Owner Executive (`HospitalityDashboard.vue`) vs. Front-Desk Staff (`StaffHospitalityDashboard.vue`) dashboards**, a **2.5D Interactive Isometric Compound Map** (`LodgeCompoundMap.vue` + `lodgeMapLayout.js`), daily shift cash-ups, and ADR/RevPAR telemetry.

### ADR-2: Cycle-Free PostgreSQL Row-Level Security (RLS) for Kernel-Level Multi-Tenancy
Multi-tenant isolation is enforced inside PostgreSQL via cycle-free RLS policies backed by `SECURITY DEFINER` scope helper functions (`my_landlord_*_ids()`, `my_tenant_*_ids()`) keyed strictly to `auth.uid()`. Unauthenticated (`anon`) privileges are revoked across all operational tables. Landlords can only query/modify properties, rooms, beds, tenancies, charges, and payments they own; students can only read their own tenancy, property/room metadata, charges, receipts, and reports.

### ADR-3: All-in-One Vercel Full-Stack Deployment (Vue 3 SPA + Express 5 Serverless API)
The Vue 3 SPA (`dist/`, lazy-loaded across 28 route chunks) and the Express 5 API (`server/app.js` wrapped by `api/index.js` with `bodyParser: false` to preserve raw webhook bytes) deploy together on **Vercel** at `https://pandastays.net`. Frontend requests default to same-origin `/api`, eliminating cross-domain CORS friction while still supporting standalone Node execution (`npm run server` / `npm start`) for local dev or dedicated servers.

### ADR-4: Tenant-Paid Collection Fees & Sub-Account Readiness
Mobile Money collection fees default to `LENCO_FEE_BEARER=customer`, while the agreed monthly rent is credited to the ledger. Each landlord carries a protected `lenco_subaccount_id` assignable only by Superadmin.

### ADR-5: Unguessable Cryptographic Tokens for Public Receipt Verification
Every payment receives a random UUID v4 `verification_token`. `/verify/:token` resolves receipts publicly without authentication while masking payer names strictly to initials (e.g., `K. M. B.`) and HTML-escaping all rendered receipt values against DOM XSS.

### ADR-6: Deterministic FIFO Monthly Billing Engine (`rent_charges`) & Real Deposit Escrow
Monthly rent obligations live in `public.rent_charges` (one non-voided charge per tenancy per month, soft-voidable only — never hard-deleted). The `security_invoker = true` views `rent_charge_balances` and `tenancy_billing_summary` allocate **only `status = 'success'` payments** FIFO against oldest charges first, using exact date boundaries (`CURRENT_DATE > due_date` is overdue). Lease renewals, move-out terminations, security deposits, itemized deductions, and refunds persist directly on `public.tenancies` and are validated by pure unit-tested `src/lib/leaseDepositEngine.js`.

### ADR-7: Tri-Portal Isolation & Superadmin Authority with Student Safety Shield
Platform administration (`/admin/*`) is verified strictly against `public.platform_admins` (zero client write grants; never derived from editable `user_metadata`). Superadmins assign `pilot_free` (First Month Free) or **Bronze / Silver / Gold / Platinum** subscription tiers and can place unpaid landlord accounts `on_hold` or `suspended`, enforced simultaneously by Vue Router (`guard.js` -> `/account-held`) and backend `requireLandlord` (`403 ACCOUNT_ON_HOLD`). Existing student tenants retain read-only access to their already-paid QR receipts (**Student Safety Shield**).

### ADR-8: Domain-Authenticated Email Infrastructure (Cloudflare + Resend)
`pandastays.net` DNS is managed on **Cloudflare** (grey-cloud DNS-only CNAMEs for Vercel auto-SSL + Cloudflare Email Routing forwarding `support@pandastays.net` and `zakir@pandastays.net` to a dedicated business inbox). Supabase Auth sends branded HTML confirmation, magic link, and password-reset emails via **Resend Custom SMTP** (`noreply@pandastays.net`, DKIM/SPF verified) — eliminating built-in rate limits and SMTP IP blocks.

### ADR-9: Anti-Leakage Hospitality POS, Owner/Staff Dashboard Isolation, 3-Tier Staff RBAC & Unified Ledger
`public.payments` enforces `((tenancy_id IS NOT NULL)::int + (stay_id IS NOT NULL)::int = 1)` and stamps `recorded_by = auth.uid()` on every server-mediated write (`REVOKE INSERT, UPDATE, DELETE` from `authenticated`). Dedicated UI views (`HospitalityDashboard.vue` for owners vs. `StaffHospitalityDashboard.vue` for front-desk staff) isolate owner ADR/RevPAR/revenue metrics, while `public.property_staff` enforces three granular roles:
- **`receptionist`:** Rack-rate locked front-desk POS check-ins/outs, QR receipts, and housekeeping.
- **`manager`:** Full front-desk POS plus authority to approve custom or corporate nightly rate discounts.
- **`housekeeping`:** Zero-finance, zero-PII isolation (`my_frontdesk_staff_property_ids()` excludes `housekeeping` from `stays` and `payments` RLS, Express `/api/stays` blocks financial/POS endpoints with `403`, and `guard.js` restricts navigation strictly to `/app/rooms` and `/app/maintenance`).

### ADR-10: Landlord-Gated Interactive Live Playground & Spotlight User Guide
The zero-DB Interactive Playground (`/app/playground`) is gated behind `meta: { role: 'landlord', ownerOnly: true }` with a 5-step animated setup tutorial (`PlaygroundTutorialModal.vue`), complemented across the live portals by an adaptive Spotlight Onboarding User Guide (`TourGuide.vue` + `tourGuide.js`) tailored per user role and property mode.

### ADR-11: XSS-Safe Custom Property Branding & Client-Side 300-DPI Business Card Studio
Properties store `logo_url`, `use_custom_receipt_logo`, and `business_card_config` directly on `public.properties`. Uploaded logos are rasterized client-side via HTML5 `<canvas>` (`compressImageFileToLogoDataUrl`) and strictly validated (`isSafeLogoUrl` blocks `javascript:`, `http:`, and raw `data:image/svg+xml` script vectors) before appearing on digital vouchers, printed PDFs, public `/verify/:token` certificates, or the owner-only **Business Card Studio** (`/app/business-cards`, exporting 300-DPI softcopy PNGs and A4 8-up trim-mark print sheets).

---

## 2. Tri-Portal System Topology

```mermaid
flowchart TD
  Public["Public Site (https://pandastays.net)\n/ , /privacy , /terms , /contact , /verify/:token"]
  Public --> Admin["Superadmin Command Center (/admin/*)\nLayout: AdminLayout.vue\nAuth: public.platform_admins"]
  Public --> Landlord["Landlord Portal (/app/*)\nLayout: AppLayout.vue\nAuth: public.landlords (account_status = active)"]
  Public --> Held["Account Held Notice (/account-held)\nHeld / Suspended Landlords"]
  Public --> Pending["Account Pending (/account-pending)\nLive Check Status -> link_tenant_profile()"]
  Public --> Tenant["Student Resident Portal (/tenant/*)\nLayout: TenantLayout.vue\nAuth: public.tenants"]
  Admin -->|Same-Origin Bearer JWT| AdminAPI["Vercel Serverless /api/admin/* (requireSuperAdmin)"]
  Landlord -->|Anon + Cycle-Free RLS| Supabase[(Supabase PostgreSQL + RLS)]
  Landlord -->|Same-Origin Bearer JWT| PayAPI["Vercel Serverless /api/payments/* (requireLandlord)"]
  Tenant -->|Anon + Cycle-Free RLS| Supabase
  Tenant -->|Same-Origin Bearer JWT| PayAPI
  AdminAPI -->|service_role| Supabase
  PayAPI -->|service_role| Supabase
  PayAPI <-->|HTTPS + HMAC-SHA512| Lenco["Lenco Payment Gateway (MTN / Airtel / Zamtel)"]
  Supabase -->|Resend Custom SMTP| Email["Branded Auth Emails (noreply@pandastays.net)"]
```

---

## 3. Relational Data Model & Consolidated Migration

Live databases **only** apply sequential files from `pandastays-web/supabase/migrations/` (never `schema.reset.sql`):

1. **`20261212_production_baseline.sql`** *(Unified Self-Contained Baseline — 17 Tables)* — Single idempotent baseline containing:
   - Universal + Executive property mode (`boarding_house`, `residential`, `hospitality`), custom property branding (`logo_url`, `use_custom_receipt_logo`, `business_card_config`), lodge room columns (`room_category`, `nightly_rate`, `housekeeping_status`), `property_staff` (`receptionist` | `manager` | `housekeeping` + `link_staff_profile()`), `stays` (with `prevent_stay_date_overlap()` and `enforce_stay_anti_leakage()` triggers), and unified `payments` (`tenancy_id` XOR `stay_id`, `recorded_by`, QR `verification_token`, `needs_review`).
   - `rent_charges` table (with `charge_type` utility categories), `rent_charge_balances` & `tenancy_billing_summary` (`security_invoker = true`) FIFO views, and `generate_monthly_rent_charges()` RPC.
   - Persistent `bed_spaces` reservation columns (`reserved_by_name`, `reserved_by_phone`, `reservation_notes`, `reserved_at`, `reserved_until`).
   - Lease lifecycle & deposit escrow columns on `tenancies`.
   - Superadmin tables (`platform_admins`, `landlord_subscription_payments`, `admin_audit_log`, `sales_agents`, `sales_agent_payouts`), landlord hold/subscription columns, and Dual-Tier + Lodge Bronze–Platinum pricing tier constraints.
   - Auth triggers (`handle_new_landlord` with staff guard, `link_tenant_on_confirm`, `link_staff_on_confirm`, unlinked-only `link_tenant_profile()` & `link_staff_profile()`).
   - Strict cycle-free multi-tenant RLS lockdown (`my_landlord_*_ids()`, `my_staff_property_ids()`, `my_frontdesk_staff_property_ids()`, `my_tenant_*_ids()`) and full `anon` privilege revocation.

---

## 4. Row-Level Security (RLS) Policy Matrix

| Table / View | Operation | Role | Enforcement Mechanism |
| :--- | :--- | :--- | :--- |
| *All Operational Tables* | `ALL` | `anon` | **Revoked completely** (`REVOKE ALL ... FROM anon`). Public receipt checks go strictly through `/api/receipts/verify/:token`. |
| `platform_admins` | `SELECT` | Authenticated | `user_id = auth.uid()` or email match. **Zero** client INSERT/UPDATE/DELETE grants. |
| `landlords` | `SELECT, INSERT, UPDATE` | Landlord | `id = auth.uid()`. Column-level `UPDATE` strictly limited to `(name, phone, whatsapp_reminder_days_before)`. |
| `properties` | `ALL` / `SELECT` | Landlord / Tenant | Landlord: `landlord_id = auth.uid()`. Tenant: read-only via `my_tenant_property_ids()`. |
| `rooms` | `ALL` / `SELECT` | Landlord / Tenant | Landlord: `my_landlord_property_ids()`. Tenant: read-only via `my_tenant_room_ids()`. |
| `bed_spaces` | `ALL` / `SELECT` | Landlord / Tenant | Landlord: `my_landlord_room_ids()`. Tenant: read-only via `my_tenant_bed_ids()`. |
| `tenants` | `SELECT, INSERT, UPDATE` | Landlord / Tenant | Landlord: `my_landlord_tenant_ids()` + verified landlord insert check. Tenant: own row only, column-limited `UPDATE`. |
| `tenancies` | `ALL` / `SELECT` | Landlord / Tenant | Landlord: `my_landlord_bed_ids()`. Tenant: `my_tenant_ids()`. |
| `rent_charges` | `SELECT, INSERT, UPDATE` | Landlord / Tenant | Landlord: `my_landlord_tenancy_ids()` (soft-void only; no DELETE). Tenant: read-only via `my_tenant_tenancy_ids()`. |
| `rent_charge_balances` & `tenancy_billing_summary` | `SELECT` | Authenticated | `WITH (security_invoker = true)` — inherits caller RLS automatically. |
| `property_staff` | `ALL` / `SELECT` | Landlord / Staff | Owner: full CRUD on own property staff. Staff: `SELECT` own row only (`auth_user_id = auth.uid()`). |
| `stays` | `ALL` / `SELECT, INSERT, UPDATE` | Landlord / Front-Desk Staff | Owner: full control. Front-desk staff (`receptionist` \| `manager` via `my_frontdesk_staff_property_ids()`): `SELECT`, `INSERT`, check-out `UPDATE` only (`housekeeping` has zero access). |
| `payments` | `SELECT` | Landlord / Front-Desk Staff / Tenant | Client read-only (`my_landlord_tenancy_ids()` OR `my_landlord_stay_ids()` / `my_staff_stay_ids()` / `my_tenant_tenancy_ids()`; `housekeeping` excluded); all writes via Express `service_role`. |
| `sales_agents` & `sales_agent_payouts` | None (Client) | Backend Only | `REVOKE ALL` from `anon` and `authenticated`; Superadmin `/api/admin/referrals/*` `service_role` only. |
| `reports` | `ALL` / `SELECT, INSERT` | Landlord / Tenant | Landlord: `my_landlord_property_ids()`. Tenant: `my_tenant_ids()`. |
| `reminder_log` | `SELECT, INSERT` | Landlord | `my_landlord_tenancy_ids()`. |
| `landlord_subscription_payments` | `SELECT` | Landlord | `landlord_id = auth.uid()`. Writes strictly via `/api/admin/*`. |
| `admin_audit_log` | None (Client) | Backend Only | `REVOKE ALL` from `anon` and `authenticated`; backend `service_role` only. |

---

## 5. Security Hardening & Verification History

| Audit / Milestone | Key Controls Hardened & Verified | Test Suite |
| :--- | :--- | :--- |
| **Rounds 1–3** | Sub-account isolation, UUID v4 receipt tokens, fail-closed startup, Helmet/CORS/rate-limiting, confirmation-gated tenant linking. | `npm run test:security` (6 checks) |
| **Round 4** | Constant-time HMAC-SHA512 webhook verification (`SHA256(secret)` key), table-level `REVOKE UPDATE` + column grants, `MANUAL-` ref prefixing, payment method allow-list, `needs_review` status. | `npm run test:round4` (9 checks) |
| **Round 5** | Vercel `api/index.js` (`bodyParser: false`), eliminated fabricated fallback data, strict `null` pending role (`/account-pending`), `link_tenant_profile()` unlinked-only guard, `ALERT_WEBHOOK_URL` alerts, destructive `schema.reset.sql` isolation. | `npm run test:round5` (38 checks) |
| **Round 6 / Go-Live** | Zero demo strings in operational views, brand-new landlord `CreatePropertyModal` + multi-property switcher, `PAYMENTS_ENABLED=false`, `/api/health`, fail-closed `/api/internal/reconcile`, public legal pages, DOM XSS escaping in `receiptPrinter.js`, Node 22 CI. | `npm run test:round6` (25 checks) & `test:e2e` (13 checks) |
| **Phase 2 (Billing & Ops)** | Monthly `rent_charges` FIFO allocation, off-by-one due-date verification, failed/pending isolation, tenant-paid fee display, one-tap `wa.me` reminders + `reminder_log`, persistent bed reservations. | `npm run test:billing` (26 checks) |
| **Superadmin Command Center** | Database-verified `platform_admins`, `/api/admin/*`, Bronze–Platinum Boarding/Rental/Lodge tiers, landlord hold enforcement, agent payouts (`sales_agent_payouts`) & post-signup attribution, 30-day free trial radar, 5-step workspace inspector, SaaS PDF receipts, 6-month Founder Net Profit cockpit, immutable `admin_audit_log`. | `npm run test:superadmin` (43 checks) |
| **Track 3 (Leases, Escrow & Perf)** | Pure-tested lease renewal/end math, dynamic semesters, real deposit escrow & deduction persistence, lazy-loaded Vue route chunks, live RLS lockdown & `on_auth_user_created` signup trigger. | `npm run test:leases` (35 checks) |
| **Universal Mode, Referrals & Tour** | Boarding vs Residential modes, 10-province cascading Zambia picker, 15% × 3-month Sales Agent tracking, optional utility billing, tenant CRUD/vacate, `/app/playground` Theme Studio + animated setup tutorial, adaptive Spotlight `TourGuide.vue`. | `npm run test:workflows` (28 checks) |
| **Executive Suite, Staff RBAC & Branding** | Hospitality POS, Owner Executive vs. Front-Desk Staff dashboards + clickable KPIs, 2.5D Isometric Compound Map, 14-Day Drag-to-Book Tape Chart, 3-role Staff Accountability (`receptionist` / `manager` / zero-PII `housekeeping`) + `?staffInvite` WhatsApp links + Permissions Matrix, XSS-safe custom receipt logos & 300-DPI Business Card Studio (`/app/business-cards`). | `npm run test:hospitality` (151 checks) |

**Total Automated Regression Coverage:** **10 automated suites passing** via `npm test` and enforced in GitHub Actions (`.github/workflows/ci.yml` on Node 22).
