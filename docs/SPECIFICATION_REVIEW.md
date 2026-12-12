# TentKart — Specification Review & Architectural Remediation Report

**Review Role:** Senior Software Architect, Database Architect & Security Engineer  
**Date:** December 11, 2026  
**Scope:** Pre-implementation technical review of TentKart planning documents (`PRD.md`, `ARCHITECTURE.md`, `DATABASE_SCHEMA.md`, `API_SPECIFICATION.md`, `BOOKING_ENGINE.md`, `SECURITY.md`, `IMPLEMENTATION_PLAN.md`).

---

## 1. Executive Review Outcome

The modular monolith MERN + TypeScript architecture is sound, but the initial draft specifications contained critical concurrency, crash-recovery, date-timezone, financial-rounding, and security gaps under production load. All 7 specification areas have now been revised across the `docs/` directory and verified for cross-document consistency.

---

## 2. Identified Issues & Proposed Corrections

### 2.1 Inventory Concurrency
| # | Identified Gap in Draft Specs | Resolution Applied Across Revised Specs |
| :-: | :--- | :--- |
| 1 | Redundant `totalReservedQuantity` field risked arithmetic drift from `confirmedQuantity + heldQuantity`. | Removed `totalReservedQuantity` from `InventoryAllocation` (`DATABASE_SCHEMA.md`, `BOOKING_ENGINE.md`). All conditional checks compute `{ $add: ['$confirmedQuantity', '$heldQuantity'] }` dynamically. |
| 2 | Duplicate equipment IDs or overlapping items across standalone equipment + packages were not explicitly aggregated before locking. | Added mandatory pre-lock **Package Expansion + Equipment Aggregation + Canonical Sorting** (`equipmentId`, `allocationDate` asc) so combined quantities are validated in one atomic check without deadlocks. |
| 3 | Concurrent first-time date allocation `upsert` (`E11000`) and MongoDB `TransientTransactionError` had no explicit retry strategy. | Added `runWithRetryTransaction()` using **one single `ClientSession`** per flow, `snapshot` readConcern, `majority` writeConcern, and bounded retry (`MAX_TXN_RETRIES = 5`, exponential jitter) on `TransientTransactionError`, `UnknownTransactionCommitResult`, and allocation `E11000`. |
| 4 | Snapshot isolation write-skew when vendor reduces `totalQuantity` concurrently with customer checkout. | Added `Equipment.stockGuardRevision` field touched by **both** inventory allocations and vendor stock reductions inside ACID transactions, forcing WiredTiger `WriteConflict` serialization. |
| 5 | Equipment soft-deletion didn't verify `ACTIVE` holds alongside future allocations; holds/bookings lacked immutable date ranges if buffer days later changed. | Deletion now checks both future `InventoryAllocation` and `ACTIVE` `InventoryHold` inside a transaction; every `InventoryHold` and `Booking` stores immutable `allocatedItems` / `allocatedEquipment` (`allocationDates[]`). Startup index verification (`ensureCriticalIndexes`) blocks server boot if `{ equipmentId, allocationDate }` unique index is missing. |

### 2.2 Hold & Booking Expiration
| # | Identified Gap | Resolution Applied |
| :-: | :--- | :--- |
| 1 | `PENDING_PAYMENT` bookings lacked a dedicated abandonment expiration sweeper; risk of reliance on MongoDB TTL. | Added both `holdSweeper` (30s) and `bookingExpirationSweeper` (60s) and explicitly prohibited MongoDB TTL deletion on `inventory_holds` so stock release always runs inside transactions with audit history. |
| 2 | Missing double-release / double-allocation guard and multi-instance race protection. | Added explicit `Booking.inventoryState` (`NONE | ALLOCATED | RELEASED`) and `InventoryHold.inventoryState` preconditions inside transactions, plus `sweeper_locks` distributed lease locks across instances and strict `now >= expiresAt` boundary semantics. |
| 3 | Missing vendor approval SLA timeout handling. | Added `vendorApprovalDeadlineAt` (`vendor.pricingConfig.approvalSlaHours`, default 12h); `bookingExpirationSweeper` auto-transitions expired unapproved bookings to `AUTO_REJECTED`, releases stock, and inserts a durable automated `Refund` + `OutboxEvent`. |

### 2.3 Payment Architecture & Outbox
| # | Identified Gap | Resolution Applied |
| :-: | :--- | :--- |
| 1 | Creating Razorpay orders synchronously inside or immediately alongside checkout risked partial failures/duplicate orders and held DB locks if placed in transactions. | Enforced strict rule: **zero external HTTP calls inside MongoDB transactions**. Checkout persists `Booking` + durable `PaymentIntent ('INTENT_CREATED')` + `OutboxEvent` inside Transaction 1, then calls `razorpay.orders.create` post-commit. Added `paymentReconciliationSweeper`. |
| 2 | Missing idempotency keys on booking creation, payment orders, and refunds; weak handling of out-of-order and post-expiry late payments. | Added `idempotency_records` + `Idempotency-Key` headers; separated `Booking`, `PaymentIntent`, `Refund`, and `Settlement` state machines; webhook now verifies `amount`, `currency`, `orderId`, `status === 'captured'` and detects `capturedAfterExpiry` to trigger automated `LATE_PAYMENT_AFTER_EXPIRY` refunds via `OutboxEvent`. |

### 2.4 Date Handling
| # | Identified Gap | Resolution Applied |
| :-: | :--- | :--- |
| 1 | Ambiguity between UTC `Date` and Indian local event calendar dates (`YYYY-MM-DD`). | Standardized `vendor.timezone` (default `'Asia/Kolkata'`) for interpreting calendar dates (`eventStartDate`, `eventEndDate`, `allocationDate` as `YYYY-MM-DD`), keeping all instant timestamps (`createdAt`, `expiresAt`, deadlines) strictly in UTC. Enforced calendar validity and `maxBookingDurationDays` (`30` days). |

### 2.5 Pricing Engine
| # | Identified Gap | Resolution Applied |
| :-: | :--- | :--- |
| 1 | Ambiguity in delivery distance measurement (`km` float vs `metres`, straight-line vs road) and JS floating-point risks in GST/commission bps math. | Standardized **`deliveryDistanceMeters`** (integer metres): `$geoNear` spherical metres for discovery, Google Maps Distance Matrix **road distance** (`distanceCalculationMethod: 'ROAD_DISTANCE'`) for checkout with documented detour-factor fallback. Used **`BigInt` intermediate arithmetic** with deterministic half-up rounding, non-negative bounds validation, immutable `priceSnapshot` + `policySnapshot`, and segregated `depositAccounting`. |

### 2.6 Security
| # | Identified Gap | Resolution Applied |
| :-: | :--- | :--- |
| 1 | Public KYC URLs, missing CSRF on cookie refresh, unverified Socket.IO room joins, incomplete log redaction rules. | Switched KYC uploads to Cloudinary `type: 'authenticated'` with **60-second signed URLs** + `KYC_DOCUMENT_ACCESSED` audit logs; added double-submit `X-CSRF-Token` + `Origin` checks on refresh/logout + token family reuse detection; added server-side DB authorization on every Socket.IO `room:join`; added recursive Winston PII/secret redactor; blocked public `SUPER_ADMIN` signup. |

### 2.7 Testing
| # | Identified Gap | Resolution Applied |
| :-: | :--- | :--- |
| 1 | Needed concrete high-concurrency, crash-recovery, and edge-case acceptance tests. | Added 16 explicit automated acceptance tests (`AT-01` through `AT-16`) in `IMPLEMENTATION_PLAN.md` backed by `MongoMemoryReplSet`. |

---

## 3. Core Architectural Decisions Record (ADR Summary)

1. **No Redundant `totalReservedQuantity` Column:** Eliminates dual-write/sync bugs; capacity check always evaluates `$confirmedQuantity + $heldQuantity <= totalQuantity`.
2. **Stock-Guard Revision (`Equipment.stockGuardRevision`):** Chosen over distributed Redis locks because it guarantees native ACID conflict serialization inside the primary MongoDB Replica Set without cross-system lock split-brain.
3. **Transactional Outbox (`outbox_events`) Over Best-Effort Post-Commit Calls:** Guarantees Razorpay refunds and Socket.IO/notifications survive process crashes between DB commit and external IO.
4. **MongoDB Sweeper Leases + Atomic Claims Over MongoDB TTL:** TTL indexes delete silently without decrementing `InventoryAllocation`; explicit sweepers preserve audit trails and guarantee atomic release.
5. **Authenticated Cloudinary Assets for KYC:** Prevents PII/tax document leakage via guessed or leaked CDN URLs.

---

## 4. Unresolved Business Assumptions Requiring Stakeholder Validation

Before production launch, product/finance stakeholders should confirm the following configurable assumptions (currently parameterized in `PlatformConfig` / `Vendor.pricingConfig`):

1. **Vendor Approval SLA (`vendorApprovalSlaHours = 12h`):** Confirm exact timeout hours before an unacknowledged paid booking auto-rejects & refunds, and whether shorter SLAs apply for last-minute bookings (e.g., events `< 48h` away).
2. **GST Rate & Vendor Registration Threshold:** Currently assumes 18% GST (`1800` bps) applies on rental + delivery + installation when `vendor.pricingConfig.gstRegistered === true`, and 0% when false. Confirm HSN/SAC tax treatment for tents/catering utensils vs generators.
3. **Section 194-O TDS & E-Commerce GST TCS (India Compliance):** Marketplace settlements will likely require statutory 1% TDS / 0.5%–1% TCS deductions depending on turnover & PAN/GST status. Require Chartered Accountant sign-off before turning on live vendor payout batches.
4. **Security Deposit Forfeiture & Taxability:** Deposits are excluded from GST & commission upfront. If part of a deposit is forfeited for equipment damage, confirm whether that damage recovery requires a tax invoice/GST note.
5. **Distance Pricing Fallback:** When Google Maps Distance Matrix API experiences transient outages during checkout, fallback multiplies spherical `$geoNear` metres by `roadDetourMultiplierBps` (`12500` = 1.25x). Confirm whether fallback is acceptable or checkout should temporarily pause.
6. **Cancellation Refund Slabs:** Confirm exact `cancellationRules` tiers (e.g., `> 7 days = 90%`, `3–7 days = 50%`, `< 72h = 0%`) before customer rollout.

---

## 5. Final Acceptance Criteria for Revised Specifications

Implementation may begin once approved, contingent on Phase 1–9 delivering:
- Verified startup compound indexes and `runWithRetryTransaction` across all inventory/booking mutations.
- Multi-instance safe `holdSweeper`, `bookingExpirationSweeper`, `outboxWorker`, and `paymentReconciliationSweeper`.
- Zero external HTTP calls inside DB transactions.
- 100% pass rate on all **16 Acceptance Tests (`AT-01`–`AT-16`)** listed in [IMPLEMENTATION_PLAN.md](file:///c:/projects/easybook/docs/IMPLEMENTATION_PLAN.md).
