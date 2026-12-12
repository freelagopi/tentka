# TentKart — Security Architecture & Controls (Revised)

**Security Owner:** Software Security Engineer  
**Scope:** Authentication, CSRF Protection, RBAC, Customer & Vendor Isolation, Socket.IO Authorization, Private KYC Storage, Payment Security, and Log Redaction.

---

## 1. Authentication, Refresh Token Rotation & CSRF Protection

1. **Password Security:**
   - Passwords hashed with `bcrypt` (`SALT_ROUNDS = 12`). `passwordHash` has `select: false` and is never serialized.
2. **Prevent Public `SUPER_ADMIN` Registration:**
   - `POST /auth/register` Zod schema strictly permits `role: z.enum(['CUSTOMER', 'VENDOR'])`. Any attempt to submit `SUPER_ADMIN`, `approvalStatus`, or commission overrides is rejected (`400`) and stripped. Super Admins can only be created via secure bootstrap script (`seed:admin`) or authenticated `SUPER_ADMIN` promotion.
3. **Dual-Token JWT & Refresh Token Rotation:**
   - **Access Token:** Short-lived JWT (`15m`), signed with `JWT_ACCESS_SECRET` (>= 256-bit). Held in client memory (never `localStorage`).
   - **Refresh Token:** Cryptographically random 64-byte token (`crypto.randomBytes(64).toString('hex')`), sent in an `HttpOnly`, `Secure` (production), `SameSite=Strict` cookie scoped to `path: '/api/v1/auth'`.
   - **Token Families & Reuse Detection:** Only SHA-256 hashes are stored in `User.refreshTokenSessions` (`{ familyId, tokenHash, expiresAt, revokedAt, replacedByHash }`). Presenting an already-rotated/revoked refresh token immediately revokes the entire `familyId` session tree and records a `SECURITY_REFRESH_TOKEN_REUSE` `AuditLog`!
4. **CSRF Defense for Cookie-Authenticated Endpoints:**
   - Because `/auth/refresh` and `/auth/logout` authenticate via cookies:
     1. **Double-Submit CSRF Token:** Login sets a non-HttpOnly `csrf_token` cookie (`SameSite=Strict`); client Axios interceptor copies it into `X-CSRF-Token` header on `/auth/refresh` and `/auth/logout`. Server checks `crypto.timingSafeEqual` between cookie and header.
     2. **Origin / Referer Verification:** Middleware verifies `Origin` (or `Referer`) matches the configured `CORS_ORIGIN` whitelist.

---

## 2. RBAC, Customer Ownership & Vendor Tenant Isolation

Every protected route enforces strict server-side verification:
1. `authenticateJwt`: Validates JWT signature & confirms `User.isActive === true`.
2. `authorizeRoles(...roles)`: Strict RBAC check (`403 Forbidden` on mismatch).
3. **Customer Ownership Isolation:**
   - Endpoints (`/bookings/my`, `/bookings/:id`, `/bookings/:id/cancel`, `/holds/:holdId`, `/quotations/*`, `/users/me/addresses/*`, `/reviews`) enforce `customerId: req.user.sub` in DB queries. Client-supplied `customerId` is ignored/rejected.
4. **Vendor Tenant Isolation:**
   - `enforceVendorOwnership` resolves `req.vendor` strictly from `Vendor.findOne({ userId: req.user.sub })`. Client-supplied `vendorId` is ignored/rejected on all `/vendor/*` routes.
   - All single-document mutations (`PATCH /vendor/equipment/:id`, `DELETE /vendor/equipment/:id`, `PATCH /vendor/bookings/:id/decision`, `PATCH /vendor/bookings/:id/status`) use compound queries `{ _id: resourceId, vendorId: req.vendor._id }` — completely blocking IDOR attacks.

---

## 3. Socket.IO Room Authorization

- **Handshake:** Middleware parses JWT from `socket.handshake.auth.token`, verifies signature and `User.isActive`, and binds `socket.data.identity = { userId, role, vendorId }`.
- **Authorized Room Subscriptions (`room:join`):**
  - `user:<targetId>`: Allowed ONLY if `targetId === identity.userId` (or `SUPER_ADMIN`).
  - `vendor:<targetVendorId>`: Allowed ONLY if `identity.role === 'VENDOR' && targetVendorId === identity.vendorId` (or `SUPER_ADMIN`).
  - `booking:<bookingId>`: Allowed ONLY after DB query proves `booking.customerId === identity.userId` OR (`identity.role === 'VENDOR' && booking.vendorId === identity.vendorId`) OR `identity.role === 'SUPER_ADMIN'`.
  - `admin:alerts`: Allowed ONLY if `identity.role === 'SUPER_ADMIN'`.
- Unauthorized subscription requests emit `room:error` (`403 Forbidden`) and log `SECURITY_SOCKET_UNAUTHORIZED_JOIN`.

---

## 4. Private KYC Storage & Time-Limited Authorized Access

- **Upload Protection:** Vendor KYC files (`PAN`, `GST`, `Bank Proof`, `Shop License`) are validated for magic bytes (`image/jpeg`, `image/png`, `image/webp`, `application/pdf`, max `5 MB`) and uploaded to Cloudinary strictly with **`type: 'authenticated'`** (`access_mode: 'authenticated'`). No unauthenticated public URL is ever generated or persisted.
- **Database Encryption at Rest (App-Level):** Sensitive fields (`panNumberEncrypted`, `bankAccountNumberEncrypted`) are encrypted with `AES-256-GCM` (`KYC_ENCRYPTION_KEY`) and marked `select: false`.
- **Time-Limited Signed Retrieval:**
  - Only the owning `VENDOR` (`GET /vendor/kyc/documents/:docId/signed-url`) or `SUPER_ADMIN` (`GET /admin/vendors/:id/kyc/:docId/signed-url`) can request access.
  - Server verifies ownership/role, generates a **60-second short-lived signed Cloudinary URL** (`expiresAt = now + 60s`), returns it over HTTPS with `Cache-Control: no-store`, and emits an immutable `KYC_DOCUMENT_ACCESSED` `AuditLog`.

---

## 5. Payment & Webhook Security

1. **Zero Client Trust:** Prices, distances, taxes, deposits, and advance/full totals are recomputed strictly server-side using integer paise + `BigInt`.
2. **Payment Verification:** Validates HMAC-SHA256 signature (`timingSafeEqual`), confirms `orderId` belongs to customer's `PaymentIntent`, verifies `amount === intent.amountPaise`, `currency === 'INR'`, and `status === 'captured'`.
3. **Raw-Body Webhook Verification & Idempotency:** Dedicated `express.raw({ type: 'application/json' })` parser verifies `x-razorpay-signature` against exact wire bytes and deduplicates `x-razorpay-event-id` via `webhook_events` unique index.

---

## 6. Injection Defense, Rate Limiting & Log Redaction

- **Zod Strict Input Validation + Sanitization:** Rejects unexpected fields, validates Mongo `ObjectId`, and strips `$` / `.` Mongo operator keys to block NoSQL injection.
- **Helmet & Strict CORS:** `helmet()` security headers + explicit origin allowlist (`CORS_ORIGIN`).
- **Rate Limiting:**
  - `/auth/*`: `10 req / 15 min / IP`
  - `/holds`, `/bookings`, `/payments/*`: `30 req / 15 min / user`
  - Public APIs: `200 req / min / IP`
- **Strict Log Redaction (`Winston`):**
  - Recursive redaction formatter removes/masks:
    - Credentials & tokens: `password`, `passwordHash`, `refreshToken`, `accessToken`, `authorization`, `cookie`, `csrfToken`, `x-csrf-token`, `x-razorpay-signature`, `razorpaySignature`, `keySecret`
    - Financial & KYC secrets: `panNumber`, `panNumberEncrypted`, `aadhaarMasked`, `bankAccountNumber`, `bankAccountNumberEncrypted`, `ifscCode`
    - Personal Info (PII): masks `email` (`p***@domain.com`), `phone` (`******3210`), and full street `venueAddress` in info-level logs.
