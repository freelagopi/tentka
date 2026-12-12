import { PassThrough } from 'stream';
import { v2 as cloudinary } from 'cloudinary';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import mongoose from 'mongoose';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app';
import { connectDatabase, disconnectDatabase } from '../src/config/db';
import { env } from '../src/config/env';
import { AuditLogModel } from '../src/modules/audit/audit.model';
import { CategoryModel } from '../src/modules/categories/category.model';
import { EquipmentModel } from '../src/modules/equipment/equipment.model';
import { InventoryAllocationModel } from '../src/modules/inventory/inventoryAllocation.model';
import { InventoryHoldModel } from '../src/modules/inventory/inventoryHold.model';
import { EventPackageModel } from '../src/modules/packages/eventPackage.model';
import { UserModel } from '../src/modules/users/user.model';
import { VendorModel } from '../src/modules/vendors/vendor.model';
import { runWithRetryTransaction } from '../src/utils/transaction';
import { addCalendarDays, getTodayInTimezone } from '../src/utils/tzDates';

// Minimal valid magic-byte buffers for upload validation tests
const VALID_PNG_BYTES = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  Buffer.from('IHDRTESTDATA'),
]);
const VALID_PDF_BYTES = Buffer.from('%PDF-1.4\n%MockKYCDocument\n%%EOF\n');
const FAKE_EXE_BYTES = Buffer.from('MZ\x90\x00ThisIsAnExecutableFile');

async function registerVendorAccount(
  app: ReturnType<typeof createApp>,
  suffix: string,
): Promise<{ accessToken: string; userId: string; vendorId: string; vendorSlug: string }> {
  const res = await request(app)
    .post('/api/v1/auth/register')
    .send({
      fullName: `Owner ${suffix}`,
      email: `vendor_${suffix}@example.com`,
      phone: suffix === 'a' ? '9811111111' : '9822222222',
      password: 'Password@123',
      role: 'VENDOR',
      businessName: `Tent House ${suffix.toUpperCase()}`,
      serviceRadiusKm: 25,
    });

  expect(res.status).toBe(201);
  return {
    accessToken: res.body.data.accessToken as string,
    userId: res.body.data.user._id as string,
    vendorId: res.body.data.vendor._id as string,
    vendorSlug: res.body.data.vendor.slug as string,
  };
}

async function registerCustomerAccount(
  app: ReturnType<typeof createApp>,
): Promise<{ accessToken: string; userId: string }> {
  const res = await request(app).post('/api/v1/auth/register').send({
    fullName: 'Rohan Customer',
    email: 'rohan_cust@example.com',
    phone: '9833333333',
    password: 'Password@123',
    role: 'CUSTOMER',
  });
  expect(res.status).toBe(201);
  return {
    accessToken: res.body.data.accessToken as string,
    userId: res.body.data.user._id as string,
  };
}

describe('Phase 4 — Vendor Portal, Catalogue, Packages, Stock Concurrency & KYC Security', () => {
  let replSet: MongoMemoryReplSet;
  const app = createApp();
  let categoryId: string;

  beforeAll(async () => {
    replSet = await MongoMemoryReplSet.create({
      replSet: { count: 1, storageEngine: 'wiredTiger' },
      instanceOpts: [{ launchTimeout: 45000 }],
    });
    const uri = replSet.getUri('tentkart_vendor_phase4_test');
    await connectDatabase(uri);
  });

  beforeEach(async () => {
    vi.restoreAllMocks();
    await Promise.all([
      CategoryModel.deleteMany({}),
      VendorModel.deleteMany({}),
      UserModel.deleteMany({}),
      EquipmentModel.deleteMany({}),
      EventPackageModel.deleteMany({}),
      InventoryAllocationModel.deleteMany({}),
      InventoryHoldModel.deleteMany({}),
      AuditLogModel.deleteMany({}),
    ]);

    const cat = await CategoryModel.create({
      name: 'German Hangars & Tents',
      slug: 'tents-and-pandals',
      displayOrder: 1,
      isActive: true,
    });
    categoryId = cat._id.toString();
  });

  afterAll(async () => {
    await disconnectDatabase();
    if (replSet) {
      await replSet.stop();
    }
  });

  describe('1-4. Role Guards & Cross-Vendor Tenant Isolation', () => {
    it('rejects unauthenticated requests (401) and customer access (403) to vendor routes', async () => {
      const noAuthRes = await request(app).get('/api/v1/vendor/dashboard');
      expect(noAuthRes.status).toBe(401);

      const customer = await registerCustomerAccount(app);
      const custRes = await request(app)
        .get('/api/v1/vendor/dashboard')
        .set('Authorization', `Bearer ${customer.accessToken}`);
      expect(custRes.status).toBe(403);

      const custEquipRes = await request(app)
        .post('/api/v1/vendor/equipment')
        .set('Authorization', `Bearer ${customer.accessToken}`)
        .send({ name: 'Should Fail' });
      expect(custEquipRes.status).toBe(403);
    });

    it('blocks cross-vendor equipment, package, calendar & KYC access', async () => {
      const vendorA = await registerVendorAccount(app, 'a');
      const vendorB = await registerVendorAccount(app, 'b');

      const createEquipRes = await request(app)
        .post('/api/v1/vendor/equipment')
        .set('Authorization', `Bearer ${vendorA.accessToken}`)
        .send({
          categoryId,
          name: 'Maharaja Velvet Chair',
          totalQuantity: 100,
          dailyRatePaise: 5000,
          setupBufferDays: 1,
          pickupBufferDays: 1,
        });
      expect(createEquipRes.status).toBe(201);
      const equipIdA = createEquipRes.body.data.equipment._id as string;

      const createPkgRes = await request(app)
        .post('/api/v1/vendor/packages')
        .set('Authorization', `Bearer ${vendorA.accessToken}`)
        .send({
          name: 'Royal Wedding Seating Set',
          eventType: 'Wedding',
          guestCapacity: 100,
          items: [{ equipmentId: equipIdA, quantity: 50 }],
          packageDailyRatePaise: 220000,
        });
      expect(createPkgRes.status).toBe(201);
      const pkgIdA = createPkgRes.body.data.package._id as string;

      // Vendor B tries to read/patch/archive Vendor A's equipment -> 403/404
      const bReadEquip = await request(app)
        .get(`/api/v1/vendor/equipment/${equipIdA}`)
        .set('Authorization', `Bearer ${vendorB.accessToken}`);
      expect([403, 404]).toContain(bReadEquip.status);

      const bPatchEquip = await request(app)
        .patch(`/api/v1/vendor/equipment/${equipIdA}`)
        .set('Authorization', `Bearer ${vendorB.accessToken}`)
        .send({ dailyRatePaise: 999999 });
      expect([403, 404]).toContain(bPatchEquip.status);

      const bDelEquip = await request(app)
        .delete(`/api/v1/vendor/equipment/${equipIdA}`)
        .set('Authorization', `Bearer ${vendorB.accessToken}`);
      expect([403, 404]).toContain(bDelEquip.status);

      // Vendor B tries to modify/archive Vendor A's package
      const bPatchPkg = await request(app)
        .patch(`/api/v1/vendor/packages/${pkgIdA}`)
        .set('Authorization', `Bearer ${vendorB.accessToken}`)
        .send({ packageDailyRatePaise: 10000 });
      expect([403, 404]).toContain(bPatchPkg.status);

      const bDelPkg = await request(app)
        .delete(`/api/v1/vendor/packages/${pkgIdA}`)
        .set('Authorization', `Bearer ${vendorB.accessToken}`);
      expect([403, 404]).toContain(bDelPkg.status);

      // Vendor B tries to query calendar filtered by Vendor A's equipmentId
      const bCalRes = await request(app)
        .get(`/api/v1/vendor/calendar?equipmentId=${equipIdA}`)
        .set('Authorization', `Bearer ${vendorB.accessToken}`);
      expect([403, 404]).toContain(bCalRes.status);

      // Vendor B hits tenant route with Vendor A's vendorId
      const bTenantRes = await request(app)
        .get(`/api/v1/vendor/tenants/${vendorA.vendorId}/profile`)
        .set('Authorization', `Bearer ${vendorB.accessToken}`);
      expect(bTenantRes.status).toBe(403);
    });
  });

  describe('5-6 & 18. Vendor Profile Validation & Forbidden Administrative Fields', () => {
    it('validates vendor profile inputs and strictly rejects approvalStatus, kycStatus, or commissionRateBps tampering', async () => {
      const vendorA = await registerVendorAccount(app, 'a');

      // Invalid pincode & timezone
      const badRes = await request(app)
        .patch('/api/v1/vendor/profile')
        .set('Authorization', `Bearer ${vendorA.accessToken}`)
        .send({
          address: {
            line1: 'MG Road',
            city: 'Bengaluru',
            state: 'Karnataka',
            pincode: 'ABC12',
          },
          timezone: 'Invalid/Timezone_XYZ',
        });
      expect(badRes.status).toBe(400);

      // Attempt self-approval via profile
      const tamperApprovalRes = await request(app)
        .patch('/api/v1/vendor/profile')
        .set('Authorization', `Bearer ${vendorA.accessToken}`)
        .send({
          businessName: 'Legit Edit',
          approvalStatus: 'APPROVED',
        });
      expect(tamperApprovalRes.status).toBe(400);

      // Attempt commissionRateBps tampering
      const tamperCommRes = await request(app)
        .patch('/api/v1/vendor/profile')
        .set('Authorization', `Bearer ${vendorA.accessToken}`)
        .send({
          pricingConfig: {
            baseDeliveryFeePaise: 50000,
            commissionRateBps: 0,
          },
        });
      expect(tamperCommRes.status).toBe(400);

      // Legitimate profile update succeeds & preserves commission/approval
      const okRes = await request(app)
        .patch('/api/v1/vendor/profile')
        .set('Authorization', `Bearer ${vendorA.accessToken}`)
        .send({
          businessName: 'Tent House A Updated',
          description: 'Full event furniture & hangar specialist',
          serviceRadiusKm: 40,
          pricingConfig: {
            baseDeliveryFeePaise: 75000,
            perKmDeliveryFeePaise: 3000,
            advancePaymentPercent: 30,
          },
        });
      expect(okRes.status).toBe(200);
      expect(okRes.body.data.vendor.businessName).toBe('Tent House A Updated');
      expect(okRes.body.data.vendor.approvalStatus).toBe('PENDING_APPROVAL');
      expect(okRes.body.data.vendor.pricingConfig.commissionRateBps).toBeUndefined();
      const dbVendorAfter = await VendorModel.findById(vendorA.vendorId)
        .select('+pricingConfig.commissionRateBps')
        .lean();
      expect(dbVendorAfter?.pricingConfig.commissionRateBps).toBeNull();
      expect(dbVendorAfter?.approvalStatus).toBe('PENDING_APPROVAL');
    });
  });

  describe('7-10. Equipment CRUD, Archival Guards & Stock Concurrency Protection', () => {
    it('creates, updates, blocks unsafe archival, and blocks stock reduction below active allocations + unexpired holds', async () => {
      const vendorA = await registerVendorAccount(app, 'a');
      const customer = await registerCustomerAccount(app);

      const createRes = await request(app)
        .post('/api/v1/vendor/equipment')
        .set('Authorization', `Bearer ${vendorA.accessToken}`)
        .send({
          categoryId,
          name: 'Banquet Folding Table',
          totalQuantity: 100,
          dailyRatePaise: 15000,
          securityDepositPaise: 5000,
          setupBufferDays: 1,
          pickupBufferDays: 1,
          unitLabel: 'Table',
        });
      expect(createRes.status).toBe(201);
      const equipId = createRes.body.data.equipment._id as string;

      // Seed future allocation: 40 confirmed + 25 held (backed by active hold) = 65 committed
      const today = getTodayInTimezone('Asia/Kolkata');
      const futureDate = addCalendarDays(today, 5);

      await InventoryAllocationModel.create({
        equipmentId: new mongoose.Types.ObjectId(equipId),
        vendorId: new mongoose.Types.ObjectId(vendorA.vendorId),
        allocationDate: futureDate,
        confirmedQuantity: 40,
        heldQuantity: 25,
      });

      await InventoryHoldModel.create({
        customerId: new mongoose.Types.ObjectId(customer.userId),
        vendorId: new mongoose.Types.ObjectId(vendorA.vendorId),
        vendorTimezone: 'Asia/Kolkata',
        eventStartDate: futureDate,
        eventEndDate: futureDate,
        allocatedItems: [
          {
            equipmentId: new mongoose.Types.ObjectId(equipId),
            aggregatedQuantity: 25,
            setupBufferDays: 1,
            pickupBufferDays: 1,
            allocationStartDate: futureDate,
            allocationEndDate: futureDate,
            allocationDates: [futureDate],
          },
        ],
        status: 'ACTIVE',
        inventoryState: 'HELD',
        expiresAt: new Date(Date.now() + 10 * 60_000),
      });

      // Attempt to reduce stock to 50 (< 65) -> 409 STOCK_BELOW_RESERVED
      const badReduceRes = await request(app)
        .patch(`/api/v1/vendor/equipment/${equipId}`)
        .set('Authorization', `Bearer ${vendorA.accessToken}`)
        .send({ totalQuantity: 50 });
      expect(badReduceRes.status).toBe(409);
      expect(badReduceRes.body.error.code).toBe('STOCK_BELOW_RESERVED');

      // Reduce stock to 70 (>= 65) succeeds & increments stockGuardRevision
      const okReduceRes = await request(app)
        .patch(`/api/v1/vendor/equipment/${equipId}`)
        .set('Authorization', `Bearer ${vendorA.accessToken}`)
        .send({ totalQuantity: 70 });
      expect(okReduceRes.status).toBe(200);
      expect(okReduceRes.body.data.equipment.totalQuantity).toBe(70);
      expect(okReduceRes.body.data.equipment.stockGuardRevision).toBe(1);

      // Archiving equipment with active reservations/holds fails -> 409
      const blockArchiveRes = await request(app)
        .delete(`/api/v1/vendor/equipment/${equipId}`)
        .set('Authorization', `Bearer ${vendorA.accessToken}`);
      expect(blockArchiveRes.status).toBe(409);
      expect(blockArchiveRes.body.error.code).toBe('EQUIPMENT_HAS_ACTIVE_RESERVATIONS');

      // Archiving clean equipment succeeds
      const cleanCreate = await request(app)
        .post('/api/v1/vendor/equipment')
        .set('Authorization', `Bearer ${vendorA.accessToken}`)
        .send({
          categoryId,
          name: 'Spare Brass Lamp',
          totalQuantity: 10,
          dailyRatePaise: 20000,
        });
      const cleanId = cleanCreate.body.data.equipment._id as string;

      const archiveOkRes = await request(app)
        .delete(`/api/v1/vendor/equipment/${cleanId}`)
        .set('Authorization', `Bearer ${vendorA.accessToken}`);
      expect(archiveOkRes.status).toBe(200);
      expect(archiveOkRes.body.data.equipment.isDeleted).toBe(true);
    });

    it('serializes concurrent stock reduction vs concurrent allocation transaction via stockGuardRevision', async () => {
      const vendorA = await registerVendorAccount(app, 'a');
      const createRes = await request(app)
        .post('/api/v1/vendor/equipment')
        .set('Authorization', `Bearer ${vendorA.accessToken}`)
        .send({
          categoryId,
          name: 'Concurrent Stage Truss',
          totalQuantity: 100,
          dailyRatePaise: 50000,
        });
      const equipId = createRes.body.data.equipment._id as string;
      const futureDate = addCalendarDays(getTodayInTimezone('Asia/Kolkata'), 10);

      // Launch simultaneously:
      // 1) Vendor tries to reduce stock from 100 -> 30
      // 2) Simulated booking transaction tries to allocate 80 units while bumping stockGuardRevision
      // Invariant: totalQuantity (if 30) and allocated (80) can NEVER coexist (sum would exceed stock).
      const allocationTxn = runWithRetryTransaction(async (session) => {
        const eq = await EquipmentModel.findById(equipId).session(session);
        if (!eq) throw new Error('Missing equipment');
        const existingAlloc = await InventoryAllocationModel.findOne({
          equipmentId: eq._id,
          allocationDate: futureDate,
        }).session(session);
        const alreadyReserved =
          (existingAlloc?.confirmedQuantity ?? 0) + (existingAlloc?.heldQuantity ?? 0);
        if (eq.totalQuantity - alreadyReserved < 80) {
          return { allocated: false };
        }
        await EquipmentModel.updateOne(
          { _id: eq._id, stockGuardRevision: eq.stockGuardRevision },
          { $inc: { stockGuardRevision: 1 } },
          { session },
        );
        await InventoryAllocationModel.updateOne(
          { equipmentId: eq._id, allocationDate: futureDate },
          {
            $setOnInsert: { vendorId: eq.vendorId },
            $inc: { confirmedQuantity: 80 },
          },
          { upsert: true, session },
        );
        return { allocated: true };
      });

      const reduceReq = request(app)
        .patch(`/api/v1/vendor/equipment/${equipId}`)
        .set('Authorization', `Bearer ${vendorA.accessToken}`)
        .send({ totalQuantity: 30 });

      const [allocResult, reduceRes] = await Promise.all([allocationTxn, reduceReq]);

      const finalEq = await EquipmentModel.findById(equipId).lean();
      const finalAlloc = await InventoryAllocationModel.findOne({
        equipmentId: equipId,
        allocationDate: futureDate,
      }).lean();
      const reserved = (finalAlloc?.confirmedQuantity ?? 0) + (finalAlloc?.heldQuantity ?? 0);

      // Hard invariant: totalQuantity must ALWAYS be >= reserved quantity
      expect(finalEq!.totalQuantity).toBeGreaterThanOrEqual(reserved);
      // At least one won cleanly without violating the invariant
      expect(allocResult.allocated || reduceRes.status === 200).toBe(true);
      if (allocResult.allocated) {
        expect(reduceRes.status).toBe(409);
      } else {
        expect(reduceRes.status).toBe(200);
      }
    });
  });

  describe('11-15. Packages, Duplicate SKU Aggregation, Buffers & Timezone Calendar', () => {
    it('enforces package ownership, aggregates duplicate SKUs, computes bottleneck availability, and handles expired vs active holds', async () => {
      const vendorA = await registerVendorAccount(app, 'a');
      const vendorB = await registerVendorAccount(app, 'b');
      const customer = await registerCustomerAccount(app);

      // Vendor A creates Chair (100 units, buffers 1+1) & Sound System (2 units, buffers 1+1)
      const chairRes = await request(app)
        .post('/api/v1/vendor/equipment')
        .set('Authorization', `Bearer ${vendorA.accessToken}`)
        .send({
          categoryId,
          name: 'Plastic Event Chair',
          totalQuantity: 100,
          dailyRatePaise: 2500,
          setupBufferDays: 1,
          pickupBufferDays: 1,
        });
      const chairId = chairRes.body.data.equipment._id as string;

      const soundRes = await request(app)
        .post('/api/v1/vendor/equipment')
        .set('Authorization', `Bearer ${vendorA.accessToken}`)
        .send({
          categoryId,
          name: 'Line Array Sound Box',
          totalQuantity: 4,
          dailyRatePaise: 250000,
          setupBufferDays: 1,
          pickupBufferDays: 1,
        });
      const soundId = soundRes.body.data.equipment._id as string;

      // Vendor B owns separate equipment
      const otherEquipRes = await request(app)
        .post('/api/v1/vendor/equipment')
        .set('Authorization', `Bearer ${vendorB.accessToken}`)
        .send({
          categoryId,
          name: 'Other Vendor Spotlight',
          totalQuantity: 10,
          dailyRatePaise: 30000,
        });
      const otherEquipId = otherEquipRes.body.data.equipment._id as string;

      // Reject cross-vendor equipment inside Vendor A's package
      const crossPkgRes = await request(app)
        .post('/api/v1/vendor/packages')
        .set('Authorization', `Bearer ${vendorA.accessToken}`)
        .send({
          name: 'Invalid Mixed Package',
          eventType: 'Corporate',
          guestCapacity: 50,
          items: [{ equipmentId: otherEquipId, quantity: 2 }],
          packageDailyRatePaise: 50000,
        });
      expect(crossPkgRes.status).toBe(403);

      // Create package with duplicate chair entries: 20 + 30 = 50 aggregated chairs, plus 2 sound boxes
      const pkgRes = await request(app)
        .post('/api/v1/vendor/packages')
        .set('Authorization', `Bearer ${vendorA.accessToken}`)
        .send({
          name: 'Sangeet Celebration Combo',
          eventType: 'Sangeet',
          guestCapacity: 50,
          items: [
            { equipmentId: chairId, quantity: 20 },
            { equipmentId: soundId, quantity: 2 },
            { equipmentId: chairId, quantity: 30 },
          ],
          packageDailyRatePaise: 650000,
        });
      expect(pkgRes.status).toBe(201);
      const pkg = pkgRes.body.data.package;
      expect(pkg.items).toHaveLength(2);
      const aggregatedChairItem = pkg.items.find(
        (it: { equipmentId: string }) => it.equipmentId === chairId,
      );
      expect(aggregatedChairItem.quantity).toBe(50);

      // With 100 chairs (need 50 -> max 2 pkgs) & 4 sounds (need 2 -> max 2 pkgs), availablePackages = 2
      const todayIst = getTodayInTimezone('Asia/Kolkata');
      const eventStart = addCalendarDays(todayIst, 6);
      const eventEnd = addCalendarDays(todayIst, 6);

      // Place:
      // - Expired hold on soundId (expiresAt in past) -> should NOT reduce availability
      // - Active unexpired hold on soundId for 1 unit on setup day (eventStart - 1) -> leaves 3 units (1 pkg of 2)
      const setupDay = addCalendarDays(eventStart, -1);
      await InventoryAllocationModel.create({
        equipmentId: new mongoose.Types.ObjectId(soundId),
        vendorId: new mongoose.Types.ObjectId(vendorA.vendorId),
        allocationDate: setupDay,
        confirmedQuantity: 0,
        heldQuantity: 3, // 1 unit is active hold, 2 units were from an expired hold
      });
      await InventoryHoldModel.create([
        {
          customerId: new mongoose.Types.ObjectId(customer.userId),
          vendorId: new mongoose.Types.ObjectId(vendorA.vendorId),
          vendorTimezone: 'Asia/Kolkata',
          eventStartDate: setupDay,
          eventEndDate: setupDay,
          allocatedItems: [
            {
              equipmentId: new mongoose.Types.ObjectId(soundId),
              aggregatedQuantity: 1,
              setupBufferDays: 0,
              pickupBufferDays: 0,
              allocationStartDate: setupDay,
              allocationEndDate: setupDay,
              allocationDates: [setupDay],
            },
          ],
          status: 'ACTIVE',
          inventoryState: 'HELD',
          expiresAt: new Date(Date.now() + 15 * 60_000),
        },
        {
          customerId: new mongoose.Types.ObjectId(customer.userId),
          vendorId: new mongoose.Types.ObjectId(vendorA.vendorId),
          vendorTimezone: 'Asia/Kolkata',
          eventStartDate: setupDay,
          eventEndDate: setupDay,
          allocatedItems: [
            {
              equipmentId: new mongoose.Types.ObjectId(soundId),
              aggregatedQuantity: 2,
              setupBufferDays: 0,
              pickupBufferDays: 0,
              allocationStartDate: setupDay,
              allocationEndDate: setupDay,
              allocationDates: [setupDay],
            },
          ],
          status: 'ACTIVE',
          inventoryState: 'HELD',
          expiresAt: new Date(Date.now() - 5 * 60_000), // EXPIRED
        },
      ]);

      const pkgAvailRes = await request(app)
        .get(
          `/api/v1/vendor/packages/${pkg._id}/availability?startDate=${eventStart}&endDate=${eventEnd}&quantity=1`,
        )
        .set('Authorization', `Bearer ${vendorA.accessToken}`);
      expect(pkgAvailRes.status).toBe(200);
      // 4 total - 1 unexpired hold = 3 remaining -> supports 1 package (needs 2)
      expect(pkgAvailRes.body.data.availablePackageQuantity).toBe(1);
      expect(pkgAvailRes.body.data.bottleneckItem.equipmentId).toBe(soundId);

      // Requesting 2 packages should mark isAvailable = false
      const twoPkgRes = await request(app)
        .get(
          `/api/v1/vendor/packages/${pkg._id}/availability?startDate=${eventStart}&endDate=${eventEnd}&quantity=2`,
        )
        .set('Authorization', `Bearer ${vendorA.accessToken}`);
      expect(twoPkgRes.status).toBe(200);
      expect(twoPkgRes.body.data.isAvailable).toBe(false);

      // Vendor calendar reflects Asia/Kolkata timezone and exact setup day heldQuantity = 1
      const calRes = await request(app)
        .get(
          `/api/v1/vendor/calendar?equipmentId=${soundId}&startDate=${setupDay}&endDate=${eventEnd}`,
        )
        .set('Authorization', `Bearer ${vendorA.accessToken}`);
      expect(calRes.status).toBe(200);
      expect(calRes.body.data.vendorTimezone).toBe('Asia/Kolkata');
      const soundCalItem = calRes.body.data.items.find(
        (i: { equipmentId: string }) => i.equipmentId === soundId,
      );
      const setupDayCell = soundCalItem.days.find((d: { date: string }) => d.date === setupDay);
      expect(setupDayCell.heldQuantity).toBe(1);
      expect(setupDayCell.availableQuantity).toBe(3);

      // Archiving equipment with active hold fails -> EQUIPMENT_HAS_ACTIVE_RESERVATIONS
      const archSoundBlock = await request(app)
        .delete(`/api/v1/vendor/equipment/${soundId}`)
        .set('Authorization', `Bearer ${vendorA.accessToken}`);
      expect(archSoundBlock.status).toBe(409);
      expect(archSoundBlock.body.error.code).toBe('EQUIPMENT_HAS_ACTIVE_RESERVATIONS');

      // Archiving chair (zero holds, referenced inside an active package) fails -> EQUIPMENT_IN_ACTIVE_PACKAGE
      const archChairPkgBlock = await request(app)
        .delete(`/api/v1/vendor/equipment/${chairId}`)
        .set('Authorization', `Bearer ${vendorA.accessToken}`);
      expect(archChairPkgBlock.status).toBe(409);
      expect(archChairPkgBlock.body.error.code).toBe('EQUIPMENT_IN_ACTIVE_PACKAGE');
    });
  });

  describe('16-18. KYC Security, Private Cloudinary Upload, Audit Logs & Self-Approval Prevention', () => {
    it('rejects missing Cloudinary config with 503 without insecure public fallback & validates magic bytes', async () => {
      const vendorA = await registerVendorAccount(app, 'a');

      // Invalid executable signature fails immediately with 400
      const badMagicRes = await request(app)
        .post('/api/v1/vendor/kyc/documents')
        .set('Authorization', `Bearer ${vendorA.accessToken}`)
        .field('docType', 'PAN')
        .attach('file', FAKE_EXE_BYTES, { filename: 'malware.exe', contentType: 'image/png' });
      expect(badMagicRes.status).toBe(400);
      expect(badMagicRes.body.error.code).toBe('INVALID_FILE_SIGNATURE');

      // Ensure Cloudinary credentials empty -> 503 CLOUDINARY_NOT_CONFIGURED (never silent fallback)
      const savedCloud = env.CLOUDINARY_CLOUD_NAME;
      const savedKey = env.CLOUDINARY_API_KEY;
      const savedSecret = env.CLOUDINARY_API_SECRET;
      env.CLOUDINARY_CLOUD_NAME = '';
      env.CLOUDINARY_API_KEY = '';
      env.CLOUDINARY_API_SECRET = '';
      try {
        const unconfiguredRes = await request(app)
          .post('/api/v1/vendor/kyc/documents')
          .set('Authorization', `Bearer ${vendorA.accessToken}`)
          .field('docType', 'PAN')
          .attach('file', VALID_PNG_BYTES, { filename: 'pan.png', contentType: 'image/png' });
        expect(unconfiguredRes.status).toBe(503);
        expect(unconfiguredRes.body.error.code).toBe('CLOUDINARY_NOT_CONFIGURED');
      } finally {
        env.CLOUDINARY_CLOUD_NAME = savedCloud;
        env.CLOUDINARY_API_KEY = savedKey;
        env.CLOUDINARY_API_SECRET = savedSecret;
      }
    });

    it('encrypts PAN/bank details, uploads private authenticated KYC docs, issues 60s signed URL with audit log & blocks cross-vendor access', async () => {
      const vendorA = await registerVendorAccount(app, 'a');
      const vendorB = await registerVendorAccount(app, 'b');

      // Rejects self-approval attempt in KYC details payload
      const selfApproveRes = await request(app)
        .put('/api/v1/vendor/kyc/details')
        .set('Authorization', `Bearer ${vendorA.accessToken}`)
        .send({
          panNumber: 'ABCDE1234F',
          bankAccountName: 'Tent House A',
          bankAccountNumber: '123456789012',
          ifscCode: 'HDFC0001234',
          kycStatus: 'VERIFIED',
        });
      expect(selfApproveRes.status).toBe(400);

      // Submit valid encrypted KYC metadata
      const detailsRes = await request(app)
        .put('/api/v1/vendor/kyc/details')
        .set('Authorization', `Bearer ${vendorA.accessToken}`)
        .send({
          panNumber: 'PQRSX5678K',
          gstin: '29ABCDE1234F1Z5',
          businessRegistrationNumber: 'REG-KA-9988',
          bankAccountName: 'Tent House A Enterprises',
          bankAccountNumber: '123456789012',
          ifscCode: 'HDFC0001234',
        });
      expect(detailsRes.status).toBe(200);
      expect(detailsRes.body.data.approvalStatus).toBe('PENDING_APPROVAL');
      expect(detailsRes.body.data.submittedAt).toBeTruthy();
      expect(detailsRes.body.data.panMasked).toBe('PQ*****78K');
      expect(detailsRes.body.data.bankAccountMasked).toBe('********9012');
      // Never return raw PAN, raw bank account, or encrypted ciphertext
      const serialized = JSON.stringify(detailsRes.body.data);
      expect(serialized).not.toContain('PQRSX5678K');
      expect(serialized).not.toContain('123456789012');
      expect(serialized).not.toContain('panNumberEncrypted');

      // Mock Cloudinary authenticated upload & signed URL generation
      const savedCloud = env.CLOUDINARY_CLOUD_NAME;
      const savedKey = env.CLOUDINARY_API_KEY;
      const savedSecret = env.CLOUDINARY_API_SECRET;
      env.CLOUDINARY_CLOUD_NAME = 'test-cloud';
      env.CLOUDINARY_API_KEY = 'test-key';
      env.CLOUDINARY_API_SECRET = 'test-secret';

      try {
        const uploadStreamSpy = vi
          .spyOn(cloudinary.uploader, 'upload_stream')
          .mockImplementation((options, callback) => {
            const opts = options as Record<string, unknown>;
            expect(opts.type).toBe('authenticated');
            expect(opts.access_mode).toBe('authenticated');
            expect(opts.resource_type).toBe('raw');
            const pass = new PassThrough();
            pass.on('finish', () => {
              callback?.(undefined, {
                public_id: `tentkart/kyc-private/${vendorA.vendorId}/pan_doc`,
                secure_url: 'https://res.cloudinary.com/test-cloud/raw/authenticated/v1/pan_doc',
                resource_type: 'raw',
              } as never);
            });
            return pass as never;
          });

        const urlSpy = vi.spyOn(cloudinary, 'url').mockImplementation((_publicId, options) => {
          const opts = (options ?? {}) as Record<string, unknown>;
          expect(opts.type).toBe('authenticated');
          expect(opts.sign_url).toBe(true);
          expect(opts.secure).toBe(true);
          expect(opts.resource_type).toBe('raw');
          const nowSec = Math.floor(Date.now() / 1000);
          expect(Number(opts.expires_at)).toBeGreaterThanOrEqual(nowSec + 55);
          expect(Number(opts.expires_at)).toBeLessThanOrEqual(nowSec + 65);
          return 'https://res.cloudinary.com/test-cloud/signed-60s-kyc-url';
        });

        const docUploadRes = await request(app)
          .post('/api/v1/vendor/kyc/documents')
          .set('Authorization', `Bearer ${vendorA.accessToken}`)
          .field('docType', 'PAN')
          .attach('file', VALID_PDF_BYTES, { filename: 'pan.pdf', contentType: 'application/pdf' });
        expect(docUploadRes.status).toBe(201);
        expect(uploadStreamSpy).toHaveBeenCalledTimes(1);
        const docId = docUploadRes.body.data.documents[0]._id as string;

        // Owning vendor requests short-lived signed URL -> succeeds & writes audit log
        const signedRes = await request(app)
          .get(`/api/v1/vendor/kyc/documents/${docId}/signed-url`)
          .set('Authorization', `Bearer ${vendorA.accessToken}`);
        expect(signedRes.status).toBe(200);
        expect(signedRes.body.data.signedUrl).toBe(
          'https://res.cloudinary.com/test-cloud/signed-60s-kyc-url',
        );
        expect(signedRes.body.data.ttlSeconds).toBe(60);
        expect(urlSpy).toHaveBeenCalledTimes(1);

        const auditRecord = await AuditLogModel.findOne({ action: 'KYC_DOCUMENT_ACCESSED' }).lean();
        expect(auditRecord).toBeTruthy();

        // Customer role tries to access Vendor A's KYC document signed URL -> blocked (403)
        const cust = await registerCustomerAccount(app);
        const custSignedRes = await request(app)
          .get(`/api/v1/vendor/kyc/documents/${docId}/signed-url`)
          .set('Authorization', `Bearer ${cust.accessToken}`);
        expect(custSignedRes.status).toBe(403);

        // Vendor B tries to access Vendor A's KYC document signed URL -> blocked
        const crossSignedRes = await request(app)
          .get(`/api/v1/vendor/kyc/documents/${docId}/signed-url`)
          .set('Authorization', `Bearer ${vendorB.accessToken}`);
        expect([403, 404]).toContain(crossSignedRes.status);
      } finally {
        env.CLOUDINARY_CLOUD_NAME = savedCloud;
        env.CLOUDINARY_API_KEY = savedKey;
        env.CLOUDINARY_API_SECRET = savedSecret;
      }
    });
  });

  describe('19. Public Marketplace Consistency After Vendor Edits', () => {
    it('reflects updated equipment rates, archived items, and approved vendor radius immediately in public endpoints', async () => {
      const vendorA = await registerVendorAccount(app, 'a');

      // Mark vendor approved so it appears in public discovery/storefront
      await VendorModel.updateOne(
        { _id: vendorA.vendorId },
        {
          $set: {
            approvalStatus: 'APPROVED',
            kycStatus: 'VERIFIED',
            isActive: true,
            'address.location': { type: 'Point', coordinates: [77.6412, 12.9784] },
          },
        },
      );

      const eqRes = await request(app)
        .post('/api/v1/vendor/equipment')
        .set('Authorization', `Bearer ${vendorA.accessToken}`)
        .send({
          categoryId,
          name: 'Aluminium Shamiyana Canopy',
          totalQuantity: 10,
          dailyRatePaise: 300000,
        });
      const eqId = eqRes.body.data.equipment._id as string;

      // Update rate & add second item then archive first item
      const updateRes = await request(app)
        .patch(`/api/v1/vendor/equipment/${eqId}`)
        .set('Authorization', `Bearer ${vendorA.accessToken}`)
        .send({ dailyRatePaise: 350000 });
      expect(updateRes.status).toBe(200);

      const storeBeforeArchive = await request(app).get(`/api/v1/vendors/${vendorA.vendorSlug}`);
      expect(storeBeforeArchive.status).toBe(200);
      expect(storeBeforeArchive.body.data.equipment).toHaveLength(1);
      expect(storeBeforeArchive.body.data.equipment[0].dailyRatePaise).toBe(350000);

      // Nearby discovery lists updated starting price
      const nearbyRes = await request(app).get('/api/v1/discovery/nearby?lat=12.9784&lng=77.6412');
      expect(nearbyRes.status).toBe(200);
      const found = nearbyRes.body.data.find(
        (v: { slug: string }) => v.slug === vendorA.vendorSlug,
      );
      expect(found.startingRatePaise).toBe(350000);

      // Archive item -> removed from public storefront
      const archRes = await request(app)
        .delete(`/api/v1/vendor/equipment/${eqId}`)
        .set('Authorization', `Bearer ${vendorA.accessToken}`);
      expect(archRes.status).toBe(200);

      const storeAfterArchive = await request(app).get(`/api/v1/vendors/${vendorA.vendorSlug}`);
      expect(storeAfterArchive.status).toBe(200);
      expect(storeAfterArchive.body.data.equipment).toHaveLength(0);
    });
  });
});
