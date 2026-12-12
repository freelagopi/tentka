# TentKart — Phase 6 Completion Report: Booking Engine, Inventory Reservations, Quotations & Expiry Workers

## 1. Executive Summary

Phase 6 implements TentKart's core transactional booking engine, atomic inventory reservation system, customer/vendor custom quotation workflow, idempotency layer, outbox persistence, and lease-fenced background expiration sweepers across `@tentkart/server` and `@tentkart/client`.

Every booking and quotation conversion mutation runs inside a single MongoDB replica-set ACID `ClientSession` (`runWithRetryTransaction`) with canonical equipment lock ordering, `Equipment.stockGuardRevision` mutation, unique `{ equipmentId, allocationDate }` day-level allocation invariants, BigInt-safe integer paise pricing, and `Idempotency-Key` request fingerprinting. Live Razorpay payment capture, webhooks, refunds, and vendor settlements remain strictly deferred to Phase 7; unpaid bookings transition cleanly into `PENDING_PAYMENT` (`inventoryState: 'ALLOCATED'`) and are guarded against premature vendor confirmation (`409 PAYMENT_REQUIRED_BEFORE_APPROVAL`).

---

## 2. Implemented Files & Architectural Summary

### Backend (`server/src/`)
- **Domain Models:**
  - `server/src/modules/bookings/booking.model.ts`: `BookingModel` with immutable `lineItems`, `allocatedEquipment`, `priceSnapshot`, `policySnapshot`, `depositAccounting`, `statusHistory`, `paymentDeadlineAt`, `vendorApprovalDeadlineAt`, `status`, `paymentStatus`, `inventoryState`, and unique `bookingNumber` + `idempotencyKey`.
  - `server/src/modules/quotations/quotation.model.ts`: `QuotationModel` storing itemized line items, server-computed `BookingPriceSnapshot`, `validUntil`, `convertedBookingId`, and immutable `revisionHistory` audit entries (supporting `SYSTEM_SWEEPER` with nullable `actorUserId`).
  - `server/src/modules/bookings/idempotencyRecord.model.ts`: `IdempotencyRecordModel` with unique `{ scope: 1, userId: 1, key: 1 }` compound index (`BOOKING`, `QUOTATION_ACCEPT`).
  - `server/src/modules/outbox/outboxEvent.model.ts`: `OutboxEventModel` storing transactional domain events (`HOLD_CREATED`, `HOLD_RELEASED`, `HOLD_EXPIRED`, `BOOKING_CREATED`, `BOOKING_EXPIRED`, `BOOKING_AUTO_REJECTED`, `BOOKING_CONFIRMED`, `BOOKING_REJECTED`, `BOOKING_STATUS_UPDATED`, `QUOTATION_REQUESTED`, `QUOTATION_RESPONDED`, `QUOTATION_DECLINED`, `QUOTATION_REJECTED`, `QUOTATION_CONVERTED`).
  - `server/src/modules/jobs/sweeperLock.model.ts`: `SweeperLockModel` (`sweeper_locks`) providing distributed lease coordination.
- **Core Concurrency, Pricing & Workers:**
  - `server/src/utils/transaction.ts`: `runWithRetryTransaction` (`DEFAULT_MAX_TXN_RETRIES = 10`, `DEFAULT_MAX_COMMIT_RETRIES = 5`, full-jitter exponential backoff, commit-only retries for `UnknownTransactionCommitResult`, and `409 CONCURRENCY_CONFLICT` mapping when bounded retries exhaust under extreme contention).
  - `server/src/modules/inventory/inventoryEngine.service.ts`: `expandAndAggregateRequirements`, `releaseExpiredHoldsInSession` (lazy expiration reclamation inside the transaction), `allocateInventoryAtomic` (canonical equipment ID ordering + `stockGuardRevision` + `$expr` capacity guard), `convertHoldToConfirmedAtomic`, and `releaseAllocatedStockAtomic` (floor-guarded against negative counters).
  - `server/src/modules/inventory/hold.service.ts` & `hold.routes.ts`: `POST /api/v1/holds`, `GET /api/v1/holds/:holdId`, `DELETE /api/v1/holds/:holdId` (blocks releasing `CONVERTED` holds with `409 HOLD_ALREADY_CONVERTED`).
  - `server/src/modules/bookings/pricing.service.ts`: `computeStraightLineDistanceMeters`, `computeDeliveryDistanceForVendor` (outside transactions, enforces `serviceRadiusKm` + `STRAIGHT_LINE_ESTIMATE` detour multiplier), and `computeAuthoritativeBookingPricing` (BigInt integer paise arithmetic, separate refundable `securityDepositPaise`, provisional GST metadata).
  - `server/src/modules/bookings/booking.service.ts`, `booking.validation.ts`, `booking.controller.ts`, `booking.routes.ts`:
    - `POST /api/v1/bookings/quote-preview`
    - `POST /api/v1/bookings` (requires `Idempotency-Key`, SHA-256 request fingerprint check, replays committed response cleanly, rejects mismatched payloads with `422 IDEMPOTENCY_MISMATCH`)
    - `GET /api/v1/bookings/my`
    - `GET /api/v1/bookings/:id` (scoped to `CUSTOMER`, `VENDOR` tenant, or `SUPER_ADMIN`)
    - `POST /api/v1/bookings/:id/cancel`
  - `server/src/modules/quotations/quotation.service.ts`, `quotation.validation.ts`, `quotation.controller.ts`, `quotation.routes.ts`:
    - `POST /api/v1/quotations`, `GET /api/v1/quotations/my`, `GET /api/v1/quotations/:id`, `POST /api/v1/quotations/:id/reject`, `POST /api/v1/quotations/:id/accept` (`Idempotency-Key` + live inventory reservation via `expandAndAggregateRequirements` + `allocateInventoryAtomic`).
  - `server/src/modules/outbox/outbox.service.ts` & `server/src/modules/jobs/sweepers.service.ts`:
    - Lease-fenced `runHoldExpirySweep` (30s interval), `runBookingExpirationSweep` (60s interval — abandoned `PENDING_PAYMENT -> EXPIRED`, `AWAITING_VENDOR_APPROVAL` SLA timeout -> `AUTO_REJECTED`, and expired `QUOTED` quotations -> `EXPIRED`), and `runOutboxDispatchSweep` (5s interval). Workers automatically start on server listen when `NODE_ENV !== 'test'` and stop cleanly on `SIGINT`/`SIGTERM`.
  - **Vendor & Admin Extensions:**
    - `server/src/modules/vendors/vendorPortal.{validation,controller,routes}.ts`: `GET /api/v1/vendor/bookings`, `GET /api/v1/vendor/bookings/:id`, `POST /api/v1/vendor/bookings/:id/decision`, `PATCH /api/v1/vendor/bookings/:id/status`, `GET /api/v1/vendor/quotations`, `GET /api/v1/vendor/quotations/:id`, `POST /api/v1/vendor/quotations/:id/respond`.
    - `server/src/modules/admin/admin.{validation,controller,routes}.ts`: `GET /api/v1/admin/bookings`, `GET /api/v1/admin/bookings/:id`.
  - `server/src/app.ts` & `server/src/server.ts`: Mounted `/api/v1/holds`, `/api/v1/bookings`, `/api/v1/quotations`, registered all Phase 6 models for index verification (`ensureCriticalIndexes`), and hooked worker lifecycle startup/shutdown.

### Frontend (`client/src/`)
- `client/src/features/bookings/bookingApi.ts`: Typed Phase 6 API clients and badge helpers.
- `client/src/features/bookings/CheckoutPage.tsx` (`/checkout`): Server quote preview, delivery coordinate + address form, optional 15-minute inventory hold lock with live countdown & release, idempotency key tracking per cart draft, and `PENDING_PAYMENT` submission.
- `client/src/features/bookings/CustomerBookingsPage.tsx` (`/bookings`) & `BookingDetailPage.tsx` (`/bookings/:id`): Booking directory, timeline audit trail, immutable price & deposit snapshot breakdown, cancellation modal, and Phase 7 payment pending notice.
- `client/src/features/bookings/CustomerQuotationsPage.tsx` (`/quotations`): Customer quote list, revision view, and idempotent accept/decline actions.
- `client/src/features/vendor/VendorBookingsPage.tsx` (`/vendor/bookings`) & `VendorQuotationsPage.tsx` (`/vendor/quotations`): Replaces Phase 6 vendor placeholders with approve/reject/fulfillment controls and itemized quote pricing editor.
- `client/src/features/admin/AdminBookingsPage.tsx` (`/admin/bookings`): Replaces Phase 6 admin placeholder with live status counters, search, status/inventory filters, and read-only timeline inspector.
- Updated `CartPage.tsx`, `VendorStorefrontPage.tsx`, `CustomerLayout.tsx`, `VendorLayout.tsx`, `AdminLayout.tsx`, and `App.tsx` (all new routes lazy-loaded via `React.lazy`).

---

## 3. Acceptance Test Matrix & Automated Verification

Executed `npm run test` across `MongoMemoryReplSet` (server) and JSDOM/RTL (client):

| Suite / Acceptance Test | Scope Verified | Result |
| --- | --- | --- |
| `server/tests/bookingEngine.test.ts` — **AT-01** | 100 simultaneous customers contending for 12 chairs: `0` server `500`s, `<= 12` `201`s, remaining `409`, `heldQuantity === successes` | **PASS** |
| **AT-02 & AT-03** | Multi-equipment rollback when one SKU conflicts; 1-day setup + pickup buffer collision guard | **PASS** |
| **AT-04** | Concurrent vendor stock reduction (`stockGuardRevision`) racing customer booking | **PASS** |
| **AT-05** | Missing `Idempotency-Key` -> `400`, exact replay returns single booking (`replayed: true`), altered payload -> `422 IDEMPOTENCY_MISMATCH` | **PASS** |
| **AT-06 & AT-07** | Lazy expiry reclaim on expired hold + concurrent hold conversion vs `runHoldExpirySweep` race | **PASS** |
| **AT-08 & AT-11** | `PENDING_PAYMENT` expiration sweep, `409 PAYMENT_REQUIRED_BEFORE_APPROVAL` guard, `AWAITING_VENDOR_APPROVAL -> AUTO_REJECTED` SLA sweep | **PASS** |
| **AT-12 & AT-13** | Package + direct duplicate SKU aggregation (`30 + 20 = 50` single allocation) & immutable booking price snapshots after vendor price edits | **PASS** |
| **AT-14, AT-15 & Quotations** | Cross-vendor & cross-customer isolation, `OUTSIDE_SERVICE_RADIUS`, BigInt half-up paise arithmetic, provisional GST flag, full quote revision + conversion + cancellation release | **PASS** |
| **AT-16 & Section 17** | Distributed `SweeperLock` exclusion (`lockA: true, lockB: false`), `runWithRetryTransaction` commit retry path, and `OutboxEvent` dispatch (`COMPLETED`) | **PASS** |
| Phase 1–5 Regressions (`foundation`, `auth`, `discovery`, `vendor`, `admin`) | All 42 pre-existing server tests across 5 files | **PASS (42/42)** |
| Client Vitest Suite (`client/src/App.test.tsx`) | Checkout quote preview/hold UI, Admin Booking Monitor, Vendor Bookings transition, plus all Phase 1–5 UI tests | **PASS (20/20)** |

> **Scope Note (AT-09 / AT-10):** Webhook processing, late Razorpay capture refunds, and live Razorpay signature verification belong to **Phase 7** and were not implemented or fabricated in Phase 6.

---

## 4. Build, Code Quality & Live Replica Set Verification

- `npm run format`: Prettier clean (`0` syntax issues, all files formatted cleanly).
- `npm run lint`: ESLint passed with `0` errors and `0` warnings.
- `npm run typecheck`: Both `@tentkart/server` (`tsc --noEmit`) and `@tentkart/client` (`tsc -b`) passed cleanly with exit code `0`.
- `npm run test`: **51/51** server tests passed across 6 test files + **20/20** client tests passed (**71/71 total**).
- `npm run build`: Production TypeScript + Vite build succeeded cleanly (`✓ built in 5.18s`, `0` chunk size warnings):
  - Main initial JS chunk (`index-*.js`): **317.77 kB** (**105.56 kB** gzip)
  - New lazy route chunks: `CustomerBookingsPage` **5.24 kB** (`2.08 kB` gzip), `CustomerQuotationsPage` **5.89 kB** (`2.30 kB` gzip), `AdminBookingsPage` **6.96 kB** (`2.37 kB` gzip), `VendorBookingsPage` **7.78 kB** (`2.84 kB` gzip), `VendorQuotationsPage` **8.09 kB** (`3.01 kB` gzip), `BookingDetailPage` **11.17 kB** (`3.51 kB` gzip), `CheckoutPage` **17.18 kB** (`5.19 kB` gzip).
- **Live `npm run dev` Probe against local MongoDB 8.2 Replica Set (`rs0` on `127.0.0.1:27018`):**
  - Verified `/api/v1/health/ready` (`200`, `supportsTransactions: true`, `topology: 'replica_set'`, `indexesVerified: true`) and Vite UI (`200`).
  - Verified `npm run seed:dev`, `POST /api/v1/bookings/quote-preview` (`200`, `187000` paise), `POST /api/v1/holds` (`201`), `POST /api/v1/bookings` (`201` -> `TK-20261212-F7AEF6`) + idempotency replay (`200`, `replayed: true`), `POST /api/v1/bookings/:id/cancel` (`200`, `CANCELLED` / `RELEASED`), and `POST /api/v1/quotations` (`201` -> `TKQ-20261212-5DD9D6`).

---

## 5. Known Limitations & External Blockers

1. **Browser Automation / Playwright E2E (`BLOCKED`):** Carried forward from Phase 5.1 — `@playwright/test` is not installed (`node_modules/@playwright/test` absent) and sandboxed Chromium launch & outbound npm installs are restricted in this environment. All interactive UI workflows were verified via Vitest + React Testing Library (`20/20` tests) and live HTTP probes against `npm run dev`.
2. **External Integrations Deferred / Unconfigured:**
   - **Razorpay / Payments (Phase 7):** Intentionally deferred; bookings pause in `PENDING_PAYMENT` cleanly.
   - **Tax / GST Rules:** `gstRateBps` (default `1800` bps) remains marked provisional (`gstProvisional: true` + `taxTreatmentNote`) pending CA/tax sign-off before Phase 7 activation.
   - **Google Maps Road Distance:** Deterministic spherical distance + configurable `roadDetourMultiplierBps` (`STRAIGHT_LINE_ESTIMATE`) is used until `GOOGLE_MAPS_API_KEY` is configured.
   - **Cloudinary Live KYC Upload:** Fail-closed (`503`) remains intact when credentials are absent in `.env`.

---

## 6. Phase 7 Readiness Assessment

Phase 6 deliverables are complete and verified. TentKart is **READY to proceed to Phase 7 (Razorpay Payments, Webhook Idempotency, Refunds & Vendor Settlements)** upon explicit approval.
