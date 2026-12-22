# Software Requirements Specification (SRS)
## PandaStays: Zambian Boarding House, Residential Rental & Executive Lodge Management SaaS

**Document Version:** 3.1.0 (Universal Basic Suite + Executive Lodge POS & Owner/Staff Isolation Release)  
**Standard:** IEEE 830 / ISO/IEC/IEEE 29148 Compliant  
**Status:** Approved  
**Target Region:** Republic of Zambia (All 10 Provinces — Nationwide Boarding Houses, Standalone Rental Houses/Flats & Hospitality Lodges)  
**Security Classification:** Confidential / Proprietary  

---

## 1. Introduction

### 1.1 Purpose
This Software Requirements Specification (SRS) defines the complete functional, interface, performance, and security requirements for **PandaStays**, a multi-landlord, cloud-native Software-as-a-Service (SaaS) platform engineered specifically for the Zambian student private housing market.

### 1.2 Problem Statement & Industry Context
Zambian tertiary institutions (e.g., University of Zambia, Copperbelt University, Evelyn Hone College) experience severe on-campus student accommodation shortages, housing less than 20% of enrolled students. Private landlords convert residential properties into high-density boarding houses. Unlike standard residential tenancies where entire apartments or houses are leased, boarding houses lease **individual bed-spaces within shared multi-occupancy rooms** (typically 2 to 8 beds per room).

Historical management methods rely on physical counter books, paper cash receipts, and ad-hoc WhatsApp groups. This creates major operational vulnerabilities:
1. **Pervasive Rent Arrears:** Lack of automated payment reminders and difficulty tracking which specific student in a shared room has paid or is in arrears.
2. **Reconciliation Fraud & Disputes:** Cash handlers and manual bank transfers create reconciliation overhead, lost payment slips, and counterfeit payment claims.
3. **Delayed Maintenance:** Critical repairs (plumbing, electrical, security) lack structured priority triage, leading to property deterioration and tenant dissatisfaction.
4. **Sub-Account Segregation:** Landlords need direct payout routing into their designated mobile money or bank accounts without pooled intermediary risks.

### 1.3 Scope of the Product
PandaStays resolves these operational challenges by treating the **individual bed-space as the atomic rentable unit**. The platform provides:
- **Superadmin Command Center (`/admin`):** Founder-only platform oversight tracking monthly landlord subscription revenue, active vs. pilot subscriptions, total platform users (landlords + student tenants), registered boarding houses, tracked bed-spaces, platform GMV, landlord account hold/reactivation controls, Lenco sub-account assignment, `needs_review` payment radar, and an immutable audit log.
- **Landlord Operations Portal (`/app`):** Multi-property onboarding and switcher, visual architectural bed-grid floorplans, persistent bed reservations, monthly FIFO rent billing and overdue tracking, financial ledger with Mobile Money integration, tenant dossiers with NRC verification, one-tap WhatsApp reminders (`wa.me` + `reminder_log`), and a priority-ranked maintenance queue.
- **Student Resident Portal (`/tenant`):** Bed-space overview with live monthly balance and due dates, digital lease and house rules repository, Mobile Money (MTN MoMo, Airtel Money, Zamtel Kwacha) STK push checkout with transparent tenant-paid collection fee breakdown, instant cryptographically-verifiable digital receipts with QR codes, and maintenance ticket logging.
- **Public Verification & Compliance Pages:** Zero-auth QR receipt verification (`/verify/:token`) plus public `/privacy`, `/terms`, and `/contact` pages required for payment gateway approval.
- **Backend API Gateway & Webhook Service:** Privileged Express 5 service coordinating Lenco Mobile Money STK pushes, `PAYMENTS_ENABLED` review mode, HMAC-SHA512 webhook signature verification, background payment reconciliation, landlord hold enforcement, and `/api/admin/*` endpoints.

### 1.4 Definitions, Acronyms, and Abbreviations
| Term / Acronym | Definition |
| :--- | :--- |
| **Bed-Space** | The fundamental atomic rentable unit in the system. Represents a single physical bed within a shared room. |
| **Room** | A physical room inside a property, containing one or more bed-spaces up to its designated capacity. |
| **Property** | A physical student boarding house or private hostel facility owned by a landlord. |
| **Tenancy** | A legally binding contract linking a student tenant to a specific bed-space for a defined billing cycle and rate. |
| **Landlord** | A registered property owner or asset manager with administrative authority over properties, rooms, beds, and rent collections. |
| **Tenant** | A student resident occupying an allocated bed-space with access to payment portals and ticket submission. |
| **NRC** | National Registration Card — the official Zambian national identification document format (`123456/11/1`). |
| **ZMW / K** | Zambian Kwacha — the legal tender of Zambia. |
| **MoMo** | Mobile Money — digital payment rail provided by MTN, Airtel, and Zamtel. |
| **STK Push** | SIM Tool Kit Push — automated mobile prompt requesting the user to enter their Mobile Money PIN to authorize payment. |
| **RLS** | Row-Level Security — PostgreSQL security feature restricting database row access based on current user session credentials. |
| **HMAC-SHA512**| Hash-based Message Authentication Code using SHA-512 for cryptographic webhook payload verification. |

---

## 2. Overall Description

### 2.1 Product Perspective & System Context
PandaStays operates as a cloud-hosted, multi-tenant web application deployed on high-availability edge infrastructure:

```
┌────────────────────────────────────────────────────────────────────────────────────────┐
│                                    CLIENT PLATFORMS                                    │
│   Landlord Desktop/Tablet Portal           Mobile Safari / Android Chrome Web Client   │
└───────────────────────────────┬────────────────────────────────┬───────────────────────┘
                                │ HTTPS / TLS 1.3                │ HTTPS / TLS 1.3
                                ▼                                ▼
┌────────────────────────────────────────────────────────────────────────────────────────┐
│                       VUE 3 FRONTEND APPLICATION (Vercel Edge)                         │
│  - Reactive Pinia/Store State     - Tactile Bento Design System   - Dynamic Theme Engine│
│  - Animated Number Engine         - Role Navigation Guards        - QR Generator        │
└───────────────────────────────┬────────────────────────────────┬───────────────────────┘
                                │                                │
            Client-Side RPC /   │                                │ Client-Side RPC /
            PostgreSQL Over RLS │                                │ PostgreSQL Over RLS
                                ▼                                ▼
┌────────────────────────────────────────────────┐  ┌────────────────────────────────────┐
│         SUPABASE MANAGED CLOUD ENGINE          │  │     EXPRESS 5 API GATEWAY (:3001)   │
│  - Auth Service (JWT, Passwords, Magic Links)  │  │  - Lenco STK Push Service Client   │
│  - PostgreSQL 15 Database (Relational Engine) │◄─┤  - HMAC-SHA512 Webhook Verifier     │
│  - Strict Row-Level Security Policies (RLS)    │  │  - Service-Role Privileged Writer  │
│  - Database Migration History & Seed Fixtures  │  │  - Fail-Closed Startup Diagnostics │
└────────────────────────────────────────────────┘  └─────────────────▲──────────────────┘
                                                                      │ HTTPS / Webhooks
                                                                      ▼
                                                    ┌────────────────────────────────────┐
                                                    │     LENCO PAYMENT GATEWAY          │
                                                    │  - MTN MoMo / Airtel / Zamtel Push │
                                                    │  - Subaccount Split Settlement     │
                                                    └────────────────────────────────────┘
```

### 2.2 User Classes and Role Matrix

| User Class | Scope & Permissions | Interface |
| :--- | :--- | :--- |
| **Platform Superadmin (Founder)** | Full platform visibility (landlords, tenants, houses, bed-spaces, GMV), landlord monthly subscription income tracking, authority to place unpaid landlords on hold or reactivate accounts, Lenco sub-account assignment, `needs_review` payment resolution, and CSV export. | `/admin/*` (Dark-Emerald Founder Console via `/api/admin/*`) |
| **Property Landlord / Lodge Owner** | Multi-property CRUD across Boarding Houses, Residential Units, and Hospitality Lodges; persistent reservations, monthly FIFO rent & utility charges, full tenant CRUD & 1-click vacate, Owner Executive Lodge Dashboard (ADR, RevPAR, multi-staff shift cash-up), anti-leakage staff management (`/app/staff`), and Interactive Live Playground (`/app/playground`). Held accounts redirect to `/account-held`. | `/app/*` (Bento Shell with Collapsible Rail & Property Switcher) |
| **Lodge Front-Desk Staff (Receptionist / Manager)** | Dedicated Front-Desk Shift Dashboard (`StaffHospitalityDashboard.vue`) showing only operational shift counts (Available/Occupied/Dirty rooms, own shift receipts count), Walk-In POS check-in/out (`/app/pos`), 2.5D Room Status Board (`/app/rooms`), and Maintenance. Strictly blocked from owner financials (ADR/RevPAR/total lodge revenue), other staff cash-ups, deleting stays, discounting rack rates, `/app/staff`, and `/app/settings`. | `/app/*` (Staff-Scoped Front-Desk Shell) |
| **Student Resident (Tenant)** | Read-only access to own allocated bed-space, monthly balance due, lease document, and payment history. Write access to personal maintenance tickets and Mobile Money checkouts. Retains receipt access even if landlord is on hold. | `/tenant/*` (Top-Tabbed Mobile Optimized Shell) |
| **Public Verifier** | Zero-auth read-only validation of cryptographic digital payment receipts via QR code scan or URL lookup (payer name masked to initials). | `/verify/:token` (Standalone Verification Portal) |

### 2.3 Operating Environment
1. **Client Devices:** Modern desktop browsers (Chrome, Edge, Firefox, Safari) and mobile browsers (Android Chrome, iOS Safari) with responsive viewports down to 320px width.
2. **Server Runtime:** Node.js `>=22.0.0 LTS` (required for native `WebSocket` support in `@supabase/supabase-js` v2.112+).
3. **Database Engine:** PostgreSQL 15+ managed instance (Supabase) with `uuid-ossp` / `pgcrypto` extensions and strict RLS.
4. **Networking:** Low-latency TLS 1.3 encrypted HTTPS channels, Bento shimmer skeletons (`<BentoSkeleton>`), and global route progress indicators to accommodate variable cellular bandwidth in Zambia.

### 2.4 Design and Implementation Constraints
- **Multi-Tenancy Isolation:** Strictly enforce multi-tenant separation using PostgreSQL Row-Level Security. Landlord A must never read, modify, or infer data belonging to Landlord B.
- **Zero Raw Credential Storage:** Mobile Money PINs and banking credentials must never touch PandaStays application servers. All authorization occurs via telecom network STK push prompts.
- **Fail-Closed Architecture:** Backend services and frontend route guards must default to unauthorized (`401/403`) upon missing, expired, or invalid tokens.

---

## 3. External Interface Requirements

### 3.1 User Interfaces
1. **Tactile Bento Grid System:** Information architecture organized into structured cards with 2:1:1 asymmetry, inverted dark hero cards (`#0B2416`), and crisp border framing (`#E2E7E2`).
2. **Architectural Bed Floorplan (`<BedGrid>`):** Top-down silhouette visualizer depicting rooms and individual bed spaces with color-coded status chips (Occupied = Emerald, Partial = Ochre, Overdue = Brick Red, Reserved = Diagonal Hatch, Vacant = Clean Outline).
3. **Executive Printable Voucher (`<ReceiptVoucher>`):** Official payment document with anti-tamper security patterns, QR verification code, gateway references, and PDF download capabilities.
4. **Dynamic HSL Theming:** User-selectable accent themes (`Forest Emerald`, `Savanna Ochre`, `Midnight Slate`, `Kafue Teal`, `Copper Sunset`, `Jacaranda Indigo`).

### 3.2 Software & API Interfaces
1. **Lenco Mobile Money API v2:**
   - Base URL: `https://api.lenco.co/access/v2`
   - Endpoints utilized: `/collections/mobile-money`, `/collections/status/:reference`, `/sub-accounts`.
   - Payload authentication: Bearer API secret key.
   - Incoming webhook validation: Verification of `x-lenco-signature` header using HMAC-SHA512 hashing against raw webhook bodies.
2. **Supabase Client SDK (`@supabase/supabase-js`):**
   - JWT-based authenticated client connections with automatic token refresh.

---

## 4. Functional Requirements

### 4.1 Authentication & Profile Identity
- **FR-AUTH-1:** The system shall support secure landlord and tenant signup and sign-in using email and password.
- **FR-AUTH-2:** The system shall support passwordless magic link sign-in dispatched via email.
- **FR-AUTH-3:** The system shall dynamically resolve the authenticated user's role (`landlord` vs `tenant`) from the database upon session initialization.
- **FR-AUTH-4:** Route navigation guards (`router.beforeEach`) shall intercept unauthorized transitions and redirect tenants attempting to enter `/app/*` to `/tenant/portal`, and landlords attempting to enter `/tenant/*` to `/app`.
- **FR-AUTH-5:** The sign-out procedure shall clear in-memory user sessions immediately and navigate to the public landing page (`/`) without UI freezing or delay.

### 4.2 Property, Room & Bed-Space Architecture
- **FR-PROP-1:** Landlords shall be able to create, edit, and delete properties (specifying Name, Physical Address, and Zambian contact details).
- **FR-PROP-2:** Landlords shall be able to provision rooms within a property, configuring room numbers and physical bed capacity.
- **FR-PROP-3:** Landlords shall be able to create and manage individual bed-spaces within each room, specifying custom labels (e.g., `Bed 101-A (Window)`) and independent rental rates in ZMW.
- **FR-PROP-4:** The system shall automatically manage bed-space occupancy statuses: `vacant`, `occupied`, and `reserved`.
- **FR-PROP-5:** Deleting a room or property shall cascade cleanly through child bed-spaces and foreign key relationships in accordance with database constraints.

### 4.3 Tenancy Lifecycle & Resident Dossiers
- **FR-TEN-1:** Landlords shall be able to onboard and allocate a student tenant to a specific vacant or reserved bed-space, creating an active `tenancy` record with defined start date, monthly rental amount, and billing period.
- **FR-TEN-2:** Student dossiers shall record verified identity metadata: Full Legal Name, Zambian Phone Number, National Registration Card (NRC) number, Date of Birth, Emergency Contact Name, and Emergency Contact Phone.
- **FR-TEN-3:** The system shall automatically link a student's self-registered Supabase auth account to their pre-existing tenancy dossier using case-insensitive email matching (`link_tenant_profile()`).
- **FR-TEN-4:** Ending a tenancy shall transition the tenancy record to `ended`, clear the bed space's tenant association, and return the bed space status to `vacant`.

### 4.4 Financial Ledger, Mobile Money & Lenco Gateway
- **FR-FIN-1:** The system shall display a real-time financial ledger tracking total revenue collected, outstanding balances, and total transaction volume.
- **FR-FIN-2:** Landlords and tenants shall be able to initiate Mobile Money STK push payment prompts (MTN, Airtel, Zamtel) via the backend API gateway.
- **FR-FIN-3:** The backend API gateway shall route payments to the landlord's registered `lenco_subaccount_id` to ensure direct settlement segregation.
- **FR-FIN-4:** The system shall process incoming Lenco webhook events (`collection.successful`, `collection.failed`), verify their HMAC-SHA512 signatures, query Lenco's status endpoint for verification, and update payment statuses accordingly.
- **FR-FIN-5:** Landlords shall be able to record verified offline cash collections with mandatory receipt issuance.

### 4.5 Digital Receipt Generation & Anti-Tamper Verification
- **FR-REC-1:** Every successful payment record shall generate a unique digital receipt number (e.g., `REC-2026-001`) and an unguessable cryptographic verification token (UUID v4).
- **FR-REC-2:** Digital receipts shall render a scannable QR code resolving to `https://pandastays.zm/verify/:token`.
- **FR-REC-3:** The public verification route (`/verify/:id`) shall validate receipts in real-time against the database without requiring user authentication.
- **FR-REC-4:** Receipts shall be printable and exportable to PDF with official boarding house vouchers.

### 4.6 WhatsApp Escalation & Reminders Engine
- **FR-REM-1:** The system shall identify tenants with upcoming rent due dates (N days before due date, configured per landlord).
- **FR-REM-2:** The system shall identify overdue tenancies and compute days elapsed past the grace period.
- **FR-REM-3:** The landlord dashboard shall provide a single-click "Send WhatsApp Chaser" action compiling a personalized message with tenant name, bed space, amount due, and payment link.
- **FR-REM-4:** All reminder dispatches shall be logged in the `reminder_log` audit table.

### 4.7 Prioritized Maintenance Queue
- **FR-MNT-1:** Tenants shall be able to submit maintenance tickets specifying category (Plumbing, Electrical, Furniture, Security, Structural), description, and optional photo URL.
- **FR-MNT-2:** Landlords shall view all open tickets across their active property in an operations queue.
- **FR-MNT-3:** Landlords shall be able to update ticket status (`open`, `in_progress`, `resolved`) and manually rank priority tickets.

### 4.8 Monthly FIFO Rent Billing & Collection Fees
- **FR-BILL-1:** The system shall generate one active monthly rent charge per active tenancy (`rent_charges`) with a configurable due day, supporting soft-voiding (`voided_at`) without deleting financial history.
- **FR-BILL-2:** Verified payments (`status = 'success'`) shall be allocated FIFO against oldest active charges first via `security_invoker` views (`rent_charge_balances`, `tenancy_billing_summary`). Failed and pending payments shall never reduce rent balances.
- **FR-BILL-3:** Overdue status shall trigger strictly when `CURRENT_DATE > due_date` (zero off-by-one errors on the due date itself).
- **FR-BILL-4:** Mobile Money collection fees shall be borne by the paying tenant (`LENCO_FEE_BEARER=customer`) and itemized transparently at checkout alongside ZMW 0.00 pilot platform fees.

### 4.9 Superadmin Platform Governance, Subscriptions & Sales Agent Referrals
- **FR-ADM-1:** Platform superadmins verified in `public.platform_admins` shall access `/admin/*` with live metrics for monthly landlord subscription revenue, expected MRR, ARPU, 3-way portfolio splits (Boarding Houses vs. Standalone Residential vs. Hospitality Lodges), active/pilot/held landlords, tenants, tracked spaces, and platform GMV.
- **FR-ADM-2:** Superadmins shall be able to place unpaid landlords `on_hold` or `suspended` with a custom reason, immediately blocking `/app/*` and landlord API writes while keeping student receipts verifiable.
- **FR-ADM-3:** Recording a landlord subscription payment shall optionally auto-unlock the landlord account and extend `subscription_paid_until`, and the ledger shall be exportable to CSV.
- **FR-ADM-4:** All Superadmin mutations shall be recorded in an immutable `admin_audit_log`.
- **FR-ADM-5:** The system shall track sales agent referrals (`?ref=CODE` + `public.sales_agents`) and calculate 15% commissions capped strictly at the first 3 paid months per referred landlord (100% founder revenue from Month 4+).

### 4.10 Universal Property Mode & Utility Billing
- **FR-UNI-1:** Landlords shall choose a property mode (`boarding_house`, `residential`, or `hospitality`) during property creation with a cascading 10-province Zambia location picker and adaptive terminology across all portals.
- **FR-UNI-2:** Landlords shall be able to post optional utility and extra charges (Water, ZESCO, Garbage, Security) alongside monthly rent on `rent_charges` (`charge_type`), export ledgers to RFC-4180 CSV or printable PDF, and perform full tenant CRUD & 1-click vacate.

### 4.11 Executive Suite — Lodge POS, 2.5D Compound Map & Owner/Staff Separation
- **FR-HOSP-1:** Hospitality properties shall provide a Walk-In Front Office POS (`/app/pos`) enforcing database-level date-overlap prevention (`prevent_stay_date_overlap`), Cash/Bank/Card/MoMo collection, manual check-out (marking rooms `dirty`), and instant dual-mode QR stay receipts.
- **FR-HOSP-2:** The Lodge Room Board (`/app/rooms`) shall render an interactive 2.5D Isometric Compound Map (`LodgeCompoundMap.vue` + `lodgeMapLayout.js`) with Main Reception spine, distinct building styles, live housekeeping status toggles, and a Grid view toggle.
- **FR-HOSP-3:** Lodge owners shall access a private **Owner Executive Dashboard** (`HospitalityDashboard.vue`) with clickable KPI cards (Occupancy Tonight, ADR, RevPAR, Collected Today) and multi-staff shift cash-up reconciliation. Front-desk staff (`currentRole === 'staff'`) shall automatically land on a dedicated **Front-Desk Shift Dashboard** (`StaffHospitalityDashboard.vue`) showing only operational room status, arrivals/departures, housekeeping, and their own receipt count — isolated from owner financial metrics and other staff totals.

### 4.12 Landlord-Gated Interactive Live Playground & Setup Tutorial
- **FR-PLAY-1:** Authenticated landlords shall be able to enter a zero-DB Interactive Live Playground (`/app/playground`) from **Settings → Workspace Appearance & Color Themes** to test Landlord/Tenant workflows and customize colors, dark mode, WCAG contrast, and Bento geometry live before saving.
- **FR-PLAY-2:** The Playground shall automatically present a 5-step animated interactive setup tutorial (`PlaygroundTutorialModal.vue`) on first visit (`localStorage`) and provide a persistent `?` button in the top command ribbon to replay the tutorial at any time.

---

## 5. Non-Functional Requirements

### 5.1 Security & Data Privacy
- **NFR-SEC-1:** All database tables shall have PostgreSQL Row-Level Security enabled. Direct client queries through the anonymous Supabase client must be bounded by authenticated UID session policies.
- **NFR-SEC-2:** The `landlords.lenco_subaccount_id` column shall be protected against unauthorized modification via database-level `REVOKE UPDATE` constraints.
- **NFR-SEC-3:** All backend API endpoints modifying financial data shall require authenticated Bearer tokens and enforce fail-closed authorization.
- **NFR-SEC-4:** Express API Gateway shall enforce security headers using `helmet` and maintain an explicit CORS whitelist.

### 5.2 Performance & UI Responsiveness
- **NFR-PERF-1:** Initial landing and dashboard visual rendering shall achieve First Contentful Paint (FCP) under 1.2 seconds on standard broadband connections.
- **NFR-PERF-2:** Number animations and SVG gauge sweeps shall render smoothly at 60fps/120fps using browser `requestAnimationFrame` without layout shift (`tabular-nums`).
- **NFR-PERF-3:** Vite production bundles shall be minified and optimized to gzip asset sizes under 200 kB for core vendor bundles.

### 5.3 Reliability & Availability
- **NFR-REL-1:** The platform shall target 99.9% uptime for client web applications and backend API gateways.
- **NFR-REL-2:** Webhook listeners shall be idempotent, discarding duplicate webhook delivery references (`gateway_reference` unique constraints).

---

## 6. Verification and Acceptance Criteria
1. **Security & Isolation Verification:** Automated regression suites (`npm test`) run **275 assertions across 10 suites** (`test:security`, `test:round4`, `test:round5`, `test:round6`, `test:billing`, `test:superadmin`, `test:leases`, `test:e2e`, `test:workflows`, and `test:hospitality`), plus live DB `test:rls` and `test:roles` diagnostics.
2. **Billing, Hospitality & Payment Accuracy:** FIFO multi-month allocation, off-by-one due dates, failed/pending/`needs_review` isolation, lodge date-overlap prevention, ADR/RevPAR/staff cash-up math, receptionist RBAC, 2.5D compound layout, HMAC-SHA512 webhook signatures, and DOM-XSS-safe dual QR receipt rendering all pass automated verification.
3. **Build & CI Validation:** `npm run build` and GitHub Actions CI (Node 22) pass with zero errors.