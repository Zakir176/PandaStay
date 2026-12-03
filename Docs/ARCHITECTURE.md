# PandaStays Architecture & Security Specification

**Document Version:** 2.0.0 (Go-Live & Superadmin Release)  
**Standard:** C4 Model / ISO 27001 Security Architecture Guidelines  
**Status:** Production-Hardened (142 Automated Tests Passing)  
**Security Classification:** Confidential / Proprietary

---

## 1. Architectural Philosophy & Core Decisions (ADRs)

PandaStays is engineered for the Zambian student boarding house ecosystem (UNZA, CBU, and surrounding private hostels). Seven architectural decisions govern the platform:

### ADR-1: The Bed-Space as the Atomic Rentable Unit
Zambian boarding houses lease **individual bed-spaces** inside shared rooms (2–8 beds per room). Every tenancy, monthly rent charge, payment, reservation, maintenance report, and reminder is anchored to `bed_spaces.id`.

### ADR-2: PostgreSQL Row-Level Security (RLS) for Kernel-Level Multi-Tenancy
Multi-tenant isolation is enforced inside PostgreSQL via RLS policies tied to `auth.uid()`. Landlords can only query properties, rooms, beds, tenancies, charges, and payments they own; students can only read their own tenancy, charges, receipts, and reports.

### ADR-3: Hybrid Edge SPA + Privileged Express API Gateway
The Vue 3 SPA runs on Vercel using the Supabase anon key under strict RLS. Privileged operations — Mobile Money STK pushes, HMAC-SHA512 webhook ingestion, manual payment ledger writes, background reconciliation, and cross-tenant Superadmin operations — execute exclusively through the Express 5 backend (`pandastays-web/server/`) using `SUPABASE_SERVICE_ROLE_KEY`.

### ADR-4: Tenant-Paid Collection Fees & Sub-Account Readiness
Mobile Money collection fees default to `LENCO_FEE_BEARER=customer` (borne by the paying student and displayed transparently on checkout), while the exact agreed monthly rent is credited to the ledger. Each landlord carries a protected `lenco_subaccount_id` assignable only by Superadmin.

### ADR-5: Unguessable Cryptographic Tokens for Public Receipt Verification
Every payment receives a random UUID v4 `verification_token`. `/verify/:token` resolves receipts publicly without authentication while masking payer names strictly to initials (e.g., `K. M. B.`) and HTML-escaping all rendered receipt values against DOM XSS.

### ADR-6: Deterministic FIFO Monthly Billing Engine (`rent_charges`)
Monthly rent obligations live in `public.rent_charges` (one non-voided charge per tenancy per month, soft-voidable only — never hard-deleted). The `security_invoker = true` views `rent_charge_balances` and `tenancy_billing_summary` allocate **only `status = 'success'` payments** FIFO against oldest charges first, using exact date boundaries (`CURRENT_DATE > due_date` is overdue; the due date itself is not overdue yet). Failed/pending payments never reduce balances, and `needs_review` payments surface as **Under review**.

### ADR-7: Tri-Portal Isolation & Superadmin Authority with Student Safety Shield
Platform administration (`/admin/*`) is verified strictly against `public.platform_admins` (zero client write grants; never derived from editable `user_metadata`). Superadmins can place unpaid landlord accounts `on_hold` or `suspended`, enforced simultaneously by Vue Router (`guard.js` -> `/account-held`) and backend `requireLandlord` (`403 ACCOUNT_ON_HOLD`). Existing student tenants retain read-only access to their already-paid QR receipts (**Student Safety Shield**).

---

## 2. Tri-Portal System Topology

```mermaid
flowchart TD
  Public["Public Site (/ , /privacy , /terms , /contact , /verify/:token)"]
  Public --> Admin["Superadmin Command Center (/admin/*)\nLayout: AdminLayout.vue\nAuth: public.platform_admins"]
  Public --> Landlord["Landlord Portal (/app/*)\nLayout: AppLayout.vue\nAuth: public.landlords (account_status = active)"]
  Public --> Held["Account Held Notice (/account-held)\nHeld / Suspended Landlords"]
  Public --> Tenant["Student Resident Portal (/tenant/*)\nLayout: TenantLayout.vue\nAuth: public.tenants"]
  Admin -->|Bearer JWT| AdminAPI["Express /api/admin/* (requireSuperAdmin)"]
  Landlord -->|Anon + RLS| Supabase[(Supabase PostgreSQL + RLS)]
  Landlord -->|Bearer JWT| PayAPI["Express /api/payments/* (requireLandlord)"]
  Tenant -->|Anon + RLS| Supabase
  Tenant -->|Bearer JWT| PayAPI
  AdminAPI -->|service_role| Supabase
  PayAPI -->|service_role| Supabase
  PayAPI <-->|HTTPS + HMAC-SHA512| Lenco["Lenco Payment Gateway (MTN / Airtel / Zamtel)"]
```

---

## 3. Relational Data Model & Migrations

Live databases **only** apply sequential files from `pandastays-web/supabase/migrations/` (never `schema.reset.sql`):

1. `20261020_security_round_3.sql` — Confirmation-gated tenant linking, receipt verification tokens, unique gateway references.
2. `20261021_security_round_4.sql` — Table-level `REVOKE UPDATE` + column-level grants on `landlords`/`tenants`, `needs_review` payment status, multi-landlord tenant linking.
3. `20261022_security_round_5.sql` — Hardened `link_tenant_profile()` to claim only unlinked (`auth_user_id IS NULL`) rows.
4. `20261202_billing_monthly.sql` — `rent_charges` table, `rent_charge_balances` & `tenancy_billing_summary` (`security_invoker = true`) FIFO views, `generate_monthly_rent_charges()` RPC.
5. `20261203_reservations_and_reminders.sql` — Persistent reservation columns on `bed_spaces` (`reserved_by_name`, `reserved_by_phone`, `reservation_notes`, `reserved_at`, `reserved_until`) and `reminder_log_landlord_insert` policy.
6. `20261204_superadmin_subscriptions.sql` — `platform_admins`, landlord subscription/hold columns (`account_status`, `hold_reason`, `held_at`, `subscription_plan`, `monthly_subscription_fee`, `subscription_paid_until`), `landlord_subscription_payments`, and `admin_audit_log`.

---

## 4. Row-Level Security (RLS) Policy Matrix

| Table / View | Operation | Role | Enforcement Mechanism |
| :--- | :--- | :--- | :--- |
| `platform_admins` | `SELECT` | Authenticated | `user_id = auth.uid()` or email match. **Zero** client INSERT/UPDATE/DELETE grants. |
| `landlords` | `SELECT` | Landlord | `id = auth.uid()` |
| `landlords` | `UPDATE` | Landlord | Column-level grant strictly limited to `(name, phone, whatsapp_reminder_days_before)`. Cannot self-edit `account_status`, `subscription_*`, or `lenco_subaccount_id`. |
| `properties` | `ALL` | Landlord | `landlord_id = auth.uid()` (multi-property supported) |
| `rooms` | `ALL` | Landlord | Ownership join through `properties.landlord_id = auth.uid()` |
| `bed_spaces` | `ALL` / `SELECT` | Landlord / Tenant | Landlord full CRUD via property chain; tenant read-only for own allocated bed. |
| `tenants` | `SELECT` / `INSERT` / `UPDATE` | Landlord / Tenant | Landlord scoped by property; tenant updates restricted to profile/emergency contact columns. |
| `tenancies` | `ALL` / `SELECT` | Landlord / Tenant | Scoped via property chain (landlord) or `tenants.auth_user_id = auth.uid()` (tenant). |
| `rent_charges` | `SELECT, INSERT, UPDATE` | Landlord / Tenant | Landlord full billing management (no DELETE — soft void via `voided_at`); tenant read-only on own charges. |
| `rent_charge_balances` & `tenancy_billing_summary` | `SELECT` | Authenticated | `WITH (security_invoker = true)` — inherits caller RLS automatically. |
| `payments` | `SELECT` | Landlord / Tenant | Read-only for clients; all writes revoked from `anon`/`authenticated` and routed through Express service-role. |
| `reports` | `ALL` / `SELECT, INSERT` | Landlord / Tenant | Landlord manages property tickets; tenant reads/submits own tickets. |
| `reminder_log` | `SELECT, INSERT` | Landlord | Scoped via tenancy -> property ownership chain. |
| `landlord_subscription_payments` | `SELECT` | Landlord | `landlord_id = auth.uid()`. Writes strictly via `/api/admin/*` (`service_role`). |
| `admin_audit_log` | None (Client) | Backend Only | `REVOKE ALL` from `anon` and `authenticated`; written & queried exclusively via `/api/admin/*`. |

---

## 5. Security Hardening & Verification History

| Audit / Milestone | Key Controls Hardened & Verified | Test Suite |
| :--- | :--- | :--- |
| **Rounds 1–3** | Sub-account isolation, UUID v4 receipt tokens, fail-closed startup, Helmet/CORS/rate-limiting, confirmation-gated tenant linking. | `npm run test:security` (6 checks) |
| **Round 4** | Constant-time HMAC-SHA512 webhook verification (`SHA256(secret)` key), table-level `REVOKE UPDATE` + column grants, `MANUAL-` ref prefixing, payment method allow-list, `needs_review` status. | `npm run test:round4` (9 checks) |
| **Round 5** | Eliminated fabricated fallback data, strict `null` pending role (`/account-pending`) never trusting `user_metadata.role`, `link_tenant_profile()` unlinked-only guard, `ALERT_WEBHOOK_URL` operator alerts, destructive `schema.reset.sql` isolation. | `npm run test:round5` (37 checks) |
| **Round 6 / Go-Live** | Zero demo strings in operational views, brand-new landlord `CreatePropertyModal` + multi-property switcher, `PAYMENTS_ENABLED=false` review mode, public `/privacy`, `/terms`, `/contact` pages, DOM XSS escaping in `receiptPrinter.js`, Node 22 CI. | `npm run test:round6` (23 checks) & `test:e2e` (13 checks) |
| **Phase 2 (Billing & Ops)** | Monthly `rent_charges` FIFO allocation, off-by-one due-date verification, failed/pending payment isolation, tenant-paid collection fee breakdown, one-tap `wa.me` WhatsApp reminders + `reminder_log`, persistent DB bed reservations. | `npm run test:billing` (26 checks) |
| **Superadmin Command Center** | Database-verified `platform_admins`, `/api/admin/*` service-role endpoints, landlord account hold enforcement (`guard.js` + `requireLandlord`), Student Safety Shield, landlord subscription ledger + CSV export, `needs_review` radar, immutable `admin_audit_log`. | `npm run test:superadmin` (28 checks) |

**Total Automated Regression Coverage:** **142 / 142 checks passing** via `npm test` and enforced in GitHub Actions (`.github/workflows/ci.yml` on Node 22).
