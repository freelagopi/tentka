import bcrypt from 'bcryptjs';
import { Types } from 'mongoose';
import { connectDatabase, disconnectDatabase } from '../config/db';
import {
  AppEnv,
  env,
  extractMongoDatabaseName,
  getEffectiveDeploymentEnv,
  isAllowedDemoDatabase,
} from '../config/env';
import { strongPasswordSchema } from '../modules/auth/auth.validation';
import { BookingModel } from '../modules/bookings/booking.model';
import { computeAuthoritativeBookingPricing } from '../modules/bookings/pricing.service';
import { CategoryModel } from '../modules/categories/category.model';
import { EquipmentModel } from '../modules/equipment/equipment.model';
import { InventoryAllocationModel } from '../modules/inventory/inventoryAllocation.model';
import { InventoryHoldModel } from '../modules/inventory/inventoryHold.model';
import { EventPackageModel } from '../modules/packages/eventPackage.model';
import { PlatformConfigModel } from '../modules/platformConfig/platformConfig.model';
import { QuotationModel } from '../modules/quotations/quotation.model';
import { UserModel } from '../modules/users/user.model';
import { VendorModel } from '../modules/vendors/vendor.model';
import { encryptSensitiveText, maskBankAccount, maskPanNumber } from '../utils/crypto';
import { calcLineRentalPaise } from '../utils/money';
import { addCalendarDays, enumerateCalendarDates, getTodayInTimezone } from '../utils/tzDates';
import { provisionSuperAdminAccount } from './seedAdmin';

export const DEMO_ACCOUNTS = {
  CUSTOMER_EMAIL: 'customer.demo@tentkart.test',
  VENDOR_EMAIL: 'vendor.demo@tentkart.test',
  ADMIN_EMAIL: 'admin.demo@tentkart.test',
  PENDING_VENDOR_EMAIL: 'pending.vendor.demo@tentkart.test',
} as const;

const DEMO_VENDOR_SLUGS = ['deccan-heritage-demo', 'artisan-mandap-demo-pending'] as const;
const DEMO_BOOKING_PREFIX = 'TK-DEMO-';
const DEMO_QUOTATION_PREFIX = 'TKQ-DEMO-';

export { extractMongoDatabaseName };

export function assertDemoEnvironmentSafe(runtimeEnv: AppEnv, mongoUri: string): void {
  const effectiveEnv = getEffectiveDeploymentEnv(runtimeEnv);
  if (effectiveEnv === 'production') {
    throw new Error(
      'DEMO_FORBIDDEN_IN_PRODUCTION: Demo seeding cannot run in production (set APP_ENV=staging for staging environments).',
    );
  }

  if (!runtimeEnv.DEMO_MODE_ENABLED) {
    throw new Error(
      'DEMO_MODE_DISABLED: Explicit DEMO_MODE_ENABLED=true is required to provision demo data.',
    );
  }

  const dbName = extractMongoDatabaseName(mongoUri);
  const allowedDbNames = runtimeEnv.DEMO_ALLOWED_DB_NAMES.split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  if (!isAllowedDemoDatabase(runtimeEnv, mongoUri)) {
    throw new Error(
      `DEMO_UNAPPROVED_DATABASE: Refusing to seed demo fixtures against unapproved database "${dbName || '(unknown)'}". Allowed: ${allowedDbNames.join(', ')}`,
    );
  }
}

async function resetOnlyDemoFixtures(): Promise<void> {
  const demoUsers = await UserModel.find({
    email: {
      $in: [
        DEMO_ACCOUNTS.CUSTOMER_EMAIL,
        DEMO_ACCOUNTS.VENDOR_EMAIL,
        DEMO_ACCOUNTS.PENDING_VENDOR_EMAIL,
        DEMO_ACCOUNTS.ADMIN_EMAIL,
      ],
    },
  })
    .select('_id')
    .lean();
  const demoUserIds = demoUsers.map((u) => u._id);

  const demoVendors = await VendorModel.find({
    slug: { $in: [...DEMO_VENDOR_SLUGS] },
  })
    .select('_id')
    .lean();
  const demoVendorIds = demoVendors.map((v) => v._id);

  await Promise.all([
    BookingModel.deleteMany({ bookingNumber: { $regex: `^${DEMO_BOOKING_PREFIX}` } }),
    QuotationModel.deleteMany({ quotationNumber: { $regex: `^${DEMO_QUOTATION_PREFIX}` } }),
    InventoryHoldModel.deleteMany({
      $or: [{ customerId: { $in: demoUserIds } }, { vendorId: { $in: demoVendorIds } }],
    }),
    InventoryAllocationModel.deleteMany({ vendorId: { $in: demoVendorIds } }),
    EventPackageModel.deleteMany({ vendorId: { $in: demoVendorIds } }),
    EquipmentModel.deleteMany({ vendorId: { $in: demoVendorIds } }),
    VendorModel.deleteMany({ _id: { $in: demoVendorIds } }),
    UserModel.deleteMany({ _id: { $in: demoUserIds } }),
  ]);
}

export interface SeedDemoOptions {
  skipDbConnect?: boolean;
  reset?: boolean;
  envOverride?: Partial<AppEnv>;
  mongoUriOverride?: string;
}

export async function seedDemoData(options: SeedDemoOptions = {}): Promise<{
  customerEmail: string;
  vendorEmail: string;
  adminEmail: string;
  vendorSlug: string;
  demoBookingNumber: string;
  demoQuotedNumber: string;
  demoRequestedNumber: string;
}> {
  const runtimeEnv: AppEnv = { ...env, ...(options.envOverride || {}) };
  const targetUri = options.mongoUriOverride || runtimeEnv.MONGO_URI;

  assertDemoEnvironmentSafe(runtimeEnv, targetUri);

  const customerPwd = runtimeEnv.DEMO_CUSTOMER_PASSWORD;
  const vendorPwd = runtimeEnv.DEMO_VENDOR_PASSWORD;
  const adminPwd = runtimeEnv.DEMO_ADMIN_PASSWORD;

  if (!customerPwd || !vendorPwd || !adminPwd) {
    throw new Error(
      'DEMO_PASSWORDS_MISSING: DEMO_CUSTOMER_PASSWORD, DEMO_VENDOR_PASSWORD, and DEMO_ADMIN_PASSWORD must all be configured in server environment variables.',
    );
  }

  strongPasswordSchema.parse(customerPwd);
  strongPasswordSchema.parse(vendorPwd);
  strongPasswordSchema.parse(adminPwd);

  if (!options.skipDbConnect) {
    await connectDatabase(targetUri);
  }

  if (options.reset) {
    await resetOnlyDemoFixtures();
  }

  // Ensure baseline config & categories exist without modifying existing custom developer categories
  const platformConfig = await PlatformConfigModel.findOneAndUpdate(
    { configKey: 'GLOBAL' },
    {
      $setOnInsert: {
        configKey: 'GLOBAL',
        defaultCommissionBps: runtimeEnv.DEFAULT_COMMISSION_BPS,
        defaultAdvancePercent: runtimeEnv.DEFAULT_ADVANCE_PERCENT,
        gstRateBps: runtimeEnv.DEFAULT_GST_RATE_BPS,
        holdDurationMinutes: runtimeEnv.HOLD_DURATION_MINUTES,
        pendingPaymentDeadlineMinutes: runtimeEnv.PENDING_PAYMENT_DEADLINE_MINUTES,
        defaultVendorApprovalSlaHours: runtimeEnv.DEFAULT_VENDOR_APPROVAL_SLA_HOURS,
        maxBookingDurationDays: runtimeEnv.MAX_BOOKING_DURATION_DAYS,
        maxAdvanceBookingDays: runtimeEnv.MAX_ADVANCE_BOOKING_DAYS,
        roadDetourMultiplierBps: runtimeEnv.ROAD_DETOUR_MULTIPLIER_BPS,
      },
    },
    { upsert: true, new: true },
  );

  const categoryDefs = [
    { name: 'Tents & Pandals', slug: 'tents-and-pandals', iconName: 'Tent', displayOrder: 1 },
    { name: 'Chairs & Seating', slug: 'chairs-seating', iconName: 'Armchair', displayOrder: 3 },
    { name: 'Lighting', slug: 'lighting', iconName: 'LampCeiling', displayOrder: 7 },
    { name: 'Sound Systems', slug: 'sound-systems', iconName: 'Mic2', displayOrder: 8 },
  ];
  const categoryMap = new Map<string, Types.ObjectId>();
  for (const cat of categoryDefs) {
    const doc = await CategoryModel.findOneAndUpdate(
      { slug: cat.slug },
      {
        $setOnInsert: {
          name: cat.name,
          slug: cat.slug,
          iconName: cat.iconName,
          displayOrder: cat.displayOrder,
          isActive: true,
        },
      },
      { upsert: true, new: true },
    );
    categoryMap.set(cat.slug, doc._id);
  }

  const [customerHash, vendorHash] = await Promise.all([
    bcrypt.hash(customerPwd, 12),
    bcrypt.hash(vendorPwd, 12),
  ]);

  // 1. Customer Demo Account
  const customerUser = await UserModel.findOneAndUpdate(
    { email: DEMO_ACCOUNTS.CUSTOMER_EMAIL },
    {
      $set: {
        fullName: 'Ananya Sharma (Demo)',
        phone: '9876501001',
        passwordHash: customerHash,
        role: 'CUSTOMER',
        isActive: true,
        isEmailVerified: true,
        addresses: [
          {
            label: 'Demo Venue (Indiranagar)',
            line1: '100 Feet Road, HAL 2nd Stage, Indiranagar',
            city: 'Bengaluru',
            state: 'Karnataka',
            pincode: '560038',
            location: { type: 'Point', coordinates: [77.6412, 12.9784] },
            isDefault: true,
          },
        ],
      },
    },
    { upsert: true, new: true },
  );

  // 2. Vendor Demo Account & Approved Marketplace Shop
  const vendorUser = await UserModel.findOneAndUpdate(
    { email: DEMO_ACCOUNTS.VENDOR_EMAIL },
    {
      $set: {
        fullName: 'Raghavendra Rao (Demo)',
        phone: '9876501002',
        passwordHash: vendorHash,
        role: 'VENDOR',
        isActive: true,
        isEmailVerified: true,
      },
    },
    { upsert: true, new: true },
  );

  const demoPan = 'DEMOP1234F';
  const demoBank = '98765432101234';
  const demoVendor = await VendorModel.findOneAndUpdate(
    { slug: 'deccan-heritage-demo' },
    {
      $set: {
        userId: vendorUser._id,
        businessName: 'Deccan Heritage Tent & Event Infra',
        slug: 'deccan-heritage-demo',
        ownerName: 'Raghavendra Rao (Demo)',
        description:
          'Dedicated TentKart demo storefront with verified German pandals, gold Chiavari seating, stage lighting, and acoustic rigs across Bengaluru.',
        contactEmail: DEMO_ACCOUNTS.VENDOR_EMAIL,
        contactPhone: '9876501002',
        timezone: 'Asia/Kolkata',
        bannerImages: [
          {
            publicId: 'demo/deccan-heritage-banner',
            url: 'https://images.unsplash.com/photo-1519167758481-83f550bb49b3?auto=format&fit=crop&w=1200&q=80',
          },
        ],
        address: {
          line1: '12th Main Road, HAL 2nd Stage, Indiranagar',
          city: 'Bengaluru',
          state: 'Karnataka',
          pincode: '560038',
        },
        location: { type: 'Point', coordinates: [77.6412, 12.9784] },
        serviceRadiusKm: 30,
        serviceablePincodes: ['560038', '560034', '560001', '560066'],
        approvalStatus: 'APPROVED',
        isActive: true,
        ratingSummary: { average: 4.9, count: 84 },
        pricingConfig: {
          baseDeliveryFeePaise: 50000,
          perKmDeliveryFeePaise: 2500,
          defaultInstallationFeePaise: 40000,
          advancePaymentPercent: 30,
          commissionRateBps: 1000,
          approvalSlaHours: 12,
          gstRegistered: true,
        },
        policies: {
          setupPolicyNote: 'Demo setup begins 1 day before event date.',
          pickupPolicyNote: 'Demo teardown completes the day after event end date.',
        },
        kyc: {
          verificationStatus: 'VERIFIED',
          rejectionReason: '',
          panNumberEncrypted: encryptSensitiveText(demoPan),
          panMasked: maskPanNumber(demoPan),
          gstin: '29DEMOP1234F1Z5',
          businessRegistrationNumber: 'KA-BLR-DEMO-2026',
          bankAccountName: 'Deccan Heritage Tent & Event Infra',
          bankAccountNumberEncrypted: encryptSensitiveText(demoBank),
          bankAccountMasked: maskBankAccount(demoBank),
          ifscCode: 'HDFC0000123',
          submittedAt: new Date(),
          reviewedAt: new Date(),
          documents: [],
          kycHistory: [],
        },
      },
    },
    { upsert: true, new: true },
  );

  // Isolated pending vendor fixture so Admin Demo has an actionable review queue item
  const pendingVendorUser = await UserModel.findOneAndUpdate(
    { email: DEMO_ACCOUNTS.PENDING_VENDOR_EMAIL },
    {
      $set: {
        fullName: 'Kiran Kulkarni (Demo Pending)',
        phone: '9876501004',
        passwordHash: vendorHash,
        role: 'VENDOR',
        isActive: true,
        isEmailVerified: true,
      },
    },
    { upsert: true, new: true },
  );

  await VendorModel.findOneAndUpdate(
    { slug: 'artisan-mandap-demo-pending' },
    {
      $setOnInsert: {
        userId: pendingVendorUser._id,
        businessName: 'Artisan Mandap Works (Demo Queue)',
        slug: 'artisan-mandap-demo-pending',
        ownerName: 'Kiran Kulkarni (Demo Pending)',
        description: 'Sample pending vendor fixture for Admin Demo approval & KYC testing.',
        contactEmail: DEMO_ACCOUNTS.PENDING_VENDOR_EMAIL,
        contactPhone: '9876501004',
        timezone: 'Asia/Kolkata',
        address: {
          line1: 'Jayanagar 4th Block',
          city: 'Bengaluru',
          state: 'Karnataka',
          pincode: '560011',
        },
        location: { type: 'Point', coordinates: [77.5838, 12.9299] },
        serviceRadiusKm: 20,
        approvalStatus: 'PENDING_APPROVAL',
        isActive: true,
        kyc: {
          verificationStatus: 'SUBMITTED',
          panNumberEncrypted: encryptSensitiveText('DEMOP9999K'),
          panMasked: maskPanNumber('DEMOP9999K'),
          gstin: '29DEMOP9999K1Z2',
          bankAccountName: 'Artisan Mandap Works',
          bankAccountNumberEncrypted: encryptSensitiveText('112233445566'),
          bankAccountMasked: maskBankAccount('112233445566'),
          ifscCode: 'ICIC0000456',
          submittedAt: new Date(),
          documents: [],
          kycHistory: [],
        },
      },
    },
    { upsert: true, new: true },
  );

  // 3. Equipment & Package Catalogue for Demo Vendor
  const tentEq = await EquipmentModel.findOneAndUpdate(
    { vendorId: demoVendor._id, slug: 'demo-german-pagoda-tent' },
    {
      $set: {
        vendorId: demoVendor._id,
        categoryId: categoryMap.get('tents-and-pandals')!,
        name: 'German Waterproof Pagoda Tent (10x10m)',
        slug: 'demo-german-pagoda-tent',
        description: 'Weatherproof aluminum frame pagoda canopy with white PVC roof.',
        unitLabel: 'Tent',
        dailyRatePaise: 420000,
        installationChargePaise: 60000,
        securityDepositPaise: 150000,
        totalQuantity: 10,
        minOrderQuantity: 1,
        setupBufferDays: 1,
        pickupBufferDays: 1,
        isAvailable: true,
        isDeleted: false,
      },
    },
    { upsert: true, new: true },
  );

  const chairEq = await EquipmentModel.findOneAndUpdate(
    { vendorId: demoVendor._id, slug: 'demo-gold-chiavari-chair' },
    {
      $set: {
        vendorId: demoVendor._id,
        categoryId: categoryMap.get('chairs-seating')!,
        name: 'Gold Chiavari Banquet Chair with Cushion',
        slug: 'demo-gold-chiavari-chair',
        description: 'Premium wedding banquet chair with ivory seat cushion.',
        unitLabel: 'Chair',
        dailyRatePaise: 12000,
        installationChargePaise: 0,
        securityDepositPaise: 2500,
        totalQuantity: 300,
        minOrderQuantity: 10,
        setupBufferDays: 0,
        pickupBufferDays: 0,
        isAvailable: true,
        isDeleted: false,
      },
    },
    { upsert: true, new: true },
  );

  await EquipmentModel.findOneAndUpdate(
    { vendorId: demoVendor._id, slug: 'demo-warm-fairy-lighting' },
    {
      $set: {
        vendorId: demoVendor._id,
        categoryId: categoryMap.get('lighting')!,
        name: 'Warm Amber Par Can & Fairy Light Set',
        slug: 'demo-warm-fairy-lighting',
        description: '12 LED warm par cans with dimmable canopy fairy light strings.',
        unitLabel: 'Set',
        dailyRatePaise: 180000,
        installationChargePaise: 30000,
        securityDepositPaise: 50000,
        totalQuantity: 12,
        minOrderQuantity: 1,
        setupBufferDays: 0,
        pickupBufferDays: 0,
        isAvailable: true,
        isDeleted: false,
      },
    },
    { upsert: true, new: true },
  );

  await EquipmentModel.findOneAndUpdate(
    { vendorId: demoVendor._id, slug: 'demo-jbl-sound-rig' },
    {
      $set: {
        vendorId: demoVendor._id,
        categoryId: categoryMap.get('sound-systems')!,
        name: 'Dual PA Sound System & Wireless Mics',
        slug: 'demo-jbl-sound-rig',
        description: 'Two 1000W powered tops, mixer console, and 2 UHF wireless microphones.',
        unitLabel: 'Rig',
        dailyRatePaise: 320000,
        installationChargePaise: 40000,
        securityDepositPaise: 100000,
        totalQuantity: 6,
        minOrderQuantity: 1,
        setupBufferDays: 0,
        pickupBufferDays: 0,
        isAvailable: true,
        isDeleted: false,
      },
    },
    { upsert: true, new: true },
  );

  await EventPackageModel.findOneAndUpdate(
    { vendorId: demoVendor._id, name: 'Intimate Garden Celebration Package (100 Guests)' },
    {
      $set: {
        vendorId: demoVendor._id,
        name: 'Intimate Garden Celebration Package (100 Guests)',
        description: 'Combines 2 German Pagoda Tents and 100 Gold Chiavari Chairs.',
        eventType: 'Wedding Reception',
        guestCapacity: 100,
        items: [
          { equipmentId: tentEq._id, quantity: 2 },
          { equipmentId: chairEq._id, quantity: 100 },
        ],
        packageDailyRatePaise: 1850000,
        installationChargePaise: 120000,
        securityDepositPaise: 400000,
        setupBufferDays: 1,
        pickupBufferDays: 1,
        isActive: true,
        isDeleted: false,
      },
    },
    { upsert: true, new: true },
  );

  // 4. Phase 6 Demo Booking (strictly PENDING_PAYMENT — never fake-paid) + Quotations
  const todayIst = getTodayInTimezone('Asia/Kolkata');
  const bookingStart = addCalendarDays(todayIst, 14);
  const bookingEnd = addCalendarDays(todayIst, 15);
  const allocDates = enumerateCalendarDates(
    addCalendarDays(bookingStart, -1),
    addCalendarDays(bookingEnd, 1),
  );

  const demoBookingLineItems = [
    {
      itemType: 'EQUIPMENT' as const,
      sourceId: tentEq._id,
      nameSnapshot: tentEq.name,
      quantity: 2,
      unitDailyRatePaise: tentEq.dailyRatePaise,
      lineRentalPaise: calcLineRentalPaise(tentEq.dailyRatePaise, 2, 2),
      installationChargePaise: tentEq.installationChargePaise * 2,
      securityDepositPaise: tentEq.securityDepositPaise * 2,
    },
  ];
  const demoPriceSnapshot = computeAuthoritativeBookingPricing({
    vendor: demoVendor,
    config: platformConfig,
    lineItems: demoBookingLineItems,
    deliveryDistanceMeters: 2500,
    distanceCalculationMethod: 'STRAIGHT_LINE_ESTIMATE',
    discountPaise: 0,
    paymentMode: 'ADVANCE',
  });

  const existingDemoBooking = await BookingModel.findOne({
    bookingNumber: 'TK-DEMO-PEND01',
  }).lean();
  if (!existingDemoBooking) {
    await BookingModel.create({
      bookingNumber: 'TK-DEMO-PEND01',
      idempotencyKey: 'demo-seed-booking-pend01',
      customerId: customerUser._id,
      vendorId: demoVendor._id,
      vendorTimezone: 'Asia/Kolkata',
      quotationId: null,
      holdId: null,
      eventDetails: {
        eventType: 'Engagement Ceremony',
        eventStartDate: bookingStart,
        eventEndDate: bookingEnd,
        rentalDays: 2,
        venueAddress: '100 Feet Road, Indiranagar, Bengaluru',
        venueLocation: { type: 'Point', coordinates: [77.6412, 12.9784] },
        contactPhone: '9876501001',
        notes: 'Demo booking fixture in PENDING_PAYMENT awaiting Phase 7 Razorpay checkout.',
      },
      lineItems: demoBookingLineItems,
      allocatedEquipment: [
        {
          equipmentId: tentEq._id,
          aggregatedQuantity: 2,
          setupBufferDays: 1,
          pickupBufferDays: 1,
          allocationStartDate: allocDates[0],
          allocationEndDate: allocDates[allocDates.length - 1],
          allocationDates: allocDates,
        },
      ],
      priceSnapshot: demoPriceSnapshot,
      policySnapshot: {
        cancellationRules: platformConfig.cancellationRules,
        vendorApprovalSlaHours: 12,
        taxTreatmentNote: platformConfig.taxAssumptionsNote,
      },
      depositAccounting: {
        collectedPaise: 0,
        deductedPaise: 0,
        refundedPaise: 0,
        status: 'PENDING',
      },
      paidAmountPaise: 0,
      refundedAmountPaise: 0,
      paymentStatus: 'UNPAID',
      status: 'PENDING_PAYMENT',
      inventoryState: 'ALLOCATED',
      // Long demo deadline so the fixture stays inspectable across demo sessions without expiring mid-walkthrough
      paymentDeadlineAt: new Date(Date.now() + 72 * 3_600_000),
      vendorApprovalDeadlineAt: null,
      statusHistory: [
        {
          status: 'PENDING_PAYMENT',
          changedByUserId: customerUser._id,
          changedByRole: 'CUSTOMER',
          reason: 'Demo booking fixture awaiting Phase 7 payment verification',
          timestamp: new Date(),
        },
      ],
    });

    for (const d of allocDates) {
      await InventoryAllocationModel.findOneAndUpdate(
        { equipmentId: tentEq._id, allocationDate: d },
        { $set: { vendorId: demoVendor._id, confirmedQuantity: 2, heldQuantity: 0 } },
        { upsert: true },
      );
    }
  }

  // Quotations (REQUESTED for Vendor action + QUOTED for Customer acceptance/rejection)
  const quoteStart = addCalendarDays(todayIst, 22);
  const quoteEnd = addCalendarDays(todayIst, 23);

  await QuotationModel.findOneAndUpdate(
    { quotationNumber: 'TKQ-DEMO-REQ01' },
    {
      $setOnInsert: {
        quotationNumber: 'TKQ-DEMO-REQ01',
        customerId: customerUser._id,
        vendorId: demoVendor._id,
        vendorTimezone: 'Asia/Kolkata',
        eventDetails: {
          eventType: 'Sangeet Evening',
          eventStartDate: quoteStart,
          eventEndDate: quoteEnd,
          rentalDays: 2,
          venueAddress: 'Indiranagar Club, Bengaluru',
          venueLocation: { type: 'Point', coordinates: [77.6412, 12.9784] },
          contactPhone: '9876501001',
          customerNotes: 'Requesting bulk discount on 50 Chiavari chairs for 2 days.',
        },
        items: [
          {
            itemType: 'EQUIPMENT',
            sourceId: chairEq._id,
            nameSnapshot: chairEq.name,
            quantity: 50,
            unitDailyRatePaise: chairEq.dailyRatePaise,
            lineRentalPaise: calcLineRentalPaise(chairEq.dailyRatePaise, 50, 2),
            installationChargePaise: 0,
            securityDepositPaise: chairEq.securityDepositPaise * 50,
          },
        ],
        priceSnapshot: null,
        vendorResponseNotes: '',
        validUntil: null,
        status: 'REQUESTED',
        convertedBookingId: null,
        revisionHistory: [
          {
            revisionNumber: 1,
            status: 'REQUESTED',
            actorUserId: customerUser._id,
            actorRole: 'CUSTOMER',
            items: [],
            priceSnapshot: null,
            validUntil: null,
            note: 'Initial demo quotation request for vendor review',
            createdAt: new Date(),
          },
        ],
      },
    },
    { upsert: true, new: true },
  );

  const quotedLineItems = [
    {
      itemType: 'EQUIPMENT' as const,
      sourceId: chairEq._id,
      nameSnapshot: chairEq.name,
      quantity: 40,
      unitDailyRatePaise: 10000,
      lineRentalPaise: calcLineRentalPaise(10000, 40, 2),
      installationChargePaise: 0,
      securityDepositPaise: chairEq.securityDepositPaise * 40,
    },
  ];
  const quotedSnapshot = computeAuthoritativeBookingPricing({
    vendor: demoVendor,
    config: platformConfig,
    lineItems: quotedLineItems,
    deliveryDistanceMeters: 2500,
    distanceCalculationMethod: 'STRAIGHT_LINE_ESTIMATE',
    discountPaise: 50000,
    paymentMode: 'ADVANCE',
  });

  await QuotationModel.findOneAndUpdate(
    { quotationNumber: 'TKQ-DEMO-QTD01' },
    {
      $setOnInsert: {
        quotationNumber: 'TKQ-DEMO-QTD01',
        customerId: customerUser._id,
        vendorId: demoVendor._id,
        vendorTimezone: 'Asia/Kolkata',
        eventDetails: {
          eventType: 'Corporate Townhall',
          eventStartDate: addCalendarDays(todayIst, 27),
          eventEndDate: addCalendarDays(todayIst, 28),
          rentalDays: 2,
          venueAddress: 'Domlur Layout, Bengaluru',
          venueLocation: { type: 'Point', coordinates: [77.6387, 12.961] },
          contactPhone: '9876501001',
          customerNotes: 'Custom quoted corporate package ready for acceptance.',
        },
        items: quotedLineItems,
        priceSnapshot: quotedSnapshot,
        vendorResponseNotes: 'Includes ₹500 corporate bundle discount.',
        validUntil: new Date(Date.now() + 7 * 86_400_000),
        status: 'QUOTED',
        convertedBookingId: null,
        revisionHistory: [
          {
            revisionNumber: 1,
            status: 'QUOTED',
            actorUserId: vendorUser._id,
            actorRole: 'VENDOR',
            items: quotedLineItems,
            priceSnapshot: quotedSnapshot,
            validUntil: new Date(Date.now() + 7 * 86_400_000),
            note: 'Vendor issued revised corporate rate for customer demo acceptance',
            createdAt: new Date(),
          },
        ],
      },
    },
    { upsert: true, new: true },
  );

  // 5. Super Admin Demo Account provisioned strictly via controlled seedAdmin mechanism
  await provisionSuperAdminAccount({
    email: DEMO_ACCOUNTS.ADMIN_EMAIL,
    phone: '9876501003',
    password: adminPwd,
    fullName: 'TentKart Demo Super Admin',
    rotatePasswordIfExists: true,
  });

  return {
    customerEmail: DEMO_ACCOUNTS.CUSTOMER_EMAIL,
    vendorEmail: DEMO_ACCOUNTS.VENDOR_EMAIL,
    adminEmail: DEMO_ACCOUNTS.ADMIN_EMAIL,
    vendorSlug: demoVendor.slug,
    demoBookingNumber: 'TK-DEMO-PEND01',
    demoQuotedNumber: 'TKQ-DEMO-QTD01',
    demoRequestedNumber: 'TKQ-DEMO-REQ01',
  };
}

if (require.main === module) {
  const reset = process.argv.includes('--reset');
  seedDemoData({ reset })
    .then(async (summary) => {
      console.log(
        '✅ [DEMO SEED] TentKart demo environment provisioned cleanly (passwords omitted):',
        {
          customerEmail: summary.customerEmail,
          vendorEmail: summary.vendorEmail,
          adminEmail: summary.adminEmail,
          vendorSlug: summary.vendorSlug,
          resetPerformed: reset,
        },
      );
      await disconnectDatabase();
      process.exit(0);
    })
    .catch(async (err) => {
      console.error('❌ [DEMO SEED] Failed:', err instanceof Error ? err.message : String(err));
      await disconnectDatabase();
      process.exit(1);
    });
}
