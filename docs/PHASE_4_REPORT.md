# TentKart — Phase 4 Completion Report (Vendor Dashboard, Catalogue, Packages, Inventory & KYC)

**Date:** December 12, 2026  
**Environment:** Windows 11 • Node.js `v22.18.0` • npm `10.9.3` • Local MongoDB `8.2` Single-Node Replica Set (`rs0` on `127.0.0.1:27018`)  
**Phase Status:** **COMPLETED & VERIFIED** *(Awaiting explicit approval before starting Phase 5)*

---

## 1. Executive Summary

Phase 4 delivered the complete **TentKart Vendor Portal, Equipment Catalogue Management, Event Package Builder, Timezone-Aware Inventory Calendar, and Private KYC Document Workflow** across both `@tentkart/server` and `@tentkart/client`, while preserving all Phase 1–3 contracts and regressions and strictly excluding Phase 5+ features (Super Admin vendor approvals, customer booking creation, production inventory reservation holds, Razorpay payment/refund execution, and settlements).

Key delivered capabilities:
- **Vendor Dashboard (`/vendor`)**: Real database-backed summary metrics (active/available/unavailable/archived equipment counts, package counts, KYC verification state, low-stock/conflict alerts derived from `InventoryAllocation` & unexpired `InventoryHold`, and recent catalogue audit events) with zero fabricated revenue or booking figures.
- **Business Profile & Settings (`/vendor/profile`, `/vendor/settings`)**: Validated business profile editor covering business description, contact details, logo & banner media uploads, address/coordinates, serviceable radius (`serviceRadiusKm`), operating hours, setup/pickup policies, IANA timezone, and delivery/advance defaults while strictly rejecting `approvalStatus`, `kyc`, or `commissionRateBps` modifications.
- **Equipment Catalogue (`/vendor/equipment`)**: Full CRUD with search, category/status filters, sorting, pagination, specifications, integer paise rates/deposits/installation fees, setup/pickup buffer days, soft archival guards, and transaction-serialized stock reduction protection via `stockGuardRevision`.
- **Event Packages (`/vendor/packages`)**: Bundle creation, editing, active/inactive toggling, soft archival, cross-vendor item rejection, automatic duplicate equipment SKU aggregation, and live bottleneck availability preview delegating directly to `computeBatchAvailability`.
- **Inventory Calendar (`/vendor/calendar`)**: Vendor-timezone (`Asia/Kolkata` default) multi-day availability matrix and interactive setup/pickup buffer probe displaying confirmed allocations, active unexpired holds, and available quantities (with manual blocked dates documented as deferred).
- **Private KYC & Bank Security (`/vendor/kyc`)**: AES-256-GCM encryption for PAN and bank account numbers, masked responses (`AB*****34F`, `********9012`), magic-byte signature validation (`JPEG`/`PNG`/`WEBP`/`PDF`), strict 5 MB upload ceiling, private Cloudinary `type: 'authenticated'` upload enforcement (returning HTTP `503 CLOUDINARY_NOT_CONFIGURED` instead of insecure fallback when keys are absent), and 60-second signed access URLs audited via `KYC_DOCUMENT_ACCESSED`.

---

## 2. Implementation Details & Created / Modified Files

### Backend (`server/`)
- **Utilities & Configuration:**
  - `server/src/utils/crypto.ts` *(created)* — AES-256-GCM `encryptSensitiveText`, `decryptSensitiveText`, `maskPanNumber`, `maskBankAccount`.
  - `server/src/config/cloudinary.ts` *(created)* — `isCloudinaryConfigured`, header magic-byte inspection (`detectAllowedMagicMime`), `uploadPublicMarketplaceImage`, `uploadPrivateKycDocument` (`type: 'authenticated'`), `generatePrivateKycSignedUrl` (60s TTL), `MAX_UPLOAD_BYTES = 5 * 1024 * 1024`.
  - `server/src/middlewares/errorHandler.ts` *(updated)* — Added structured `multer.MulterError` (`FILE_TOO_LARGE`, `UPLOAD_ERROR`) HTTP `400` responses.
  - `server/package.json` *(updated)* — Installed `cloudinary`, `multer`, `@types/multer`.
  - `server/vitest.config.ts` *(updated)* — Enabled `fileParallelism: false` and `hookTimeout: 120000` so `MongoMemoryReplSet` test suites start reliably without parallel port/CPU contention on Windows.
- **Models & Read Services:**
  - `server/src/modules/vendors/vendor.model.ts` *(updated)* — Extended `VendorDoc` with `contactEmail`, `contactPhone`, `operatingHours`, `policies`, `rejectionReason`, and `kyc` subdocument (`select: false` + `toJSON` stripped, storing encrypted PAN/bank account, masked displays, GSTIN, IFSC, and authenticated `KycDocumentRecord[]`).
  - `server/src/modules/equipment/equipment.model.ts` *(updated)* — Added `archivedAt?: Date | null` alongside `isDeleted`.
  - `server/src/modules/packages/eventPackage.model.ts` *(updated)* — Added `archivedAt?: Date | null` alongside `isDeleted`.
  - `server/src/modules/inventory/inventoryRead.service.ts` *(updated)* — Added `getVendorScopedEquipmentAvailability` reusing `computeBatchAvailability`.
- **Vendor Portal Module & Wiring:**
  - `server/src/modules/vendors/vendorPortal.validation.ts` *(created)* — `.strict()` Zod request schemas enforcing integer paise, IANA timezones, Indian mobile/PIN/PAN/GSTIN/IFSC formats, and rejecting forbidden fields (`approvalStatus`, `kyc`, `commissionRateBps`).
  - `server/src/modules/vendors/vendorPortal.service.ts` *(created)* — Business logic for dashboard overview, profile updates, equipment CRUD/concurrency stock guards, packages CRUD/SKU aggregation/availability, calendar grid, media upload, and encrypted KYC + signed URL issuance (with session-consistent reads inside KYC transactions).
  - `server/src/modules/vendors/vendorPortal.controller.ts` *(created)* — Express handlers setting `Cache-Control: no-store` on signed KYC URL responses.
  - `server/src/modules/vendors/vendorPortal.routes.ts` *(created)* — Protected `/api/v1/vendor/*` routes (`authenticateJwt`, `authorizeRoles('VENDOR')`, `enforceVendorOwnership`, plus explicit route-level `enforceVendorOwnership` on `/tenants/:vendorId/profile` so `:vendorId` parameter checks apply post-route matching) and `multer.memoryStorage()`.
  - `server/src/app.ts` *(updated)* — Mounted `vendorPortalRouter` at `/api/v1/vendor` (replacing superseded `vendorAuthScope.routes.ts`).
- **Tests:**
  - `server/tests/vendor.test.ts` *(created)* — 9 integration & concurrency test suites covering all 20 required scenarios on `MongoMemoryReplSet`.
  - `server/tests/{foundation,auth,discovery}.test.ts` *(updated)* — Configured `instanceOpts: [{ launchTimeout: 45000 }]` for stable `MongoMemoryReplSet` initialization.

### Frontend (`client/`)
- **API & Validation Layer:**
  - `client/src/features/vendor/vendorApi.ts` *(created)* — Typed API clients for dashboard, profile, equipment, packages, availability previews, calendar, Cloudinary media upload, and private KYC operations.
  - `client/src/features/vendor/vendorSchemas.ts` *(created)* — Zod schemas matching backend rules for profile, equipment (with `minOrderQuantity <= totalQuantity` superRefine), package builder, and KYC details.
- **Vendor Portal Pages & Layout:**
  - `client/src/features/vendor/VendorDashboardPage.tsx` *(created)*
  - `client/src/features/vendor/VendorProfilePage.tsx` *(created, shared `/vendor/profile` & `/vendor/settings` views)*
  - `client/src/features/vendor/VendorEquipmentPage.tsx` *(created)*
  - `client/src/features/vendor/VendorPackagesPage.tsx` *(created)*
  - `client/src/features/vendor/VendorCalendarPage.tsx` *(created)*
  - `client/src/features/vendor/VendorKycPage.tsx` *(created)*
  - `client/src/features/vendor/VendorPlaceholderPage.tsx` *(created)*
  - `client/src/components/layouts/VendorLayout.tsx` *(updated)* — Activated all 11 Phase 4 sidebar/mobile links (`Dashboard`, `Business Profile`, `Equipment Catalogue`, `Event Packages`, `Inventory Calendar`, `Bookings [P6]`, `Quotations [P6]`, `Earnings [P7]`, `Reviews [P8]`, `KYC Verification`, `Settings`).
  - `client/src/App.tsx` *(updated)* — Wired `/vendor/*` routes inside `ProtectedRoute allowedRoles={['VENDOR']}` and removed obsolete `VendorOverviewPage.tsx`.
  - `client/src/App.test.tsx` *(updated)* — Extended from 8 to 13 tests covering deep cross-role `/vendor/*` blocking and all new Vendor Portal views.

---

## 3. Frontend Routes

All `/vendor/*` routes sit inside `<ProtectedRoute allowedRoles={['VENDOR']}>` and `<VendorLayout />`.

| Route | Component | Status |
| :--- | :--- | :--- |
| `/vendor` | `VendorDashboardPage` | Active (Database-backed metrics & warnings) |
| `/vendor/profile` | `VendorProfilePage` (`mode="profile"`) | Active (Business profile, geo/radius, media) |
| `/vendor/equipment` | `VendorEquipmentPage` | Active (Catalogue CRUD, stock & pricing) |
| `/vendor/packages` | `VendorPackagesPage` | Active (Bundle builder & bottleneck preview) |
| `/vendor/calendar` | `VendorCalendarPage` | Active (Date matrix & setup/pickup buffer probe) |
| `/vendor/kyc` | `VendorKycPage` | Active (Encrypted PAN/bank & private docs) |
| `/vendor/settings` | `VendorProfilePage` (`mode="settings"`) | Active (Operating hours, policies, pricing config) |
| `/vendor/bookings` | `VendorPlaceholderPage` | Labeled Placeholder (`Phase 6`) |
| `/vendor/quotations` | `VendorPlaceholderPage` | Labeled Placeholder (`Phase 6`) |
| `/vendor/earnings` | `VendorPlaceholderPage` | Labeled Placeholder (`Phase 7`) |
| `/vendor/reviews` | `VendorPlaceholderPage` | Labeled Placeholder (`Phase 8`) |

---

## 4. Backend API Endpoints

Mounted at `/api/v1/vendor` behind `authenticateJwt`, `authorizeRoles('VENDOR')`, and `enforceVendorOwnership`:

| Method & Path | Purpose | Protection / Validation |
| :--- | :--- | :--- |
| `GET /vendor/dashboard` | Summary equipment/package counts, KYC state, warnings & audit trail | DB-scoped `req.vendor._id` |
| `GET /vendor/profile` | Fetch authenticated vendor profile (`kyc` & `commissionRateBps` stripped) | `Vendor.toJSON` strip |
| `GET /vendor/tenants/:vendorId/profile` | Tenant-verified profile endpoint | Route-level `enforceVendorOwnership` |
| `PATCH /vendor/profile` | Update profile, coordinates, radius, operating hours, policies & pricing defaults | `.strict()` Zod rejects forbidden fields |
| `GET /vendor/equipment` | Search, filter (`active`/`unavailable`/`archived`/`all`), sort & paginate catalogue | Server pagination limit `<= 50` |
| `POST /vendor/equipment` | Create equipment item in integer paise (`CATEGORY_NOT_FOUND` checked) | `runWithRetryTransaction` + audit log |
| `GET /vendor/equipment/:id` | Read single vendor-owned equipment record | Cross-vendor returns `403` + audit log |
| `PATCH /vendor/equipment/:id` | Update equipment details, rates & stock quantity | `stockGuardRevision` + `STOCK_BELOW_RESERVED` check |
| `DELETE /vendor/equipment/:id` | Soft-archive equipment (`isDeleted: true, archivedAt`) | Blocked (`409`) on holds/bookings/packages |
| `GET /vendor/equipment/:id/availability` | Read-only date + buffer availability breakdown | `computeBatchAvailability` |
| `GET /vendor/packages` | List, filter & paginate vendor packages | Populated owned items |
| `POST /vendor/packages` | Create package with duplicate SKU aggregation & ownership verification | Rejects foreign SKUs (`403`) |
| `PATCH /vendor/packages/:id` | Update package metadata, items, rates & activation state | Re-aggregates duplicate SKUs |
| `DELETE /vendor/packages/:id` | Soft-archive package (`isDeleted: true, archivedAt`) | Transaction + audit log |
| `GET /vendor/packages/:id/availability` | Compute bottleneck availability across package items | Reuses `computeBatchAvailability` |
| `GET /vendor/calendar` | Multi-day calendar matrix in vendor's IANA timezone | Max 46-day window; ignores expired holds |
| `POST /vendor/media/upload` | Upload shop logo/banner/equipment image to public Cloudinary folder | Magic-byte check, 5 MB limit, `503` if unconfigured |
| `GET /vendor/kyc` | Retrieve KYC status, masked PAN/bank, and private doc metadata (no URLs) | Explicitly excludes ciphertexts & publicIds |
| `PUT /vendor/kyc/details` | Save AES-256-GCM encrypted PAN/bank & statutory details | Strict schema; resets `REJECTED` -> `PENDING_APPROVAL` |
| `POST /vendor/kyc/documents` | Upload private KYC doc (`type: 'authenticated'`, PDF/image) | Magic-byte check, `503` if Cloudinary unconfigured |
| `GET /vendor/kyc/documents/:docId/signed-url` | Issue short-lived (60s) signed Cloudinary URL | `Cache-Control: no-store` + `KYC_DOCUMENT_ACCESSED` audit log |

---

## 5. Database Changes & Indexes

- **`vendors` collection (`vendor.model.ts`)**:
  - Added optional contact/operations/policy fields and private `kyc` object (`select: false`).
  - Retained `2dsphere` index on `location`, compound index `{ approvalStatus: 1, isActive: 1 }`, text index on `businessName` + `address.city`, and unique constraints on `userId` and `slug`.
- **`equipment` (`equipment.model.ts`) & `event_packages` (`eventPackage.model.ts`)**:
  - Added `archivedAt` nullable timestamp to preserve archival history without breaking existing compound soft-delete indexes (`{ vendorId: 1, isDeleted: 1, isAvailable: 1 }` and `{ vendorId: 1, isDeleted: 1, isActive: 1 }`).
- **Deferred Feature Note**:
  - Vendor-created manual blocked dates remain **explicitly deferred** because `DATABASE_SCHEMA.md` does not yet define a dedicated vendor blockout schema (`manualBlockedDatesDeferred: true` flag exposed cleanly in `GET /vendor/calendar`).

---

## 6. Stock Integrity & Concurrency Protections

- **Transaction Serialization via `stockGuardRevision`**: Both `updateVendorEquipment` stock updates and allocation transactions execute under `runWithRetryTransaction` (`snapshot` read concern, `majority` write concern, bounded retries on `TransientTransactionError` and `VersionError`) and atomically bump `EquipmentModel.stockGuardRevision`.
- **Conflict Guard (`STOCK_BELOW_RESERVED`)**: Before decreasing `totalQuantity`, `updateVendorEquipment` sums `InventoryAllocation.confirmedQuantity + active heldQuantity` (subtracting quantities belonging to any `ACTIVE` `InventoryHold` records whose `expiresAt <= now`) across all dates `>= today` in the vendor's timezone, throwing HTTP `409 STOCK_BELOW_RESERVED` if the reduced stock would fall short of committed reservations.
- **Safe Archival Guards**: `archiveVendorEquipment` refuses deletion (`409`) whenever an unexpired hold (`EQUIPMENT_HAS_ACTIVE_RESERVATIONS`), future confirmed/held allocation (`EQUIPMENT_HAS_ACTIVE_RESERVATIONS`), or non-archived package reference (`EQUIPMENT_IN_ACTIVE_PACKAGE`) exists.

---

## 7. Package Availability Implementation

- `createVendorPackage` and `updateVendorPackage` reject foreign equipment items (`403 VENDOR_TENANT_ISOLATION_VIOLATION`) and collapse duplicate `equipmentId` entries by summing quantities (`20 + 30 -> 50`).
- `getVendorPackageAvailability` **reuses `computeBatchAvailability`** from `server/src/modules/inventory/inventoryRead.service.ts` with `max(equipment.setupBufferDays, package.setupBufferDays)` and `max(equipment.pickupBufferDays, package.pickupBufferDays)`, calculating `availablePackageQuantity = min_i(floor(availableUnits_i / requiredQty_i))` and surfacing `bottleneckItem`. No independent availability algorithm was introduced.

---

## 8. KYC Security Implementation

- **Encryption at Rest**: `panNumber` and `bankAccountNumber` are encrypted via `aes-256-gcm` with a random 12-byte IV and SHA-256 key derived from `env.KYC_ENCRYPTION_KEY`. Only `panMasked` and `bankAccountMasked` are returned in KYC API payloads; `Vendor.toJSON` deletes `kyc` and `pricingConfig.commissionRateBps`.
- **Private Storage Enforcement**: `uploadPrivateKycDocument` inspects file magic bytes (allowing only JPEG, PNG, WEBP, and PDF up to 5 MB), requires configured Cloudinary credentials (throwing `503 CLOUDINARY_NOT_CONFIGURED` instead of falling back to public URLs), and passes `type: 'authenticated'` and `access_mode: 'authenticated'`.
- **Audited Signed Access**: `getVendorKycDocSignedUrl` generates a 60-second signed Cloudinary URL with `Cache-Control: no-store` and writes an immutable `KYC_DOCUMENT_ACCESSED` entry in `AuditLog`.

---

## 9. Authentication & RBAC Coverage

- All `/api/v1/vendor/*` endpoints verify JWT (`authenticateJwt`), restrict access strictly to `role === 'VENDOR'` (`authorizeRoles('VENDOR')` -> `403` for `CUSTOMER`), and derive `req.vendor` solely from DB lookup via `req.auth.userId`.
- Every equipment, package, calendar, and KYC document operation compares `resource.vendorId` against `req.vendor._id` (plus route-level `enforceVendorOwnership` on `/tenants/:vendorId/profile`), recording `SECURITY_CROSS_TENANT_ACCESS_ATTEMPT` audit events on mismatches.
- Strict Zod validation (`.strict()`) prevents self-approval (`approvalStatus`, `rejectionReason`, `kyc`) or `commissionRateBps` escalation.

---

## 10. Verification Results

All checks below were executed cleanly from the repository root **after the final code edit**:

### Automated Formatting, Lint & Typechecks
- `npm run format` (`prettier --write`): **PASSED** (exit `0`, all client/server source and test files formatted).
- `npm run lint` (`eslint .`): **PASSED** (exit `0`, zero warnings/errors).
- `npm run typecheck` (`tsc --noEmit` on server & `tsc -b` on client): **PASSED** (exit `0`).

### Automated Test Suites (`npm run test`)
- **Server (`@tentkart/server`, Vitest v2.1.9 + `MongoMemoryReplSet`) — 4/4 files, 35/35 tests PASSED** (`79.28s`):
  - `tests/vendor.test.ts` (**9/9 passed**, `13.57s`):
    - Unauthenticated (`401`) & Customer (`403`) access rejection
    - Cross-vendor isolation across equipment, packages, calendar & tenant profile route
    - Profile validation (bad pincode/timezone) & rejection of `approvalStatus`/`commissionRateBps` tampering + DB verification that commission stayed `null`
    - Equipment CRUD, archival conflicts (`EQUIPMENT_HAS_ACTIVE_RESERVATIONS`, `EQUIPMENT_IN_ACTIVE_PACKAGE`), and stock reduction rejection (`STOCK_BELOW_RESERVED`)
    - Concurrent stock reduction vs concurrent allocation transaction sharing `stockGuardRevision` (hard invariant `totalQuantity >= reserved` upheld cleanly)
    - Package cross-vendor rejection (`403`), duplicate SKU aggregation (`20 + 30 -> 50`), bottleneck availability with setup/pickup buffers, active vs expired holds, and `Asia/Kolkata` calendar verification
    - KYC magic-byte rejection (`INVALID_FILE_SIGNATURE`), strict `503 CLOUDINARY_NOT_CONFIGURED` behavior without insecure public fallback, AES-256-GCM storage masking, self-approval tampering rejection, mocked `type: 'authenticated'` upload + 60s signed URL + `KYC_DOCUMENT_ACCESSED` audit log + cross-vendor block
    - Immediate reflection of vendor catalogue rate edits and archival on public `/api/v1/vendors/:slug` and `/api/v1/discovery/nearby`
  - `tests/auth.test.ts` (**8/8 passed**, `12.96s`) — Phase 2 regression verified.
  - `tests/discovery.test.ts` (**8/8 passed**, `5.15s`) — Phase 3 regression verified.
  - `tests/foundation.test.ts` (**10/10 passed**, `2.96s`) — Phase 1 regression verified.
- **Client (`@tentkart/client`, Vitest + React Testing Library) — 1/1 file, 13/13 tests PASSED** (`23.39s`):
  - Phases 1–3 tests (8/8): Homepage, search discovery, storefront & single-vendor cart switch confirmation, unauthenticated/customer route guards, Admin overview render, single-flight refresh & currency/distance formatters.
  - Phase 4 tests (5/5): Deep `/vendor/equipment` customer role blocking, Vendor Dashboard database-backed cards & Phase 4 navigation links, Equipment Catalogue creation modal validation & submission, Inventory Calendar `Asia/Kolkata` timezone & stock cell states (`0/200`, `C:180 H:20`), and KYC masked display (`XXXXXX234F`, `XXXXXXXX9012`) + honest Phase 6 `Bookings` placeholder navigation.

### Production Build (`npm run build`)
- `@tentkart/server` (`tsc`): **PASSED** (exit `0`).
- `@tentkart/client` (`tsc -b && vite build`): **PASSED** (exit `0`, 1,767 modules transformed -> `dist/index.html` `0.85 kB`, `dist/assets/index-C7FHzE3g.css` `40.66 kB`, `dist/assets/index-D82awJxV.js` `605.59 kB`).

### Live Runtime Verification (Local MongoDB 8.2 Replica Set `rs0` on `127.0.0.1:27018` + `npm run dev`)
- Executed `npm run dev:db ; npm run seed:dev` (`exit 0`) and verified live `npm run dev` (Express `:5000` + Vite `:5173` proxy) in-sandbox via HTTP requests:
  - `GET /api/v1/health/ready` returned `200` (`supportsTransactions: true, topology: "replica_set", indexesVerified: true, integrationsConfigured: { cloudinary: false, googleMaps: false, razorpay: false }`).
  - `POST /api/v1/auth/login` for seeded vendor `dev.indiranagar@tentkart.local` succeeded cleanly.
  - Exercised live `GET /api/v1/vendor/dashboard`, `GET /api/v1/vendor/equipment`, live `POST -> PATCH -> DELETE` equipment round-trip on MongoDB replica set, `GET /api/v1/vendor/packages` + availability preview, `GET /api/v1/vendor/calendar` (`Asia/Kolkata`, 31 days), `GET /api/v1/vendor/kyc`, and HTTP `200` SPA delivery across all `/vendor/*` routes.

---

## 11. Browser Verification Status & Manual QA Checklist

### Automated Browser QA Blocker
- Automated Chrome DevTools browser verification could **not** execute in this environment: running `npm run dev` outside the sandbox (`BypassSandbox: true`) was canceled by environment host execution controls, and headless Chrome remote debugging (`DevToolsActivePort`) remained unavailable (same platform blocker reported in Phases 2 and 3).

### Manual Browser Verification Checklist (Phases 2, 3 & 4)
Run locally on Windows 11 with:
```bash
npm run dev:db
npm run seed:dev
npm run dev
```
Then open `http://localhost:5173` and verify:
1. **Auth & Role Protection (Phase 2 Regression)**:
   - Visit `/vendor` while signed out -> redirects cleanly to `/login`.
   - Register/login as Customer -> visit `/vendor/equipment` -> redirects to `/unauthorized` (403).
   - Sign out -> login as `dev.indiranagar@tentkart.local` / `DevSeed@123` -> lands cleanly on `/vendor`.
2. **Customer Discovery & Single-Vendor Cart (Phase 3 Regression)**:
   - Visit `/`, select Bengaluru location (`560038`) & future dates, navigate to `/search`, test category/price/rating filters & mobile filter drawer, open `/vendors/sri-lakshmi-tent-house`, add items to `/cart`, verify **Estimate Only** label and switch-vendor modal confirmation.
3. **Vendor Portal Desktop, Tablet & Mobile Responsiveness (Phase 4)**:
   - Check `/vendor` dashboard counts match seeded inventory & KYC status badges (no invented earnings cards).
   - Edit `/vendor/profile` (service radius, operating hours) and `/vendor/settings` (delivery fees, advance %), save, reload page, verify persistence.
   - Open `/vendor/equipment`, create an equipment item, edit stock/rate, archive it, verify search/filter/sort/pagination controls.
   - Open `/vendor/packages`, create a bundle adding multiple equipment rows, check **Check Availability** dates preview showing bottleneck breakdown.
   - Open `/vendor/calendar`, inspect confirmed (`C:`) vs active hold (`H:`) cells, verify `Asia/Kolkata` timezone banner and setup/pickup buffer probe.
   - Open `/vendor/kyc`, submit PAN/IFSC/bank account details, reload page to verify only masked strings (`AB*****34F`, `********9012`) display, attempt document upload without Cloudinary keys and verify clear configuration error toast (`503 CLOUDINARY_NOT_CONFIGURED`).
   - Verify `/vendor/bookings`, `/vendor/quotations`, `/vendor/earnings`, and `/vendor/reviews` display honest upcoming phase placeholders (`Phase 6`/`7`/`8`).
   - Toggle browser width (`375px` mobile, `768px` tablet, `1280px` desktop) to confirm collapsible mobile drawer, non-overlapping tables, and accessible modal focus traps.

---

## 12. Unresolved Issues & External Integration Blockers

1. **Cloudinary Credentials Not Configured (`CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`)**:
   - Real external Cloudinary upload & live CDN URL delivery remain unexecuted against Cloudinary cloud servers (`integrationsConfigured.cloudinary: false`). The code intentionally fails closed with HTTP `503 CLOUDINARY_NOT_CONFIGURED` (verified both live and via unit/integration tests, plus mocked `type: 'authenticated'` verification in `vendor.test.ts`).
2. **Manual Blocked Dates (`manualBlockedDatesDeferred: true`)**:
   - Deferred cleanly pending schema extension if business stakeholders require manual vendor holiday blockouts outside booking allocations.
3. **Single Client Bundle Chunk Warning (`vite build`)**:
   - `dist/assets/index-D82awJxV.js` is `605.59 kB` (`> 500 kB` Vite default warning); route-level `React.lazy` code-splitting can be added before production optimization without functional impact.
4. **Automated Browser E2E Execution**:
   - Blocked in this environment due to Chrome `DevToolsActivePort` / unsandboxed daemon launch limits; manual browser walkthrough above is recommended before UI sign-off.

---

## 13. Phase 5 Readiness Assessment

**Ready for Phase 5 (`Super Admin Dashboard & Governance`) pending your explicit approval.**
- Database schemas (`Vendor`, `User`, `Category`, `Equipment`, `EventPackage`, `InventoryAllocation`, `InventoryHold`, `PlatformConfig`, `AuditLog`), private KYC encryption/signed-URL primitives (`server/src/utils/crypto.ts`, `server/src/config/cloudinary.ts`), strict RBAC & tenant guards (`SUPER_ADMIN` auth routes, `VENDOR` isolation), and public storefront cache-free queries are all tested, built, and verified on MongoDB Replica Set transactions.
- Phase 5 Super Admin workflows can directly verify/approve/reject/suspend `Vendor.approvalStatus`, inspect private vendor KYC documents with audited signed URLs, manage platform `Category` records, configure `commissionRateBps` safely (`select: false` preserved on vendor portal responses), and monitor audit logs without refactoring Phase 1–4 foundations.
