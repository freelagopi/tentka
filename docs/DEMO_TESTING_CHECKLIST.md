# TentKart — Phase 1–6 Demo Testing Checklist

Use this checklist to verify all three role portals manually in a local Windows/desktop browser and/or via Playwright E2E once local browser binaries are installed.

---

## 0. Local Browser & Playwright Setup (Windows)

In this restricted automation sandbox, Playwright E2E is **BLOCKED** (`@playwright/test` not installed and headless Chromium blocked). On a normal local Windows workstation with internet access:

```powershell
npm install
npm run test:e2e:install
npm run dev:db
npm run seed:demo
npm run test:e2e
```

---

## 1. Customer Demo Scenarios (`customer.demo@tentkart.test` → `/`)

- [ ] **Explore Demo Login:** Visit `/login`, confirm **"Explore TentKart Demo"** appears, click **Continue as Customer**, verify email prefills (`customer.demo@tentkart.test`) with an empty password field, sign in, and confirm redirect to `/` with the **"Demo Environment"** badge.
- [ ] **Discovery & Search:** Browse `/` and `/search` (Indiranagar / Bengaluru); verify **Deccan Heritage Tent & Event Infra** (`deccan-heritage-demo`) appears in approved vendor results.
- [ ] **Storefront & Single-Vendor Cart:** Open `/vendors/deccan-heritage-demo`, select future event dates, add equipment (`German Waterproof Pagoda Tent (10x10m)` or `Gold Chiavari Banquet Chair with Cushion`) and/or the 100-guest event package to cart (`/cart`). Verify cross-vendor switch prompt if adding from a second vendor.
- [ ] **Authoritative Quote Preview & 15-Min Hold (`/checkout`):** Click **Proceed to Checkout**, verify server-calculated INR subtotal, distance-based delivery fee (`STRAIGHT_LINE_ESTIMATE`), provisional GST banner, and separate refundable security deposit. Click **Lock 15m Hold** (`POST /api/v1/holds`) and observe live MM:SS countdown.
- [ ] **Idempotent Booking Creation & Cancellation (`/bookings` & `/bookings/:id`):** Submit booking (`POST /api/v1/bookings`), verify landing on `/bookings/:id` in `PENDING_PAYMENT` (`inventoryState: ALLOCATED`) with clear **Phase 7 payment deferred** notice. Inspect seeded booking `TK-DEMO-PEND01`, test cancelling a newly created booking (`POST /api/v1/bookings/:id/cancel`), and confirm inventory releases (`RELEASED`).
- [ ] **Custom Quotations (`/quotations`):** Submit a new quote request from `/vendors/deccan-heritage-demo` (`Request Custom Quote`) AND open `/quotations` to accept `TKQ-DEMO-QTD01` (`POST /api/v1/quotations/:id/accept`) or decline a quote.
- [ ] **RBAC Isolation Check:** Manually navigate to `/vendor` and `/admin`; confirm frontend guard redirects to `/unauthorized` (`403`) and backend rejects API calls with `403`.
- [ ] **Logout:** Click **Sign Out** and verify return to `/login`.

---

## 2. Vendor Demo Scenarios (`vendor.demo@tentkart.test` → `/vendor`)

- [ ] **Demo Login & Dashboard:** Click **Continue as Vendor** on `/login`, enter configured `DEMO_VENDOR_PASSWORD`, confirm redirect to `/vendor`, and confirm `Deccan Heritage Tent & Event Infra` (`APPROVED`) + **"Demo Environment"** badge appear.
- [ ] **Business Profile (`/vendor/profile`):** Update description/delivery notes and verify persistence. Confirm vendor cannot alter `approvalStatus`, `kycStatus`, or `commissionRateBps`.
- [ ] **Equipment & Packages CRUD (`/vendor/equipment`, `/vendor/packages`):** Create, edit, and archive a test equipment item; verify stock reduction conflicts if reducing below reserved quantity; inspect `Intimate Garden Celebration Package (100 Guests)`.
- [ ] **Inventory Calendar (`/vendor/calendar`):** Select `German Waterproof Pagoda Tent (10x10m)` and confirm future reserved dates from `TK-DEMO-PEND01` (including setup/pickup buffer days) subtract cleanly from available stock.
- [ ] **Vendor Bookings & Payment Gate (`/vendor/bookings`):** Inspect `TK-DEMO-PEND01` (`PENDING_PAYMENT`). Confirm the interface clearly indicates unpaid bookings cannot be approved until Phase 7 payment verification (backend returns `409 PAYMENT_REQUIRED_BEFORE_APPROVAL`).
- [ ] **Vendor Quotations (`/vendor/quotations`):** Open `TKQ-DEMO-REQ01` (`REQUESTED`), customize item daily rate / flat discount, and issue a revised quote (`QUOTED`) or decline with reason.
- [ ] **KYC Status View (`/vendor/kyc`):** Verify masked PAN (`DE*****34F`) & bank details (`**********1234`) display without plaintext leaks. *(Live Cloudinary upload requires `CLOUDINARY_*` env vars).*
- [ ] **RBAC Isolation Check:** Navigate to `/admin`; confirm `/unauthorized` redirect and `403` from `/api/v1/admin/*`.

---

## 3. Super Admin Demo Scenarios (`admin.demo@tentkart.test` → `/admin`)

- [ ] **Demo Login & Dashboard:** Click **Continue as Super Admin** on `/login`, enter configured `DEMO_ADMIN_PASSWORD`, confirm redirect to `/admin`, and confirm `SUPER_ADMIN Verified` + **"Demo Environment"** badges appear.
- [ ] **Admin Analytics (`/admin`):** Verify live MongoDB customer, vendor, equipment, and package counts.
- [ ] **Vendor Approvals & KYC Queue (`/admin/vendors/approvals`, `/admin/kyc`):** Inspect `Artisan Mandap Works (Demo Queue)` (`artisan-mandap-demo-pending`), review masked KYC details, and test vendor approval/rejection/suspension workflows.
- [ ] **Customer Directory (`/admin/customers`):** Search `customer.demo@tentkart.test`, inspect account status (test suspension only temporarily and reactivate afterward).
- [ ] **Categories & Platform Config (`/admin/categories`, `/admin/config`):** Inspect dynamic categories, commission bps, hold minutes, and provisional GST policy notice.
- [ ] **Booking Oversight & Audit Logs (`/admin/bookings`, `/admin/audit-logs`):** View status counters, inspect `TK-DEMO-PEND01`, and verify immutable audit trail records (`SUPER_ADMIN_PROVISIONED`, logins, decisions) without any password or raw PAN leakage.

---

## 4. Phase 6 Limitations to Keep in Mind During Demo

1. **No Live Payments (Phase 7 Postponed):** Checkout reserves stock in `PENDING_PAYMENT` (`UNPAID`). There is no simulated "Pay Now" button and no manual approval bypass for unpaid bookings.
2. **Delivery Distance Estimate:** Road routing uses deterministic straight-line + detour multiplier (`STRAIGHT_LINE_ESTIMATE`) when `GOOGLE_MAPS_SERVER_API_KEY` is unconfigured.
3. **Provisional GST:** `gstRateBps` (`1800` bps) displays with `gstProvisional: true` pending final CA/tax sign-off before Phase 7.
