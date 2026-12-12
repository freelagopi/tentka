# TentKart — Phase 3 Completion Report (Customer Website & Marketplace Discovery)

**Date:** December 11, 2026  
**Environment:** Windows 11 • Node.js `v22.18.0` • npm `10.9.3` • Local MongoDB `8.2` Single-Node Replica Set (`rs0` on `127.0.0.1:27018`)  
**Phase Status:** **COMPLETED & VERIFIED** *(Awaiting explicit approval before starting Phase 4)*

---

## 1. Implementation Summary

Phase 3 delivered the **TentKart Customer Website and Geospatial Marketplace Discovery** experience while preserving all Phase 1 foundation utilities and Phase 2 authentication/RBAC/CSRF controls, and strictly adhering to read-only inventory queries (deferring inventory holds, bookings, and Razorpay checkout to Phases 6–7):
- Built real MongoDB/Mongoose models and indexes for `Category`, `Equipment` (preserving `stockGuardRevision`, setup/pickup buffer days, and paise rates), `EventPackage`, `InventoryAllocation`, `InventoryHold` (without TTL deletion), and extended public storefront fields on `Vendor` (keeping `kyc` and `commissionRateBps` `select: false` and excluded from public projections).
- Implemented geospatial `$geoNear` discovery (`GET /api/v1/discovery/nearby`), featured listings (`GET /api/v1/discovery/featured`), active category listing (`GET /api/v1/categories`), public storefront (`GET /api/v1/vendors/:slug`), and read-only date/buffer-aware equipment availability (`GET /api/v1/equipment/:id/availability`).
- Implemented a **development-only** marketplace seed script (`npm run seed:dev`, strictly blocked in `NODE_ENV=production`) populating 12 categories, 3 approved vendors + 2 hidden non-approved vendors (`PENDING_APPROVAL`, `SUSPENDED`), 10 equipment SKUs, 3 event packages, and sample allocations/holds.
- Built the responsive Customer Marketplace UI (`/`), Search & Filters (`/search`), Vendor Storefront (`/vendors/:slug`), and single-vendor Draft Cart (`/cart`) using React, Tailwind v4, TanStack Query, Zustand, and Lucide icons.

---

## 2. Created and Modified Files

### Backend (`server/`)
- **Models:**
  - `src/modules/categories/category.model.ts`
  - `src/modules/equipment/equipment.model.ts`
  - `src/modules/packages/eventPackage.model.ts`
  - `src/modules/inventory/inventoryAllocation.model.ts`
  - `src/modules/inventory/inventoryHold.model.ts`
  - `src/modules/vendors/vendor.model.ts` (extended with public storefront fields & `select: false` KYC/commission isolation)
- **Services, Controllers & Routes:**
  - `src/modules/inventory/inventoryRead.service.ts`
  - `src/modules/categories/category.routes.ts`
  - `src/modules/equipment/equipment.routes.ts`
  - `src/modules/discovery/{discovery.validation,discovery.service,discovery.controller,discovery.routes}.ts`
  - `src/modules/vendors/vendorStorefront.routes.ts`
  - `src/app.ts`, `src/server.ts`
- **Scripts & Tests:**
  - `src/scripts/seedDevMarketplace.ts` (`npm run seed:dev`)
  - `tests/discovery.test.ts`

### Frontend (`client/`)
- **State & API Layer:**
  - `src/stores/useLocationStore.ts`
  - `src/stores/useCartStore.ts`
  - `src/features/marketplace/marketplaceApi.ts`
- **Components & Pages:**
  - `src/features/marketplace/components/{EquipmentImage,LocationPickerModal,SwitchVendorModal,VendorDiscoveryCard}.tsx`
  - `src/features/marketplace/{CustomerHomePage,SearchDiscoveryPage,VendorStorefrontPage,CartPage}.tsx`
  - `src/components/layouts/CustomerLayout.tsx`, `src/App.tsx`, `src/App.test.tsx` (removed superseded `src/features/portal-shells/CustomerHomePage.tsx`)
- **Root:** `package.json`, `server/package.json` (`seed:dev`)

---

## 3. Customer Routes

| Route | Component | Purpose |
| :--- | :--- | :--- |
| `/` | `CustomerHomePage` | Sticky discovery header, category ribbon, nearby approved vendors, curated packages, featured equipment, skeletons & empty/error states |
| `/search` | `SearchDiscoveryPage` | Desktop filter sidebar & mobile slide-over filter drawer (category, distance, price range, min rating, date availability, sorting, pagination) |
| `/vendors/:slug` | `VendorStorefrontPage` | Approved vendor storefront, category tabs, specs, buffer indicators, date availability, event packages, quantity steppers, switch-vendor modal, quotation Phase 6 entry modal |
| `/cart` | `CartPage` | Single-vendor draft cart with editable dates, live read-only availability check warnings, quantity validation, and explicit **Estimate Only** breakdown |

*(Phase 2 routes `/login`, `/register`, `/register/vendor`, `/profile`, `/unauthorized`, `/session-expired`, `/vendor`, `/admin` preserved cleanly.)*

---

## 4. Implemented Public APIs

| Method | Endpoint | Purpose | Key Rules Enforced |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/v1/categories` | List active equipment categories | Sorted by `displayOrder`; inactive hidden |
| `GET` | `/api/v1/discovery/nearby` | Geospatial `$geoNear` nearby approved vendors + filters | Filters `APPROVED && isActive`, `distanceMeters <= serviceRadiusKm * 1000`, server `limit <= 50`, escaped regex search |
| `GET` | `/api/v1/discovery/featured` | Curated equipment & packages from approved vendors | Service-radius & date-range availability aware |
| `GET` | `/api/v1/vendors/:slug` | Public storefront, catalogue & packages | `404` for non-approved/suspended vendors; strips KYC/userId/commissionRateBps |
| `GET` | `/api/v1/equipment/:id/availability` | Read-only date & buffer availability report | Expands setup/pickup buffers in vendor timezone (`Asia/Kolkata`), subtracts confirmed & unexpired active holds, returns `informational: true` |

---

## 5. Database Models & Indexes

- **`categories`**: `{ slug: 1 }` (unique), `{ isActive: 1, displayOrder: 1 }`.
- **`vendors`**: `{ location: '2dsphere' }`, `{ userId: 1 }` (unique), `{ slug: 1 }` (unique), `{ approvalStatus: 1, isActive: 1 }`, `{ businessName: 'text', 'address.city': 'text' }`.
- **`equipment`**: `{ vendorId: 1, isDeleted: 1, isAvailable: 1 }`, `{ categoryId: 1, isAvailable: 1, isDeleted: 1 }`, `{ vendorId: 1, slug: 1 }` (unique), `{ name: 'text', description: 'text' }`. Preserves `stockGuardRevision`.
- **`event_packages`**: `{ vendorId: 1, isActive: 1, isDeleted: 1 }`, `{ eventType: 1 }`.
- **`inventory_allocations`**: `{ equipmentId: 1, allocationDate: 1 }` (unique compound index), `{ vendorId: 1, allocationDate: 1 }`. No redundant `totalReservedQuantity` column.
- **`inventory_holds`**: `{ status: 1, expiresAt: 1 }`, `{ customerId: 1, status: 1 }`, `{ 'allocatedItems.equipmentId': 1, status: 1 }`. No MongoDB TTL index.

---

## 6. Search and Availability Behavior

- **Geospatial Discovery:** When coordinates `(lat, lng)` are provided, `$geoNear` calculates spherical `distanceMeters` and matches only `APPROVED` active vendors whose `serviceRadiusKm * 1000 >= distanceMeters`.
- **Availability Engine (Read-Only):** Validates calendar dates `YYYY-MM-DD` in the vendor's timezone (`Asia/Kolkata` default), enforces `maxBookingDurationDays` (`30`) and `maxAdvanceBookingDays` (`365`), expands `[startDate - setupBufferDays, endDate + pickupBufferDays]`, subtracts `confirmedQuantity` and unexpired `heldQuantity` (ignoring expired uncollected holds virtually without mutating DB), and computes package bottleneck capacity across bundled items.
- **UI Estimates vs Authoritative Checkout:** Draft cart estimates explicitly state that GST and base delivery are indicative estimates and final pricing/holds/road distance resolve server-side in Phases 6–7.

---

## 7. Verification Results (After Final Edit)

| Check | Result | Verified Details |
| :--- | :---: | :--- |
| `npm run lint` | **PASS** | `0` ESLint errors/warnings across `server/` and `client/`. |
| `npm run typecheck` | **PASS** | `tsc --noEmit` (`server`) and `tsc -b` (`client`) exited `0`. |
| `npm run test` (`@tentkart/server`) | **26 / 26 PASS** | `foundation.test.ts` (`10/10`) + `auth.test.ts` (`8/8`) + `discovery.test.ts` (`8/8` on `MongoMemoryReplSet` covering categories, pending/suspended/KYC privacy isolation, `$geoNear` service radius, search/filters/sorting/pagination, setup/pickup buffers, confirmed+active hold subtraction, expired hold read exclusion, timezone date validation, and package bottleneck availability). |
| `npm run test` (`@tentkart/client`) | **8 / 8 PASS** | `App.test.tsx` (`8/8` covering Homepage discovery, `/search` filters/sorting, `/vendors/:slug` storefront + availability + vendor-switch confirmation modal, `/cart` quantity steppers + Estimate Only disclaimer, plus Phase 2 Auth/RBAC/Refresh regressions). |
| `npm run build` | **PASS** | Server `tsc` + Client `vite build` (`dist/index.html`, CSS `38.63 kB`, JS `542.79 kB`) compiled in `4.88s`. |
| `npm run seed:dev` + `npm run dev` Probe | **PASS** | Seeded local `rs0` MongoDB (`27018`); live Vite proxy probes returned `categoriesCount: 12`, `nearbyApprovedCount: 3`, `featuredEqCount: 5`, `featuredPkgCount: 3`, `pendingStorefrontStatus: 404`, `availInformational: true`, and HTTP `200` on `/`, `/search`, `/vendors/sri-lakshmi-tent-house`, `/cart`. |

---

## 8. Browser Verification Results & Manual Checklist

### Chrome DevTools Blocker
- Automated browser QA via the Chrome DevTools subagent could not run because `DevToolsActivePort` was absent at `C:\Users\SAI GOPINADH\AppData\Local\Google\Chrome\User Data\DevToolsActivePort` (`ENOENT`).

### Outstanding Phase 2 + Phase 3 Manual Browser Verification Checklist
Start the stack locally via `npm run seed:dev` (once) followed by `npm run dev`, then open `http://localhost:5173`:
1. **Auth & RBAC (Outstanding from Phase 2):**
   - Register a Customer on `/register` -> verify redirect to `/`, inspect `/profile` -> update name -> reload page (`F5`) to verify silent cookie refresh -> Sign Out -> verify `/vendor` redirects to `/login`.
   - Register a Vendor on `/register/vendor` -> verify `/vendor` dashboard loads -> navigate to `/admin` -> verify redirect to `/unauthorized` (`403`).
2. **Homepage Discovery (`/`):**
   - Confirm Location pill defaults to `Indiranagar, Bengaluru`, Categories ribbon renders 12 categories, 3 approved Bengaluru vendors render (pending/suspended hidden), and curated packages/equipment load without console errors.
3. **Search & Responsive Filters (`/search`):**
   - Click a category, toggle distance filter (`Within 15 km`), enter min/max price, change Sort (`Price Low to High`), and resize viewport to `< 768px` to verify the mobile Filter drawer & sticky mobile bottom Cart bar.
4. **Storefront & Single-Vendor Cart Switch (`/vendors/sri-lakshmi-tent-house` -> `/vendors/royal-courtyard-decor`):**
   - Adjust equipment quantity via `+`/`-` stepper -> click `Add` -> open Cart badge -> switch to second vendor and click `Add` -> verify **"Replace Cart Items?"** confirmation modal protects existing items until confirmed.
5. **Draft Cart (`/cart`):**
   - Change event dates -> confirm live availability re-check runs and **"Estimate Only"** badge/notice displays clearly.

---

## 9. Known Limitations

1. **Google Maps Places Autocomplete:** Location modal supports browser GPS (`navigator.geolocation`), Indian city/locality presets, and manual coordinate input in Phase 3; live Google Maps Places Autocomplete & Distance Matrix road distance integrate when `GOOGLE_MAPS_*` keys are supplied.
2. **Mocked Client API in Unit Tests:** `App.test.tsx` mocks `marketplaceApi` & `axiosLib` for fast jsdom unit isolation while `server/tests/discovery.test.ts` and the live `npm run dev` probe exercise real MongoDB `2dsphere` + `$geoNear` queries.
3. **Browser DevTools Automation:** Pending Chrome remote debugging enablement or Playwright setup in Phase 9.

---

## 10. Phase 4 Readiness Assessment

**Verdict: READY FOR PHASE 4 (Vendor Dashboard — Onboarding KYC, Cloudinary Media & Equipment CRUD)**  
Database schemas (`Vendor`, `Category`, `Equipment`, `EventPackage`, `InventoryAllocation`), vendor tenant isolation middleware (`enforceVendorOwnership`), and public storefront projections are verified and green. Awaiting your explicit approval to begin **Phase 4**.
