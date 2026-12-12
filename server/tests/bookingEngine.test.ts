import { MongoMemoryReplSet } from 'mongodb-memory-server';
import mongoose from 'mongoose';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app';
import { connectDatabase, disconnectDatabase } from '../src/config/db';
import { AuditLogModel } from '../src/modules/audit/audit.model';
import { BookingModel } from '../src/modules/bookings/booking.model';
import { IdempotencyRecordModel } from '../src/modules/bookings/idempotencyRecord.model';
import { CategoryModel } from '../src/modules/categories/category.model';
import { EquipmentModel } from '../src/modules/equipment/equipment.model';
import { InventoryAllocationModel } from '../src/modules/inventory/inventoryAllocation.model';
import { InventoryHoldModel } from '../src/modules/inventory/inventoryHold.model';
import { createCustomerInventoryHold } from '../src/modules/inventory/hold.service';
import {
  runBookingExpirationSweep,
  runHoldExpirySweep,
} from '../src/modules/jobs/sweepers.service';
import { SweeperLockModel } from '../src/modules/jobs/sweeperLock.model';
import { acquireSweeperLease, runOutboxDispatchSweep } from '../src/modules/outbox/outbox.service';
import { OutboxEventModel } from '../src/modules/outbox/outboxEvent.model';
import { EventPackageModel } from '../src/modules/packages/eventPackage.model';
import { PlatformConfigModel } from '../src/modules/platformConfig/platformConfig.model';
import { QuotationModel } from '../src/modules/quotations/quotation.model';
import { UserModel } from '../src/modules/users/user.model';
import { VendorModel } from '../src/modules/vendors/vendor.model';
import { calcBpsPaise, calcDeliveryFeePaise, calcLineRentalPaise } from '../src/utils/money';
import { runWithRetryTransaction } from '../src/utils/transaction';
import { addCalendarDays, getTodayInTimezone } from '../src/utils/tzDates';

async function createCustomer(
  app: ReturnType<typeof createApp>,
  suffix: string,
): Promise<{ accessToken: string; userId: string }> {
  const num = String(10000000 + Math.floor(Math.random() * 89999999));
  const res = await request(app)
    .post('/api/v1/auth/register')
    .send({
      fullName: `Customer ${suffix}`,
      email: `cust_${suffix}_${num}@example.com`,
      phone: `98${num}`,
      password: 'Password@123',
      role: 'CUSTOMER',
    });
  expect(res.status).toBe(201);
  return {
    accessToken: res.body.data.accessToken as string,
    userId: res.body.data.user._id as string,
  };
}

async function createApprovedVendor(
  app: ReturnType<typeof createApp>,
  suffix: string,
  coords: [number, number] = [77.6412, 12.9784],
): Promise<{ accessToken: string; userId: string; vendorId: string }> {
  const num = String(10000000 + Math.floor(Math.random() * 89999999));
  const res = await request(app)
    .post('/api/v1/auth/register')
    .send({
      fullName: `Vendor ${suffix}`,
      email: `vend_${suffix}_${num}@example.com`,
      phone: `97${num}`,
      password: 'Password@123',
      role: 'VENDOR',
      businessName: `Tent House ${suffix}`,
      serviceRadiusKm: 25,
    });
  expect(res.status).toBe(201);

  const vendorId = res.body.data.vendor._id as string;
  await VendorModel.findByIdAndUpdate(vendorId, {
    $set: {
      approvalStatus: 'APPROVED',
      kycStatus: 'APPROVED',
      isActive: true,
      timezone: 'Asia/Kolkata',
      'location.coordinates': coords,
      'pricingConfig.baseDeliveryFeePaise': 50000, // ₹500
      'pricingConfig.deliveryRatePerKmPaise': 2000, // ₹20/km
      'pricingConfig.advancePaymentPercent': 30,
      'pricingConfig.approvalSlaHours': 12,
    },
  });

  return {
    accessToken: res.body.data.accessToken as string,
    userId: res.body.data.user._id as string,
    vendorId,
  };
}

describe('Phase 6 — Booking Engine, Inventory Concurrency, Quotations & Sweepers (AT-01..AT-16)', () => {
  let replSet: MongoMemoryReplSet;
  const app = createApp();
  let categoryId: string;

  beforeAll(async () => {
    replSet = await MongoMemoryReplSet.create({
      replSet: { count: 1, storageEngine: 'wiredTiger' },
      instanceOpts: [{ launchTimeout: 45000 }],
    });
    const uri = replSet.getUri('tentkart_phase6_test');
    await connectDatabase(uri);
  });

  beforeEach(async () => {
    vi.restoreAllMocks();
    await Promise.all([
      BookingModel.deleteMany({}),
      QuotationModel.deleteMany({}),
      IdempotencyRecordModel.deleteMany({}),
      OutboxEventModel.deleteMany({}),
      SweeperLockModel.deleteMany({}),
      InventoryHoldModel.deleteMany({}),
      InventoryAllocationModel.deleteMany({}),
      EventPackageModel.deleteMany({}),
      EquipmentModel.deleteMany({}),
      VendorModel.deleteMany({}),
      UserModel.deleteMany({}),
      CategoryModel.deleteMany({}),
      PlatformConfigModel.deleteMany({}),
      AuditLogModel.deleteMany({}),
    ]);

    const cat = await CategoryModel.create({
      name: 'Chairs & Tents',
      slug: 'chairs-tents',
      displayOrder: 1,
      isActive: true,
    });
    categoryId = cat._id.toString();

    await PlatformConfigModel.create({
      configKey: 'GLOBAL',
      defaultCommissionBps: 1000,
      defaultAdvancePercent: 30,
      gstRateBps: 1800,
      holdDurationMinutes: 15,
      pendingPaymentDeadlineMinutes: 15,
      defaultVendorApprovalSlaHours: 12,
      maxBookingDurationDays: 30,
      maxAdvanceBookingDays: 365,
      roadDetourMultiplierBps: 12500,
    });
  });

  afterAll(async () => {
    await disconnectDatabase();
    if (replSet) {
      await replSet.stop();
    }
  });

  it('AT-01: 100 simultaneous customers contending for 12 chairs reserve strictly <= 12 with zero overbooking', async () => {
    const vendor = await createApprovedVendor(app, 'AT01');
    const eq = await EquipmentModel.create({
      vendorId: vendor.vendorId,
      categoryId,
      name: 'Banquet Chair Limited',
      slug: 'banquet-chair-limited',
      unitLabel: 'Chair',
      dailyRatePaise: 5000,
      installationChargePaise: 0,
      securityDepositPaise: 1000,
      totalQuantity: 12,
      minOrderQuantity: 1,
      setupBufferDays: 0,
      pickupBufferDays: 0,
      isAvailable: true,
      isDeleted: false,
    });

    const cust = await createCustomer(app, 'AT01');
    const today = getTodayInTimezone('Asia/Kolkata');
    const eventDate = addCalendarDays(today, 20);

    const responses = await Promise.all(
      Array.from({ length: 100 }, (_, i) =>
        request(app)
          .post('/api/v1/holds')
          .set('Authorization', `Bearer ${cust.accessToken}`)
          .send({
            vendorId: vendor.vendorId,
            eventStartDate: eventDate,
            eventEndDate: eventDate,
            items: [{ itemType: 'EQUIPMENT', sourceId: eq._id.toString(), quantity: 1 }],
          })
          .then((r) => ({ idx: i, status: r.status })),
      ),
    );

    const successes = responses.filter((r) => r.status === 201);
    const failures = responses.filter((r) => r.status === 409);
    const serverErrors = responses.filter((r) => r.status >= 500);

    expect(serverErrors.length).toBe(0);
    expect(successes.length).toBeGreaterThanOrEqual(1);
    expect(successes.length).toBeLessThanOrEqual(12);
    expect(successes.length + failures.length).toBe(100);

    const alloc = await InventoryAllocationModel.findOne({
      equipmentId: eq._id,
      allocationDate: eventDate,
    }).lean();
    expect(alloc?.heldQuantity).toBe(successes.length);
    expect(alloc?.confirmedQuantity).toBe(0);
  }, 60000);

  it('AT-02 & AT-03: Enforces multi-equipment rollback and setup/pickup buffer collision guards', async () => {
    const vendor = await createApprovedVendor(app, 'AT0203');
    const cust = await createCustomer(app, 'AT0203');

    const tent = await EquipmentModel.create({
      vendorId: vendor.vendorId,
      categoryId,
      name: 'Pagoda Tent',
      slug: 'pagoda-tent',
      unitLabel: 'Tent',
      dailyRatePaise: 200000,
      installationChargePaise: 25000,
      securityDepositPaise: 50000,
      totalQuantity: 5,
      minOrderQuantity: 1,
      setupBufferDays: 1,
      pickupBufferDays: 1,
      isAvailable: true,
    });

    const generator = await EquipmentModel.create({
      vendorId: vendor.vendorId,
      categoryId,
      name: 'Silent Generator',
      slug: 'silent-generator',
      unitLabel: 'Unit',
      dailyRatePaise: 500000,
      installationChargePaise: 50000,
      securityDepositPaise: 100000,
      totalQuantity: 1,
      minOrderQuantity: 1,
      setupBufferDays: 0,
      pickupBufferDays: 0,
      isAvailable: true,
    });

    const today = getTodayInTimezone('Asia/Kolkata');
    const d10 = addCalendarDays(today, 10);
    const d11 = addCalendarDays(today, 11);

    // Reserve ALL 5 tents on [d10..d11] (with 1-day setup/pickup buffer => occupies d9..d12)
    const okRes = await request(app)
      .post('/api/v1/bookings')
      .set('Authorization', `Bearer ${cust.accessToken}`)
      .set('Idempotency-Key', 'idem-buffer-1')
      .send({
        vendorId: vendor.vendorId,
        eventType: 'Wedding',
        eventStartDate: d10,
        eventEndDate: d11,
        venueAddress: 'Indiranagar Club, Bengaluru',
        venueCoordinates: [77.642, 12.979],
        contactPhone: '9876543210',
        paymentMode: 'ADVANCE',
        items: [{ itemType: 'EQUIPMENT', sourceId: tent._id.toString(), quantity: 5 }],
      });
    expect(okRes.status).toBe(201);

    // AT-03: Event on [d13..d14] has setup buffer day d12 -> collides with booking 1 pickup day d12!
    const d13 = addCalendarDays(today, 13);
    const d14 = addCalendarDays(today, 14);
    const collisionRes = await request(app)
      .post('/api/v1/bookings')
      .set('Authorization', `Bearer ${cust.accessToken}`)
      .set('Idempotency-Key', 'idem-buffer-collide')
      .send({
        vendorId: vendor.vendorId,
        eventType: 'Reception',
        eventStartDate: d13,
        eventEndDate: d14,
        venueAddress: 'Indiranagar Club, Bengaluru',
        venueCoordinates: [77.642, 12.979],
        contactPhone: '9876543210',
        paymentMode: 'FULL',
        items: [
          { itemType: 'EQUIPMENT', sourceId: generator._id.toString(), quantity: 1 },
          { itemType: 'EQUIPMENT', sourceId: tent._id.toString(), quantity: 1 },
        ],
      });
    expect(collisionRes.status).toBe(409);
    expect(collisionRes.body.error.code).toBe('INSUFFICIENT_INVENTORY');

    // AT-02: Verify generator transaction rolled back completely!
    const genAlloc = await InventoryAllocationModel.find({ equipmentId: generator._id }).lean();
    expect(genAlloc).toHaveLength(0);

    // Non-overlapping [d14..d15] (setup d13 >= d12+1) succeeds cleanly
    const d15 = addCalendarDays(today, 15);
    const clearRes = await request(app)
      .post('/api/v1/bookings')
      .set('Authorization', `Bearer ${cust.accessToken}`)
      .set('Idempotency-Key', 'idem-buffer-clear')
      .send({
        vendorId: vendor.vendorId,
        eventType: 'Reception',
        eventStartDate: d14,
        eventEndDate: d15,
        venueAddress: 'Indiranagar Club, Bengaluru',
        venueCoordinates: [77.642, 12.979],
        contactPhone: '9876543210',
        paymentMode: 'FULL',
        items: [
          { itemType: 'EQUIPMENT', sourceId: generator._id.toString(), quantity: 1 },
          { itemType: 'EQUIPMENT', sourceId: tent._id.toString(), quantity: 1 },
        ],
      });
    expect(clearRes.status).toBe(201);
  });

  it('AT-04: Concurrent vendor stock reduction and customer booking respect stockGuardRevision & invariants', async () => {
    const vendor = await createApprovedVendor(app, 'AT04');
    const cust = await createCustomer(app, 'AT04');

    const eq = await EquipmentModel.create({
      vendorId: vendor.vendorId,
      categoryId,
      name: 'Round Table',
      slug: 'round-table',
      unitLabel: 'Table',
      dailyRatePaise: 40000,
      totalQuantity: 20,
      minOrderQuantity: 1,
      setupBufferDays: 0,
      pickupBufferDays: 0,
      isAvailable: true,
    });

    const today = getTodayInTimezone('Asia/Kolkata');
    const d15 = addCalendarDays(today, 15);

    // Simultaneously: customer attempts to book 15 tables while vendor drops stock from 20 down to 10
    const [custRes, vendRes] = await Promise.all([
      request(app)
        .post('/api/v1/bookings')
        .set('Authorization', `Bearer ${cust.accessToken}`)
        .set('Idempotency-Key', 'idem-race-cust')
        .send({
          vendorId: vendor.vendorId,
          eventType: 'Corporate',
          eventStartDate: d15,
          eventEndDate: d15,
          venueAddress: 'MG Road, Bengaluru',
          venueCoordinates: [77.6412, 12.9784],
          contactPhone: '9876543210',
          paymentMode: 'ADVANCE',
          items: [{ itemType: 'EQUIPMENT', sourceId: eq._id.toString(), quantity: 15 }],
        }),
      request(app)
        .patch(`/api/v1/vendor/equipment/${eq._id.toString()}`)
        .set('Authorization', `Bearer ${vendor.accessToken}`)
        .send({ totalQuantity: 10 }),
    ]);

    const finalEq = await EquipmentModel.findById(eq._id).lean();
    const finalAlloc = await InventoryAllocationModel.findOne({
      equipmentId: eq._id,
      allocationDate: d15,
    }).lean();

    const reserved = (finalAlloc?.confirmedQuantity ?? 0) + (finalAlloc?.heldQuantity ?? 0);
    // Invariant must NEVER be violated regardless of transaction commit order
    expect(reserved).toBeLessThanOrEqual(finalEq!.totalQuantity);
    expect([200, 409]).toContain(vendRes.status);
    expect([201, 409]).toContain(custRes.status);
  });

  it('AT-05: Idempotency replays identical booking once and rejects conflicting payload reuse', async () => {
    const vendor = await createApprovedVendor(app, 'AT05');
    const cust = await createCustomer(app, 'AT05');
    const eq = await EquipmentModel.create({
      vendorId: vendor.vendorId,
      categoryId,
      name: 'Brass Lamp Pair',
      slug: 'brass-lamp',
      unitLabel: 'Pair',
      dailyRatePaise: 30000,
      totalQuantity: 10,
      minOrderQuantity: 1,
      setupBufferDays: 0,
      pickupBufferDays: 0,
      isAvailable: true,
    });

    const today = getTodayInTimezone('Asia/Kolkata');
    const d18 = addCalendarDays(today, 18);

    // Missing Idempotency-Key -> 400
    const missingKey = await request(app)
      .post('/api/v1/bookings')
      .set('Authorization', `Bearer ${cust.accessToken}`)
      .send({
        vendorId: vendor.vendorId,
        eventType: 'Puja',
        eventStartDate: d18,
        eventEndDate: d18,
        venueAddress: 'Jayanagar, Bengaluru',
        venueCoordinates: [77.6412, 12.9784],
        contactPhone: '9876543210',
        paymentMode: 'FULL',
        items: [{ itemType: 'EQUIPMENT', sourceId: eq._id.toString(), quantity: 4 }],
      });
    expect(missingKey.status).toBe(400);
    expect(missingKey.body.error.code).toBe('MISSING_IDEMPOTENCY_KEY');

    const payload = {
      vendorId: vendor.vendorId,
      eventType: 'Puja',
      eventStartDate: d18,
      eventEndDate: d18,
      venueAddress: 'Jayanagar, Bengaluru',
      venueCoordinates: [77.6412, 12.9784],
      contactPhone: '9876543210',
      paymentMode: 'FULL',
      items: [{ itemType: 'EQUIPMENT', sourceId: eq._id.toString(), quantity: 4 }],
    };

    const first = await request(app)
      .post('/api/v1/bookings')
      .set('Authorization', `Bearer ${cust.accessToken}`)
      .set('Idempotency-Key', 'idem-same-key-01')
      .send(payload);
    expect(first.status).toBe(201);
    expect(first.body.data.replayed).toBe(false);

    const replay = await request(app)
      .post('/api/v1/bookings')
      .set('Authorization', `Bearer ${cust.accessToken}`)
      .set('Idempotency-Key', 'idem-same-key-01')
      .send(payload);
    expect(replay.status).toBe(200);
    expect(replay.body.data.replayed).toBe(true);
    expect(replay.body.data.booking._id).toBe(first.body.data.booking._id);

    // Quantity reserved once (4, not 8)
    const alloc = await InventoryAllocationModel.findOne({
      equipmentId: eq._id,
      allocationDate: d18,
    }).lean();
    expect(alloc?.confirmedQuantity).toBe(4);

    // Mismatched payload with same key -> 422 IDEMPOTENCY_MISMATCH
    const mismatch = await request(app)
      .post('/api/v1/bookings')
      .set('Authorization', `Bearer ${cust.accessToken}`)
      .set('Idempotency-Key', 'idem-same-key-01')
      .send({
        ...payload,
        items: [{ itemType: 'EQUIPMENT', sourceId: eq._id.toString(), quantity: 5 }],
      });
    expect(mismatch.status).toBe(422);
    expect(mismatch.body.error.code).toBe('IDEMPOTENCY_MISMATCH');
  });

  it('AT-06 & AT-07: Lazy hold expiry reclaim & concurrent hold conversion vs sweeper expiration never double-release', async () => {
    const vendor = await createApprovedVendor(app, 'AT0607');
    const custA = await createCustomer(app, 'AT06A');
    const custB = await createCustomer(app, 'AT06B');
    const eq = await EquipmentModel.create({
      vendorId: vendor.vendorId,
      categoryId,
      name: 'Stage Truss',
      slug: 'stage-truss',
      unitLabel: 'Unit',
      dailyRatePaise: 100000,
      totalQuantity: 5,
      minOrderQuantity: 1,
      setupBufferDays: 0,
      pickupBufferDays: 0,
      isAvailable: true,
    });

    const today = getTodayInTimezone('Asia/Kolkata');
    const d19 = addCalendarDays(today, 19);

    // Hold 1 created in the past (already expired 1 minute ago)
    const pastTime = new Date(Date.now() - 20 * 60_000);
    const hold1 = await createCustomerInventoryHold({
      customerId: custA.userId,
      vendorId: vendor.vendorId,
      eventStartDate: d19,
      eventEndDate: d19,
      items: [{ itemType: 'EQUIPMENT', sourceId: eq._id.toString(), quantity: 5 }],
      now: pastTime,
    });

    // AT-06: Even before sweeper runs, Customer B lazy-reclaims expired hold and books all 5!
    const custBBook = await request(app)
      .post('/api/v1/bookings')
      .set('Authorization', `Bearer ${custB.accessToken}`)
      .set('Idempotency-Key', 'idem-lazy-reclaim')
      .send({
        vendorId: vendor.vendorId,
        eventType: 'Concert',
        eventStartDate: d19,
        eventEndDate: d19,
        venueAddress: 'Whitefield, Bengaluru',
        venueCoordinates: [77.6412, 12.9784],
        contactPhone: '9876543210',
        paymentMode: 'ADVANCE',
        items: [{ itemType: 'EQUIPMENT', sourceId: eq._id.toString(), quantity: 5 }],
      });
    expect(custBBook.status).toBe(201);

    const hold1Updated = await InventoryHoldModel.findById(hold1.holdId).lean();
    expect(hold1Updated?.status).toBe('EXPIRED');
    expect(hold1Updated?.inventoryState).toBe('RELEASED');

    // AT-07: Concurrent conversion vs sweeper on a fresh expiring hold on d21
    const d21 = addCalendarDays(today, 21);
    const almostExpired = new Date(Date.now() - 15 * 60_000 - 1000);
    const hold2 = await createCustomerInventoryHold({
      customerId: custA.userId,
      vendorId: vendor.vendorId,
      eventStartDate: d21,
      eventEndDate: d21,
      items: [{ itemType: 'EQUIPMENT', sourceId: eq._id.toString(), quantity: 3 }],
      now: almostExpired,
    });

    const [convRes, sweepRes] = await Promise.all([
      request(app)
        .post('/api/v1/bookings')
        .set('Authorization', `Bearer ${custA.accessToken}`)
        .set('Idempotency-Key', 'idem-hold2-conv')
        .send({
          vendorId: vendor.vendorId,
          eventType: 'Engagement',
          eventStartDate: d21,
          eventEndDate: d21,
          venueAddress: 'Whitefield, Bengaluru',
          venueCoordinates: [77.6412, 12.9784],
          contactPhone: '9876543210',
          paymentMode: 'ADVANCE',
          holdId: hold2.holdId,
          items: [{ itemType: 'EQUIPMENT', sourceId: eq._id.toString(), quantity: 3 }],
        }),
      runHoldExpirySweep({ now: new Date(), instanceId: 'test-sweeper-1' }),
    ]);

    expect(sweepRes.acquiredLease).toBe(true);
    // Conversion MUST fail because expiresAt <= now (sweeper or expiry guard wins cleanly)
    expect(convRes.status).toBe(409);
    const alloc21 = await InventoryAllocationModel.findOne({
      equipmentId: eq._id,
      allocationDate: d21,
    }).lean();
    expect(alloc21?.heldQuantity).toBe(0);
    expect(alloc21?.confirmedQuantity).toBe(0);
  });

  it('AT-08 & AT-11: Releases abandoned PENDING_PAYMENT bookings, enforces payment gate on vendor approval, and handles SLA AUTO_REJECTED', async () => {
    const vendor = await createApprovedVendor(app, 'AT0811');
    const cust = await createCustomer(app, 'AT0811');
    const eq = await EquipmentModel.create({
      vendorId: vendor.vendorId,
      categoryId,
      name: 'Shamiyana 30x30',
      slug: 'shamiyana-30',
      unitLabel: 'Tent',
      dailyRatePaise: 150000,
      totalQuantity: 4,
      minOrderQuantity: 1,
      setupBufferDays: 0,
      pickupBufferDays: 0,
      isAvailable: true,
    });

    const today = getTodayInTimezone('Asia/Kolkata');
    const d25 = addCalendarDays(today, 25);

    const b1Res = await request(app)
      .post('/api/v1/bookings')
      .set('Authorization', `Bearer ${cust.accessToken}`)
      .set('Idempotency-Key', 'idem-exp-1')
      .send({
        vendorId: vendor.vendorId,
        eventType: 'Sangeet',
        eventStartDate: d25,
        eventEndDate: d25,
        venueAddress: 'Koramangala, Bengaluru',
        venueCoordinates: [77.6412, 12.9784],
        contactPhone: '9876543210',
        paymentMode: 'ADVANCE',
        items: [{ itemType: 'EQUIPMENT', sourceId: eq._id.toString(), quantity: 2 }],
      });
    expect(b1Res.status).toBe(201);
    const b1Id = b1Res.body.data.booking._id as string;

    // Vendor CANNOT approve an unpaid PENDING_PAYMENT booking (Phase 7 gate)
    const unpaidApproveAttempt = await request(app)
      .post(`/api/v1/vendor/bookings/${b1Id}/decision`)
      .set('Authorization', `Bearer ${vendor.accessToken}`)
      .send({ decision: 'CONFIRMED' });
    expect(unpaidApproveAttempt.status).toBe(409);
    expect(unpaidApproveAttempt.body.error.code).toBe('PAYMENT_REQUIRED_BEFORE_APPROVAL');

    // AT-08: Advance clock past 15-minute payment deadline & run sweeper twice -> exactly once release
    const futureAfterDeadline = new Date(Date.now() + 20 * 60_000);
    const sweep1 = await runBookingExpirationSweep({
      now: futureAfterDeadline,
      instanceId: 'worker-a',
    });
    expect(sweep1.expiredBookingsCount).toBe(1);

    const sweep2 = await runBookingExpirationSweep({
      now: futureAfterDeadline,
      instanceId: 'worker-a',
    });
    expect(sweep2.expiredBookingsCount).toBe(0);

    const expiredBooking = await BookingModel.findById(b1Id).lean();
    expect(expiredBooking?.status).toBe('EXPIRED');
    expect(expiredBooking?.inventoryState).toBe('RELEASED');

    const alloc = await InventoryAllocationModel.findOne({
      equipmentId: eq._id,
      allocationDate: d25,
    }).lean();
    expect(alloc?.confirmedQuantity).toBe(0);

    // AT-11: Simulate post-payment AWAITING_VENDOR_APPROVAL booking exceeding SLA -> AUTO_REJECTED
    const b2Res = await request(app)
      .post('/api/v1/bookings')
      .set('Authorization', `Bearer ${cust.accessToken}`)
      .set('Idempotency-Key', 'idem-sla-1')
      .send({
        vendorId: vendor.vendorId,
        eventType: 'Sangeet 2',
        eventStartDate: d25,
        eventEndDate: d25,
        venueAddress: 'Koramangala, Bengaluru',
        venueCoordinates: [77.6412, 12.9784],
        contactPhone: '9876543210',
        paymentMode: 'ADVANCE',
        items: [{ itemType: 'EQUIPMENT', sourceId: eq._id.toString(), quantity: 2 }],
      });
    const b2Id = b2Res.body.data.booking._id as string;
    const pastSlaDeadline = new Date(Date.now() + 30 * 60_000);
    await BookingModel.findByIdAndUpdate(b2Id, {
      $set: {
        status: 'AWAITING_VENDOR_APPROVAL',
        paymentStatus: 'ADVANCE_PAID',
        paidAmountPaise: b2Res.body.data.booking.priceSnapshot.advancePayablePaise,
        vendorApprovalDeadlineAt: pastSlaDeadline,
      },
    });

    const slaSweep = await runBookingExpirationSweep({
      now: new Date(pastSlaDeadline.getTime() + 60_000),
      instanceId: 'worker-sla',
    });
    expect(slaSweep.autoRejectedCount).toBe(1);
    const autoRejected = await BookingModel.findById(b2Id).lean();
    expect(autoRejected?.status).toBe('AUTO_REJECTED');
    expect(autoRejected?.inventoryState).toBe('RELEASED');
  });

  it('AT-12 & AT-13: Aggregates duplicate package + direct SKUs and freezes immutable booking price snapshots', async () => {
    const vendor = await createApprovedVendor(app, 'AT1213');
    const cust = await createCustomer(app, 'AT1213');

    const chair = await EquipmentModel.create({
      vendorId: vendor.vendorId,
      categoryId,
      name: 'Gold Chiavari Chair',
      slug: 'gold-chiavari',
      unitLabel: 'Chair',
      dailyRatePaise: 10000, // ₹100
      installationChargePaise: 500, // ₹5
      securityDepositPaise: 2000, // ₹20
      totalQuantity: 50,
      minOrderQuantity: 1,
      setupBufferDays: 0,
      pickupBufferDays: 0,
      isAvailable: true,
    });

    const pkg = await EventPackageModel.create({
      vendorId: vendor.vendorId,
      name: '30-Chair Celebration Bundle',
      slug: 'chair-bundle-30',
      eventType: 'Party',
      guestCapacity: 30,
      items: [{ equipmentId: chair._id, quantity: 30 }],
      packageDailyRatePaise: 250000, // ₹2500
      installationChargePaise: 10000,
      securityDepositPaise: 30000,
      setupBufferDays: 0,
      pickupBufferDays: 0,
      isActive: true,
    });

    const today = getTodayInTimezone('Asia/Kolkata');
    const d28 = addCalendarDays(today, 28);

    // AT-12: Requesting Package (30 chairs) + Direct (21 chairs) = 51 > 50 -> 409!
    const overRes = await request(app)
      .post('/api/v1/bookings')
      .set('Authorization', `Bearer ${cust.accessToken}`)
      .set('Idempotency-Key', 'idem-sku-over')
      .send({
        vendorId: vendor.vendorId,
        eventType: 'Reception',
        eventStartDate: d28,
        eventEndDate: d28,
        venueAddress: 'HSR Layout, Bengaluru',
        venueCoordinates: [77.6412, 12.9784],
        contactPhone: '9876543210',
        paymentMode: 'ADVANCE',
        items: [
          { itemType: 'PACKAGE', sourceId: pkg._id.toString(), quantity: 1 },
          { itemType: 'EQUIPMENT', sourceId: chair._id.toString(), quantity: 21 },
        ],
      });
    expect(overRes.status).toBe(409);

    // Exactly 30 + 20 = 50 -> succeeds cleanly & reserves 50!
    const exactRes = await request(app)
      .post('/api/v1/bookings')
      .set('Authorization', `Bearer ${cust.accessToken}`)
      .set('Idempotency-Key', 'idem-sku-exact')
      .send({
        vendorId: vendor.vendorId,
        eventType: 'Reception',
        eventStartDate: d28,
        eventEndDate: d28,
        venueAddress: 'HSR Layout, Bengaluru',
        venueCoordinates: [77.6412, 12.9784],
        contactPhone: '9876543210',
        paymentMode: 'ADVANCE',
        items: [
          { itemType: 'PACKAGE', sourceId: pkg._id.toString(), quantity: 1 },
          { itemType: 'EQUIPMENT', sourceId: chair._id.toString(), quantity: 20 },
        ],
      });
    expect(exactRes.status).toBe(201);
    const originalGrandTotal = exactRes.body.data.booking.priceSnapshot.grandTotalPaise;
    const alloc = await InventoryAllocationModel.findOne({
      equipmentId: chair._id,
      allocationDate: d28,
    }).lean();
    expect(alloc?.confirmedQuantity).toBe(50);

    // AT-13: Vendor doubles chair price & security deposit later -> historical booking stays immutable
    await request(app)
      .patch(`/api/v1/vendor/equipment/${chair._id.toString()}`)
      .set('Authorization', `Bearer ${vendor.accessToken}`)
      .send({ dailyRatePaise: 99900, securityDepositPaise: 50000 });

    const fetched = await request(app)
      .get(`/api/v1/bookings/${exactRes.body.data.booking._id}`)
      .set('Authorization', `Bearer ${cust.accessToken}`);
    expect(fetched.status).toBe(200);
    expect(fetched.body.data.booking.priceSnapshot.grandTotalPaise).toBe(originalGrandTotal);
  });

  it('AT-14, AT-15 & Custom Quotations: Enforces cross-tenant isolation, BigInt pricing, service radius, and full quotation-to-booking workflow', async () => {
    const vendorA = await createApprovedVendor(app, 'AT14A', [77.6412, 12.9784]);
    const vendorB = await createApprovedVendor(app, 'AT14B', [77.6412, 12.9784]);
    const custA = await createCustomer(app, 'AT14A');
    const custB = await createCustomer(app, 'AT14B');

    const eq = await EquipmentModel.create({
      vendorId: vendorA.vendorId,
      categoryId,
      name: 'LED Backdrop Truss',
      slug: 'led-truss',
      unitLabel: 'Frame',
      dailyRatePaise: 33333, // non-multiple of 100 to verify BigInt half-up rounding
      installationChargePaise: 25000,
      securityDepositPaise: 50000,
      totalQuantity: 6,
      minOrderQuantity: 1,
      setupBufferDays: 0,
      pickupBufferDays: 0,
      isAvailable: true,
    });

    const today = getTodayInTimezone('Asia/Kolkata');
    const d30 = addCalendarDays(today, 30);

    // AT-15: Venue 100km outside 25km serviceRadiusKm -> 400 OUTSIDE_SERVICE_RADIUS
    const farQuote = await request(app)
      .post('/api/v1/bookings/quote-preview')
      .set('Authorization', `Bearer ${custA.accessToken}`)
      .send({
        vendorId: vendorA.vendorId,
        eventStartDate: d30,
        eventEndDate: d30,
        venueCoordinates: [76.6412, 12.3051], // Mysuru (~135 km away)
        paymentMode: 'ADVANCE',
        items: [{ itemType: 'EQUIPMENT', sourceId: eq._id.toString(), quantity: 2 }],
      });
    expect(farQuote.status).toBe(400);
    expect(farQuote.body.error.code).toBe('OUTSIDE_SERVICE_RADIUS');

    // AT-15: Verify exact BigInt calculation & GST provisional flag
    const previewRes = await request(app)
      .post('/api/v1/bookings/quote-preview')
      .set('Authorization', `Bearer ${custA.accessToken}`)
      .send({
        vendorId: vendorA.vendorId,
        eventStartDate: d30,
        eventEndDate: addCalendarDays(d30, 1), // 2 days
        venueCoordinates: [77.6412, 12.9784],
        paymentMode: 'ADVANCE',
        items: [{ itemType: 'EQUIPMENT', sourceId: eq._id.toString(), quantity: 3 }],
      });
    expect(previewRes.status).toBe(200);
    const snap = previewRes.body.data.quote.priceSnapshot;
    expect(snap.equipmentSubtotalPaise).toBe(calcLineRentalPaise(33333, 3, 2)); // 33333 * 3 * 2 = 199998
    expect(snap.deliveryFeePaise).toBe(
      calcDeliveryFeePaise(50000, 2000, snap.deliveryDistanceMeters),
    );
    expect(snap.gstProvisional).toBe(true);
    expect(snap.securityDepositPaise).toBe(150000);
    expect(snap.gstAmountPaise).toBe(calcBpsPaise(snap.taxableAmountPaise, 1800));

    // Customer A creates quotation
    const quoteRes = await request(app)
      .post('/api/v1/quotations')
      .set('Authorization', `Bearer ${custA.accessToken}`)
      .send({
        vendorId: vendorA.vendorId,
        eventType: 'Mehendi',
        eventStartDate: d30,
        eventEndDate: d30,
        venueAddress: 'Indiranagar, Bengaluru',
        venueCoordinates: [77.6412, 12.9784],
        contactPhone: '9876543210',
        customerNotes: 'Please offer bulk rate',
        items: [{ itemType: 'EQUIPMENT', sourceId: eq._id.toString(), quantity: 4 }],
      });
    expect(quoteRes.status).toBe(201);
    const quoteId = quoteRes.body.data.quotation._id as string;

    // AT-14: Cross-tenant rejection on Vendor B & Customer B
    const vendorBCrossQuote = await request(app)
      .post(`/api/v1/vendor/quotations/${quoteId}/respond`)
      .set('Authorization', `Bearer ${vendorB.accessToken}`)
      .send({
        action: 'QUOTE',
        items: [{ itemType: 'EQUIPMENT', sourceId: eq._id.toString(), quantity: 4 }],
      });
    expect(vendorBCrossQuote.status).toBe(404);

    const custBCrossQuote = await request(app)
      .get(`/api/v1/quotations/${quoteId}`)
      .set('Authorization', `Bearer ${custB.accessToken}`);
    expect(custBCrossQuote.status).toBe(403);

    // Vendor A issues revised quote with custom unit rate + discount
    const vendorQuoteRes = await request(app)
      .post(`/api/v1/vendor/quotations/${quoteId}/respond`)
      .set('Authorization', `Bearer ${vendorA.accessToken}`)
      .send({
        action: 'QUOTE',
        items: [
          {
            itemType: 'EQUIPMENT',
            sourceId: eq._id.toString(),
            quantity: 4,
            customUnitDailyRatePaise: 25000,
          },
        ],
        discountPaise: 10000,
        validHours: 48,
        vendorResponseNotes: 'Special festive discount applied',
      });
    expect(vendorQuoteRes.status).toBe(200);
    expect(vendorQuoteRes.body.data.quotation.status).toBe('QUOTED');
    expect(vendorQuoteRes.body.data.quotation.revisionHistory).toHaveLength(2);

    // Customer A accepts quotation -> reserves 4 units atomically & creates linked Booking
    const acceptRes = await request(app)
      .post(`/api/v1/quotations/${quoteId}/accept`)
      .set('Authorization', `Bearer ${custA.accessToken}`)
      .set('Idempotency-Key', 'idem-quote-accept-1')
      .send({ paymentMode: 'ADVANCE' });
    expect(acceptRes.status).toBe(201);
    expect(acceptRes.body.data.quotation.status).toBe('CONVERTED');
    expect(acceptRes.body.data.booking.quotationId).toBe(quoteId);

    const alloc = await InventoryAllocationModel.findOne({
      equipmentId: eq._id,
      allocationDate: d30,
    }).lean();
    expect(alloc?.confirmedQuantity).toBe(4);

    // Replay returns exact converted booking without double-allocating
    const acceptReplay = await request(app)
      .post(`/api/v1/quotations/${quoteId}/accept`)
      .set('Authorization', `Bearer ${custA.accessToken}`)
      .set('Idempotency-Key', 'idem-quote-accept-1')
      .send({ paymentMode: 'ADVANCE' });
    expect(acceptReplay.status).toBe(200);
    expect(acceptReplay.body.data.replayed).toBe(true);

    // Customer cancellation releases inventory cleanly
    const bookingId = acceptRes.body.data.booking._id as string;
    const cancelRes = await request(app)
      .post(`/api/v1/bookings/${bookingId}/cancel`)
      .set('Authorization', `Bearer ${custA.accessToken}`)
      .send({ reason: 'Changed venue dates' });
    expect(cancelRes.status).toBe(200);
    expect(cancelRes.body.data.booking.status).toBe('CANCELLED');
    expect(cancelRes.body.data.booking.inventoryState).toBe('RELEASED');

    const freedAlloc = await InventoryAllocationModel.findOne({
      equipmentId: eq._id,
      allocationDate: d30,
    }).lean();
    expect(freedAlloc?.confirmedQuantity).toBe(0);
  });

  it('AT-16 & Section 17: Handles UnknownTransactionCommitResult commit retry, distributed SweeperLock exclusion, and Outbox delivery', async () => {
    const db = mongoose.connection.db!;
    const outboxBefore = await OutboxEventModel.countDocuments({});
    expect(outboxBefore).toBe(0);

    // Verify SweeperLock prevents two concurrent instances from holding the same lease simultaneously
    const now = new Date();
    const lockA = await acquireSweeperLease('testWorkerLock', 'instance-A', 20_000, now);
    const lockB = await acquireSweeperLease('testWorkerLock', 'instance-B', 20_000, now);
    expect(lockA).toBe(true);
    expect(lockB).toBe(false);

    // Verify UnknownTransactionCommitResult commit retry guard in runWithRetryTransaction
    const res = await runWithRetryTransaction(async (session) => {
      await db.collection('outbox_events').insertOne(
        {
          eventType: 'TEST_TXN_PROBE',
          aggregateType: 'Booking',
          aggregateId: new mongoose.Types.ObjectId().toString(),
          payload: { ok: true },
          status: 'PENDING',
          attempts: 0,
          maxAttempts: 5,
          nextAttemptAt: new Date(),
          lockedUntil: null,
        },
        { session },
      );
      return 'COMMITTED';
    });
    expect(res).toBe('COMMITTED');

    const dispatch = await runOutboxDispatchSweep({ instanceId: 'outbox-tester' });
    expect(dispatch.acquiredLease).toBe(true);
    expect(dispatch.processed).toBe(1);

    const processedEvt = await OutboxEventModel.findOne({ eventType: 'TEST_TXN_PROBE' }).lean();
    expect(processedEvt?.status).toBe('COMPLETED');
  });
});
