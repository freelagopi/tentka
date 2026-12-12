import bcrypt from 'bcryptjs';
import { connectDatabase, disconnectDatabase } from '../config/db';
import { env } from '../config/env';
import { CategoryModel } from '../modules/categories/category.model';
import { EquipmentModel } from '../modules/equipment/equipment.model';
import { InventoryAllocationModel } from '../modules/inventory/inventoryAllocation.model';
import { InventoryHoldModel } from '../modules/inventory/inventoryHold.model';
import { EventPackageModel } from '../modules/packages/eventPackage.model';
import { UserModel } from '../modules/users/user.model';
import { VendorModel } from '../modules/vendors/vendor.model';
import { addCalendarDays, getTodayInTimezone } from '../utils/tzDates';

/**
 * DEVELOPMENT-ONLY MARKETPLACE SEED SCRIPT.
 * Refuses execution when NODE_ENV === 'production'.
 */
export async function seedDevelopmentMarketplace(options?: { skipDbConnect?: boolean }) {
  if (env.NODE_ENV === 'production') {
    throw new Error('Development seed script cannot run in production environment.');
  }

  if (!options?.skipDbConnect) {
    await connectDatabase(env.MONGO_URI);
  }

  console.log(
    '⚠️  [DEV-ONLY SEED] Populating TentKart development categories, vendors, equipment & packages...',
  );

  const categoriesSeed = [
    {
      name: 'Tents & Pandals',
      slug: 'tents-and-pandals',
      iconName: 'Tent',
      displayOrder: 1,
      description: 'Waterproof German hangars, pagoda tents, and wedding pandals.',
    },
    {
      name: 'Shamianas',
      slug: 'shamianas',
      iconName: 'Sparkles',
      displayOrder: 2,
      description: 'Traditional colorful fabric canopies and outdoor mandap drapes.',
    },
    {
      name: 'Chairs & Seating',
      slug: 'chairs-seating',
      iconName: 'Armchair',
      displayOrder: 3,
      description: 'Banquet chairs, VIP sofas, Chiavari chairs, and plastic seating.',
    },
    {
      name: 'Tables & Dining',
      slug: 'tables-dining',
      iconName: 'Utensils',
      displayOrder: 4,
      description: 'Round banquet tables, buffet counters, and catering tables.',
    },
    {
      name: 'Stages & Platforms',
      slug: 'stages-platforms',
      iconName: 'Layers',
      displayOrder: 5,
      description: 'Modular wooden and steel event stages with carpeted risers.',
    },
    {
      name: 'Decorations',
      slug: 'decorations',
      iconName: 'Flower2',
      displayOrder: 6,
      description: 'Floral arches, backdrops, centerpieces, and entrance gates.',
    },
    {
      name: 'Lighting',
      slug: 'lighting',
      iconName: 'LampCeiling',
      displayOrder: 7,
      description: 'LED par cans, warm fairy lights, floodlights, and truss lighting.',
    },
    {
      name: 'Sound Systems',
      slug: 'sound-systems',
      iconName: 'Mic2',
      displayOrder: 8,
      description: 'Line arrays, PA speakers, wireless mics, and DJ consoles.',
    },
    {
      name: 'Carpets & Flooring',
      slug: 'carpets-flooring',
      iconName: 'Grid',
      displayOrder: 9,
      description: 'Red event carpets, green turf mats, and waterproof wooden floors.',
    },
    {
      name: 'Fans & Coolers',
      slug: 'fans-coolers',
      iconName: 'Fan',
      displayOrder: 10,
      description: 'Heavy-duty mist fans, jumbo desert coolers, and tower ACs.',
    },
    {
      name: 'Generators',
      slug: 'generators',
      iconName: 'Zap',
      displayOrder: 11,
      description: 'Silent diesel generators (15kVA to 125kVA) with operator.',
    },
    {
      name: 'Cooking Utensils',
      slug: 'cooking-utensils',
      iconName: 'Flame',
      displayOrder: 12,
      description: 'Commercial biryani handis, gas bhattis, and chafing dishes.',
    },
  ];

  const categoryMap = new Map<string, typeof CategoryModel.prototype._id>();
  for (const cat of categoriesSeed) {
    const doc = await CategoryModel.findOneAndUpdate(
      { slug: cat.slug },
      { $set: { ...cat, isActive: true } },
      { upsert: true, new: true },
    );
    categoryMap.set(cat.slug, doc._id);
  }

  const demoPasswordHash = await bcrypt.hash('DevSeed@123', 10);

  const vendorSeeds = [
    {
      email: 'dev.indiranagar@tentkart.local',
      phone: '9900011001',
      fullName: 'Ramesh Gowda [DEV]',
      businessName: 'Sri Lakshmi Tent & Pandal House',
      slug: 'sri-lakshmi-tent-house',
      description:
        'Premier Bengaluru tent house with 18+ years serving weddings, corporate offsites, and community festivals with waterproof German structures and catering infrastructure.',
      city: 'Bengaluru',
      state: 'Karnataka',
      line1: '100 Feet Road, Indiranagar',
      pincode: '560038',
      coordinates: [77.6412, 12.9784] as [number, number],
      serviceRadiusKm: 25,
      approvalStatus: 'APPROVED' as const,
      isActive: true,
      ratingAverage: 4.8,
      ratingCount: 142,
      advancePaymentPercent: 30,
      baseDeliveryFeePaise: 50000,
      perKmDeliveryFeePaise: 3000,
      bannerUrl:
        'https://images.unsplash.com/photo-1519167758481-83f550bb49b3?auto=format&fit=crop&w=1200&q=80',
    },
    {
      email: 'dev.koramangala@tentkart.local',
      phone: '9900011002',
      fullName: 'Vikram Hegde [DEV]',
      businessName: 'Royal Courtyard Shamiana & Decor',
      slug: 'royal-courtyard-decor',
      description:
        'Boutique event infrastructure specializing in velvet shamianas, modular stages, architectural lighting, and VIP seating across South Bengaluru.',
      city: 'Bengaluru',
      state: 'Karnataka',
      line1: '80 Feet Road, Koramangala 4th Block',
      pincode: '560034',
      coordinates: [77.6245, 12.9352] as [number, number],
      serviceRadiusKm: 20,
      approvalStatus: 'APPROVED' as const,
      isActive: true,
      ratingAverage: 4.6,
      ratingCount: 98,
      advancePaymentPercent: 25,
      baseDeliveryFeePaise: 40000,
      perKmDeliveryFeePaise: 2500,
      bannerUrl:
        'https://images.unsplash.com/photo-1511795409834-ef04bbd61622?auto=format&fit=crop&w=1200&q=80',
    },
    {
      email: 'dev.whitefield@tentkart.local',
      phone: '9900011003',
      fullName: 'Suresh Reddy [DEV]',
      businessName: 'Deccan Mega Power & Acoustics',
      slug: 'deccan-mega-power-acoustics',
      description:
        'High-capacity silent DG generators, JBL line-array audio, heavy-duty mist coolers, and convention furniture with 40 km delivery coverage.',
      city: 'Bengaluru',
      state: 'Karnataka',
      line1: 'ITPL Main Road, Whitefield',
      pincode: '560066',
      coordinates: [77.7499, 12.9698] as [number, number],
      serviceRadiusKm: 40,
      approvalStatus: 'APPROVED' as const,
      isActive: true,
      ratingAverage: 4.4,
      ratingCount: 64,
      advancePaymentPercent: 40,
      baseDeliveryFeePaise: 75000,
      perKmDeliveryFeePaise: 3500,
      bannerUrl:
        'https://images.unsplash.com/photo-1470229722913-7c0e2dbbafd3?auto=format&fit=crop&w=1200&q=80',
    },
    {
      email: 'dev.pending@tentkart.local',
      phone: '9900011004',
      fullName: 'Pending Vendor [DEV]',
      businessName: 'Unverified Pending Tents',
      slug: 'unverified-pending-tents',
      description: 'Development pending vendor (must remain hidden from public discovery).',
      city: 'Bengaluru',
      state: 'Karnataka',
      line1: 'MG Road',
      pincode: '560001',
      coordinates: [77.6066, 12.9756] as [number, number],
      serviceRadiusKm: 30,
      approvalStatus: 'PENDING_APPROVAL' as const,
      isActive: true,
      ratingAverage: 5.0,
      ratingCount: 10,
      advancePaymentPercent: 30,
      baseDeliveryFeePaise: 30000,
      perKmDeliveryFeePaise: 2000,
      bannerUrl: '',
    },
    {
      email: 'dev.suspended@tentkart.local',
      phone: '9900011005',
      fullName: 'Suspended Vendor [DEV]',
      businessName: 'Suspended Heritage Pandals',
      slug: 'suspended-heritage-pandals',
      description: 'Development suspended vendor (must remain hidden from public discovery).',
      city: 'Bengaluru',
      state: 'Karnataka',
      line1: 'Jayanagar',
      pincode: '560011',
      coordinates: [77.5838, 12.9308] as [number, number],
      serviceRadiusKm: 30,
      approvalStatus: 'SUSPENDED' as const,
      isActive: false,
      ratingAverage: 4.9,
      ratingCount: 50,
      advancePaymentPercent: 30,
      baseDeliveryFeePaise: 30000,
      perKmDeliveryFeePaise: 2000,
      bannerUrl: '',
    },
  ];

  const vendorsBySlug = new Map<string, typeof VendorModel.prototype>();

  for (const v of vendorSeeds) {
    const user = await UserModel.findOneAndUpdate(
      { email: v.email },
      {
        $set: {
          fullName: v.fullName,
          phone: v.phone,
          passwordHash: demoPasswordHash,
          role: 'VENDOR',
          isActive: v.isActive,
          isEmailVerified: true,
        },
      },
      { upsert: true, new: true },
    );

    const vendor = await VendorModel.findOneAndUpdate(
      { slug: v.slug },
      {
        $set: {
          userId: user._id,
          businessName: v.businessName,
          ownerName: v.fullName,
          description: v.description,
          timezone: 'Asia/Kolkata',
          bannerImages: v.bannerUrl ? [{ publicId: `dev/${v.slug}-banner`, url: v.bannerUrl }] : [],
          address: {
            line1: v.line1,
            city: v.city,
            state: v.state,
            pincode: v.pincode,
          },
          location: { type: 'Point', coordinates: v.coordinates },
          serviceRadiusKm: v.serviceRadiusKm,
          approvalStatus: v.approvalStatus,
          isActive: v.isActive,
          ratingSummary: { average: v.ratingAverage, count: v.ratingCount },
          pricingConfig: {
            baseDeliveryFeePaise: v.baseDeliveryFeePaise,
            perKmDeliveryFeePaise: v.perKmDeliveryFeePaise,
            defaultInstallationFeePaise: 50000,
            advancePaymentPercent: v.advancePaymentPercent,
            commissionRateBps: null,
            approvalSlaHours: 12,
            gstRegistered: true,
          },
        },
      },
      { upsert: true, new: true },
    );
    vendorsBySlug.set(v.slug, vendor);
  }

  const v1 = vendorsBySlug.get('sri-lakshmi-tent-house')!;
  const v2 = vendorsBySlug.get('royal-courtyard-decor')!;
  const v3 = vendorsBySlug.get('deccan-mega-power-acoustics')!;

  const equipmentSeeds = [
    {
      vendorId: v1._id,
      categorySlug: 'tents-and-pandals',
      name: 'German Waterproof Pagoda Tent (20x20 ft)',
      slug: 'german-pagoda-tent-20x20',
      description:
        'Heavy-duty UV-stabilized PVC canopy with anodized aluminum frame, ideal for outdoor wedding receptions and lawns.',
      specifications: [
        { key: 'Footprint', value: '20 x 20 ft' },
        { key: 'Capacity', value: '60 Seated / 90 Floating' },
      ],
      totalQuantity: 15,
      dailyRatePaise: 450000,
      securityDepositPaise: 200000,
      installationChargePaise: 80000,
      setupBufferDays: 1,
      pickupBufferDays: 1,
      minOrderQuantity: 1,
      unitLabel: 'Tent',
      isFeatured: true,
      imageUrl:
        'https://images.unsplash.com/photo-1533174072545-7a4b6ad7a6c3?auto=format&fit=crop&w=800&q=80',
    },
    {
      vendorId: v1._id,
      categorySlug: 'chairs-seating',
      name: 'Cushioned Banquet Chair with Ivory Cover',
      slug: 'cushioned-banquet-chair-ivory',
      description: 'Steel-frame cushioned banquet chairs dressed in crisp sanitized ivory drapes.',
      specifications: [
        { key: 'Frame', value: 'Powder-coated Steel' },
        { key: 'Cover', value: 'Ivory Satin' },
      ],
      totalQuantity: 500,
      dailyRatePaise: 2500,
      securityDepositPaise: 500,
      installationChargePaise: 0,
      setupBufferDays: 0,
      pickupBufferDays: 0,
      minOrderQuantity: 20,
      unitLabel: 'Chair',
      isFeatured: true,
      imageUrl:
        'https://images.unsplash.com/photo-1505236858219-8359eb29e329?auto=format&fit=crop&w=800&q=80',
    },
    {
      vendorId: v1._id,
      categorySlug: 'tables-dining',
      name: '6-Foot Round Banquet Table with Linen',
      slug: 'round-banquet-table-6ft',
      description:
        'Seats 8 guests comfortably; delivered with freshly pressed white and gold table linens.',
      specifications: [
        { key: 'Diameter', value: '6 ft' },
        { key: 'Seating', value: '8 Guests' },
      ],
      totalQuantity: 60,
      dailyRatePaise: 25000,
      securityDepositPaise: 10000,
      installationChargePaise: 0,
      setupBufferDays: 0,
      pickupBufferDays: 0,
      minOrderQuantity: 4,
      unitLabel: 'Table',
      isFeatured: false,
      imageUrl:
        'https://images.unsplash.com/photo-1555244162-803834f70033?auto=format&fit=crop&w=800&q=80',
    },
    {
      vendorId: v1._id,
      categorySlug: 'cooking-utensils',
      name: 'Heavy Brass Biryani Handi (100L) + Gas Bhatti Set',
      slug: 'brass-biryani-handi-100l-set',
      description: 'Commercial catering vessel paired with high-pressure commercial double burner.',
      specifications: [
        { key: 'Capacity', value: '100 Litres (~150 Pax)' },
        { key: 'Fuel', value: 'Commercial LPG Compatible' },
      ],
      totalQuantity: 12,
      dailyRatePaise: 90000,
      securityDepositPaise: 50000,
      installationChargePaise: 0,
      setupBufferDays: 0,
      pickupBufferDays: 1,
      minOrderQuantity: 1,
      unitLabel: 'Set',
      isFeatured: false,
      imageUrl:
        'https://images.unsplash.com/photo-1556910103-1c02745aae4d?auto=format&fit=crop&w=800&q=80',
    },
    {
      vendorId: v2._id,
      categorySlug: 'shamianas',
      name: 'Marigold & Ivory Traditional Wedding Shamiana (30x45 ft)',
      slug: 'marigold-wedding-shamiana-30x45',
      description:
        'Classic festive shamiana featuring pleated ceiling drapes and decorative side walls.',
      specifications: [
        { key: 'Span', value: '30 x 45 ft' },
        { key: 'Height', value: '14 ft Clear' },
      ],
      totalQuantity: 8,
      dailyRatePaise: 650000,
      securityDepositPaise: 300000,
      installationChargePaise: 120000,
      setupBufferDays: 1,
      pickupBufferDays: 1,
      minOrderQuantity: 1,
      unitLabel: 'Shamiana',
      isFeatured: true,
      imageUrl:
        'https://images.unsplash.com/photo-1519225421980-715cb0215aed?auto=format&fit=crop&w=800&q=80',
    },
    {
      vendorId: v2._id,
      categorySlug: 'stages-platforms',
      name: 'Modular Reception Stage (24x16 ft) with Carpet',
      slug: 'modular-reception-stage-24x16',
      description:
        'Steel-framed heavy wooden riser deck wrapped in fresh plush crimson event carpet.',
      specifications: [
        { key: 'Deck Size', value: '24 x 16 ft' },
        { key: 'Elevation', value: '2.5 ft High' },
      ],
      totalQuantity: 6,
      dailyRatePaise: 550000,
      securityDepositPaise: 250000,
      installationChargePaise: 100000,
      setupBufferDays: 1,
      pickupBufferDays: 1,
      minOrderQuantity: 1,
      unitLabel: 'Stage',
      isFeatured: false,
      imageUrl:
        'https://images.unsplash.com/photo-1540575467063-178a50c2df87?auto=format&fit=crop&w=800&q=80',
    },
    {
      vendorId: v2._id,
      categorySlug: 'lighting',
      name: 'Warm Ambient LED Par & Fairy Curtain Bundle (20 Lights)',
      slug: 'warm-led-par-fairy-bundle',
      description:
        'DMX-controlled warm LED par cans and cascading warm fairy light curtains for mandaps.',
      specifications: [
        { key: 'Fixture Count', value: '12 Par Cans + 8 Curtains' },
        { key: 'Power Draw', value: '1.8 kW' },
      ],
      totalQuantity: 20,
      dailyRatePaise: 180000,
      securityDepositPaise: 80000,
      installationChargePaise: 30000,
      setupBufferDays: 0,
      pickupBufferDays: 1,
      minOrderQuantity: 1,
      unitLabel: 'Bundle',
      isFeatured: true,
      imageUrl:
        'https://images.unsplash.com/photo-1514525253161-7a46d19cd819?auto=format&fit=crop&w=800&q=80',
    },
    {
      vendorId: v3._id,
      categorySlug: 'generators',
      name: '62.5 kVA Silent Diesel Generator (With Operator)',
      slug: 'silent-dg-62kva',
      description:
        'Acoustic canopy silent generator suited for large pandal AC/coolers, lighting, and sound systems.',
      specifications: [
        { key: 'Output', value: '62.5 kVA / 3-Phase' },
        { key: 'Noise Level', value: '< 75 dBA' },
      ],
      totalQuantity: 5,
      dailyRatePaise: 850000,
      securityDepositPaise: 500000,
      installationChargePaise: 100000,
      setupBufferDays: 1,
      pickupBufferDays: 1,
      minOrderQuantity: 1,
      unitLabel: 'Unit',
      isFeatured: true,
      imageUrl:
        'https://images.unsplash.com/photo-1581092160607-ee22621dd758?auto=format&fit=crop&w=800&q=80',
    },
    {
      vendorId: v3._id,
      categorySlug: 'sound-systems',
      name: 'JBL Dual Line-Array Sound System + 4 Wireless Mics',
      slug: 'jbl-line-array-sound-system',
      description:
        'Concert-grade dual subwoofer + top array audio rig with 16-channel mixer and wireless handheld mics.',
      specifications: [
        { key: 'Coverage', value: 'Up to 500 Guests' },
        { key: 'Mics', value: '4 UHF Wireless' },
      ],
      totalQuantity: 6,
      dailyRatePaise: 700000,
      securityDepositPaise: 300000,
      installationChargePaise: 80000,
      setupBufferDays: 1,
      pickupBufferDays: 0,
      minOrderQuantity: 1,
      unitLabel: 'Rig',
      isFeatured: false,
      imageUrl:
        'https://images.unsplash.com/photo-1598488035139-bdbb2231ce04?auto=format&fit=crop&w=800&q=80',
    },
    {
      vendorId: v3._id,
      categorySlug: 'fans-coolers',
      name: 'Heavy-Duty Jumbo Water Mist Air Cooler',
      slug: 'jumbo-mist-air-cooler',
      description:
        'High-throw outdoor evaporative mist cooler for warm-weather shamianas and dining zones.',
      specifications: [
        { key: 'Air Throw', value: '35 Feet' },
        { key: 'Tank', value: '110 Litres' },
      ],
      totalQuantity: 40,
      dailyRatePaise: 75000,
      securityDepositPaise: 25000,
      installationChargePaise: 0,
      setupBufferDays: 0,
      pickupBufferDays: 0,
      minOrderQuantity: 2,
      unitLabel: 'Cooler',
      isFeatured: false,
      imageUrl:
        'https://images.unsplash.com/photo-1558002038-1055907df827?auto=format&fit=crop&w=800&q=80',
    },
  ];

  const equipmentBySlug = new Map<string, typeof EquipmentModel.prototype>();
  for (const eq of equipmentSeeds) {
    const categoryId = categoryMap.get(eq.categorySlug)!;
    const doc = await EquipmentModel.findOneAndUpdate(
      { vendorId: eq.vendorId, slug: eq.slug },
      {
        $set: {
          categoryId,
          name: eq.name,
          description: eq.description,
          specifications: eq.specifications,
          images: [{ publicId: `dev/${eq.slug}`, url: eq.imageUrl, isPrimary: true }],
          totalQuantity: eq.totalQuantity,
          dailyRatePaise: eq.dailyRatePaise,
          securityDepositPaise: eq.securityDepositPaise,
          installationChargePaise: eq.installationChargePaise,
          setupBufferDays: eq.setupBufferDays,
          pickupBufferDays: eq.pickupBufferDays,
          minOrderQuantity: eq.minOrderQuantity,
          unitLabel: eq.unitLabel,
          isFeatured: eq.isFeatured,
          isAvailable: true,
          isDeleted: false,
        },
      },
      { upsert: true, new: true },
    );
    equipmentBySlug.set(eq.slug, doc);
  }

  // Event Packages
  const pagoda = equipmentBySlug.get('german-pagoda-tent-20x20')!;
  const chair = equipmentBySlug.get('cushioned-banquet-chair-ivory')!;
  const table = equipmentBySlug.get('round-banquet-table-6ft')!;
  const shamiana = equipmentBySlug.get('marigold-wedding-shamiana-30x45')!;
  const stage = equipmentBySlug.get('modular-reception-stage-24x16')!;
  const lights = equipmentBySlug.get('warm-led-par-fairy-bundle')!;
  const dg = equipmentBySlug.get('silent-dg-62kva')!;
  const sound = equipmentBySlug.get('jbl-line-array-sound-system')!;

  const packageSeeds = [
    {
      vendorId: v1._id,
      name: 'Grand Lawn Reception Pack (150 Guests)',
      description:
        'Includes 2 Waterproof German Pagoda Tents, 150 Ivory Banquet Chairs, and 15 Round Tables.',
      eventType: 'Wedding',
      guestCapacity: 150,
      items: [
        { equipmentId: pagoda._id, quantity: 2 },
        { equipmentId: chair._id, quantity: 150 },
        { equipmentId: table._id, quantity: 15 },
      ],
      packageDailyRatePaise: 1450000,
      installationChargePaise: 150000,
      securityDepositPaise: 400000,
      setupBufferDays: 1,
      pickupBufferDays: 1,
      isFeatured: true,
      imageUrl:
        'https://images.unsplash.com/photo-1519167758481-83f550bb49b3?auto=format&fit=crop&w=900&q=80',
    },
    {
      vendorId: v2._id,
      name: 'Intimate Haldi & Sangeet Shamiana Pack',
      description: 'Festive 30x45 Shamiana + 24x16 Reception Stage + 2 Warm LED Light Bundles.',
      eventType: 'Sangeet / Haldi',
      guestCapacity: 120,
      items: [
        { equipmentId: shamiana._id, quantity: 1 },
        { equipmentId: stage._id, quantity: 1 },
        { equipmentId: lights._id, quantity: 2 },
      ],
      packageDailyRatePaise: 1380000,
      installationChargePaise: 200000,
      securityDepositPaise: 500000,
      setupBufferDays: 1,
      pickupBufferDays: 1,
      isFeatured: true,
      imageUrl:
        'https://images.unsplash.com/photo-1511795409834-ef04bbd61622?auto=format&fit=crop&w=900&q=80',
    },
    {
      vendorId: v3._id,
      name: 'Corporate Townhall Power & Sound Bundle',
      description:
        '62.5 kVA Silent DG Generator + JBL Dual Line-Array Rig with wireless microphones.',
      eventType: 'Corporate',
      guestCapacity: 400,
      items: [
        { equipmentId: dg._id, quantity: 1 },
        { equipmentId: sound._id, quantity: 1 },
      ],
      packageDailyRatePaise: 1400000,
      installationChargePaise: 150000,
      securityDepositPaise: 700000,
      setupBufferDays: 1,
      pickupBufferDays: 1,
      isFeatured: true,
      imageUrl:
        'https://images.unsplash.com/photo-1505373877841-8d25f7d46678?auto=format&fit=crop&w=900&q=80',
    },
  ];

  for (const pkg of packageSeeds) {
    await EventPackageModel.findOneAndUpdate(
      { vendorId: pkg.vendorId, name: pkg.name },
      {
        $set: {
          description: pkg.description,
          eventType: pkg.eventType,
          guestCapacity: pkg.guestCapacity,
          images: [
            { publicId: `dev/${pkg.name.toLowerCase().replace(/\s+/g, '-')}`, url: pkg.imageUrl },
          ],
          items: pkg.items,
          packageDailyRatePaise: pkg.packageDailyRatePaise,
          installationChargePaise: pkg.installationChargePaise,
          securityDepositPaise: pkg.securityDepositPaise,
          setupBufferDays: pkg.setupBufferDays,
          pickupBufferDays: pkg.pickupBufferDays,
          isFeatured: pkg.isFeatured,
          isActive: true,
          isDeleted: false,
        },
      },
      { upsert: true, new: true },
    );
  }

  // Sample upcoming InventoryAllocation (for realism on upcoming week)
  const todayIst = getTodayInTimezone('Asia/Kolkata');
  const busyDate1 = addCalendarDays(todayIst, 7);
  const busyDate2 = addCalendarDays(todayIst, 8);

  await InventoryAllocationModel.findOneAndUpdate(
    { equipmentId: pagoda._id, allocationDate: busyDate1 },
    { $set: { vendorId: v1._id, confirmedQuantity: 10, heldQuantity: 2 } },
    { upsert: true },
  );
  await InventoryAllocationModel.findOneAndUpdate(
    { equipmentId: pagoda._id, allocationDate: busyDate2 },
    { $set: { vendorId: v1._id, confirmedQuantity: 10, heldQuantity: 2 } },
    { upsert: true },
  );

  // Sample active hold matching those 2 units so availability reflects active holds
  const devCustomer = await UserModel.findOneAndUpdate(
    { email: 'dev.customer@tentkart.local' },
    {
      $set: {
        fullName: 'Dev Sample Customer [DEV]',
        phone: '9900011099',
        passwordHash: demoPasswordHash,
        role: 'CUSTOMER',
        isActive: true,
      },
    },
    { upsert: true, new: true },
  );

  await InventoryHoldModel.deleteMany({ customerId: devCustomer._id });
  await InventoryHoldModel.create({
    customerId: devCustomer._id,
    vendorId: v1._id,
    vendorTimezone: 'Asia/Kolkata',
    eventStartDate: busyDate1,
    eventEndDate: busyDate2,
    allocatedItems: [
      {
        equipmentId: pagoda._id,
        aggregatedQuantity: 2,
        setupBufferDays: 1,
        pickupBufferDays: 1,
        allocationStartDate: busyDate1,
        allocationEndDate: busyDate2,
        allocationDates: [busyDate1, busyDate2],
      },
    ],
    status: 'ACTIVE',
    inventoryState: 'HELD',
    expiresAt: new Date(Date.now() + 30 * 60 * 1000),
  });

  console.log('✅ [DEV-ONLY SEED] TentKart development marketplace seeded cleanly.');
}

if (require.main === module) {
  seedDevelopmentMarketplace()
    .then(async () => {
      await disconnectDatabase();
      process.exit(0);
    })
    .catch(async (err) => {
      console.error('❌ [DEV-ONLY SEED] Failed:', err);
      await disconnectDatabase();
      process.exit(1);
    });
}
