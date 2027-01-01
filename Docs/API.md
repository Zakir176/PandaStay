# PandaStays API & Webhook Specification

**API Version:** 3.2.0  
**Production Base URL:** `https://pandastays.net` *(Vercel Full-Stack Serverless `/api/index.js`)*  
**Local Base URL:** `http://localhost:3001` *(Standalone `npm run server`, proxied via Vite `/api`)*  
**Runtime:** Node.js `22.x` + Express 5  
**Protocol:** HTTPS / TLS 1.3  
**Content-Type:** `application/json`

---

## 1. Authentication, Hold Enforcement & Rate Limiting

All privileged payment, webhook, reconciliation, and platform administration endpoints live in the Express 5 app (`pandastays-web/server/app.js`), exposed on Vercel through `pandastays-web/api/index.js` (`bodyParser: false` so `req.rawBody` stays intact for HMAC verification) and locally through `pandastays-web/server/index.js`.

### 1.1 Bearer Token Middleware (`server/middleware/auth.js`)
Authenticated requests must supply a valid Supabase Auth JWT:

```http
Authorization: Bearer <supabase_jwt_access_token>
```

| Middleware | Enforcement | Failure Status |
| :--- | :--- | :--- |
| `requireUser` | Verifies Supabase JWT via `supabaseAuthClient.auth.getUser(token)`. Attaches `req.userId` and `req.userEmail`. | `401 Unauthorized` |
| `requireLandlord` | Calls `requireUser`, verifies caller exists in `public.landlords`, and checks `account_status`. Rejects held/suspended landlords with `code: "ACCOUNT_ON_HOLD"`. | `403 Forbidden` |
| `requirePropertyAccess` | Calls `requireUser` and resolves whether caller is the owning landlord OR an active `public.property_staff` member (`receptionist` \| `manager` \| `housekeeping`) for the target property (enforcing owner's `account_status !== 'on_hold'`). Sets `req.staffRole` (`'owner' \| 'manager' \| 'receptionist' \| 'housekeeping'`) & `req.propertyId`. | `403 Forbidden` |
| `requireSuperAdmin` | Calls `requireUser` and verifies caller exists in `public.platform_admins` (never trusted from editable `user_metadata`). | `403 Forbidden` |

### 1.2 Startup Fail-Closed Guard & `PAYMENTS_ENABLED` Mode
- Outside `NODE_ENV=development`, the standalone server refuses to boot (`exit 1`) and the Vercel serverless handler returns `503` if `SUPABASE_SERVICE_ROLE_KEY` is missing.
- When `PAYMENTS_ENABLED` is `true` (default), `LENCO_SECRET_KEY` is also required.
- Setting `PAYMENTS_ENABLED=false` enables **Pre-Activation / Review Mode**: the API runs cleanly, `/api/admin/*`, `/api/receipts/verify/*`, and manual ledger recording remain active, while `/api/payments/momo`, `/api/webhooks/lenco`, and reconciliation safely return `503` / skip remote Lenco queries.

### 1.3 CORS, Rate Limiting & Security Headers
- **Security Headers & CORS:** `helmet()`, `trust proxy = 1`, automatic same-origin / `VERCEL_URL` / `VERCEL_PROJECT_PRODUCTION_URL` allowance, plus explicit `ALLOWED_ORIGINS` whitelist. Third-party cross-origin browser requests are rejected.
- **Global `/api` Limiter:** 100 requests / 15 minutes per IP.
- **MoMo Checkout (`/api/payments/momo`):** 5 requests / minute per IP (plus a 5-minute duplicate-pending STK push guard per tenancy).
- **Public Receipt Verification (`/api/receipts/verify`):** 30 requests / minute per IP.

---

## 2. Health, Capability & Cron Endpoints

### 2.1 `GET /health` & `GET /api/health`
Public health probe for uptime monitors and deployment verification.

```json
{
  "status": "healthy",
  "paymentsEnabled": false,
  "runtime": "vercel-serverless",
  "timestamp": "2026-12-12T10:00:00.000Z",
  "service": "PandaStays API Gateway"
}
```

### 2.2 `GET /api/payments/status`
Public capability endpoint used by the Vue frontend (`src/lib/paymentsStatus.js`) to display honest Mobile Money status and fee-bearer configuration.

```json
{
  "paymentsEnabled": true,
  "provider": "lenco",
  "feeBearer": "customer",
  "message": "Mobile Money collections active"
}
```

### 2.3 `GET /api/internal/reconcile` & `POST /api/internal/reconcile`
Secret-guarded reconciliation trigger for serverless cron jobs (Vercel Cron or `cron-job.org`) once live Lenco payments are enabled.

- **Auth:** `Authorization: Bearer <CRON_SECRET>` (compared via `crypto.timingSafeEqual`).
- **Fail-Closed:** Returns `503` if `CRON_SECRET` is unset; returns `401` on invalid/missing token.
- **Behavior:** Executes `reconcilePayments()` (`server/services/reconciliation.js`) to reconcile pending payments older than 10 minutes and bounded recent successes against Lenco's authoritative status API.

---

## 3. Payment Endpoints (`/api/payments`)

### 3.1 `POST /api/payments/momo`
Initiates a Mobile Money STK/USSD Push via Lenco API v2 (`POST /collections/mobile-money`) with `country: "zm"` and `bearer: process.env.LENCO_FEE_BEARER || "customer"`.

- **Auth:** `requireUser` (caller must be the active tenant of `tenancy_id`, owning landlord, OR active `property_staff` for `stay_id`)
- **Rate Limit:** 5 requests / minute per IP
- **When `PAYMENTS_ENABLED=false`:** Returns `503` `{ "success": false, "code": "PAYMENTS_DISABLED", "error": "..." }`

#### Request Body
Supply **exactly one** of `tenancy_id` (Basic Suite) or `stay_id` (Executive Suite Lodge POS):
```json
{
  "tenancy_id": "3fa85f64-5717-4562-b3fc-2c963f66afa6",
  "phone_number": "0971122334",
  "amount": 2500,
  "operator": "mtn"
}
```

| Field | Type | Required | Rules |
| :--- | :--- | :--- | :--- |
| `tenancy_id` / `stay_id` | UUID | Exactly one | Must be an active tenancy or lodge stay owned by / accessible to the caller. |
| `phone_number` | string | Yes | Valid Zambian mobile number (`095/096/097/75/76/77`), normalized to `260XXXXXXXXX`. |
| `amount` | number | Yes | Must be `> 0` and `<= tenancy.rent_amount`. |
| `operator` | string | Yes | `mtn`, `airtel`, or `zamtel`. |

#### Response (`200 OK`)
```json
{
  "success": true,
  "reference": "PS-a1b2c3d4e5f6g7h8",
  "payment_id": "4bf83f64-8817-4562-b3fc-1c963f66afa8",
  "receipt_number": "REC-2026-000042",
  "status": "pending"
}
```

---

### 3.2 `POST /api/payments/record`
Allows an **active (non-held)** landlord to record a verified manual payment (Cash, Bank Transfer, or externally settled Mobile Money) into the audited ledger via service role.

- **Auth:** `requireLandlord` (blocks held/suspended landlords with `403 ACCOUNT_ON_HOLD`)
- **Allowed `method` values:** `momo_mtn`, `momo_airtel`, `momo_zamtel`, `card`, `bank_transfer`, `cash`
- **Reference Safety:** Client-provided references are sanitized and forcibly prefixed with `MANUAL-` (`buildManualReference`) so manual entries can never impersonate or collide with Lenco gateway references.

---

## 4. Lenco Webhook Ingestion (`/api/webhooks`)

### 4.1 `POST /api/webhooks/lenco`
Production webhook URL: `https://pandastays.net/api/webhooks/lenco`

- **When `PAYMENTS_ENABLED=false`:** Returns `503`.
- **Signature Verification (`server/services/lenco.js`):**
  1. Compute `webhookHashKey = SHA256(LENCO_SECRET_KEY)` (hex).
  2. Compute `expectedSignature = HMAC-SHA512(rawBody, webhookHashKey)` (hex).
  3. Compare against `x-lenco-signature` using `crypto.timingSafeEqual`.
- **Processing Workflow:**
  1. Reject invalid/missing signature with `401`.
  2. Ignore unknown references or already-settled payments (`status !== 'pending'`) idempotently with `200`.
  3. On `collection.successful`: compare webhook amount against `payment.amount`, then re-verify directly against Lenco `GET /collections/status/:reference`.
  4. On **any amount mismatch**: flag payment as `needs_review` and dispatch an operator alert via `ALERT_WEBHOOK_URL` (`server/services/alerts.js`).
  5. On verified match: mark payment `status = 'success'`.

---

## 5. Public Digital Receipt Verification (`/api/receipts`)

### 5.1 `GET /api/receipts/verify/:token`
Zero-auth cryptographic verification endpoint backing scannable QR codes (`https://pandastays.net/verify/:token`) for **both** Basic Suite tenancy receipts and Executive Suite lodge stay receipts.

- **Auth:** Public (Rate limited: 30 req/min per IP)
- **Privacy Guarantee:** Masks tenant or guest full names strictly to initials (e.g., `Chanda Mulenga` -> `C. M.`) and never returns phone numbers, emails, or NRC/passport numbers.

```json
{
  "verified": true,
  "receipt_type": "stay",
  "receipt_number": "REC-2026-000202",
  "amount": 1600,
  "currency": "ZMW",
  "paid_at": "2026-12-20T11:00:00.000Z",
  "method": "cash",
  "property": "Zambezi Palms Lodge",
  "property_logo_url": "https://cdn.pandastays.net/logos/zambezi.png",
  "bed": "Room 104 (Deluxe)",
  "room_number": "104",
  "check_in_date": "2026-12-20",
  "check_out_date": "2026-12-22",
  "nights": 2,
  "payer": "C. M."
}
```

---

## 5B. Executive Suite — Lodge POS & Staff API (`/api/stays`)

All endpoints under `/api/stays/*` use `requirePropertyAccess` (allowing both the owning landlord and active `property_staff` members while rejecting held landlord accounts).

| Method & Path | Access | Purpose |
| :--- | :--- | :--- |
| `POST /api/stays/check-in` | Owner / Manager / Receptionist (`403` for Housekeeping) | Validates room ownership & date-overlap (returns `409 DATE_OVERLAP` on conflict), enforces receptionist rack-rate floor (managers/owners can approve custom rates), creates `stays` row (`checked_in_by = req.userId`), marks room `occupied`, optionally inserts immediate payment (`recorded_by = req.userId`), and returns `{ stay, payment, receipt_number, verification_token }`. |
| `POST /api/stays/:id/payment` | Owner / Manager / Receptionist (`403` for Housekeeping) | Records balance settlement (`cash`, `card`, `bank_transfer`, manual MoMo — active even when `PAYMENTS_ENABLED=false`) OR triggers live Lenco MoMo STK push when `use_momo_stk: true` and `PAYMENTS_ENABLED !== 'false'`. |
| `POST /api/stays/:id/check-out` | Owner / Manager / Receptionist (`403` for Housekeeping) | Marks stay `checked_out`, sets `checked_out_at`, and flips room `housekeeping_status = 'dirty'`. |
| `PATCH /api/stays/rooms/:roomId/housekeeping` | Owner / Manager / Receptionist / **Housekeeping** | Updates room `housekeeping_status` (`clean`, `occupied`, `dirty`, `maintenance`). |
| `GET /api/stays/cash-up?property_id=...&date=YYYY-MM-DD` | Owner / Manager / Receptionist (`403` for Housekeeping) | Returns daily shift cash-up totals broken down by payment channel (`by_method`) and staff member (`by_staff`), plus `occupancy_rate`, `adr`, `revpar`, `check_ins_today`, and `check_outs_today`. |
| `GET / POST /api/stays/staff` | **Owner Only** (`403` for staff) | Lists or adds authorized `receptionist`, `manager`, or `housekeeping` staff in `public.property_staff`. |
| `PATCH / DELETE /api/stays/staff/:staffId` | **Owner Only** (`403` for staff) | Updates staff profile (`name`, `phone`), promotes/demotes `role`, suspends/reactivates `status`, or removes a staff account while preserving historical ledger receipts. |

---

## 6. Superadmin Command Center API (`/api/admin`)

Every endpoint under `/api/admin/*` is protected by `requireSuperAdmin` (verified against `public.platform_admins`). Every mutation writes an immutable audit row to `public.admin_audit_log`.

| Method & Path | Purpose |
| :--- | :--- |
| `GET /api/admin/me` | Verifies current user is a platform superadmin. |
| `GET /api/admin/overview` | Returns founder revenue, `revenueSeries` (6-month Gross vs. 15% Agent Cut vs. True Founder Net + hosting break-even coverage), `trialRadar` (30-day free pilot countdown & recommended tiers), founder unit economics, 3-way portfolio split (`boarding`, `residential`, `hospitality`), users, gateway mode, `needs_review` count, and landlords needing action. |
| `GET /api/admin/landlords` | Enriched directory of all landlords with Boarding/Residential/Hospitality counts, `trial_status` (30-day countdown & auto-sized tier recommendation), `onboarding_health` (5-step setup progress), `referred_by_code`, `lenco_subaccount_id`, and `account_status`. |
| `GET /api/admin/landlords/:id/inspect` | Read-only white-glove workspace drill-down returning a landlord's 5-step onboarding checklist, properties (with room/rate previews & custom logo flags), staff logins, recent tenant/stay receipts, and SaaS subscription history. |
| `PATCH /api/admin/landlords/:id/status` | Sets `account_status` (`active`, `on_hold`, `suspended`, `pending_approval`) and `hold_reason`. Immediately enforces `/account-held` & API hold blocking. |
| `PATCH /api/admin/landlords/:id/subscription` | Updates `subscription_plan` (`pilot_free`, `bronze`, `silver`, `gold`, `platinum`), `monthly_subscription_fee`, `subscription_paid_until`, post-signup `referred_by_code`, and verified `lenco_subaccount_id`. |
| `GET / POST /api/admin/subscriptions/payments` | Lists (with `revenueSeries`) or records landlord monthly subscription payments (`auto_unlock: true` default) backing printable/PDF official PandaStays subscription receipts. |
| `GET / POST / PATCH /api/admin/referrals` | Manages Sales Agents (`sales_agents`) and computes 15% × 3-paid-month commission ledgers (`commission_earned`, `commission_paid_out`, `commission_balance_owed`). |
| `POST /api/admin/referrals/payouts` | Records verified MoMo/Bank/Cash commission disbursements sent to sales agents in `public.sales_agent_payouts`. |
| `GET / PATCH /api/admin/reviews` | Cross-platform `needs_review` payment radar and resolution audit. |
| `GET /api/admin/audit-log` | Returns the latest 100 entries from `public.admin_audit_log`. |
