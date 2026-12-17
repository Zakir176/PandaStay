# Supabase Database Files

## Unified Live Baseline (Single Source of Truth)

**The live database only ever receives files from `migrations/`, applied in filename order:**

| # | Migration File | Status | What It Includes |
| :-: | :--- | :--- | :--- |
| 1 | `migrations/20261212_production_baseline.sql` | **Unified Self-Contained Baseline** | Complete, idempotent SQL for **both brand-new and existing live Supabase databases** — creates all 8 enum types, all 14 tables (`landlords`, `properties` with Universal `property_type`, `rooms`, `bed_spaces` with reservations, `tenants`, `tenancies` with deposit escrow, `payments` with QR verification tokens & `needs_review`, `rent_charges` with utility `charge_type`, `reports`, `reminder_log`, `platform_admins`, `landlord_subscription_payments`, `admin_audit_log`, `sales_agents`), FIFO billing views & RPC, signup/referral/tenant-linking triggers, and strict cycle-free multi-tenant RLS + column-level grants. |
| 2 | `migrations/20261220_hospitality_lodge_pos.sql` | **Executive Suite (Lodge POS)** | Idempotent additive migration enabling the 3rd property mode (`property_type = 'hospitality'`) for Lodges, Guest Houses & Serviced Apartments: adds room categories, nightly rates & housekeeping status, `property_staff` (anti-leakage receptionist/manager auth + `link_staff_profile()`), `stays` with date-overlap & anti-leakage triggers, unified `payments` (`tenancy_id` XOR `stay_id` + `recorded_by`), and strict cycle-free RLS. |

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
