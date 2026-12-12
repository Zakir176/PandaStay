# PandaStays API & Webhook Specification

**API Version:** 2.1.0  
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

- **Auth:** `requireUser` (caller must be the active tenant of `tenancy_id` OR the owning landlord)
- **Rate Limit:** 5 requests / minute per IP
- **When `PAYMENTS_ENABLED=false`:** Returns `503` `{ "success": false, "code": "PAYMENTS_DISABLED", "error": "..." }`

#### Request Body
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
| `tenancy_id` | UUID | Yes | Must be an active tenancy owned by or assigned to the caller. |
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
Zero-auth cryptographic verification endpoint backing scannable QR codes (`https://pandastays.net/verify/:token`).

- **Auth:** Public (Rate limited: 30 req/min per IP)
- **Privacy Guarantee:** Masks tenant full names strictly to initials (e.g., `Kasongo Mwansa Banda` -> `K. M. B.`) and never returns phone numbers, emails, or NRC numbers.

```json
{
  "verified": true,
  "receipt": {
    "receipt_number": "REC-2026-000042",
    "status": "success",
    "amount": 2500,
    "paid_at": "2026-12-12T10:15:00.000Z",
    "method": "momo_mtn",
    "payer": "N. Z.",
    "bed": "Bed 101-A (Window)",
    "property": "Greenview Boarding House"
  }
}
```

---

## 6. Superadmin Command Center API (`/api/admin`)

Every endpoint under `/api/admin/*` is protected by `requireSuperAdmin` (verified against `public.platform_admins`). Every mutation writes an immutable audit row to `public.admin_audit_log`.

| Method & Path | Purpose |
| :--- | :--- |
| `GET /api/admin/me` | Verifies current user is a platform superadmin. |
| `GET /api/admin/overview` | Returns founder revenue (`collectedThisMonth`, `expectedMrr`, `totalCollectedAllTime`), user breakdown (`landlords`, `tenants`), tracked inventory (`properties`, `rooms`, `bed_spaces`, occupancy %), platform student GMV, gateway mode, `needs_review` count, and landlords needing action. |
| `GET /api/admin/landlords` | Enriched directory of all landlords with per-landlord property/bed/tenant counts, GMV, subscription plan, monthly fee, paid-until date, `lenco_subaccount_id`, and `account_status`. |
| `PATCH /api/admin/landlords/:id/status` | Sets `account_status` (`active`, `on_hold`, `suspended`, `pending_approval`) and `hold_reason`. Immediately enforces `/account-held` & API hold blocking. |
| `PATCH /api/admin/landlords/:id/subscription` | Updates `subscription_plan` (`pilot_free`, `bronze`, `silver`, `gold`, `platinum`, plus legacy `starter`, `growth`, `enterprise`), `monthly_subscription_fee`, `subscription_paid_until`, and verified `lenco_subaccount_id`. |
| `GET /api/admin/subscriptions/payments` | Lists all landlord-to-PandaStays subscription payment receipts. |
| `POST /api/admin/subscriptions/payments` | Records a landlord monthly subscription payment (`momo_mtn`, `momo_airtel`, `momo_zamtel`, `bank_transfer`, `cash`, `card`). With `auto_unlock: true` (default), immediately sets `account_status = 'active'` and extends `subscription_paid_until` to the end of the billed month. |
| `GET /api/admin/reviews` | Cross-platform `needs_review` payment radar across all boarding houses. |
| `PATCH /api/admin/reviews/:paymentId` | Resolves a flagged payment (`decision: "approve"` -> `success`, `"reject"` -> `failed`) with an audit note. |
| `GET /api/admin/audit-log` | Returns the latest 100 entries from `public.admin_audit_log`. |
