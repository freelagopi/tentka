# TentKart — Demo Login & Local Environment Setup Guide

> **Scope Notice:** This guide prepares TentKart Phases 1–6 for role-based demo testing across Customer, Vendor, and Super Admin portals. **Phase 7 (Razorpay checkout capture, webhooks, refunds, and vendor settlements) remains postponed.**

---

## 1. Demo Account Directory (Non-Production Only)

| Role | Portal Redirect | Email Address | Phone | Associated Fixtures |
| --- | --- | --- | --- | --- |
| `CUSTOMER` | `/` | `customer.demo@tentkart.test` | `9876501001` | Saved Indiranagar delivery address, booking `TK-DEMO-PEND01`, quotations `TKQ-DEMO-REQ01` & `TKQ-DEMO-QTD01` |
| `VENDOR` | `/vendor` | `vendor.demo@tentkart.test` | `9876501002` | Approved shop `deccan-heritage-demo` (**Deccan Heritage Tent & Event Infra**), 4 equipment SKUs, 1 event package |
| `SUPER_ADMIN` | `/admin` | `admin.demo@tentkart.test` | `9876501003` | Provisioned strictly via `provisionSuperAdminAccount()` in `server/src/scripts/seedAdmin.ts`; includes pending vendor `artisan-mandap-demo-pending` for queue testing |

> Plaintext passwords are **never committed** in source code, `server/.env.example`, or `VITE_*` client variables, and are never returned by public APIs or logs.

---

## 2. Password Configuration & Rotation Procedure

1. Open `server/.env` (gitignored locally; copy from `server/.env.example` if initializing fresh).
2. Enable demo mode strictly for local development or approved staging databases, and set three strong passwords meeting TentKart's password policy (`>= 8` chars, uppercase, lowercase, digit, special character):

```ini
NODE_ENV=development
MONGO_URI=mongodb://127.0.0.1:27018/tentkart_dev?replicaSet=rs0
DEMO_MODE_ENABLED=true
DEMO_ALLOWED_DB_NAMES=tentkart_dev,tentkart_demo,tentkart_staging,tentkart_test,tentkart_e2e
DEMO_CUSTOMER_PASSWORD=<your-strong-customer-demo-password>
DEMO_VENDOR_PASSWORD=<your-strong-vendor-demo-password>
DEMO_ADMIN_PASSWORD=<your-strong-admin-demo-password>
```

3. Never add `DEMO_*_PASSWORD` variables to `client/.env` or prefix them with `VITE_`.
4. To **rotate passwords**, update the values in `server/.env` and re-run `npm run seed:demo`. Both Customer/Vendor hashes and `admin.demo@tentkart.test` (via `provisionSuperAdminAccount(..., { rotatePasswordIfExists: true })`) will be re-hashed with `bcrypt` (`12` rounds) and audited cleanly.

---

## 3. Seeding, Database Isolation & Safe Reset

### Seed Command
From repository root (ensure local MongoDB Replica Set `rs0` is running via `npm run dev:db` or `npm run dev`):

```bash
npm run dev:db
npm run seed:demo
```

### Guardrails Built into `server/src/scripts/seedDemo.ts`
- **Production Block:** Fails immediately (`DEMO_FORBIDDEN_IN_PRODUCTION`) if `NODE_ENV=production`.
- **Opt-In Flag Required:** Fails (`DEMO_MODE_DISABLED`) unless `DEMO_MODE_ENABLED=true`.
- **Database Allowlist:** Inspects the target database name parsed from `MONGO_URI` and refuses execution (`DEMO_UNAPPROVED_DATABASE`) unless explicitly listed in `DEMO_ALLOWED_DB_NAMES` and free of `prod`/`live` identifiers.
- **Unrelated Data Preserved:** Idempotently upserts only `*.demo@tentkart.test` users, `deccan-heritage-demo` / `artisan-mandap-demo-pending` vendors, `demo-*` equipment, `TK-DEMO-*` bookings, and `TKQ-DEMO-*` quotations. Unrelated developer accounts and catalogs are never modified or deleted.

### Safe Demo Fixture Reset (Shared Testers Notice)
If multiple testers share the same development/staging database, catalog edits, booking holds, or admin status actions performed by one tester are visible to others using that same account/shop. To restore ONLY the demo fixtures to a clean initial baseline without touching other developer data:

```bash
npm run seed:demo --workspace=@tentkart/server -- --reset
```

*(Or from root: `npm run seed:demo -- -- --reset` depending on shell; calling `--workspace=@tentkart/server -- --reset` ensures npm passes `--reset` cleanly on Windows PowerShell/CMD.)*

---

## 4. Login & Account Switching Instructions

1. Start the full stack from repository root:
   ```bash
   npm run dev
   ```
2. Open `http://localhost:5173/login`.
3. When `DEMO_MODE_ENABLED=true` and `NODE_ENV !== 'production'`, the **"Explore TentKart Demo"** panel displays three role cards:
   - **CUSTOMER DEMO** → Click **Continue as Customer** (prefills `customer.demo@tentkart.test`).
   - **VENDOR DEMO** → Click **Continue as Vendor** (prefills `vendor.demo@tentkart.test`).
   - **SUPER ADMIN DEMO** → Click **Continue as Super Admin** (prefills `admin.demo@tentkart.test`).
4. Enter the matching password you configured in `server/.env` and click **Sign In** (`POST /api/v1/auth/login`).
5. Verify the **"Demo Environment"** badge in the header and confirm role redirect:
   - Customer → `/`
   - Vendor → `/vendor`
   - Super Admin → `/admin`
6. To switch roles, click **Sign Out** in the active portal header/sidebar to revoke the refresh session (`POST /api/v1/auth/logout`) and return to `/login`.
