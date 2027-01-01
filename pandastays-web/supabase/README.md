# Supabase Database Files

## Unified Live Baseline (Single Source of Truth)

**The live database only ever receives files from `migrations/`, applied in filename order:**

| # | Migration File | Status | What It Includes |
| :-: | :--- | :--- | :--- |
| 1 | `migrations/20261212_production_baseline.sql` | **Unified Self-Contained Baseline** | Complete, idempotent SQL for **both brand-new and existing live Supabase databases** — creates all 8 enum types and all **17 tables** across Basic Suite & Executive Suite (`landlords`, `properties` with `'boarding_house' \| 'residential' \| 'hospitality'`, custom `logo_url`, `use_custom_receipt_logo` & `business_card_config`, `rooms` with lodge categories/nightly rates/housekeeping, `bed_spaces` with reservations, `tenants`, `tenancies` with deposit escrow, `property_staff` with 3-tier `receptionist \| manager \| housekeeping` RBAC, `stays` with overlap & anti-leakage triggers, unified `payments` with `tenancy_id` XOR `stay_id`, `recorded_by`, QR verification tokens & `needs_review`, `rent_charges` with utility `charge_type`, `reports`, `reminder_log`, `platform_admins`, `landlord_subscription_payments`, `admin_audit_log`, `sales_agents`, `sales_agent_payouts`), FIFO billing views & RPC, signup/referral/staff/tenant-linking triggers, and strict cycle-free multi-tenant RLS (`my_frontdesk_staff_property_ids()` zero-PII housekeeping isolation) + column-level grants. |

New future schema changes go in a **new, later-dated migration file** inside `migrations/` (e.g. `migrations/20261220_caretaker_roles.sql`). Never edit an already-applied migration.

## `schema.reset.sql` — DESTRUCTIVE

Drops every table and type with `CASCADE`, then rebuilds from scratch. It is for local/throwaway databases only. **Never run it against the live database.**
It is kept in sync with `migrations/` so a fresh local DB matches production.

## `email-templates/`

Branded HTML templates for Supabase Auth (**Authentication → Emails → Templates**):
- `confirm-signup.html`
- `magic-link.html`
- `reset-password.html`
- `change-email.html`
