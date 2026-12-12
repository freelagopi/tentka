# TentKart — System Architecture Document (Revised)

**Product:** TentKart (Multi-Vendor Tent House & Event Equipment Marketplace)  
**Architecture Style:** Modular Monolith (Clean Controller → Service → Model Separation)  
**Stack:** MERN + TypeScript + Socket.IO + MongoDB Replica Set (Geospatial + ACID Transactions) + Razorpay + Cloudinary (Public + Authenticated) + Google Maps

---

## 1. High-Level Architectural Overview

TentKart uses a **Modular Monolith** backend architecture paired with a unified, role-routed **React + Vite SPA** frontend. Domain boundaries are isolated inside modular directories (`auth`, `users`, `vendors`, `categories`, `equipment`, `packages`, `inventory`, `quotations`, `bookings`, `payments`, `outbox`, `settlements`, `reviews`, `complaints`, `notifications`, `admin`, `audit`).

```text
+-----------------------------------------------------------------------------+
|                         CLIENT (React + Vite + TS)                          |
|   Customer App (/)   |   Vendor Portal (/vendor)   |   Admin (/admin)       |
|   TanStack Query • Zustand • React Router • RHF + Zod • Socket.IO Client    |
+--------------------+-----------------------------------+--------------------+
                     | HTTPS REST (/api/v1)              | WSS (Socket.IO)
                     v                                   v
+-----------------------------------------------------------------------------+
|                   BACKEND API GATEWAY (Node.js + Express + TS)              |
| Helmet • CORS • Rate Limiter • CSRF + JWT Auth • RBAC & Tenant Guard • Zod  |
+-----------------------------------------------------------------------------+
|                            DOMAIN MODULES (Services)                        |
|  Auth & Users   | Geospatial Discovery | Transactional Inventory & Booking  |
|  Vendor KYC     | Catalogue & Packages | Paise Pricing & Policy Snapshots   |
|  Payments/Rzp   | Transactional Outbox | Settlements, Refunds & AuditLog    |
+--------+--------------------+---------------------+--------------------+----+
         |                    |                     |                    |
         v                    v                     v                    v
+-----------------+  +-----------------+   +-----------------+  +-------------+
| MongoDB         |  | Cloudinary      |   | Google Maps     |  | Razorpay    |
| Replica Set     |  | - Public CDN    |   | - Places/Geo    |  | - Orders    |
| (2dsphere,      |  | - Authenticated |   | - Distance      |  | - Webhooks  |
|  ACID Txns,     |  |   Private KYC   |   |   Matrix (Road) |  | - Refunds   |
|  Outbox, Locks) |  +-----------------+   +-----------------+  +-------------+
+-----------------+
         ▲
         | Lease-Locked Distributed Background Workers (Multi-Instance Safe)
+--------+--------------------------------------------------------------------+
|  holdSweeper (30s) • bookingExpirationSweeper (60s) • outboxWorker (5s)     |
|  paymentReconciliationSweeper (2m)                                          |
+-----------------------------------------------------------------------------+
```

---

## 2. Repository & Directory Structure

```text
tentkart/
├── docs/                           # PRD, Architecture, Schema, API, Design, Booking, Security, Plan, Review
├── client/                         # React + Vite + TypeScript + Tailwind CSS Frontend
│   ├── src/
│   │   ├── app/                    # App bootstrap, Router, QueryClient, SocketProvider
│   │   ├── components/             # UI primitives, Layouts, Shared pickers & skeletons
│   │   ├── features/               # Domain UI modules (discovery, storefront, checkout, bookings, vendor, admin)
│   │   ├── hooks/                  # useAuth, useGeolocation, useSocket, useDebounce
│   │   ├── lib/                    # axiosInstance (CSRF + refresh rotation), formatPaise, dates
│   │   └── stores/                 # Zustand stores (authStore, cartStore, locationStore)
│   └── package.json
├── server/                         # Node.js + Express + TypeScript Backend
│   ├── src/
│   │   ├── config/                 # env (Zod fail-fast), db (index verification), cloudinary, razorpay, googleMaps, swagger, logger (redaction)
│   │   ├── middlewares/            # authJwt, csrfGuard, rbac, vendorScope, validateRequest, idempotency, rateLimiter, errorHandler
│   │   ├── modules/
│   │   │   ├── auth/
│   │   │   ├── users/
│   │   │   ├── vendors/
│   │   │   ├── categories/
│   │   │   ├── equipment/
│   │   │   ├── packages/
│   │   │   ├── inventory/          # Date allocations, buffer math, package expansion, holds, stock guard
│   │   │   ├── bookings/           # State machine, snapshots, idempotent checkout, cancellation
│   │   │   ├── quotations/
│   │   │   ├── payments/           # Durable PaymentIntent, Razorpay client, raw-body webhooks, Refunds
│   │   │   ├── outbox/             # Transactional Outbox event persistence & dispatcher
│   │   │   ├── settlements/
│   │   │   ├── reviews/
│   │   │   ├── complaints/
│   │   │   ├── notifications/
│   │   │   ├── admin/
│   │   │   └── audit/
│   │   ├── jobs/                   # Lease-locked multi-instance sweepers & outbox/reconciliation workers
│   │   ├── utils/                  # money (BigInt/paise), tzDates (Asia/Kolkata calendar math), transaction (bounded retry), AppError
│   │   ├── app.ts
│   │   └── server.ts
│   └── tests/                      # Unit, concurrency, transaction, webhook & security integration tests
└── package.json
```

---

## 3. Core Architectural Invariants & Patterns

### 3.1 Layered Backend & Transactional Boundary Rules
1. **Controller → Service → Model Separation:** Controllers perform zero DB queries; services own transactions and business rules.
2. **External Calls Strictly Outside MongoDB Transactions:**
   - Razorpay (`orders.create`, `payments.fetch`, `payments.refund`), Cloudinary, Google Maps Distance Matrix, and Socket.IO broadcasts **MUST NEVER execute inside `session.withTransaction(...)`**.
   - Instead, DB state mutations + `OutboxEvent` inserts commit atomically first; external API calls run post-commit or asynchronously via `outboxWorker` with durable intent records (`PaymentIntent`, `Refund`) so network latency or crash never corrupts transactions or causes duplicate external charges.
3. **Bounded Transaction Retries:**
   - Every transactional helper (`runWithRetryTransaction(fn)`) uses `readConcern: 'snapshot'`, `writeConcern: { w: 'majority' }`, and `readPreference: 'primary'`.
   - Retries up to `MAX_TXN_RETRIES = 5` with exponential backoff + random jitter on MongoDB `TransientTransactionError`, `UnknownTransactionCommitResult`, and allocation upsert `E11000` collisions.
4. **Startup Index Verification:**
   - `server.ts` explicitly executes `ensureCriticalIndexes()` (`syncIndexes()` / `createIndexes()` verification) before listening for HTTP requests. If unique compound indexes (such as `{ equipmentId: 1, allocationDate: 1 }` on `inventory_allocations`) cannot be verified, startup fails fast.

### 3.2 Multi-Instance Safe Background Sweepers & Transactional Outbox
To support horizontal scaling across multiple Node.js backend instances safely:
1. **Distributed Lease Lock (`sweeper_locks`):** Sweepers acquire a time-bounded MongoDB lease (`lockedUntil`) atomically before scanning batches.
2. **Atomic Document-Level State Claim:** Every individual hold expiration, booking expiration, vendor-approval timeout, or outbox event claim uses `findOneAndUpdate` with strict precondition filters inside its transaction, preventing double-release or duplicate external calls even if a lease overlaps during process pauses.
3. **No MongoDB TTL Deletion for Inventory:** `inventory_holds` NEVER uses MongoDB TTL auto-deletion; expired holds are explicitly transitioned by `holdSweeper` (`ACTIVE -> EXPIRED`) with transactional inventory release and preserved for auditability.

### 3.3 Geospatial Discovery vs Road Distance Checkout
- **Discovery Phase (`/discovery/nearby`):** Uses MongoDB `$geoNear` (`2dsphere` index) spherical straight-line distance in **integer metres** (`distanceMeters`) for fast filtering (`distanceMeters <= serviceRadiusKm * 1000`) across approved vendors.
- **Checkout / Quote Phase (`/bookings/quote-preview`, `/bookings`):** Calls Google Maps Distance Matrix API **outside transactions** to obtain road distance in integer metres (`distanceMethod: 'ROAD_DISTANCE'`), with deterministic fallback to spherical straight-line metres multiplied by configurable detour factor (`distanceMethod: 'STRAIGHT_LINE_ESTIMATE'`) if the external Maps API is unavailable.

### 3.4 Media Access Model (Cloudinary)
- **Public Marketplace Assets** (vendor logos, storefront banners, equipment/package photos): Uploaded with public CDN transformation URLs (`f_auto,q_auto`).
- **Sensitive Vendor KYC Documents** (PAN card, GST certificate, bank proof): Uploaded strictly with Cloudinary `type: 'authenticated'` (private access). Accessible only via authenticated backend endpoints that enforce RBAC (`SUPER_ADMIN` or owning `VENDOR`), generate a **60-second time-limited signed URL**, and emit a `KYC_DOCUMENT_ACCESSED` `AuditLog`.

### 3.5 Authorized Socket.IO Architecture
- Handshake authenticates JWT access token and resolves `userId`, `role`, and `vendorId` from DB.
- Room subscription requests (`room:join`) validate ownership on the server before calling `socket.join(...)` (customers may only join `user:<self>` and `booking:<owned>`; vendors only `vendor:<self>` and `booking:<owned>`; admins `admin:alerts` and `booking:<any>`).

### 3.6 Structured Logging & PII/Secret Redaction
- **Winston** emits structured JSON logs with `requestId` correlation.
- Recursive log redactor masks passwords, JWTs, CSRF tokens, cookies, Razorpay signatures/secrets, PAN, Aadhaar, bank account numbers, IFSC codes, and partially masks personal emails and phone numbers.
