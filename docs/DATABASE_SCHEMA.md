# TentKart — MongoDB & Mongoose Database Schema Design (Revised)

**Database:** MongoDB Replica Set (ACID Multi-Document Transactions)  
**ODM:** Mongoose with TypeScript (`runValidators: true`, strict schema typing)  
**Monetary Standard:** Strictly **integer paise** (`Number` safe integers + `BigInt` intermediate arithmetic).  
**Distance Standard:** Strictly **integer metres** (`deliveryDistanceMeters`).  
**Date & Time Standard:**  
- Allocation calendar dates stored as `YYYY-MM-DD` strings interpreted in `vendor.timezone` (default `'Asia/Kolkata'`).  
- All instants (`createdAt`, `expiresAt`, `paymentDeadlineAt`, `vendorApprovalDeadlineAt`, etc.) stored in **UTC `Date`**.

---

## 1. Entity Relationship Overview

```text
User (1) ──────────┬── (0..1) Vendor (timezone: 'Asia/Kolkata')
                   ├── (0..N) Booking (customerId)
                   ├── (0..N) InventoryHold (customerId)
                   ├── (0..N) Quotation (customerId)
                   ├── (0..N) Review / Complaint

Vendor (1) ────────┬── (0..N) Equipment (stockRevision guard)
                   ├── (0..N) EventPackage (expands to Equipment)
                   ├── (0..N) Booking / Quotation / Settlement

Equipment (1) ─────┬── (0..N) InventoryAllocation [Unique: (equipmentId, allocationDate)]

Booking (1) ───────┬── (1) Immutable PriceSnapshot & PolicySnapshot
                   ├── (0..N) PaymentIntent (durable)
                   ├── (0..N) Refund (durable)
                   └── (0..N) OutboxEvent / AuditLog
```

---

## 2. Collection Schemas & Critical Indexes

### 2.1 `users`
- `_id`: ObjectId
- `fullName`: String (required, trimmed)
- `email`: String (required, unique, lowercase)
- `phone`: String (required, unique, 10-digit Indian mobile)
- `passwordHash`: String (required, bcrypt cost 12, `select: false`)
- `role`: Enum `['CUSTOMER', 'VENDOR', 'SUPER_ADMIN']` (default `'CUSTOMER'`)
- `isActive`: Boolean (default `true`)
- `isEmailVerified`: Boolean (default `false`)
- `addresses`: Array of `{ _id, label, line1, city, state, pincode, location: { type: 'Point', coordinates: [lng, lat] }, isDefault }`
- `refreshTokenSessions`: Array of `{ familyId: String, tokenHash: String, expiresAt: Date, revokedAt: Date | null, replacedByHash: String | null, userAgent: String, createdAt: Date }` (`select: false`)
- `lastLoginAt`: Date
- `createdAt`, `updatedAt`: Date (UTC)
- **Indexes:** `{ email: 1 }` (unique), `{ phone: 1 }` (unique), `{ role: 1, isActive: 1 }`, `{ 'refreshTokenSessions.tokenHash': 1 }`

### 2.2 `vendors`
- `_id`: ObjectId
- `userId`: ObjectId (ref `User`, unique, required)
- `businessName`: String (required)
- `slug`: String (unique, required)
- `ownerName`: String (required)
- `description`: String
- `timezone`: String (default `'Asia/Kolkata'`, valid IANA timezone)
- `logo`: `{ publicId: String, url: String }`
- `bannerImages`: Array of `{ publicId: String, url: String }`
- `address`: `{ line1, landmark, city, state, pincode }`
- `location`: `{ type: 'Point', coordinates: [lng, lat] }` (`2dsphere`)
- `serviceRadiusKm`: Number (integer/decimal `1..200`, default `25`)
- `serviceablePincodes`: Array of String
- **`kyc` (Private Storage):**
  - `panNumberEncrypted`: String (`select: false`)
  - `gstin`: String
  - `bankAccountName`: String
  - `bankAccountNumberEncrypted`: String (`select: false`)
  - `ifscCode`: String
  - `documents`: Array of `{ _id, docType ('PAN'|'GST'|'BANK_PROOF'|'SHOP_LICENSE'), publicId: String, resourceType: String, deliveryType: 'authenticated', verified: Boolean, uploadedAt: Date }` *(No permanent public URLs stored)*
- `approvalStatus`: Enum `['PENDING_APPROVAL', 'APPROVED', 'REJECTED', 'SUSPENDED']` (default `'PENDING_APPROVAL'`)
- `rejectionReason`: String
- `pricingConfig`:
  - `baseDeliveryFeePaise`: Number (integer >= 0, default `0`)
  - `perKmDeliveryFeePaise`: Number (integer >= 0, default `0`)
  - `defaultInstallationFeePaise`: Number (integer >= 0, default `0`)
  - `advancePaymentPercent`: Number (integer `10..100`, default `30`)
  - `commissionRateBps`: Number | null (`0..5000` or null for platform default)
  - `approvalSlaHours`: Number (integer `1..72`, default `12`)
  - `gstRegistered`: Boolean (default `true`)
- `ratingSummary`: `{ average: Number, count: Number }`
- `isActive`: Boolean (default `true`)
- `createdAt`, `updatedAt`: Date (UTC)
- **Indexes:**
  - `{ location: '2dsphere' }`
  - `{ userId: 1 }` (unique)
  - `{ slug: 1 }` (unique)
  - `{ approvalStatus: 1, isActive: 1 }`
  - `{ businessName: 'text', 'address.city': 'text' }`

### 2.3 `categories`
- `_id`, `name` (unique), `slug` (unique), `description`, `iconName`, `image: { publicId, url }`, `displayOrder`, `isActive`, `createdAt`, `updatedAt`.
- **Indexes:** `{ slug: 1 }` (unique), `{ isActive: 1, displayOrder: 1 }`.

### 2.4 `equipment`
- `_id`: ObjectId
- `vendorId`: ObjectId (ref `Vendor`, required)
- `categoryId`: ObjectId (ref `Category`, required)
- `name`: String (required)
- `slug`: String (required)
- `description`: String
- `specifications`: Array of `{ key: String, value: String }`
- `images`: Array of `{ publicId: String, url: String, isPrimary: Boolean }`
- `totalQuantity`: Number (integer >= 0, required)
- **`stockGuardRevision`**: Number (integer, default `0`) — *shared transactional write-conflict guard touched on vendor stock reductions and booking allocations to serialize concurrent stock-limit changes*.
- `dailyRatePaise`: Number (integer >= 0, required)
- `securityDepositPaise`: Number (integer >= 0, default `0`)
- `installationChargePaise`: Number (integer >= 0, default `0`)
- `setupBufferDays`: Number (integer `0..14`, default `1`)
- `pickupBufferDays`: Number (integer `0..14`, default `1`)
- `minOrderQuantity`: Number (integer >= 1, default `1`)
- `unitLabel`: String (default `'Piece'`)
- `isAvailable`: Boolean (default `true`)
- `isDeleted`: Boolean (default `false`)
- `createdAt`, `updatedAt`: Date (UTC)
- **Indexes:**
  - `{ vendorId: 1, isDeleted: 1, isAvailable: 1 }`
  - `{ categoryId: 1, isAvailable: 1, isDeleted: 1 }`
  - `{ vendorId: 1, slug: 1 }` (unique)
  - `{ name: 'text', description: 'text' }`

### 2.5 `event_packages`
- `_id`: ObjectId
- `vendorId`: ObjectId (ref `Vendor`, required)
- `name`: String (required)
- `description`: String
- `eventType`: String
- `guestCapacity`: Number
- `images`: Array of `{ publicId: String, url: String }`
- `items`: Array of `{ equipmentId: ObjectId (ref 'Equipment'), quantity: Number (integer >= 1) }`
- `packageDailyRatePaise`: Number (integer >= 0, required)
- `installationChargePaise`: Number (integer >= 0, default `0`)
- `securityDepositPaise`: Number (integer >= 0, default `0`)
- `setupBufferDays`: Number (integer `0..14`, default `1`)
- `pickupBufferDays`: Number (integer `0..14`, default `1`)
- `isActive`: Boolean (default `true`)
- `isDeleted`: Boolean (default `false`)
- **Indexes:** `{ vendorId: 1, isActive: 1, isDeleted: 1 }`

### 2.6 `inventory_allocations` *(Zero-Redundancy Concurrency Collection)*
- `_id`: ObjectId
- `equipmentId`: ObjectId (ref `Equipment`, required)
- `vendorId`: ObjectId (ref `Vendor`, required)
- `allocationDate`: String (`YYYY-MM-DD` in vendor business timezone, required)
- `confirmedQuantity`: Number (integer `>= 0`, default `0`)
- `heldQuantity`: Number (integer `>= 0`, default `0`)
- `updatedAt`: Date (UTC)
- **Design Note:** Removed redundant `totalReservedQuantity` field; all conditional updates and queries compute `confirmedQuantity + heldQuantity` atomically via `{ $add: ['$confirmedQuantity', '$heldQuantity'] }`.
- **Indexes:**
  - **`{ equipmentId: 1, allocationDate: 1 }` (UNIQUE COMPOUND INDEX — verified on boot)**
  - `{ vendorId: 1, allocationDate: 1 }`

### 2.7 `inventory_holds` *(No MongoDB TTL Index — Explicit Sweeper Only)*
- `_id`: ObjectId
- `customerId`: ObjectId (ref `User`, required)
- `vendorId`: ObjectId (ref `Vendor`, required)
- `vendorTimezone`: String (snapshot, e.g. `'Asia/Kolkata'`)
- `eventStartDate`: String (`YYYY-MM-DD`)
- `eventEndDate`: String (`YYYY-MM-DD`)
- **`allocatedItems`** *(Immutable snapshot of aggregated equipment & exact date arrays)*:
  - Array of `{ equipmentId: ObjectId, aggregatedQuantity: Number, setupBufferDays: Number, pickupBufferDays: Number, allocationStartDate: String, allocationEndDate: String, allocationDates: [String] }`
- `status`: Enum `['ACTIVE', 'CONVERTED', 'RELEASED', 'EXPIRED']` (default `'ACTIVE'`)
- `inventoryState`: Enum `['HELD', 'TRANSFERRED_TO_BOOKING', 'RELEASED']` (default `'HELD'`)
- `expiresAt`: Date (UTC, e.g. `now + 15m`)
- `releasedAt`: Date | null (UTC)
- `createdAt`, `updatedAt`: Date (UTC)
- **Indexes:**
  - `{ status: 1, expiresAt: 1 }` (sweeper batch scan)
  - `{ customerId: 1, status: 1 }`
  - `{ 'allocatedItems.equipmentId': 1, status: 1 }` (fast check before equipment deletion)

### 2.8 `bookings`
- `_id`: ObjectId
- `bookingNumber`: String (unique)
- `idempotencyKey`: String (required, unique with `customerId`)
- `customerId`: ObjectId (ref `User`, required)
- `vendorId`: ObjectId (ref `Vendor`, required)
- `vendorTimezone`: String (default `'Asia/Kolkata'`)
- `quotationId`: ObjectId | null (ref `Quotation`)
- `holdId`: ObjectId | null (ref `InventoryHold`)
- `eventDetails`: `{ eventType, eventStartDate ('YYYY-MM-DD'), eventEndDate ('YYYY-MM-DD'), rentalDays (int), venueAddress, venueLocation: { type: 'Point', coordinates: [lng, lat] }, contactPhone, notes }`
- `lineItems`: Array of `{ itemType ('EQUIPMENT'|'PACKAGE'), sourceId, nameSnapshot, quantity, unitDailyRatePaise, lineRentalPaise, installationChargePaise, securityDepositPaise }`
- **`allocatedEquipment`** *(Immutable aggregated equipment-level allocation details used strictly for booking lifecycle release)*:
  - Array of `{ equipmentId: ObjectId, aggregatedQuantity: Number, setupBufferDays: Number, pickupBufferDays: Number, allocationStartDate: String, allocationEndDate: String, allocationDates: [String] }`
- **`priceSnapshot`** *(Immutable integer-paise financial snapshot)*:
  - `currency`: `'INR'`
  - `equipmentSubtotalPaise`: Number
  - `deliveryDistanceMeters`: Number (integer)
  - `distanceCalculationMethod`: Enum `['ROAD_DISTANCE', 'STRAIGHT_LINE_ESTIMATE']`
  - `deliveryFeePaise`: Number
  - `installationFeePaise`: Number
  - `discountPaise`: Number
  - `taxableAmountPaise`: Number
  - `gstRateBps`: Number
  - `gstAmountPaise`: Number
  - `securityDepositPaise`: Number
  - `grandTotalPaise`: Number
  - `paymentMode`: Enum `['ADVANCE', 'FULL']`
  - `advancePercent`: Number
  - `advancePayablePaise`: Number
  - `balancePayablePaise`: Number
  - `platformCommissionBps`: Number
  - `platformCommissionPaise`: Number
  - `vendorNetEarningPaise`: Number
- **`policySnapshot`** *(Immutable policy rules at booking time)*:
  - `cancellationRules`: Array of `{ hoursBeforeEvent: Number, refundPercent: Number }`
  - `vendorApprovalSlaHours`: Number
  - `taxTreatmentNote`: String
- **`depositAccounting`**:
  - `collectedPaise`: Number (default `0`)
  - `deductedPaise`: Number (default `0`)
  - `refundedPaise`: Number (default `0`)
  - `status`: Enum `['NOT_APPLICABLE', 'PENDING', 'COLLECTED', 'PARTIALLY_REFUNDED', 'REFUNDED', 'FORFEITED']`
- `paidAmountPaise`: Number (default `0`)
- `refundedAmountPaise`: Number (default `0`)
- `paymentStatus`: Enum `['UNPAID', 'ADVANCE_PAID', 'FULLY_PAID', 'LATE_PAYMENT_REFUND_PENDING', 'PARTIALLY_REFUNDED', 'REFUNDED']`
- `status`: Enum `['PENDING_PAYMENT', 'AWAITING_VENDOR_APPROVAL', 'CONFIRMED', 'PREPARING', 'DISPATCHED', 'SETUP_COMPLETED', 'EVENT_ACTIVE', 'PICKUP_SCHEDULED', 'COMPLETED', 'CANCELLED', 'REJECTED', 'AUTO_REJECTED', 'EXPIRED']`
- **`inventoryState`**: Enum `['NONE', 'ALLOCATED', 'RELEASED']` (prevents double-allocation & double-release!)
- `paymentDeadlineAt`: Date (UTC)
- `vendorApprovalDeadlineAt`: Date | null (UTC)
- `statusHistory`: Array of `{ status, changedByUserId, changedByRole, reason, timestamp }`
- `createdAt`, `updatedAt`: Date (UTC)
- **Indexes:**
  - `{ bookingNumber: 1 }` (unique)
  - `{ customerId: 1, idempotencyKey: 1 }` (unique)
  - `{ customerId: 1, createdAt: -1 }`
  - `{ vendorId: 1, status: 1, 'eventDetails.eventStartDate': 1 }`
  - `{ status: 1, paymentDeadlineAt: 1 }` (for `bookingExpirationSweeper`)
  - `{ status: 1, vendorApprovalDeadlineAt: 1 }` (for vendor SLA expiration)

### 2.9 `payment_intents`, `refunds`, `webhook_events`, `idempotency_records`
- **`payment_intents`** *(Durable PG intent created inside booking txn BEFORE calling Razorpay)*:
  - `_id`, `idempotencyKey` (unique), `bookingId`, `customerId`, `vendorId`, `paymentType ('ADVANCE'|'BALANCE'|'FULL')`, `amountPaise`, `currency ('INR')`, `razorpayOrderId` (unique sparse), `razorpayPaymentId` (unique sparse), `status ('INTENT_CREATED'|'PG_ORDER_CREATED'|'CAPTURE_PENDING'|'CAPTURED'|'FAILED'|'EXPIRED')`, `capturedAfterExpiry (Boolean)`, `method`, `failureReason`, `capturedAt`, `createdAt`, `updatedAt`.
  - Indexes: `{ idempotencyKey: 1 }` (unique), `{ bookingId: 1, paymentType: 1 }`, `{ razorpayOrderId: 1 }` (unique sparse), `{ razorpayPaymentId: 1 }` (unique sparse), `{ status: 1, createdAt: 1 }` (reconciliation sweeper).
- **`refunds`** *(Durable refund state machine)*:
  - `_id`, `idempotencyKey` (unique), `bookingId`, `paymentIntentId`, `customerId`, `vendorId`, `amountPaise`, `reason`, `initiatedBy ('SYSTEM'|'ADMIN'|'VENDOR')`, `initiatedByUserId`, `razorpayRefundId` (unique sparse), `status ('PENDING_INITIATION'|'PG_REFUND_CREATED'|'PROCESSED'|'FAILED'|'MANUAL_INTERVENTION_REQUIRED')`, `processedAt`, `failureReason`, `createdAt`, `updatedAt`.
- **`webhook_events`**: `{ _id, provider: 'RAZORPAY', eventId (unique), eventType, razorpayOrderId, razorpayPaymentId, rawPayloadHash, processedAt }` — Index `{ eventId: 1 }` (unique).
- **`idempotency_records`**: `{ _id, scope ('BOOKING'|'PAYMENT_ORDER'|'REFUND'), key, userId, requestHash, responseStatus, responseBody, expiresAt, createdAt }` — Compound unique `{ scope: 1, userId: 1, key: 1 }`.

### 2.10 `outbox_events` & `sweeper_locks`
- **`outbox_events`**: `{ _id, eventType, aggregateType, aggregateId, payload, status ('PENDING'|'PROCESSING'|'COMPLETED'|'DEAD_LETTER'), attempts, maxAttempts, nextAttemptAt, lockedUntil, lastError, createdAt, updatedAt }`
  - Index: `{ status: 1, nextAttemptAt: 1, lockedUntil: 1 }`
- **`sweeper_locks`**: `{ _id (sweeper name string), ownerInstanceId, lockedUntil (Date), updatedAt }`

### 2.11 `quotations`, `settlements`, `reviews`, `complaints`, `notifications`, `platform_configs`, `audit_logs`
- **`quotations`**: Adds `vendorTimezone`, calendar `'YYYY-MM-DD'` dates, integer paise quote fields, `validUntil` (UTC `Date`), `convertedBookingId`.
- **`settlements`**: `{ settlementNumber (unique), vendorId, bookingIds, grossCollectedPaise, gstCollectedPaise, commissionDeductedPaise, refundAdjustmentsPaise, depositAdjustmentsPaise, netPayablePaise, status ('PENDING'|'PROCESSING'|'SETTLED'|'ON_HOLD'|'FAILED'), utrReference, settledByAdminId, settledAt }`.
- **`platform_configs`**: Singleton `{ defaultCommissionBps: 1000, defaultAdvancePercent: 30, gstRateBps: 1800, holdDurationMinutes: 15, pendingPaymentDeadlineMinutes: 15, defaultVendorApprovalSlaHours: 12, maxBookingDurationDays: 30, maxAdvanceBookingDays: 365, roadDetourMultiplierBps: 12500, cancellationRules: [...] }`.
- **`audit_logs`**: Append-only `{ actorId, actorRole, action, entityType, entityId, beforeState, afterState, metadata, ipAddress, userAgent, requestId, createdAt }`.
