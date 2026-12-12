# TentKart — Master Implementation Plan (9 Phases) & Acceptance Test Plan (Revised)

**Methodology:** Phased Modular Monolith Delivery  
**Rule:** Each phase completes implementation, validation, and automated tests before moving to the next phase.

---

## Phase Roadmap Overview

| Phase | Name | Primary Focus | Key Dependencies |
| :---: | :--- | :--- | :--- |
| **1** | **Project Foundation** | Monorepo setup, TS, Tailwind, Express, MongoDB + Index Verification, Winston (redaction), Swagger, Env | None |
| **2** | **Authentication & Authorization** | Refresh rotation + reuse detection, CSRF guard, bcrypt, RBAC, Customer/Vendor isolation, AuditLog | Phase 1 |
| **3** | **Customer Website** | Google Maps location, `$geoNear` discovery, filters, vendor storefront, single-vendor cart | Phase 1, 2 |
| **4** | **Vendor Dashboard** | Private Cloudinary KYC (`authenticated`), catalogue CRUD + `stockGuardRevision`, packages, calendar | Phase 2 |
| **5** | **Super Admin Dashboard** | Analytics, KYC signed-URL review, dynamic categories, commissions, complaints, audit logs | Phase 2, 4 |
| **6** | **Booking & Inventory Engine** | `Asia/Kolkata` calendar math, buffers, package expansion, single-session ACID txns, `holdSweeper`, `bookingExpirationSweeper`, vendor SLA | Phase 3, 4 |
| **7** | **Payment Integration** | `BigInt`/paise engine, road distance metres, durable `PaymentIntent`/`Refund`, post-commit Razorpay, raw HMAC webhooks, outbox, settlements | Phase 5, 6 |
| **8** | **Tracking, Notifications & Reviews** | Authorized Socket.IO room subscriptions, outbox-driven notifications, cancellations, reviews | Phase 6, 7 |
| **9** | **Testing & Deployment** | Full 16-scenario acceptance & stress suite (`MongoMemoryReplSet`), security sweep, Docker & prod build | All Phases |

---

## Detailed Phase Breakdown

### Phase 1: Project Foundation
- **Implementation Tasks:**
  1. Initialize `client/` (React + Vite + TypeScript + Tailwind + React Router + TanStack Query + Zustand + Axios + RHF/Zod + Lucide) and `server/` (Node.js + Express + TypeScript + Mongoose + Zod + Winston + Swagger).
  2. Configure Zod fail-fast `env.ts` and `.env.example` templates.
  3. Configure MongoDB Replica Set connection manager + `ensureCriticalIndexes()` startup verification (server refuses to listen if unique compound index `{ equipmentId: 1, allocationDate: 1 }` is missing).
  4. Configure Winston structured JSON logger with recursive secret/PII redactor, correlation `requestId`, `helmet`, strict `CORS_ORIGIN`, centralized `AppError`, and `/api/docs` Swagger UI.
  5. Build frontend design primitives (`Button`, `Input`, `Card`, `Modal`, `Badge`, `Skeleton`, `EmptyState`, `ErrorState`, `Toast`).
- **Dependencies:** None.
- **Expected Deliverables:** Clean `client/` & `server/` builds, `/api/v1/health`, `/api/docs`, verified startup indexes.
- **Acceptance Criteria:**
  - Startup fails immediately if critical DB indexes or required env vars fail validation.
  - Sensitive tokens/passwords/PII are redacted in Winston log output.

---

### Phase 2: Authentication & Authorization
- **Implementation Tasks:**
  1. Implement `User` model (`CUSTOMER`, `VENDOR`, `SUPER_ADMIN` with `refreshTokenSessions` family tracking).
  2. Implement `POST /auth/register` (Zod strictly allows ONLY `CUSTOMER` or `VENDOR`), `/auth/login`, `/auth/refresh`, `/auth/logout`, `/auth/me`, `/users/me/addresses` with `bcrypt` (cost 12), `HttpOnly`/`SameSite=Strict` refresh cookie, CSRF double-submit + `Origin` verification, and refresh token reuse revocation.
  3. Build `authenticateJwt`, `authorizeRoles`, `enforceVendorOwnership`, and `AuditLog` append-only writer.
  4. Build Login, Register, Profile/Addresses UI, and Axios CSRF + silent refresh interceptor.
- **Dependencies:** Phase 1.
- **Expected Deliverables:** Secure cookie/JWT session lifecycle, customer/vendor isolation guards, protected UI routing.
- **Acceptance Criteria:**
  - Submitting `role: 'SUPER_ADMIN'` on `/auth/register` fails with `400`.
  - Presenting an already-rotated refresh token revokes the full session family and emits `SECURITY_REFRESH_TOKEN_REUSE` audit log.
  - Missing/mismatched `X-CSRF-Token` on `/auth/refresh` fails with `403`.

---

### Phase 3: Customer Website (Discovery & Storefront)
- **Implementation Tasks:**
  1. Build `Category` model & `GET /categories`.
  2. Integrate Google Maps Places & Geolocation into Zustand `locationStore` + Zomato-inspired sticky `Location | Dates | Search` header.
  3. Implement `GET /discovery/nearby` (`2dsphere` `$geoNear` on `APPROVED` vendors, distance in integer metres, price/rating/distance/availability filters, pagination) & `GET /vendors/:slug`.
  4. Build Discovery page, Vendor Storefront (individual SKUs + packages + date-range availability in vendor timezone), and single-vendor Zustand `cartStore` with switch-vendor replacement confirmation.
- **Dependencies:** Phase 1, 2.
- **Expected Deliverables:** Responsive discovery, storefront, and single-vendor cart UX.
- **Acceptance Criteria:**
  - Unapproved vendors or vendors outside `serviceRadiusKm` never appear in `/discovery/nearby`.
  - Adding an item from Vendor B while Vendor A items exist prompts replacement confirmation cleanly.

---

### Phase 4: Vendor Dashboard
- **Implementation Tasks:**
  1. Implement `Vendor` model (`timezone: 'Asia/Kolkata'`, `2dsphere`, `pricingConfig`, encrypted KYC fields) and Cloudinary integration: public upload for equipment/banners AND **private `type: 'authenticated'` upload for KYC documents** + `GET /vendor/kyc/documents/:docId/signed-url` (60s signed URL + `AuditLog`).
  2. Implement `Equipment` (`stockGuardRevision`, `setupBufferDays`, `pickupBufferDays`) & `EventPackage` models and `/vendor/equipment` & `/vendor/packages` CRUD strictly scoped to `req.vendor._id`.
  3. Ensure `PATCH /vendor/equipment/:id` stock reduction executes inside `runWithRetryTransaction` incrementing `stockGuardRevision` and rejecting if `newTotalQuantity < maxReservedFutureDates`; `DELETE /vendor/equipment/:id` checks active holds & future reservations inside transaction.
  4. Build Vendor Onboarding Wizard (`/vendor/onboarding`), Catalogue Manager, Package Builder, and Date-Wise Calendar (`/vendor/calendar`).
- **Dependencies:** Phase 2.
- **Expected Deliverables:** Private KYC submission, tenant-isolated catalogue/package management, concurrency-safe stock controls, and calendar view.
- **Acceptance Criteria:**
  - KYC assets have no permanent public URL; access generates 60s signed URLs and audit entries.
  - Cross-vendor equipment edits/deletes return `403`/`404`.

---

### Phase 5: Super Admin Dashboard
- **Implementation Tasks:**
  1. Implement `PlatformConfig` and `/admin/*` endpoints: analytics, vendor approval/rejection/suspension, private KYC 60s signed-URL viewer, dynamic categories, commissions, complaints, audit logs.
  2. Build Super Admin Console (`/admin/*`) covering all operational views.
- **Dependencies:** Phase 2, 4.
- **Expected Deliverables:** Governance console with immutable audit trail.
- **Acceptance Criteria:**
  - Every KYC view/decision, category mutation, commission change, and settlement action writes an immutable `AuditLog`.

---

### Phase 6: Booking & Inventory Engine
- **Implementation Tasks:**
  1. Implement `InventoryAllocation` (without redundant `totalReservedQuantity`), `InventoryHold` (immutable `allocatedItems`, NO MongoDB TTL), `Booking` (immutable `priceSnapshot`, `policySnapshot`, `allocatedEquipment`, `inventoryState`), `Quotation`, `OutboxEvent`, `IdempotencyRecord`, and `SweeperLock`.
  2. Implement `Asia/Kolkata` calendar date utilities (`YYYY-MM-DD`, max duration `30` days, buffer expansion) and package-expansion + duplicate-SKU aggregation + canonical sort ordering.
  3. Implement `runWithRetryTransaction` (`MAX_TXN_RETRIES = 5`, handling `TransientTransactionError`, `UnknownTransactionCommitResult`, `E11000` upsert collisions) with shared `ClientSession` and `stockGuardRevision` guard.
  4. Implement **`holdSweeper`** (30s) and **`bookingExpirationSweeper`** (60s) with distributed lease locks (`sweeper_locks`) and atomic document state claims (`PENDING_PAYMENT -> EXPIRED`, `AWAITING_VENDOR_APPROVAL -> AUTO_REJECTED`).
  5. Build `/holds`, `/bookings`, `/quotations`, `/vendor/bookings` APIs and Checkout, Quotation, and Vendor Fulfillment UIs.
- **Dependencies:** Phase 3, 4.
- **Expected Deliverables:** Double-booking-proof inventory engine, holds, idempotent checkout, custom quotes, and lease-locked sweepers.
- **Acceptance Criteria:**
  - Package + individual equipment orders sharing the same SKU aggregate before allocation.
  - Abandoned `PENDING_PAYMENT` bookings and expired holds release stock cleanly with zero double-release.
  - Vendor SLA timeouts auto-reject and enqueue automated refund outbox events.

---

### Phase 7: Payment Integration & Financial Engine
- **Implementation Tasks:**
  1. Implement integer paise + `BigInt` pricing engine, Google Maps Distance Matrix road distance (`deliveryDistanceMeters`, with straight-line fallback) called *before* DB transaction, segregated `depositAccounting`, GST/commission range validation, and reconciliation helpers.
  2. Implement durable `PaymentIntent`, `Refund`, `WebhookEvent`, and `Settlement` models.
  3. Build two-phase checkout (`Transaction 1`: create `Booking` + `PaymentIntent` + `OutboxEvent` -> **Post-commit**: `razorpay.orders.create` -> update `razorpayOrderId`), `POST /payments/verify` (amount/currency/order/captured checks), raw-body HMAC webhook handler (duplicate, out-of-order, and late post-expiry auto-refund handling), `outboxWorker` (5s), and `paymentReconciliationSweeper` (2m).
  4. Build Razorpay Checkout integration, Vendor Earnings/Settlements UI (`/vendor/settlements`), and Admin Settlements & Refunds UIs.
- **Dependencies:** Phase 5, 6.
- **Expected Deliverables:** Crash-safe Razorpay payments, idempotent webhooks, transactional outbox, automated late/rejection refunds, and reconciled settlements.
- **Acceptance Criteria:**
  - Zero external HTTP calls occur inside MongoDB transactions.
  - Duplicate/out-of-order webhooks and post-expiry payments behave deterministically with zero double-charges or phantom confirmations.

---

### Phase 8: Tracking, Notifications & Reviews
- **Implementation Tasks:**
  1. Configure Socket.IO with JWT handshake + server-authorized `room:join` checks (`user:`, `vendor:`, `booking:`, `admin:`).
  2. Wire `outboxWorker` to Socket.IO broadcasts and `Notification` DB persistence.
  3. Build Customer Live Booking Tracker (`/bookings/:id`), Cancellation modal (refund calculation via `policySnapshot`), Complaints page, and verified `COMPLETED`-only Reviews.
- **Dependencies:** Phase 6, 7.
- **Expected Deliverables:** Authorized real-time tracking, notifications, cancellations, complaints, and reviews.
- **Acceptance Criteria:**
  - Unauthorized users attempting `room:join` on another customer/vendor's `booking:<id>` are rejected (`403`) and logged.

---

### Phase 9: Comprehensive Testing & Deployment Readiness
- **Implementation Tasks:**
  1. Execute full automated unit, integration, concurrency stress, and security test suite against `MongoMemoryReplSet` (real ACID transactions).
  2. Verify Swagger `/api/docs`, MongoDB index coverage (`explain()` checks), TypeScript strict checks, and responsive UI sweep.
  3. Create `Dockerfile`, `docker-compose.yml` (MongoDB Replica Set + API + Client), and deployment verification checklist.
- **Dependencies:** Phases 1–8.
- **Expected Deliverables:** Passing 16-scenario acceptance test suite, green CI builds, production container setup.

---

## Detailed Acceptance Test Plan (Mandatory 16 Scenarios)

Every scenario below MUST have a reproducible automated test inside `server/tests/acceptance/` running against `MongoMemoryReplSet` (and unit tests for math/date logic):

| ID | Test Scenario | Execution Method & Setup | Expected System Behavior & Assertions |
| :-: | :--- | :--- | :--- |
| **AT-01** | **100 Simultaneous Customers Reserving Same Limited Inventory** | Equipment stock = `10` units; fire `Promise.all` of 100 concurrent `POST /holds` (and/or `POST /bookings`) requesting `2` units each on identical dates. | Exactly **5** requests succeed (`201`); **95** fail cleanly (`409 INSUFFICIENT_INVENTORY`); DB `InventoryAllocation.heldQuantity === 10` (or `confirmedQuantity === 10`); zero `E11000` unhandled errors; zero negative balances. |
| **AT-02** | **Multi-Equipment & Multi-Date Transaction Rollback** | Cart has SKU A (10 available on Dec 20–21) and SKU B (10 available on Dec 20, **0** available on Dec 21). Submit checkout. | Transaction aborts on SKU B Dec 21; **0** allocation documents/quantities incremented for SKU A on Dec 20–21; **0** `Booking` or `PaymentIntent` rows left behind. |
| **AT-03** | **Setup & Pickup Buffer Collisions** | SKU has `setupBufferDays: 1`, `pickupBufferDays: 1`, stock = `5`. Booking 1 confirms all `5` units for event `2026-12-20..2026-12-21` (locks `Dec 19..22`). Booking 2 requests `1` unit for `2026-12-19..2026-12-19` and Booking 3 requests `2026-12-22..2026-12-23`. | Both Booking 2 and Booking 3 are rejected with `409 INSUFFICIENT_INVENTORY` because buffer dates `Dec 19` and `Dec 22` have `available = 0`. Booking 4 for `Dec 23..24` (if no setup buffer overlap) or `Dec 24..25` succeeds. |
| **AT-04** | **Concurrent Vendor Stock Reduction & Customer Booking** | SKU `totalQuantity = 10` with `4` already booked. Concurrently execute Customer `POST /bookings` for `5` units AND Vendor `PATCH /vendor/equipment/:id` reducing `totalQuantity` to `6`. | Shared `stockGuardRevision` causes WiredTiger serialization: either Booking (total `9`) commits first and Stock Reduction (`6 < 9`) fails with `409 STOCK_BELOW_RESERVED`, OR Stock Reduction (`6`) commits first and Booking (`4+5=9 > 6`) fails with `409`. Never both commit! |
| **AT-05** | **Duplicate Booking Requests (`Idempotency-Key`)** | Fire two identical `POST /bookings` calls concurrently (and sequentially) with the same `Idempotency-Key` header. Also test same key with modified item quantity. | Identical pair returns the **single** created booking (`bookingNumber` identical, stock deducted once); modified payload with same key returns `422 IDEMPOTENCY_MISMATCH`. |
| **AT-06** | **Hold Expiration During Checkout** | Create `InventoryHold` (`expiresAt` backdated or waited past expiry). Customer submits `POST /bookings` referencing expired `holdId`. | Rejected (`409 HOLD_EXPIRED` / triggers revalidation failure); `holdSweeper` / lazy release frees `heldQuantity` to `0`. |
| **AT-07** | **Concurrent Hold Conversion & Expiration Race** | Run `POST /bookings` (converting hold at boundary) simultaneously with `holdSweeper` trying to expire the same hold (`Promise.all`). | Atomic hold precondition ensures **either** conversion wins (`HOLD -> TRANSFERRED_TO_BOOKING`, stock stays `confirmedQuantity`) **or** expiration wins (`ACTIVE -> EXPIRED`, `heldQuantity -> 0`). Never both! Stock count invariant holds (`confirmed + held <= total`). |
| **AT-08** | **Abandoned `PENDING_PAYMENT` Bookings** | Create booking (`PENDING_PAYMENT`, `paymentDeadlineAt <= now`, `confirmedQuantity = 5`). Run `bookingExpirationSweeper` across two simulated instances concurrently. | Exactly one instance transitions `PENDING_PAYMENT -> EXPIRED`, sets `inventoryState: 'RELEASED'`, decrements `confirmedQuantity` by `5` once, and leaves `confirmedQuantity === 0`. |
| **AT-09** | **Duplicate & Out-of-Order Payment Webhooks** | Send `payment.captured` webhook 3x with same `x-razorpay-event-id`; also simulate `payment.failed` arriving *after* `payment.captured`, and webhook arriving *before* frontend `/payments/verify`. | Duplicate webhooks return `200 { duplicate: true }` with zero double mutations; late `payment.failed` does not downgrade `CAPTURED`; subsequent `/payments/verify` returns `200` idempotently. |
| **AT-10** | **Late Payment After Inventory Release** | Booking expires via `bookingExpirationSweeper` (`status: 'EXPIRED'`, `inventoryState: 'RELEASED'`). Then Razorpay delivers valid `payment.captured` webhook for its `razorpayOrderId`. | Booking remains `EXPIRED` (stock NOT re-claimed/confirmed); `PaymentIntent` records `CAPTURED (capturedAfterExpiry: true)`; durable `Refund` (`PENDING_INITIATION`, `'LATE_PAYMENT_AFTER_EXPIRY'`) + `OutboxEvent` created atomically; `outboxWorker` calls mocked Razorpay refund once. |
| **AT-11** | **Vendor Rejection & SLA Auto-Rejection Refund Processing** | (a) Vendor rejects `AWAITING_VENDOR_APPROVAL` booking. (b) Second paid booking misses `vendorApprovalDeadlineAt` and triggers `bookingExpirationSweeper`. | Both atomically release `confirmedQuantity`, transition to `REJECTED` / `AUTO_REJECTED`, and enqueue durable full `Refund` + `OutboxEvent`, initiating Razorpay refund post-commit. |
| **AT-12** | **Package & Individual Equipment Inventory Collisions** | SKU Chair has `totalQuantity = 100`. Package "Wedding 80" includes `80` Chairs. Customer checks out 1x Package + `30` standalone Chairs on same dates (total `110 > 100`). Also test Package booking followed by standalone booking for `25` Chairs. | Combined cart (`80 + 30 = 110`) aggregated prior to lock and rejected with `409`; separate Package booking (`80`) followed by standalone booking (`25`) fails cleanly with `409 (20 left)`. |
| **AT-13** | **Immutable Pricing After Vendor Price Changes** | Booking confirmed at `₹1,000/day` (`100000` paise), delivery ₹500, GST 18%. Vendor updates equipment rate to `₹2,500/day` and `gstRateBps` changes. Fetch `GET /bookings/:id` and settle. | `booking.priceSnapshot` and `booking.policySnapshot` remain strictly identical to original booking-time amounts (`100000` paise/day). |
| **AT-14** | **Cross-Vendor & Cross-Customer Unauthorized Access** | Vendor B calls `GET/PATCH/DELETE` on Vendor A's equipment, bookings, quotations, signed KYC URL, and Socket `room:join`; Customer B accesses Customer A's booking/hold; public calls `/auth/register` with `role: 'SUPER_ADMIN'`. | All unauthorized resource accesses return `403 Forbidden` (or `404` scoped); Socket room join emits `room:error` (`403`); `SUPER_ADMIN` registration rejected (`400`). |
| **AT-15** | **Financial Rounding & Reconciliation** | Test prime/odd numbers across `BigInt` paise math (e.g., `3333` paise/day * 3 days, `4125m` road distance * `₹17/km`, `18%` GST, `30%` advance, `12.5%` commission, separate ₹5,000 security deposit, partial refund). | Zero floating-point drift; `advance + balance === grandTotal`; `gst + commission` exclude deposit; reconciliation formula matches `NetCustomerCash - PlatformCommission === VendorNet + RefundAdjustments` to exact `1` paisa. |
| **AT-16** | **Server Restart Mid-Payment & Mid-Refund Processing** | (a) Kill/simulate failure right after DB commit of `Booking` + `PaymentIntent ('INTENT_CREATED')` before Razorpay `orders.create` finishes, then restart & invoke `/payments/create-order` or reconciler. (b) Simulate crash after creating `Refund ('PENDING_INITIATION')` + `OutboxEvent` before Razorpay refund API runs, then boot `outboxWorker`. | (a) Resumes existing `PaymentIntent` cleanly with `idempotencyKey`, creates single Razorpay order, zero orphaned bookings. (b) `outboxWorker` reclaims stale/pending `OutboxEvent` after restart and executes Razorpay refund idempotently without duplicate refunds. |
