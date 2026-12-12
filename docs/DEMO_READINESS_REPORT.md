# TentKart — Demo Readiness & Verification Report (Phases 1–6)

**Status:** **READY FOR LOCAL / STAGING DEMO TESTING** *(with Playwright sandbox blocker documented for automated browser execution)*  
**Phase 7 Scope:** Postponed strictly (zero simulated payments or payment-gate bypasses introduced).

---

## 1. Summary of Demo Readiness Implementation

### Accounts Provisioned (`npm run seed:demo`)
- **Customer Demo:** `customer.demo@tentkart.test` (`CUSTOMER` → `/`) with saved Indiranagar address, booking `TK-DEMO-PEND01`, and quotations `TKQ-DEMO-REQ01` / `TKQ-DEMO-QTD01`.
- **Vendor Demo:** `vendor.demo@tentkart.test` (`VENDOR` → `/vendor`) owning approved shop `deccan-heritage-demo` (**Deccan Heritage Tent & Event Infra**), 4 equipment SKUs, 1 combo package, and `InventoryAllocation` rows for `TK-DEMO-PEND01`.
- **Super Admin Demo:** `admin.demo@tentkart.test` (`SUPER_ADMIN` → `/admin`) provisioned via shared `provisionSuperAdminAccount()` in `server/src/scripts/seedAdmin.ts` (never via public registration). An isolated `PENDING_APPROVAL` vendor (`artisan-mandap-demo-pending`) is also seeded so admin approval & KYC queues can be tested safely.

### Key Files Added / Modified
- `server/src/config/env.ts` & `server/.env.example`: Added `DEMO_MODE_ENABLED`, `DEMO_ALLOWED_DB_NAMES`, `DEMO_CUSTOMER_PASSWORD`, `DEMO_VENDOR_PASSWORD`, and `DEMO_ADMIN_PASSWORD` (defaulting to `false` / empty strings).
- `server/src/modules/health/health.controller.ts`: Exposed non-secret `demoModeEnabled: env.NODE_ENV !== 'production' && env.DEMO_MODE_ENABLED` on `/api/v1/health` and `/api/v1/health/ready`.
- `server/src/scripts/seedAdmin.ts`: Extracted reusable `provisionSuperAdminAccount()` supporting password hashing (`bcrypt`, 12 rounds), audit logging, and controlled rotation.
- `server/src/scripts/seedDemo.ts` & root/server `package.json`: Implemented `npm run seed:demo` (and `--reset`) with strict production, flag, and database-allowlist enforcement.
- `client/src/features/auth/authApi.ts`, `client/src/features/auth/useDemoModeStatus.ts`, `client/src/components/shared/DemoModeBadge.tsx`: Added non-secret demo environment detection and **"Demo Environment"** badge.
- `client/src/features/auth/LoginPage.tsx`: Added the **"Explore TentKart Demo"** panel with `CUSTOMER DEMO`, `VENDOR DEMO`, and `SUPER ADMIN DEMO` role cards that preselect the account email and require explicit password entry into `POST /api/v1/auth/login`.
- `client/src/components/layouts/{Customer,Vendor,Admin}Layout.tsx`: Added the **"Demo Environment"** badge to all three portal headers without altering any authorization rules.
- `client/src/lib/queryClient.ts` & `client/src/App.tsx`: Cleanly separated `appQueryClient` for Fast Refresh compliance (`0` ESLint warnings).
- `server/tests/demoAuth.test.ts` & `client/src/App.test.tsx`: Added automated tests for demo seeding safety, password secrecy, role login, RBAC isolation, token rotation, logout, suspension, and UI card behavior.

---

## 2. Verification Results

| Check | Command | Observed Result |
| --- | --- | --- |
| Formatting | `npm run format` | **PASS** — All files cleanly formatted (`unchanged`) |
| Linting | `npm run lint` | **PASS** — `0` errors, `0` warnings |
| TypeScript | `npm run typecheck` | **PASS** — `@tentkart/server` (`tsc --noEmit`) and `@tentkart/client` (`tsc -b`) clean |
| Automated Server Tests | `npm run test --workspace=@tentkart/server` | **PASS** — **54/54 tests** passed across 7 files on `MongoMemoryReplSet` (`foundation`, `auth`, `discovery`, `vendor`, `admin`, `bookingEngine`, `demoAuth`) |
| Automated Client Tests | `npm run test --workspace=@tentkart/client` | **PASS** — **22/22 tests** passed in `client/src/App.test.tsx` (76/76 total monorepo tests passing) |
| Production Build | `npm run build` | **PASS** — Server `tsc` + Vite build (`dist/assets/index-BdyJs6J_.js` `317.88 kB` / `105.62 kB` gzip, `0` warnings) |
| Live Replica Set + Demo Seed + Login/RBAC Probe | `npm run dev:db`, `npm run seed:demo`, live `:5000` & `:5173` probe | **PASS** — `rs0` ready (`supportsTransactions: true`), `DEMO_FLAG: true`, `WEB: 200`, logins `200` for `CUSTOMER`, `VENDOR`, `SUPER_ADMIN`, `c->v: 403`, `c->a: 403`, `v->a: 403`, bookings visible in all 3 portals |
| Playwright E2E Suite | `npm run test:e2e` | **BLOCKED** — `'playwright' is not recognized as an internal or external command` (`@playwright/test` not installed in `node_modules/` and Chromium sandbox restrictions apply) |

---

## 3. Security & Phase 7 Isolation Verification

- **Zero Hardcoded Passwords:** Verified all three demo passwords come strictly from `DEMO_CUSTOMER_PASSWORD`, `DEMO_VENDOR_PASSWORD`, and `DEMO_ADMIN_PASSWORD` in local `server/.env`.
- **Zero Client Password Exposure:** Verified `client/` contains zero demo passwords and zero `VITE_*` password environment variables.
- **No Passwordless Admin Bypass:** Super Admin login requires manual password entry matching the bcrypt hash seeded via `provisionSuperAdminAccount`; public `SUPER_ADMIN` registration remains blocked (`400`).
- **Production Lockout Verified:** Tested `NODE_ENV=production` refuses `seedDemoData()` (`DEMO_FORBIDDEN_IN_PRODUCTION`) and forces `demoModeEnabled: false` on `/api/v1/health`.
- **Phase 6 Payment Gate Preserved:** Tested `POST /api/v1/vendor/bookings/:id/decision` on `TK-DEMO-PEND01` (`PENDING_PAYMENT`) continues rejecting with `409 PAYMENT_REQUIRED_BEFORE_APPROVAL`.

---

## 4. Known Blockers & Next Steps

1. **Automated Browser Suite (`BLOCKED` in sandbox):** Run `npm install && npm run test:e2e:install && npm run test:e2e` locally on Windows to verify live headless Chromium interactions across desktop, tablet, and mobile viewports.
2. **External Credentials (Optional for Phase 1–6 Demo):** `CLOUDINARY_*`, `GOOGLE_MAPS_SERVER_API_KEY`, and `RAZORPAY_*` remain empty; live Cloudinary KYC upload returns `503` (fail-closed) and delivery distance uses `STRAIGHT_LINE_ESTIMATE`.
3. **Demo Walkthrough:** Follow [DEMO_LOGIN_GUIDE.md](./DEMO_LOGIN_GUIDE.md) and [DEMO_TESTING_CHECKLIST.md](./DEMO_TESTING_CHECKLIST.md) for testing; Phase 7 remains paused until explicitly authorized.
