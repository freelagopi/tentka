# TentKart — REST API & Socket.IO Specification (Revised)

**Base URL:** `/api/v1`  
**Swagger Docs URL:** `/api/docs`  
**Idempotency Header:** `Idempotency-Key` required on `POST /bookings`, `POST /payments/create-order`, and `POST /admin/refunds`.  
**Monetary Units:** All amounts in integer **paise** (`amountPaise`). Distance values in integer **metres** (`distanceMeters`).

---

## 1. Standard Response, Pagination & Error Envelope

```json
{
  "success": true,
  "message": "Operation completed",
  "data": { ... },
  "meta": { "page": 1, "limit": 20, "total": 84, "totalPages": 5 }
}
```
Error Envelope:
```json
{
  "success": false,
  "error": {
    "code": "INSUFFICIENT_INVENTORY",
    "message": "Only 40 units available between 2026-12-20 and 2026-12-22.",
    "details": [],
    "requestId": "req_9f8a71b2"
  }
}
```

---

## 2. Authentication & User Endpoints (`/auth`, `/users`)

*Note: `/auth/refresh` and `/auth/logout` read `HttpOnly` refresh cookies AND enforce `X-CSRF-Token` + `Origin` validation.*

| Method | Endpoint | Access | Description |
| :--- | :--- | :--- | :--- |
| `POST` | `/auth/register` | Public | Register `CUSTOMER` or `VENDOR` only (`SUPER_ADMIN` strictly rejected by Zod schema). |
| `POST` | `/auth/login` | Public | Email/phone + password login. Sets `HttpOnly` refresh cookie + CSRF cookie; returns Access JWT (`15m`). |
| `POST` | `/auth/refresh` | Cookie + CSRF | Verifies CSRF header & refresh token hash, detects token reuse (revokes family), rotates refresh token, returns new Access JWT. |
| `POST` | `/auth/logout` | Auth + CSRF | Revokes current refresh token session and clears cookies. |
| `GET` | `/auth/me` | Auth | Returns current user and vendor summary (never returns `passwordHash` or encrypted KYC numbers). |
| `PATCH` | `/users/me` | Auth | Update customer/user profile info. |
| `POST` | `/users/me/addresses` | Customer | Add saved address (`[lng, lat]`). |
| `DELETE` | `/users/me/addresses/:addressId` | Customer | Delete own saved address (scoped to `req.user.sub`). |

---

## 3. Discovery & Storefront Endpoints (`/discovery`, `/categories`, `/vendors`, `/equipment`)

| Method | Endpoint | Access | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/categories` | Public | Active equipment categories ordered by `displayOrder`. |
| `GET` | `/discovery/nearby` | Public | Query: `lat`, `lng`, `startDate` (`YYYY-MM-DD`), `endDate` (`YYYY-MM-DD`), `q`, `categoryId`, `minPricePaise`, `maxPricePaise`, `minRating`, `maxDistanceMeters`, `availableOnly`, `sort`, `page`, `limit`. `$geoNear` filters approved vendors whose `serviceRadiusKm * 1000 >= distanceMeters`. |
| `GET` | `/vendors/:slug` | Public | Approved vendor profile, equipment, packages, and live date-range availability (including buffers). |
| `GET` | `/equipment/:id/availability` | Public | Query: `startDate`, `endDate`, `quantity`. Computes effective buffer dates in vendor timezone and returns exact remaining stock. |

---

## 4. Holds, Quote Previews, Quotations & Bookings

| Method | Endpoint | Access | Description |
| :--- | :--- | :--- | :--- |
| `POST` | `/holds` | Customer | Body: `{ vendorId, eventStartDate, eventEndDate, items: [{ itemType, sourceId, quantity }] }`. Expands packages, deduplicates equipment IDs, runs transactional conditional allocation (`heldQuantity`), returns `{ holdId, expiresAt, allocatedItems }`. |
| `DELETE` | `/holds/:holdId` | Customer | Releases active hold owned by `req.user.sub` (`status: 'ACTIVE' -> 'RELEASED'`). |
| `POST` | `/bookings/quote-preview` | Customer | Computes road distance (via Google Maps or fallback), BigInt paise breakdown, GST, deposit, advance/full split. |
| `POST` | `/bookings` | Customer + `Idempotency-Key` | Revalidates dates/pricing/availability inside MongoDB transaction, converts hold or allocates stock (`inventoryState: 'ALLOCATED'`), stores immutable `priceSnapshot`, `policySnapshot`, `allocatedEquipment`, creates `PaymentIntent` (`INTENT_CREATED`) & `OutboxEvent`. Calls Razorpay post-commit to populate `razorpayOrderId`. |
| `GET` | `/bookings/my` | Customer | Paginated bookings scoped strictly to `customerId === req.user.sub`. |
| `GET` | `/bookings/:id` | Customer / Vendor / Admin | Strictly validates `booking.customerId === req.user.sub` OR `booking.vendorId === req.vendor._id` OR `SUPER_ADMIN`. |
| `POST` | `/bookings/:id/cancel` | Customer | Validates cancellation eligibility, updates `inventoryState: 'ALLOCATED' -> 'RELEASED'` inside transaction, creates `Refund` + `OutboxEvent` if paid & eligible. |
| `POST` | `/quotations` | Customer | Submit custom quotation request. |
| `GET` | `/quotations/my` | Customer | Customer quotation requests (`customerId === req.user.sub`). |
| `POST` | `/quotations/:id/accept` | Customer + `Idempotency-Key` | Accepts quote (`validUntil > now`), checks live stock & allocates inventory atomically into a `PENDING_PAYMENT` booking + `PaymentIntent`. |

---

## 5. Vendor Portal Endpoints (`/vendor/*`)

*Every `/vendor/*` route enforces `role === 'VENDOR'` and derives `vendorId` exclusively from `req.vendor._id`.*

| Method | Endpoint | Access | Description |
| :--- | :--- | :--- | :--- |
| `POST` | `/vendor/onboarding` | Vendor | Submit profile, GeoJSON location, `serviceRadiusKm`, `timezone`, and upload private KYC docs (`type: 'authenticated'` in Cloudinary). |
| `GET` | `/vendor/kyc/documents/:docId/signed-url` | Vendor | Returns 60-second signed Cloudinary URL for own KYC doc + emits `AuditLog`. |
| `GET` / `PATCH` | `/vendor/profile` | Vendor | Read/update own profile, radius, pricing config, advance %. |
| `GET` / `POST` | `/vendor/equipment` | Vendor | List/create equipment (`setupBufferDays`, `pickupBufferDays`, `dailyRatePaise`, `totalQuantity`). |
| `PATCH` | `/vendor/equipment/:id` | Vendor | Update equipment. Stock reductions share `stockGuardRevision` transaction guard with active allocations (`409` if `newTotalQuantity < maxReserved`). |
| `DELETE` | `/vendor/equipment/:id` | Vendor | Soft delete inside transaction (`409` if any active hold or future confirmed/held allocation exists). |
| `GET` / `POST` / `PATCH` | `/vendor/packages` | Vendor | Manage predefined event packages (validating all referenced `equipmentId` belong to `req.vendor._id`). |
| `GET` | `/vendor/calendar` | Vendor | Query: `month` (`YYYY-MM`), `equipmentId?`. Returns date-wise `totalQuantity`, `confirmedQuantity`, `heldQuantity`, `availableQuantity`. |
| `GET` | `/vendor/bookings` | Vendor | Paginated vendor bookings (`vendorId === req.vendor._id`). |
| `PATCH` | `/vendor/bookings/:id/decision` | Vendor | Accept (`CONFIRMED`) or Reject (`REJECTED` -> releases inventory & inserts `Refund` + `OutboxEvent` inside transaction). |
| `PATCH` | `/vendor/bookings/:id/status` | Vendor | Strict state-machine transitions (`PREPARING`..`COMPLETED`) + writes `OutboxEvent` for Socket.IO/notifications. |
| `GET` / `PATCH` | `/vendor/quotations` | Vendor | View & respond to custom quotation requests (`vendorId === req.vendor._id`). |
| `GET` | `/vendor/analytics` | Vendor | Paise earnings summary, pending balances, commission metrics. |
| `GET` | `/vendor/settlements` | Vendor | Paginated vendor payout settlements. |

---

## 6. Payments & Webhooks (`/payments/*`)

| Method | Endpoint | Access | Description |
| :--- | :--- | :--- | :--- |
| `POST` | `/payments/create-order` | Customer + `Idempotency-Key` | Creates/resumes durable `PaymentIntent` for `ADVANCE`, `FULL`, or remaining `BALANCE`, then calls `razorpay.orders.create` outside DB transactions. |
| `POST` | `/payments/verify` | Customer | Verifies HMAC signature, verifies `amount`, `currency === 'INR'`, `bookingId` ownership, fetches/confirms `captured` status, and transitions booking idempotently. |
| `POST` | `/payments/webhooks/razorpay` | Public (Raw HMAC) | Verifies raw-body `x-razorpay-signature` (`timingSafeEqual`), deduplicates `x-razorpay-event-id`, handles out-of-order & post-expiry late payments (`LATE_PAYMENT_AFTER_EXPIRY` auto-refund). |

---

## 7. Reviews, Complaints & Notifications

| Method | Endpoint | Access | Description |
| :--- | :--- | :--- | :--- |
| `POST` | `/reviews` | Customer | Submit review for own `COMPLETED` booking; updates vendor `ratingSummary`. |
| `GET` | `/vendors/:id/reviews` | Public | Paginated vendor reviews. |
| `POST` | `/complaints` | Customer / Vendor | File complaint referencing owned booking. |
| `GET` / `PATCH` | `/notifications` | Auth | Fetch own notifications & mark read. |

---

## 8. Super Admin Endpoints (`/admin/*`)

*Every `/admin/*` endpoint requires `SUPER_ADMIN` and writes immutable `AuditLog` entries on sensitive reads/mutations.*

| Method | Endpoint | Description |
| :--- | :--- | :--- |
| `GET` | `/admin/analytics` | Platform GMV, commissions, active vendors, booking funnels. |
| `GET` / `PATCH` | `/admin/vendors`, `/admin/vendors/:id/approval` | Inspect vendors & approve/reject/suspend (`AuditLog`). |
| `GET` | `/admin/vendors/:id/kyc/:docId/signed-url` | Generate 60s time-limited Cloudinary signed URL for KYC review + log `KYC_DOCUMENT_ACCESSED`. |
| `GET` / `PATCH` | `/admin/customers` | Search & activate/suspend customers. |
| `POST` / `PATCH` / `DELETE` | `/admin/categories` | Dynamic category management. |
| `GET` | `/admin/bookings`, `/admin/payments` | Monitor bookings, `PaymentIntent` states, and webhooks. |
| `PATCH` | `/admin/config`, `/admin/vendors/:id/commission` | Configure platform GST, advance %, SLAs, max booking duration, and commission bps. |
| `GET` / `POST` | `/admin/settlements` | Reconcile completed bookings & record vendor payouts. |
| `POST` | `/admin/refunds` | Create durable `Refund` (`Idempotency-Key`) & trigger post-commit Razorpay refund. |
| `GET` / `PATCH` | `/admin/complaints`, `/admin/audit-logs` | Resolve complaints and inspect immutable audit logs. |

---

## 9. Socket.IO Event & Room Authorization Contract

- **Auth:** Handshake requires valid Access JWT (`socket.handshake.auth.token`).
- **Authorized Room Join (`room:join`):**
  - Client emits `room:join` with `{ room: 'booking:<id>' | 'vendor:<id>' | 'user:<id>' }`.
  - Server runs explicit DB/role ownership check; unauthorized requests receive `room:error` (`403 FORBIDDEN`) and are logged.
- **Broadcast Events (Dispatched reliably via `OutboxEvent` worker):**
  - `booking:created`, `booking:status_updated`, `booking:auto_rejected`
  - `quotation:received`, `quotation:responded`
  - `payment:confirmed`, `refund:processed`, `vendor:kyc_updated`
