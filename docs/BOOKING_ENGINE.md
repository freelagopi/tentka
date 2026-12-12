# TentKart — Booking, Inventory & Pricing Engine Specification (Revised)

**Goal:** Guarantee zero double-bookings under high concurrency, exact calendar-date buffer protection in vendor timezone (`Asia/Kolkata`), non-blocking external API orchestration, reliable multi-instance sweepers, idempotent state transitions, and deterministic integer-paise / `BigInt` financial accounting.

---

## 1. Timezone, Calendar Dates & Buffer Expansion

### 1.1 Calendar Date Discipline
- **Vendor Timezone:** Each vendor configures `timezone` (IANA string, default `'Asia/Kolkata'`).
- **Calendar Date Format:** `eventStartDate` and `eventEndDate` are pure calendar date strings `'YYYY-MM-DD'`. All `allocationDate` values in `inventory_allocations` are `'YYYY-MM-DD'`.
- **"Today" & Validation Rules:**
  - `todayInVendorTz = formatInTimeZone(new Date(), vendor.timezone, 'yyyy-MM-dd')`.
  - Valid calendar check rejects impossible dates (e.g., `'2026-02-30'`).
  - `eventStartDate >= todayInVendorTz`.
  - `eventEndDate >= eventStartDate`.
  - `rentalDays = diffCalendarDays(eventStartDate, eventEndDate) + 1`, enforced within `1 <= rentalDays <= PlatformConfig.maxBookingDurationDays` (default `30`).
  - `eventStartDate <= addCalendarDays(todayInVendorTz, PlatformConfig.maxAdvanceBookingDays)` (default `365`).
- **UTC Timestamps:** All operational timestamps (`createdAt`, `expiresAt`, `paymentDeadlineAt`, `vendorApprovalDeadlineAt`, `paidAt`) are stored strictly in **UTC**.

### 1.2 Setup & Pickup Buffer Expansion
- Every `Equipment` and `EventPackage` specifies `setupBufferDays` and `pickupBufferDays` (`0..14`).
- For each underlying `Equipment` SKU:
  - `allocationStartDate = subtractCalendarDays(eventStartDate, effectiveSetupBufferDays)`
  - `allocationEndDate = addCalendarDays(eventEndDate, effectivePickupBufferDays)`
  - `allocationDates = enumerateCalendarDates(allocationStartDate, allocationEndDate)`
- Customer rental billing uses `rentalDays` (`eventStartDate..eventEndDate`), while inventory availability locks all dates in `allocationDates` (immutable snapshot stored on every hold and booking).

---

## 2. Inventory Aggregation, Package Expansion & Concurrency Control

### 2.1 Item Normalization & Deduplication
Before reserving or checking inventory for a cart containing standalone equipment AND/OR packages:
1. **Expand Packages:** Fetch every referenced `EventPackage` (owned by `vendorId`, `isActive: true`, `isDeleted: false`). For package quantity $P$, expand each component `{ equipmentId, quantity }` to `quantity * P` units, carrying `max(item.setupBufferDays, package.setupBufferDays)` and `max(item.pickupBufferDays, package.pickupBufferDays)`.
2. **Aggregate Duplicate Equipment IDs:** Merge standalone items + expanded package items into a single `Map<equipmentId, AggregatedRequirement>`:
   - `aggregatedQuantity = sum(quantities)`
   - `setupBufferDays = max(setupBufferDays across sources for that SKU)`
   - `pickupBufferDays = max(pickupBufferDays across sources for that SKU)`
3. **Canonical Lock Ordering:** Sort entries ascending by `equipmentId.toString()` and dates ascending by `YYYY-MM-DD` to eliminate multi-resource transaction deadlocks.

### 2.2 Single-Session Bounded-Retry Transactional Allocation
All inventory checks, skeleton upserts, stock mutations, hold creations, hold conversions, and releases execute using **one shared Mongoose `ClientSession`** inside `runWithRetryTransaction`:
- `session.startTransaction({ readConcern: { level: 'snapshot' }, writeConcern: { w: 'majority' }, readPreference: 'primary' })`
- Retry loop (`MAX_TXN_RETRIES = 5` with exponential backoff + jitter) retries ONLY on:
  - MongoDB error label `'TransientTransactionError'`
  - MongoDB error label `'UnknownTransactionCommitResult'`
  - Duplicate key `code === 11000` on `inventory_allocations` first-time document creation.
- Startup enforces `{ equipmentId: 1, allocationDate: 1 }` unique compound index via `ensureCriticalIndexes()` before serving requests.

### 2.3 Shared Guard Against Concurrent Vendor Stock Reduction (`stockGuardRevision`)
To prevent MongoDB snapshot isolation write-skew when a vendor reduces `totalQuantity` concurrently with a customer booking:
1. **Booking / Hold Allocation:** Inside the transaction, execute `Equipment.findOneAndUpdate({ _id: equipmentId, vendorId, isDeleted: false, isAvailable: true, totalQuantity: { $gte: aggregatedQuantity } }, { $inc: { stockGuardRevision: 1 } }, { session, new: true })`.
2. **Vendor Stock Reduction (`PATCH /vendor/equipment/:id`):** Inside the same `runWithRetryTransaction`:
   - Also execute `Equipment.findOneAndUpdate({ _id: equipmentId, vendorId, isDeleted: false }, { $inc: { stockGuardRevision: 1 }, $set: { totalQuantity: newTotalQuantity } }, { session, new: true })`.
   - Query `InventoryAllocation` for `allocationDate >= todayInVendorTz` checking no date has `(confirmedQuantity + heldQuantity) > newTotalQuantity`. If any date exceeds `newTotalQuantity`, throw `409 STOCK_BELOW_RESERVED` and roll back!
   - Because both operations mutate `Equipment.stockGuardRevision` inside snapshot transactions, WiredTiger guarantees strict serialization via `WriteConflict` + bounded retry!
3. **Equipment Soft Deletion (`DELETE /vendor/equipment/:id`):** Inside transaction, checks `InventoryAllocation` (`allocationDate >= todayInVendorTz` with `confirmedQuantity > 0 || heldQuantity > 0`) AND `InventoryHold` (`status: 'ACTIVE', 'allocatedItems.equipmentId': id`). Rejects with `409 EQUIPMENT_HAS_ACTIVE_RESERVATIONS` if any exist.

### 2.4 Atomic Allocation & Underflow-Proof Release
- **Increment Hold or Confirmed Stock:**
  1. Ensure `(equipmentId, d)` exists via `$setOnInsert: { vendorId, confirmedQuantity: 0, heldQuantity: 0 }` with `upsert: true, session`.
  2. Execute conditional atomic update (no redundant `totalReservedQuantity` field):
     ```ts
     await InventoryAllocationModel.findOneAndUpdate(
       {
         equipmentId,
         allocationDate: d,
         $expr: {
           $lte: [
             { $add: ['$confirmedQuantity', '$heldQuantity', qty] },
             equipment.totalQuantity,
           ],
         },
       },
       { $inc: isHold ? { heldQuantity: qty } : { confirmedQuantity: qty } },
       { session, new: true }
     );
     ```
- **Convert Hold -> Booking (`HELD` -> `TRANSFERRED_TO_BOOKING`):**
  - Atomically claim hold: `InventoryHold.findOneAndUpdate({ _id: holdId, customerId, status: 'ACTIVE', inventoryState: 'HELD', expiresAt: { $gt: now } }, { $set: { status: 'CONVERTED', inventoryState: 'TRANSFERRED_TO_BOOKING' } }, { session })`.
  - Transfer quantities per `(equipmentId, d)`:
    ```ts
    await InventoryAllocationModel.findOneAndUpdate(
      { equipmentId, allocationDate: d, heldQuantity: { $gte: qty } },
      { $inc: { heldQuantity: -qty, confirmedQuantity: qty } },
      { session }
    );
    ```
- **Underflow-Safe Release (Hold Expiry / Booking Expiry / Cancel / Reject):**
  - First claim the aggregate state guard (`InventoryHold` `{ status: 'ACTIVE', inventoryState: 'HELD' }` OR `Booking` `{ inventoryState: 'ALLOCATED' }` -> `'RELEASED'`) inside the transaction so **release can NEVER execute twice**.
  - Then decrement with floor guard `{ heldQuantity: { $gte: qty } }` or `{ confirmedQuantity: { $gte: qty } }` (`$inc` negative) using the immutable `allocatedItems` / `allocatedEquipment` snapshot stored on that hold/booking. If `null` (invariant mismatch), abort transaction & emit critical alert.

---

## 3. Hold, Payment Deadline & Vendor Approval Sweepers

### 3.1 Consistent Boundary Conditions
- A hold or deadline `expiresAt` / `paymentDeadlineAt` / `vendorApprovalDeadlineAt` is:
  - **Valid** strictly when `serverNowUtc < deadlineAt`.
  - **Expired** strictly when `serverNowUtc >= deadlineAt`.
- **No MongoDB TTL Deletion:** `inventory_holds` does NOT use MongoDB TTL indexes so inventory release always occurs inside ACID transactions and audit history is preserved.

### 3.2 Multi-Instance Sweeper Safety
Both **`holdSweeper`** (every 30s) and **`bookingExpirationSweeper`** (every 60s):
1. Acquire a short distributed lease lock in `sweeper_locks` (`lockedUntil <= now || ownerInstanceId === thisInstance`).
2. Process batches using per-document atomic precondition claims (`status: 'ACTIVE', expiresAt: { $lte: now }` or `status: 'PENDING_PAYMENT', inventoryState: 'ALLOCATED', paymentDeadlineAt: { $lte: now }`) inside transactions.
3. Also enforce **Vendor Approval SLA (`vendorApprovalDeadlineAt`)**: bookings in `AWAITING_VENDOR_APPROVAL` past `vendorApprovalDeadlineAt` transition atomically to `AUTO_REJECTED`, release `confirmedQuantity` (`inventoryState: 'ALLOCATED' -> 'RELEASED'`), insert a durable `Refund` (`PENDING_INITIATION`), and enqueue an `OutboxEvent` (`INITIATE_RAZORPAY_REFUND`, `NOTIFY_AUTO_REJECTION`) so customer funds are refunded automatically post-commit!

---

## 4. Booking, Payment, Refund & Settlement State Machines + Outbox

### 4.1 Booking State Machine (`Booking.status`)
- `PENDING_PAYMENT` -> `AWAITING_VENDOR_APPROVAL` (payment captured) | `EXPIRED` (abandoned past `paymentDeadlineAt`)
- `AWAITING_VENDOR_APPROVAL` -> `CONFIRMED` (vendor accepts) | `REJECTED` (vendor rejects + full refund) | `AUTO_REJECTED` (vendor SLA missed + full refund) | `CANCELLED` (customer cancels)
- `CONFIRMED` -> `PREPARING` -> `DISPATCHED` -> `SETUP_COMPLETED` -> `EVENT_ACTIVE` -> `PICKUP_SCHEDULED` -> `COMPLETED`
- `CONFIRMED` -> `CANCELLED` (customer cancels; refund per `policySnapshot.cancellationRules`)

### 4.2 Independent Payment, Refund & Settlement State Machines
1. **`PaymentIntent.status`:** `INTENT_CREATED -> PG_ORDER_CREATED -> CAPTURE_PENDING -> CAPTURED | FAILED | EXPIRED` (plus boolean `capturedAfterExpiry` when webhook captures after `Booking` expired).
2. **`Refund.status`:** `PENDING_INITIATION -> PG_REFUND_CREATED -> PROCESSED | FAILED | MANUAL_INTERVENTION_REQUIRED`.
3. **`Settlement.status`:** `PENDING -> PROCESSING -> SETTLED | ON_HOLD | FAILED`.

### 4.3 No External Calls Inside Transactions (Two-Phase + Transactional Outbox)
1. **Checkout Flow (`POST /bookings`):**
   - Validates `Idempotency-Key` record (`idempotency_records`).
   - Calls Google Maps Distance Matrix **BEFORE** starting transaction to obtain `deliveryDistanceMeters`.
   - **Inside MongoDB Transaction:** Revalidates availability, converts hold or allocates stock (`inventoryState = 'ALLOCATED'`), computes BigInt/paise pricing + snapshots, creates `Booking` (`PENDING_PAYMENT`), creates `PaymentIntent` (`INTENT_CREATED`), inserts `OutboxEvent` (`BOOKING_PENDING_CREATED`).
   - **After Transaction Commit:** Calls `razorpay.orders.create({ amount: intent.amountPaise, currency: 'INR', receipt: intent.idempotencyKey })` and updates `PaymentIntent` to `PG_ORDER_CREATED` with `razorpayOrderId`.
   - If Razorpay fails transiently, client calls `POST /payments/create-order` which reuses the durable `PaymentIntent` (`INTENT_CREATED`) safely!
2. **Webhook Out-of-Order & Late Payment Handling:**
   - Verified raw-body HMAC (`x-razorpay-signature`) + `webhook_events.eventId` unique deduplication.
   - Verifies exact `amount === intent.amountPaise`, `currency === 'INR'`, `status === 'captured'`, and order match.
   - Ignores `payment.failed` if `PaymentIntent` is already `CAPTURED`.
   - If `payment.captured` arrives when `Booking.status === 'EXPIRED'`, marks `PaymentIntent` as `CAPTURED` (`capturedAfterExpiry: true`), marks `Booking.paymentStatus = 'LATE_PAYMENT_REFUND_PENDING'`, inserts `Refund` (`PENDING_INITIATION`, reason `'LATE_PAYMENT_AFTER_EXPIRY'`) + `OutboxEvent` (`INITIATE_RAZORPAY_REFUND`) atomically; `outboxWorker` executes the refund post-commit!

---

## 5. Integer Paise, `BigInt` Arithmetic & Reconciliation

### 5.1 Integer Paise & `BigInt` Math
All monetary inputs/outputs are validated non-negative safe integers (`paise`). Intermediate calculations use `BigInt` with half-up division (`(num + denom / 2n) / denom`):
- `lineRentalPaise = Number(BigInt(qty) * BigInt(unitDailyRatePaise) * BigInt(rentalDays))`
- `deliveryDistanceMeters`: Google Maps road distance in integer metres (`distanceCalculationMethod = 'ROAD_DISTANCE'`), or `Math.round(straightLineMeters * roadDetourMultiplierBps / 10000)` (`'STRAIGHT_LINE_ESTIMATE'`) when Maps API falls back.
- `deliveryFeePaise = baseDeliveryFeePaise + Number((BigInt(deliveryDistanceMeters) * BigInt(perKmDeliveryFeePaise) + 500n) / 1000n)`
- `taxableAmountPaise = equipmentSubtotalPaise + deliveryFeePaise + installationFeePaise - discountPaise` (validated `>= 0` and `discountPaise <= preDiscountSubtotal`)
- `gstAmountPaise = vendor.pricingConfig.gstRegistered ? Number((BigInt(taxableAmountPaise) * BigInt(gstRateBps) + 5000n) / 10000n) : 0`
- `securityDepositPaise = sum(depositPaise * qty)` *(excluded from GST & commission base)*
- `grandTotalPaise = taxableAmountPaise + gstAmountPaise + securityDepositPaise`
- `advancePayablePaise`: `FULL` => `grandTotalPaise`; `ADVANCE` => `Number((BigInt(grandTotalPaise) * BigInt(advancePercent) + 50n) / 100n)`
- `balancePayablePaise = grandTotalPaise - advancePayablePaise`
- `platformCommissionPaise = Number((BigInt(taxableAmountPaise) * BigInt(commissionBps) + 5000n) / 10000n)`
- `vendorNetEarningPaise = taxableAmountPaise + gstAmountPaise - platformCommissionPaise`

### 5.2 Financial Reconciliation & Tax Assumptions Requiring Business Sign-off
- **Reconciliation Invariant per Booking:**
  - `NetCustomerCash = sum(CAPTURED PaymentIntents) - sum(PROCESSED Refunds)`
  - `PayableToVendorOnCompletion = vendorNetEarningPaise - vendorShareOfRefunds + forfeitedDepositAppliedToDamages`
  - Security deposits remain segregated in `depositAccounting` and refunded upon inspection/completion (or forfeited only via documented dispute/damage settlement).
- **Business/CA Validation Assumptions (Config-Driven in `PlatformConfig`):**
  1. **Vendor GST Registration (`vendor.pricingConfig.gstRegistered`):** Currently configurable per vendor and globally via `gstRateBps` (default `1800` = 18%). Assumes tent/equipment rental SAC 9973 applies 18% GST for GST-registered vendors and 0% when unregistered.
  2. **E-Commerce Operator TCS / TDS (Sec 194-O) & GST on Commission:** Modeled cleanly via future extensible ledger deduction fields; exact statutory tax withholding rates require Chartered Accountant sign-off prior to live production payouts.
