# TentKart — Phase 2 Completion Report (Authentication & Authorization)

**Date:** December 11, 2026  
**Environment:** Windows 11 • Node.js `v22.18.0` • npm `10.9.3` • Local MongoDB `8.2` Single-Node Replica Set (`rs0` on `127.0.0.1:27018`)  
**Phase Status:** **COMPLETED & VERIFIED** *(Awaiting explicit approval before starting Phase 3)*

---

## 1. Prerequisite: Local MongoDB Replica Set Support

- Configured `server/src/scripts/startDevReplicaSet.ts` (`npm run dev:db`) to launch and initialize local MongoDB 8.2 as replica set `rs0` on `127.0.0.1:27018` (`mongodb://127.0.0.1:27018/tentkart_dev?replicaSet=rs0`).
- Updated `server/.env` and `server/.env.example` with `ALLOW_STANDALONE_MONGO_FALLBACK=false` so transaction-dependent authentication workflows (`registerAccount`, `loginAccount`, `rotateRefreshToken`, `logoutAccount`, `updateMyProfile`) execute exclusively on a real replica set without standalone fallback.
- Verified `/api/v1/health/ready` reports `topology: "replica_set"`, `supportsTransactions: true`, and `indexesVerified: true`.

---

## 2. Implemented Features

### Backend Authentication, RBAC & Tenant Isolation
- **Customer & Vendor Registration (`POST /api/v1/auth/register`):** Transactional signup hashing passwords with `bcryptjs` (cost factor `12`), enforcing Indian 10-digit mobile regex, strong password rules, duplicate email/phone rejection (`409`), and automatic creation + rollback of `Vendor` profile (`PENDING_APPROVAL`) when `role: 'VENDOR'`. Public `SUPER_ADMIN` registration is strictly blocked (`400 VALIDATION_ERROR`).
- **Controlled Super Admin Provisioning:** CLI script `server/src/scripts/seedAdmin.ts` (`npm run seed:admin --workspace=@tentkart/server`) reading `SEED_ADMIN_*` environment variables with transaction + audit log recording.
- **Login (`POST /api/v1/auth/login`):** Supports email or 10-digit phone, rate-limited (`15 req / 15 min`), enforces `isActive` suspension check (`403 ACCOUNT_SUSPENDED`), and writes `LOGIN_SUCCESS` / `LOGIN_FAILED` audit records.
- **Refresh Token Rotation & Reuse Detection (`POST /api/v1/auth/refresh`):** Stores only SHA-256 hashes inside `User.refreshTokenSessions` with `familyId` lineage. Concurrent/replayed rotated tokens trigger full `familyId` revocation committed transactionally (`401 REFRESH_TOKEN_REUSED`) + `SECURITY_REFRESH_TOKEN_REUSE` audit log.
- **Logout (`POST /api/v1/auth/logout`):** Atomically revokes active session family and clears `tentkart_refresh_token` and `csrf_token` cookies.
- **Profile & Addresses (`GET /api/v1/auth/me`, `PATCH /api/v1/users/me`, `POST/DELETE /api/v1/users/me/addresses`):** Strict `req.auth.userId` ownership scoping; strict Zod schemas block mass-assignment role escalation (`role: 'SUPER_ADMIN'` rejected).
- **RBAC & Vendor Tenant Isolation:** `authenticateJwt` verifies JWT and checks active DB status (`User.isActive`); `authorizeRoles` enforces `CUSTOMER` / `VENDOR` / `SUPER_ADMIN` boundaries; `enforceVendorOwnership` resolves `Vendor` strictly from `req.auth.userId` and blocks cross-vendor `:vendorId` or `body.vendorId` spoofing (`403 VENDOR_TENANT_ISOLATION_VIOLATION`).
- **Socket.IO Authentication & Room Authorization:** JWT handshake validation + active user check + DB/role ownership validation on `room:join` (`user:<self>`, `vendor:<self>`, `admin:alerts`), logging `SECURITY_SOCKET_UNAUTHORIZED_JOIN` on denied joins.

### Frontend Authentication
- **Memory-Only Access Token Store (`useAuthStore.ts`):** Holds `accessToken` strictly in memory (never `localStorage`), tracks `initializing | authenticated | unauthenticated | session_expired` states.
- **Single-Flight Axios Refresh (`client/src/lib/axios.ts`):** Automatically attaches `Authorization` + `X-CSRF-Token` headers and deduplicates concurrent `401` refresh calls behind a single `activeRefreshPromise` mutex.
- **Responsive Accessible Pages & Route Guards:**
  - `/login` (`LoginPage.tsx`), `/register` (`RegisterCustomerPage.tsx`), `/register/vendor` (`RegisterVendorPage.tsx`) wrapped in `GuestOnlyRoute`
  - `/profile` (`ProfilePage.tsx`), `/vendor` (`VendorLayout`), `/admin` (`AdminLayout`) wrapped in `ProtectedRoute`
  - `/unauthorized` (`UnauthorizedPage.tsx`) and `/session-expired` (`SessionExpiredPage.tsx`)
  - Role-based navigation updates in `CustomerLayout.tsx`, `VendorLayout.tsx`, and `AdminLayout.tsx`.

---

## 3. Created and Modified Files

- **Root:** `package.json` (`dev:db` script), `.gitignore` (`.mongodb-data/`)
- **Server (`server/`):**
  - Config & Scripts: `package.json`, `.env`, `.env.example`, `src/config/env.ts`, `src/scripts/startDevReplicaSet.ts`, `src/scripts/seedAdmin.ts`
  - Middlewares & Utils: `src/middlewares/auth.middleware.ts`, `src/middlewares/validateRequest.ts`, `src/utils/transaction.ts`, `src/app.ts`, `src/server.ts`, `src/socket/socketServer.ts`
  - Modules: `src/modules/users/{user.model,user.validation,user.service,user.controller,user.routes}.ts`, `src/modules/auth/{auth.validation,auth.service,auth.controller,auth.routes}.ts`, `src/modules/vendors/{vendor.model,vendorAuthScope.routes}.ts`, `src/modules/audit/{audit.model,audit.service}.ts`, `src/modules/admin/adminSecurity.routes.ts`, `src/modules/platformConfig/platformConfig.model.ts`
  - Tests: `tests/auth.test.ts`
- **Client (`client/`):**
  - State & HTTP: `src/stores/useAuthStore.ts`, `src/lib/axios.ts`
  - Auth UI & Guards: `src/components/auth/ProtectedRoute.tsx`, `src/features/auth/{authApi,authSchemas,LoginPage,RegisterCustomerPage,RegisterVendorPage,ProfilePage,UnauthorizedPage,SessionExpiredPage}.tsx`
  - Layouts & Tests: `src/components/layouts/{CustomerLayout,VendorLayout,AdminLayout}.tsx`, `src/features/portal-shells/CustomerHomePage.tsx`, `src/App.tsx`, `src/App.test.tsx`

---

## 4. Implemented API Endpoints

| Method | Endpoint | Auth / Guard | Purpose |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/v1/auth/register` | Rate Limited + Zod (`CUSTOMER`/`VENDOR` only) | Register user (+ `Vendor` atomically), set refresh & CSRF cookies |
| `POST` | `/api/v1/auth/login` | Rate Limited + Zod | Login via email or 10-digit phone |
| `POST` | `/api/v1/auth/refresh` | `csrfAndOriginGuard` | Atomic refresh token rotation + reuse family revocation |
| `POST` | `/api/v1/auth/logout` | `csrfAndOriginGuard` | Revoke session family & clear cookies |
| `GET` | `/api/v1/auth/me` | `authenticateJwt` | Get authenticated user & vendor profile |
| `PATCH` | `/api/v1/users/me` | `authenticateJwt` + Zod | Update profile name/phone or change password |
| `POST` / `DELETE` | `/api/v1/users/me/addresses` | `CUSTOMER` | Manage owned saved addresses |
| `GET` | `/api/v1/vendor/profile`, `/api/v1/vendor/tenants/:vendorId/profile` | `VENDOR` + `enforceVendorOwnership` | Tenant-isolated vendor self-profile & cross-tenant rejection |
| `GET` | `/api/v1/admin/security/audit-logs` | `SUPER_ADMIN` | Inspect security & auth audit logs |

---

## 5. Database Models & Indexes

- **`users`**: Unique `{ email: 1 }`, unique `{ phone: 1 }`, `{ role: 1, isActive: 1 }`, `{ 'refreshTokenSessions.tokenHash': 1 }`. `passwordHash` and `refreshTokenSessions` use `select: false` and are stripped in `toJSON`.
- **`vendors`**: Unique `{ userId: 1 }`, unique `{ slug: 1 }`, `{ location: '2dsphere' }`, `{ approvalStatus: 1, isActive: 1 }`.
- **`audit_logs`**: Append-only `{ entityType: 1, entityId: 1, createdAt: -1 }`, `{ actorId: 1, createdAt: -1 }`, `{ action: 1, createdAt: -1 }` with automatic `redactSensitiveData` setters.

---

## 6. Verification Results (After Final Edit)

| Check | Result | Verified Details |
| :--- | :---: | :--- |
| `npm run lint` | **PASS** | `0` ESLint errors/warnings across `server/` and `client/`. |
| `npm run typecheck` | **PASS** | `tsc --noEmit` (`server`) and `tsc -b` (`client`) exited `0`. |
| `npm run test` (`@tentkart/server`) | **18 / 18 PASS** | `foundation.test.ts` (`10/10`) + `auth.test.ts` (`8/8` on `MongoMemoryReplSet` covering customer/vendor registration + rollback, duplicates, weak pwd, public `SUPER_ADMIN` block, email/phone login, expired JWT, suspended account rejection, CSRF/Origin checks, refresh rotation + reuse family revocation, 5 concurrent refresh requests (`1` success, `0` server errors), RBAC & cross-vendor isolation, and Socket.IO unauthorized room rejection). |
| `npm run test` (`@tentkart/client`) | **9 / 9 PASS** | Verified Customer/Vendor/Admin shells, unauthenticated redirects to `/login`, wrong-role redirect to `/unauthorized`, `session_expired` redirect, RHF+Zod validation, and single-flight `performSingleFlightRefresh()` deduplicating 3 concurrent calls into `1` HTTP POST. |
| `npm run build` | **PASS** | Server `tsc` + Client `vite build` (`dist/index.html`, CSS `28.40 kB`, JS `481.41 kB`) succeeded in `8.29s`. |
| `npm run dev` + Live Proxy Probe | **PASS** | Local MongoDB `8.2` `rs0` (`127.0.0.1:27018`), API (`5000`), Swagger `/api/docs/` (`200`), and Vite (`5173`) started cleanly; `/api/v1/health/ready` returned `replica_set`, `supportsTransactions: true`, `indexesVerified: true`; live Vite proxy roundtrip `{ reg: 201, me: 200, refresh: 200, logout: 200 }` passed. |

---

## 7. Browser Verification Results

- Attempted live Chrome DevTools automation via the browser subagent against `http://localhost:5173`.
- **Environmental Blocker:** Chrome remote debugging was unavailable (`ENOENT: DevToolsActivePort not found at C:\Users\SAI GOPINADH\AppData\Local\Google\Chrome\User Data\DevToolsActivePort`).
- Frontend routes (`/`, `/login`, `/register`, `/register/vendor`), HTTP status `200` delivery, React Testing Library component & guard behavior (`9/9`), and live Vite-proxied cookie/CSRF auth roundtrips (`201 -> 200 -> 200 -> 200`) were verified programmatically instead. Interactive manual verification in Chrome can be performed immediately via `npm run dev`.

---

## 8. Known Limitations & Remaining Security Risks

1. **Email Verification & Password Reset Flows:** `isEmailVerified` is tracked on `User`, while transactional email OTP / forgot-password delivery awaits the Phase 8 notification/email provider integration.
2. **In-Memory Rate Limiter Store:** `express-rate-limit` currently uses in-memory storage; multi-instance horizontal deployments in Phase 9 should back it with a shared Redis store.
3. **Browser Cookie/UI E2E:** End-to-end Playwright/Chrome verification should be executed once Chrome remote debugging or Playwright headless Chromium is enabled.

---

## 9. Phase 3 Readiness Assessment

**Verdict: READY FOR PHASE 3 (Customer Website — Geospatial Discovery, Filters & Storefront)**  
Local MongoDB Replica Set transactions, RBAC, vendor tenant isolation, CSRF-protected refresh rotation, Socket.IO room authorization, and frontend role-guarded routing are all verified green. Awaiting your explicit approval to proceed to **Phase 3**.
