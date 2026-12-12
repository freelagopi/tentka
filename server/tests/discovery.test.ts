import { MongoMemoryReplSet } from 'mongodb-memory-server';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { connectDatabase, disconnectDatabase } from '../src/config/db';
import { CategoryModel } from '../src/modules/categories/category.model';
import { EquipmentModel } from '../src/modules/equipment/equipment.model';
import { InventoryAllocationModel } from '../src/modules/inventory/inventoryAllocation.model';
import { InventoryHoldModel } from '../src/modules/inventory/inventoryHold.model';
import { EventPackageModel } from '../src/modules/packages/eventPackage.model';
import { UserModel } from '../src/modules/users/user.model';
import { VendorModel } from '../src/modules/vendors/vendor.model';
import { seedDevelopmentMarketplace } from '../src/scripts/seedDevMarketplace';
import { addCalendarDays, getTodayInTimezone } from '../src/utils/tzDates';

describe('Phase 3 — Marketplace Discovery, Geospatial Radius, Availability & Storefront', () => {
  let replSet: MongoMemoryReplSet;
  const app = createApp();

  beforeAll(async () => {
    replSet = await MongoMemoryReplSet.create({
      replSet: { count: 1, storageEngine: 'wiredTiger' },
      instanceOpts: [{ launchTimeout: 45000 }],
    });
    const uri = replSet.getUri('tentkart_discovery_test');
    await connectDatabase(uri);
  });

  beforeEach(async () => {
    await Promise.all([
      CategoryModel.deleteMany({}),
      VendorModel.deleteMany({}),
      UserModel.deleteMany({}),
      EquipmentModel.deleteMany({}),
      EventPackageModel.deleteMany({}),
      InventoryAllocationModel.deleteMany({}),
      InventoryHoldModel.deleteMany({}),
    ]);
    await seedDevelopmentMarketplace({ skipDbConnect: true });
  });

  afterAll(async () => {
    await disconnectDatabase();
    if (replSet) {
      await replSet.stop();
    }
  });

  describe('Categories & Vendor Visibility / Privacy', () => {
    it('lists active categories in displayOrder and excludes inactive categories', async () => {
      await CategoryModel.create({
        name: 'Disabled Hidden Category',
        slug: 'disabled-hidden',
        displayOrder: 0,
        isActive: false,
      });

      const res = await request(app).get('/api/v1/categories');
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.length).toBe(12);
      expect(res.body.data[0].slug).toBe('tents-and-pandals');
      expect(res.body.data.some((c: { slug: string }) => c.slug === 'disabled-hidden')).toBe(false);
    });

    it('never exposes pending/suspended/rejected vendors or private KYC/commission data', async () => {
      // Seed KYC fields directly to confirm projection strips them
      await VendorModel.updateOne(
        { slug: 'sri-lakshmi-tent-house' },
        {
          $set: {
            kyc: {
              panNumberEncrypted: 'SECRET_PAN_AES',
              bankAccountNumberEncrypted: 'SECRET_ACCT_999',
              ifscCode: 'HDFC0001234',
            },
            'pricingConfig.commissionRateBps': 1500,
          },
        },
      );

      // Suspended / pending storefronts must return 404
      const pendingRes = await request(app).get('/api/v1/vendors/unverified-pending-tents');
      expect(pendingRes.status).toBe(404);

      const suspendedRes = await request(app).get('/api/v1/vendors/suspended-heritage-pandals');
      expect(suspendedRes.status).toBe(404);

      // Discovery never includes pending or suspended vendors
      const nearbyRes = await request(app).get('/api/v1/discovery/nearby?lat=12.9784&lng=77.6412');
      expect(nearbyRes.status).toBe(200);
      const slugs = (nearbyRes.body.data as Array<{ slug: string }>).map((v) => v.slug);
      expect(slugs).not.toContain('unverified-pending-tents');
      expect(slugs).not.toContain('suspended-heritage-pandals');
      expect(JSON.stringify(nearbyRes.body.data)).not.toContain('SECRET_PAN_AES');
      expect(JSON.stringify(nearbyRes.body.data)).not.toContain('commissionRateBps');

      // Storefront strips KYC and commissionRateBps
      const sfRes = await request(app).get('/api/v1/vendors/sri-lakshmi-tent-house');
      expect(sfRes.status).toBe(200);
      expect(sfRes.body.data.vendor.kyc).toBeUndefined();
      expect(sfRes.body.data.vendor.userId).toBeUndefined();
      expect(sfRes.body.data.vendor.pricingConfig.commissionRateBps).toBeUndefined();
      expect(JSON.stringify(sfRes.body.data)).not.toContain('SECRET_ACCT_999');
    });
  });

  describe('Geospatial Discovery, Radius, Search, Filters, Sorting & Pagination', () => {
    it('ranks approved vendors by spherical distanceMeters and enforces serviceRadiusKm', async () => {
      // Query near Indiranagar (Sri Lakshmi is ~0m, Royal Courtyard ~5km, Deccan Whitefield ~12km)
      const res = await request(app).get(
        '/api/v1/discovery/nearby?lat=12.9784&lng=77.6412&sort=distance',
      );
      expect(res.status).toBe(200);
      expect(res.body.data.length).toBe(3);
      expect(res.body.data[0].slug).toBe('sri-lakshmi-tent-house');
      expect(res.body.data[0].distanceMeters).toBeLessThan(100);
      expect(res.body.data[1].distanceMeters).toBeLessThan(res.body.data[2].distanceMeters);

      // Narrow maxDistanceMeters to 6km -> excludes Whitefield (~12km)
      const closeRes = await request(app).get(
        '/api/v1/discovery/nearby?lat=12.9784&lng=77.6412&maxDistanceMeters=6000',
      );
      expect(closeRes.status).toBe(200);
      expect(closeRes.body.data.length).toBe(2);

      // Location far away (Mumbai) -> 0 Bengaluru vendors match
      const mumbaiRes = await request(app).get('/api/v1/discovery/nearby?lat=19.0596&lng=72.8295');
      expect(mumbaiRes.status).toBe(200);
      expect(mumbaiRes.body.data.length).toBe(0);
    });

    it('supports search by equipment & vendor name, price/rating filters, sorting, and pagination', async () => {
      // Search by equipment keyword
      const eqSearch = await request(app).get('/api/v1/discovery/nearby?q=Biryani');
      expect(eqSearch.status).toBe(200);
      expect(eqSearch.body.data.length).toBe(1);
      expect(eqSearch.body.data[0].slug).toBe('sri-lakshmi-tent-house');

      // Filter by minRating 4.7 -> only Sri Lakshmi (4.8)
      const ratingFilter = await request(app).get('/api/v1/discovery/nearby?minRating=4.7');
      expect(ratingFilter.status).toBe(200);
      expect(ratingFilter.body.data.length).toBe(1);

      // Sort by price ascending
      const priceSort = await request(app).get('/api/v1/discovery/nearby?sort=price_asc');
      expect(priceSort.status).toBe(200);
      expect(priceSort.body.data[0].startingRatePaise).toBeLessThanOrEqual(
        priceSort.body.data[1].startingRatePaise,
      );

      // Pagination check
      const page1 = await request(app).get('/api/v1/discovery/nearby?page=1&limit=2&sort=rating');
      expect(page1.status).toBe(200);
      expect(page1.body.data.length).toBe(2);
      expect(page1.body.meta).toEqual({
        page: 1,
        limit: 2,
        total: 3,
        totalPages: 2,
      });

      const page2 = await request(app).get('/api/v1/discovery/nearby?page=2&limit=2&sort=rating');
      expect(page2.status).toBe(200);
      expect(page2.body.data.length).toBe(1);

      // Excessive limit rejected server-side
      const overLimit = await request(app).get('/api/v1/discovery/nearby?limit=200');
      expect(overLimit.status).toBe(400);
    });

    it('rejects invalid query parameters and malformed date ranges cleanly', async () => {
      const unpairedCoord = await request(app).get('/api/v1/discovery/nearby?lat=12.97');
      expect(unpairedCoord.status).toBe(400);

      const invertedPrice = await request(app).get(
        '/api/v1/discovery/nearby?minPricePaise=50000&maxPricePaise=10000',
      );
      expect(invertedPrice.status).toBe(400);

      const badCat = await request(app).get('/api/v1/discovery/nearby?categoryId=not-an-objectid');
      expect(badCat.status).toBe(400);
    });
  });

  describe('Informational Equipment Availability, Buffers, Holds & Timezone Checks', () => {
    it('calculates availability across event dates + setup/pickup buffers subtracting confirmed & active holds while ignoring expired holds', async () => {
      const pagoda = await EquipmentModel.findOne({ slug: 'german-pagoda-tent-20x20' });
      expect(pagoda).not.toBeNull(); // totalQuantity = 15, setupBuffer = 1, pickupBuffer = 1

      const todayIst = getTodayInTimezone('Asia/Kolkata');
      // Seed created confirmed=10, held=2 on today+7 and today+8 -> remaining = 3 on those dates!
      const busy1 = addCalendarDays(todayIst, 7);
      const busy2 = addCalendarDays(todayIst, 8);
      const bufferAdjacentStart = addCalendarDays(todayIst, 5);
      const bufferAdjacentEnd = addCalendarDays(todayIst, 6); // +1 pickup buffer hits busy1 (today+7)!

      // Direct check on busy window for 3 units -> true
      const exactOk = await request(app).get(
        `/api/v1/equipment/${pagoda!._id.toString()}/availability?startDate=${busy1}&endDate=${busy2}&quantity=3`,
      );
      expect(exactOk.status).toBe(200);
      expect(exactOk.body.data.informational).toBe(true);
      expect(exactOk.body.data.availableQuantity).toBe(3);
      expect(exactOk.body.data.isAvailable).toBe(true);

      // Direct check on busy window for 4 units -> false
      const overReq = await request(app).get(
        `/api/v1/equipment/${pagoda!._id.toString()}/availability?startDate=${busy1}&endDate=${busy2}&quantity=4`,
      );
      expect(overReq.status).toBe(200);
      expect(overReq.body.data.isAvailable).toBe(false);

      // Pickup buffer collision test: event ends today+6, pickupBuffer=1 expands into today+7 (where only 3 remain!)
      const bufferHit = await request(app).get(
        `/api/v1/equipment/${pagoda!._id.toString()}/availability?startDate=${bufferAdjacentStart}&endDate=${bufferAdjacentEnd}&quantity=5`,
      );
      expect(bufferHit.status).toBe(200);
      expect(bufferHit.body.data.effectiveWindow.allocationEndDate).toBe(busy1);
      expect(bufferHit.body.data.availableQuantity).toBe(3);
      expect(bufferHit.body.data.isAvailable).toBe(false);

      // Expired uncollected hold test: mark the active hold expired -> read-only availability releases its 2 units virtually!
      await InventoryHoldModel.updateMany(
        {},
        { $set: { expiresAt: new Date(Date.now() - 60000) } },
      );
      const afterExpiryRead = await request(app).get(
        `/api/v1/equipment/${pagoda!._id.toString()}/availability?startDate=${busy1}&endDate=${busy2}&quantity=5`,
      );
      expect(afterExpiryRead.status).toBe(200);
      expect(afterExpiryRead.body.data.availableQuantity).toBe(5);
      expect(afterExpiryRead.body.data.isAvailable).toBe(true);
    });

    it('rejects past dates, impossible calendar dates, and durations exceeding 30 days in vendor timezone', async () => {
      const pagoda = await EquipmentModel.findOne({ slug: 'german-pagoda-tent-20x20' });
      const todayIst = getTodayInTimezone('Asia/Kolkata');
      const pastDate = addCalendarDays(todayIst, -2);
      const future40 = addCalendarDays(todayIst, 45);

      const pastRes = await request(app).get(
        `/api/v1/equipment/${pagoda!._id.toString()}/availability?startDate=${pastDate}&endDate=${todayIst}`,
      );
      expect(pastRes.status).toBe(400);

      const badCalendar = await request(app).get(
        `/api/v1/equipment/${pagoda!._id.toString()}/availability?startDate=2026-02-30&endDate=2026-03-02`,
      );
      expect(badCalendar.status).toBe(400);

      const tooLong = await request(app).get(
        `/api/v1/equipment/${pagoda!._id.toString()}/availability?startDate=${addCalendarDays(todayIst, 2)}&endDate=${future40}`,
      );
      expect(tooLong.status).toBe(400);
    });

    it('returns storefront with package bottleneck availability reflecting underlying item reservations', async () => {
      const todayIst = getTodayInTimezone('Asia/Kolkata');
      const busy1 = addCalendarDays(todayIst, 7);
      const busy2 = addCalendarDays(todayIst, 8);

      // Grand Lawn Reception Pack needs 2 pagoda tents each. With 3 tents left on busy1..busy2, max 1 pack is available!
      const sfRes = await request(app).get(
        `/api/v1/vendors/sri-lakshmi-tent-house?startDate=${busy1}&endDate=${busy2}`,
      );
      expect(sfRes.status).toBe(200);
      expect(sfRes.body.data.packages.length).toBeGreaterThanOrEqual(1);
      const pack = sfRes.body.data.packages[0];
      expect(pack.availability.availableQuantity).toBe(1);
      expect(pack.availability.isAvailableForDates).toBe(true);
    });
  });
});
