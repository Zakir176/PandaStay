# Supabase Database Files

## Live Database Procedure

**The live database only ever receives files from `migrations/`, applied in filename order:**

| # | Migration File | Status | What It Includes |
| :-: | :--- | :--- | :--- |
| 1 | `migrations/20261212_production_baseline.sql` | **Applied on Live** | Consolidated idempotent baseline: payment verification tokens & `needs_review` enum, monthly `rent_charges` FIFO billing views & RPC, persistent bed reservations, lease lifecycle & deposit escrow columns, Superadmin `/admin` tables & Bronze–Platinum pricing tiers, landlord signup & tenant confirmation triggers, and strict multi-tenant RLS lockdown. |

New schema changes go in a **new, later-dated migration file** inside `migrations/` (e.g. `migrations/20261220_caretaker_roles.sql`). Never edit an already-applied migration.

## `schema.reset.sql` — DESTRUCTIVE

Drops every table and type with `CASCADE`, then rebuilds from scratch. It is for local/throwaway databases only. **Never run it against the live database.**
It is kept in sync with `migrations/` so a fresh local DB matches production.

## `email-templates/`

Branded HTML templates for Supabase Auth (**Authentication → Emails → Templates**):
- `confirm-signup.html`
- `magic-link.html`
- `reset-password.html`
- `change-email.html`
