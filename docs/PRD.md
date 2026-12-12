# TentKart — Product Requirements Document (PRD — Revised)

**Product Name:** TentKart  
**Version:** 1.0 (MVP Commercial Web Platform)  
**Target Market:** India (Default business timezone: `Asia/Kolkata`, Currency: `INR`)  
**Platform Scope:** Responsive Web Application only (Desktop, Tablet, Mobile). Native Android/iOS apps are out of scope for v1.0.

---

## 1. Executive Vision & Marketplace Model

**TentKart** is a commercial, multi-vendor event equipment and tent house rental marketplace built for India. Inspired by the intuitive discovery and comparison usability of Zomato (with a completely original Terracotta/Charcoal/Emerald TentKart identity), TentKart connects event hosts with nearby verified tent house vendors.

### Core Business Tenets
1. **Location & Serviceability Discovery:** Discovery runs via Google Maps geocoding and MongoDB `2dsphere` geospatial queries (`$geoNear`) matching **approved** vendors whose `serviceRadiusKm` covers the event venue.
2. **Checkout Road-Distance Pricing:** While discovery sorts by spherical distance (`distanceMeters`), checkout delivery fees calculate **Google Maps road distance in integer metres** (with transparent straight-line detour fallback if Maps is unavailable).
3. **Single-Vendor Cart Constraint (v1.0):** One cart and booking belong to **one vendor** at a time.
4. **Zero-Double-Booking & Setup/Pickup Buffers:** Inventory is blocked across `YYYY-MM-DD` calendar dates in the vendor's business timezone (`Asia/Kolkata` default), including configured `setupBufferDays` and `pickupBufferDays`, via atomic conditional allocation updates inside MongoDB ACID transactions.
5. **Paise Precision & Price/Policy Snapshots:** All money is stored and computed in **integer paise** (`BigInt` intermediate arithmetic). Confirmed bookings store immutable price and policy snapshots, with refundable security deposits accounted separately from taxable rental revenue and commissions.

---

## 2. User Roles & Permissions Summary

| Role | Code | Description | Access |
| :--- | :--- | :--- | :--- |
| **Customer** | `CUSTOMER` | Event hosts renting equipment/packages or requesting quotes. | `/` |
| **Vendor** | `VENDOR` | Tent house businesses managing catalogue, stock, bookings, settlements. | `/vendor/*` |
| **Super Admin** | `SUPER_ADMIN` | Platform operators (cannot self-register publicly) managing KYC, categories, commissions, settlements, refunds, audits. | `/admin/*` |

---

## 3. Core End-to-End Journeys & SLAs

### 3.1 Customer Journey
1. **Location & Calendar Dates:** Customer sets event location (browser geolocation + Google Maps Places) and selects `eventStartDate`, `eventEndDate` (`YYYY-MM-DD`, validated up to `maxBookingDurationDays = 30`).
2. **Nearby Discovery & Filtering:** Searches by vendor name, equipment, or Super Admin category (`Tents`, `Shamianas`, `Chairs`, `Tables`, `Stages`, `Decorations`, `Lighting`, `Sound Systems`, `Carpets`, `Fans`, `Coolers`, `Generators`, `Cooking Utensils`, etc.) and filters by price, rating, distance, and live date availability.
3. **Storefront, Packages & Single-Vendor Cart:** Compares individual SKUs and predefined Event Packages. Adding items from a second vendor prompts cart replacement confirmation.
4. **Checkout, 15-Min Hold & Razorpay:** Creating a hold locks stock for 15 minutes (`expiresAt`). Confirming checkout creates a `PENDING_PAYMENT` booking (15-min `paymentDeadlineAt`) + Razorpay order supporting Advance (configurable %, default 30%) or Full (100%) payment.
5. **Vendor Approval SLA & Live Tracking:** After payment, booking enters `AWAITING_VENDOR_APPROVAL` with a vendor approval deadline (`vendorApprovalSlaHours`, default 12h). Once accepted, real-time Socket.IO events track fulfillment (`PREPARING` → `DISPATCHED` → `SETUP_COMPLETED` → `EVENT_ACTIVE` → `PICKUP_SCHEDULED` → `COMPLETED`). Missed vendor SLAs trigger automatic rejection and full automated refund.
6. **Cancellation, Complaints & Reviews:** Policy-based cancellations, dispute tickets, and verified post-completion ratings/reviews.

### 3.2 Vendor Journey
1. **Onboarding & Private KYC:** Vendor registers (`VENDOR`), pins location + `serviceRadiusKm` + `timezone`, and uploads private KYC documents (`PAN`, `GSTIN`, `Bank Proof`, `Shop License`) stored privately in Cloudinary (`authenticated`).
2. **Catalogue, Packages & Stock Guards:** Approved vendors configure equipment, Cloudinary public product imagery, daily rates (paise), security deposits, installation fees, `setupBufferDays`/`pickupBufferDays`, and predefined packages. Stock reductions validate against peak future reservations inside ACID transactions.
3. **Date Calendar, Quotations & Fulfillment:** Interactive month calendar (`confirmedQuantity`, `heldQuantity`, `availableQuantity`), custom quote responses, booking acceptance/rejection within SLA, and fulfillment updates.
4. **Earnings & Settlements:** Track advance/balance collections, platform commission deductions, deposit holdings, and Super Admin settlements.

### 3.3 Super Admin Journey
- Review private KYC docs via 60s time-limited audited signed URLs and Approve/Reject/Suspend vendors.
- Manage dynamic categories, global & vendor-specific commission bps, GST/advance/SLA config, bookings, payment/webhook monitoring, vendor settlements, Razorpay refunds, complaints, and immutable Audit Logs.

---

## 4. Acceptance Release Gates
1. Discovery shows only `APPROVED` vendors covering the event coordinates.
2. Zero overbooking across 100 concurrent checkout bursts, concurrent stock reductions, setup/pickup buffers, and combined package + individual equipment orders.
3. Abandoned `PENDING_PAYMENT` bookings, expired 15-min holds, and expired vendor-approval SLAs release inventory and trigger automated refunds reliably without double-release.
4. Late Razorpay payments captured after booking expiry trigger automated full refunds rather than confirming unreserved stock.
5. Strictly isolated customer/vendor endpoints, CSRF-protected refresh cookies, private audited KYC access, and redacted logs pass automated security & integration tests.
