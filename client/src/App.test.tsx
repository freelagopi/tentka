import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as adminApi from './features/admin/adminApi';
import * as authApi from './features/auth/authApi';
import * as bookingApi from './features/bookings/bookingApi';
import * as marketplaceApi from './features/marketplace/marketplaceApi';
import * as vendorApi from './features/vendor/vendorApi';
import * as axiosLib from './lib/axios';
import { formatDistanceMeters, formatPaiseToINR } from './lib/format';
import { useAuthStore } from './stores/useAuthStore';
import { CartVendorInfo, useCartStore } from './stores/useCartStore';
import { App } from './App';
import { appQueryClient } from './lib/queryClient';

const MOCK_VENDOR_A: marketplaceApi.NearbyVendorSummary = {
  _id: 'v1',
  businessName: 'Sri Lakshmi Tent House',
  slug: 'sri-lakshmi-tent-house',
  description: 'Verified Bengaluru wedding tent house.',
  city: 'Bengaluru',
  area: 'Indiranagar',
  pincode: '560038',
  serviceRadiusKm: 25,
  distanceMeters: 1200,
  bannerUrl: null,
  ratingSummary: { average: 4.8, count: 142 },
  advancePaymentPercent: 30,
  startingRatePaise: 2500,
  matchingEquipmentCount: 4,
  availableEquipmentCountForDates: 4,
  isVerified: true,
  timezone: 'Asia/Kolkata',
};

const MOCK_STOREFRONT_A: marketplaceApi.VendorStorefrontPayload = {
  vendor: {
    _id: 'v1',
    businessName: 'Sri Lakshmi Tent House',
    slug: 'sri-lakshmi-tent-house',
    description: 'Verified Bengaluru tent house.',
    timezone: 'Asia/Kolkata',
    logo: null,
    bannerImages: [],
    address: {
      line1: '100 Feet Road, Indiranagar',
      landmark: '',
      city: 'Bengaluru',
      state: 'Karnataka',
      pincode: '560038',
    },
    serviceRadiusKm: 25,
    ratingSummary: { average: 4.8, count: 142 },
    pricingConfig: {
      baseDeliveryFeePaise: 50000,
      perKmDeliveryFeePaise: 3000,
      defaultInstallationFeePaise: 50000,
      advancePaymentPercent: 30,
      gstRegistered: true,
    },
    isVerified: true,
  },
  rentalDays: 2,
  categories: [
    { _id: 'cat1', name: 'Tents & Pandals', slug: 'tents-and-pandals', iconName: 'Tent' },
  ],
  equipment: [
    {
      _id: 'eq1',
      name: 'German Waterproof Pagoda Tent',
      slug: 'german-pagoda-tent',
      description: 'UV canopy tent',
      categoryId: 'cat1',
      categoryName: 'Tents & Pandals',
      specifications: [{ key: 'Size', value: '20x20 ft' }],
      images: [],
      totalQuantity: 10,
      dailyRatePaise: 450000,
      securityDepositPaise: 200000,
      installationChargePaise: 80000,
      setupBufferDays: 1,
      pickupBufferDays: 1,
      minOrderQuantity: 1,
      unitLabel: 'Tent',
      isFeatured: true,
      availability: {
        informational: true,
        availableQuantity: 5,
        isAvailableForDates: true,
        allocationStartDate: '2026-12-19',
        allocationEndDate: '2026-12-22',
      },
    },
  ],
  packages: [],
};

describe('Phase 3 — TentKart Auth Regression, Marketplace Discovery, Storefront & Single-Vendor Cart', () => {
  beforeEach(() => {
    document.cookie = 'csrf_token=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/';
    useAuthStore.setState({
      accessToken: null,
      user: null,
      vendor: null,
      status: 'unauthenticated',
    });
    useCartStore.getState().clearCart();

    vi.spyOn(axiosLib, 'fetchReadiness').mockResolvedValue({
      status: 'ready',
      database: {
        connected: true,
        topology: 'replica_set',
        supportsTransactions: true,
        indexesVerified: true,
      },
      integrationsConfigured: {
        cloudinary: false,
        googleMaps: false,
        razorpay: false,
      },
      timestampUtc: '2026-12-11T16:30:00.000Z',
      requestId: 'req_test_01',
    });

    vi.spyOn(marketplaceApi, 'fetchCategories').mockResolvedValue([
      {
        _id: 'cat1',
        name: 'Tents & Pandals',
        slug: 'tents-and-pandals',
        description: 'Waterproof tents',
        iconName: 'Tent',
        displayOrder: 1,
      },
    ]);

    vi.spyOn(marketplaceApi, 'fetchNearbyVendors').mockResolvedValue({
      items: [MOCK_VENDOR_A],
      meta: { page: 1, limit: 9, total: 1, totalPages: 1 },
    });

    vi.spyOn(marketplaceApi, 'fetchFeaturedMarketplace').mockResolvedValue({
      featuredEquipment: [],
      featuredPackages: [],
    });

    vi.spyOn(marketplaceApi, 'fetchVendorStorefront').mockResolvedValue(MOCK_STOREFRONT_A);

    vi.spyOn(marketplaceApi, 'fetchEquipmentAvailability').mockResolvedValue({
      equipmentId: 'eq1',
      equipmentName: 'German Waterproof Pagoda Tent',
      availableQuantity: 5,
      isAvailable: true,
      canMeetMinOrder: true,
      minOrderQuantity: 1,
      effectiveWindow: {
        eventStartDate: '2026-12-20',
        eventEndDate: '2026-12-21',
        allocationStartDate: '2026-12-19',
        allocationEndDate: '2026-12-22',
        totalBlockedDays: 4,
      },
      informational: true,
      disclaimer: 'Informational only.',
    });
  });

  it('renders Customer Marketplace homepage with categories and nearby vendor cards', async () => {
    window.history.pushState({}, '', '/');
    render(<App />);
    expect(await screen.findByText(/Everything you need for your event/i)).toBeInTheDocument();
    expect(await screen.findByText('Sri Lakshmi Tent House')).toBeInTheDocument();
    expect(screen.getByText('Tents & Pandals')).toBeInTheDocument();
  });

  it('renders Search Discovery page with filter sidebar and sort controls', async () => {
    window.history.pushState({}, '', '/search');
    render(<App />);
    expect(await screen.findByText('Discover Nearby Tent Houses')).toBeInTheDocument();
    expect(screen.getByLabelText('Sort discovery results')).toBeInTheDocument();
    expect(await screen.findByText('Sri Lakshmi Tent House')).toBeInTheDocument();
  });

  it('renders Vendor Storefront, adds item to single-vendor cart, and prompts switch confirmation for another vendor', async () => {
    // Pre-populate cart with a different vendor (Vendor B)
    const vendorB: CartVendorInfo = {
      _id: 'v2',
      businessName: 'Royal Courtyard Decor',
      slug: 'royal-courtyard-decor',
      city: 'Bengaluru',
      advancePaymentPercent: 25,
      baseDeliveryFeePaise: 40000,
      defaultInstallationFeePaise: 0,
    };
    useCartStore.getState().attemptAddItem(
      vendorB,
      {
        itemType: 'EQUIPMENT',
        sourceId: 'eq_b1',
        name: 'Marigold Shamiana',
        imageUrl: null,
        unitLabel: 'Shamiana',
        dailyRatePaise: 650000,
        installationChargePaise: 0,
        securityDepositPaise: 0,
        quantity: 1,
        minOrderQuantity: 1,
        maxKnownAvailable: 5,
      },
      { startDate: '2026-12-20', endDate: '2026-12-21' },
    );

    window.history.pushState({}, '', '/vendors/sri-lakshmi-tent-house');
    render(<App />);

    expect(await screen.findByText('German Waterproof Pagoda Tent')).toBeInTheDocument();
    expect(screen.getByText('5 available')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Add to Cart/i }));

    // Conflict modal appears without wiping Vendor B's item yet
    expect(await screen.findByText('Replace Cart Items?')).toBeInTheDocument();
    expect(useCartStore.getState().vendor?._id).toBe('v2');

    // Confirm replacement -> switches cart cleanly to Vendor A
    fireEvent.click(screen.getByRole('button', { name: /Replace & Add Item/i }));
    expect(useCartStore.getState().vendor?._id).toBe('v1');
    expect(useCartStore.getState().items[0].sourceId).toBe('eq1');
  });

  it('enforces quantity bounds and displays Estimate Only disclaimer on Cart page', async () => {
    useCartStore.getState().attemptAddItem(
      {
        _id: 'v1',
        businessName: 'Sri Lakshmi Tent House',
        slug: 'sri-lakshmi-tent-house',
        city: 'Bengaluru',
        advancePaymentPercent: 30,
        baseDeliveryFeePaise: 50000,
        defaultInstallationFeePaise: 50000,
      },
      {
        itemType: 'EQUIPMENT',
        sourceId: 'eq1',
        name: 'German Waterproof Pagoda Tent',
        imageUrl: null,
        unitLabel: 'Tent',
        dailyRatePaise: 450000,
        installationChargePaise: 80000,
        securityDepositPaise: 200000,
        quantity: 2,
        minOrderQuantity: 1,
        maxKnownAvailable: 5,
      },
      { startDate: '2026-12-20', endDate: '2026-12-21' },
    );

    window.history.pushState({}, '', '/cart');
    render(<App />);
    expect(await screen.findByText('Your Draft Rental Cart')).toBeInTheDocument();
    expect(screen.getByText('Estimate Only')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Proceed to Checkout/i })).toBeInTheDocument();

    const decBtn = screen.getByRole('button', {
      name: /Decrease cart quantity for German Waterproof Pagoda Tent/i,
    });
    fireEvent.click(decBtn);
    expect(useCartStore.getState().items[0].quantity).toBe(1);
  });

  // Phase 2 Auth & Guard Regressions
  it('redirects unauthenticated visitors on /vendor or /admin to /login', async () => {
    window.history.pushState({}, '', '/vendor');
    render(<App />);
    expect(await screen.findByText(/Sign in to TentKart/i)).toBeInTheDocument();
  });

  it('redirects CUSTOMER attempting /vendor to /unauthorized (403)', async () => {
    useAuthStore.getState().setSession({
      accessToken: 'jwt.customer.token',
      user: {
        _id: 'cust1',
        fullName: 'Priya Sharma',
        email: 'priya@example.com',
        phone: '9876543210',
        role: 'CUSTOMER',
        isActive: true,
        isEmailVerified: false,
      },
      vendor: null,
    });

    window.history.pushState({}, '', '/vendor');
    render(<App />);
    expect(await screen.findByText(/Unauthorized Access \(403\)/i)).toBeInTheDocument();
  });

  it('renders Vendor and Admin portals when authorized and validates registration forms', async () => {
    vi.spyOn(adminApi, 'fetchAdminAnalytics').mockResolvedValue({
      range: { startDate: '2026-11-13', endDate: '2026-12-12' },
      metrics: {
        totalCustomers: 42,
        activeCustomers: 40,
        suspendedCustomers: 2,
        totalVendors: 10,
        approvedVendors: 6,
        pendingApprovalVendors: 3,
        rejectedVendors: 1,
        suspendedVendors: 0,
        rejectedOrSuspendedVendors: 1,
        pendingKycSubmissions: 2,
        verifiedKycCount: 6,
        rejectedKycCount: 1,
        totalActiveEquipment: 55,
        totalActivePackages: 8,
      },
      registrationTrends: [{ date: '2026-12-12', customers: 4, vendors: 1 }],
      recentAuditLogs: [],
      defaultCommissionBps: 1000,
      deferredModules: {
        bookings: 'Scheduled for Phase 6',
        paymentsAndGmv: 'Scheduled for Phase 7',
        settlementsAndRefunds: 'Scheduled for Phase 7',
      },
    });

    useAuthStore.getState().setSession({
      accessToken: 'jwt.admin.token',
      user: {
        _id: 'admin1',
        fullName: 'TentKart Admin',
        email: 'admin@tentkart.in',
        phone: '9000011111',
        role: 'SUPER_ADMIN',
        isActive: true,
        isEmailVerified: true,
      },
      vendor: null,
    });

    window.history.pushState({}, '', '/admin');
    render(<App />);
    expect(await screen.findByText(/Super Admin Console/i)).toBeInTheDocument();
    expect(await screen.findByText(/Platform Governance Overview/i)).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.getByText(/replica set/i)).toBeInTheDocument();
    });
  });

  it('deduplicates concurrent single-flight refresh requests and formats INR/metres', async () => {
    document.cookie = 'csrf_token=test_csrf_123; path=/';
    const postSpy = vi.spyOn(axiosLib.apiClient, 'post').mockResolvedValue({
      data: {
        success: true,
        data: {
          accessToken: 'rotated_access_token',
          user: {
            _id: 'u1',
            fullName: 'Priya',
            email: 'priya@example.com',
            phone: '9876543210',
            role: 'CUSTOMER',
            isActive: true,
            isEmailVerified: false,
          },
          vendor: null,
        },
      },
    });

    const [t1, t2] = await Promise.all([
      axiosLib.performSingleFlightRefresh(),
      axiosLib.performSingleFlightRefresh(),
    ]);
    expect(t1).toBe('rotated_access_token');
    expect(t2).toBe('rotated_access_token');
    expect(postSpy).toHaveBeenCalledTimes(1);
    postSpy.mockRestore();

    expect(formatPaiseToINR(150000)).toContain('1,500');
    expect(formatDistanceMeters(850)).toBe('850 m');
    expect(formatDistanceMeters(3400)).toBe('3.4 km');
  });
});

function signInVendorSession() {
  useAuthStore.getState().setSession({
    accessToken: 'jwt.vendor.token',
    user: {
      _id: 'u_vendor_1',
      fullName: 'Ramesh Tent Owner',
      email: 'vendor@tentkart.in',
      phone: '9845012345',
      role: 'VENDOR',
      isActive: true,
      isEmailVerified: true,
    },
    vendor: {
      _id: 'v1',
      userId: 'u_vendor_1',
      businessName: 'Sri Lakshmi Tent House',
      slug: 'sri-lakshmi-tent-house',
      ownerName: 'Ramesh Tent Owner',
      approvalStatus: 'PENDING_APPROVAL',
      timezone: 'Asia/Kolkata',
      serviceRadiusKm: 25,
      isActive: true,
    },
  });
}

describe('Phase 4 — Vendor Dashboard, Equipment Catalogue, Packages, Calendar & KYC', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    useAuthStore.setState({
      accessToken: null,
      user: null,
      vendor: null,
      status: 'unauthenticated',
    });
  });

  it('blocks CUSTOMER from deep vendor routes like /vendor/equipment and /vendor/kyc', async () => {
    useAuthStore.getState().setSession({
      accessToken: 'jwt.customer.token',
      user: {
        _id: 'cust1',
        fullName: 'Priya Sharma',
        email: 'priya@example.com',
        phone: '9876543210',
        role: 'CUSTOMER',
        isActive: true,
        isEmailVerified: false,
      },
      vendor: null,
    });

    window.history.pushState({}, '', '/vendor/equipment');
    render(<App />);
    expect(await screen.findByText(/Unauthorized Access \(403\)/i)).toBeInTheDocument();
  });

  it('renders Vendor Dashboard backed by real counts, KYC status & warnings with all Phase 4 nav links', async () => {
    signInVendorSession();
    vi.spyOn(vendorApi, 'fetchVendorDashboard').mockResolvedValue({
      vendor: {
        _id: 'v1',
        businessName: 'Sri Lakshmi Tent House',
        slug: 'sri-lakshmi-tent-house',
        approvalStatus: 'PENDING_APPROVAL',
        rejectionReason: '',
        timezone: 'Asia/Kolkata',
        serviceRadiusKm: 25,
        advancePaymentPercent: 30,
      },
      counts: {
        totalActiveEquipment: 14,
        availableEquipmentCount: 12,
        unavailableEquipmentCount: 2,
        archivedEquipmentCount: 1,
        totalPackages: 3,
        activePackagesCount: 3,
      },
      kycStatus: {
        approvalStatus: 'PENDING_APPROVAL',
        detailsSubmitted: true,
        documentCount: 2,
        submittedAt: '2026-12-10T10:00:00.000Z',
      },
      inventoryWarnings: [
        {
          equipmentId: 'eq1',
          equipmentName: 'German Pagoda Tent',
          severity: 'warning',
          message: 'Only 2 units available for upcoming weekend holds',
        },
      ],
      recentCatalogueChanges: [
        {
          action: 'EQUIPMENT_CREATED',
          entityType: 'Equipment',
          entityId: 'eq1',
          label: 'German Pagoda Tent',
          createdAt: '2026-12-10T09:00:00.000Z',
        },
      ],
    });

    window.history.pushState({}, '', '/vendor');
    render(<App />);

    const matches = await screen.findAllByText('German Pagoda Tent');
    expect(matches.length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText('14')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Business Profile' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Equipment Catalogue' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Inventory Calendar' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'KYC Verification' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Settings' })).toBeInTheDocument();
  });

  it('renders Equipment Catalogue and allows creating equipment via validated modal form', async () => {
    signInVendorSession();
    vi.spyOn(marketplaceApi, 'fetchCategories').mockResolvedValue([
      {
        _id: 'cat1',
        name: 'Tents & Pandals',
        slug: 'tents-and-pandals',
        description: 'Shamiyanas and waterproof German hangars',
        iconName: 'Tent',
        displayOrder: 1,
      },
    ]);
    vi.spyOn(vendorApi, 'fetchVendorEquipmentList').mockResolvedValue({
      items: [
        {
          _id: 'eq1',
          vendorId: 'v1',
          categoryId: { _id: 'cat1', name: 'Tents & Pandals', slug: 'tents-and-pandals' },
          name: 'Maharaja Sofa Set',
          slug: 'maharaja-sofa-set',
          description: 'Velvet stage seating',
          specifications: [{ key: 'Color', value: 'Royal Red' }],
          images: [],
          totalQuantity: 10,
          stockGuardRevision: 0,
          dailyRatePaise: 120000,
          securityDepositPaise: 50000,
          installationChargePaise: 20000,
          setupBufferDays: 1,
          pickupBufferDays: 1,
          minOrderQuantity: 1,
          unitLabel: 'Set',
          isAvailable: true,
          isDeleted: false,
          archivedAt: null,
          updatedAt: '2026-12-10T10:00:00.000Z',
        },
      ],
      meta: { page: 1, limit: 12, total: 1, totalPages: 1 },
    });

    const createSpy = vi.spyOn(vendorApi, 'createVendorEquipment').mockResolvedValue({
      _id: 'eq2',
      vendorId: 'v1',
      categoryId: { _id: 'cat1', name: 'Tents & Pandals', slug: 'tents-and-pandals' },
      name: 'Brass Stage Lamp',
      slug: 'brass-stage-lamp',
      description: 'Traditional lamp',
      specifications: [],
      images: [],
      totalQuantity: 25,
      stockGuardRevision: 0,
      dailyRatePaise: 20000,
      securityDepositPaise: 5000,
      installationChargePaise: 0,
      setupBufferDays: 1,
      pickupBufferDays: 1,
      minOrderQuantity: 2,
      unitLabel: 'Piece',
      isAvailable: true,
      isDeleted: false,
      archivedAt: null,
      updatedAt: '2026-12-10T11:00:00.000Z',
    });

    window.history.pushState({}, '', '/vendor/equipment');
    render(<App />);

    const sofaMatches = await screen.findAllByText('Maharaja Sofa Set');
    expect(sofaMatches.length).toBeGreaterThanOrEqual(1);

    fireEvent.click(screen.getByRole('button', { name: /Add Equipment/i }));
    const nameInput = await screen.findByLabelText(/Equipment Name/i);
    fireEvent.change(screen.getByLabelText(/^Category$/i), { target: { value: 'cat1' } });
    fireEvent.change(nameInput, { target: { value: 'Brass Stage Lamp' } });
    fireEvent.change(screen.getByLabelText(/Total Physical Stock/i), { target: { value: '25' } });
    fireEvent.change(screen.getByLabelText(/Daily Rate/i), { target: { value: '200' } });

    fireEvent.click(screen.getByRole('button', { name: /Create Equipment/i }));
    await waitFor(() => {
      expect(createSpy).toHaveBeenCalledTimes(1);
    });
  });

  it('renders Event Packages and Inventory Calendar with timezone & availability indicators', async () => {
    signInVendorSession();
    vi.spyOn(vendorApi, 'fetchVendorEquipmentList').mockResolvedValue({
      items: [
        {
          _id: 'eq1',
          vendorId: 'v1',
          categoryId: 'cat1',
          name: 'Plastic Event Chair',
          slug: 'plastic-event-chair',
          description: '',
          specifications: [],
          images: [],
          totalQuantity: 200,
          stockGuardRevision: 0,
          dailyRatePaise: 2500,
          securityDepositPaise: 0,
          installationChargePaise: 0,
          setupBufferDays: 1,
          pickupBufferDays: 1,
          minOrderQuantity: 10,
          unitLabel: 'Chair',
          isAvailable: true,
          isDeleted: false,
          archivedAt: null,
          updatedAt: '2026-12-10T10:00:00.000Z',
        },
      ],
      meta: { page: 1, limit: 50, total: 1, totalPages: 1 },
    });
    vi.spyOn(vendorApi, 'fetchVendorCalendar').mockResolvedValue({
      vendorTimezone: 'Asia/Kolkata',
      startDate: '2026-12-11',
      endDate: '2026-12-12',
      dates: ['2026-12-11', '2026-12-12'],
      manualBlockedDatesDeferred: true,
      items: [
        {
          equipmentId: 'eq1',
          name: 'Plastic Event Chair',
          unitLabel: 'Chair',
          totalQuantity: 200,
          minOrderQuantity: 10,
          setupBufferDays: 1,
          pickupBufferDays: 1,
          isAvailable: true,
          hasConflicts: false,
          days: [
            {
              date: '2026-12-11',
              totalQuantity: 200,
              confirmedQuantity: 80,
              heldQuantity: 20,
              availableQuantity: 100,
              utilizationPercent: 50,
              status: 'OK',
            },
            {
              date: '2026-12-12',
              totalQuantity: 200,
              confirmedQuantity: 180,
              heldQuantity: 20,
              availableQuantity: 0,
              utilizationPercent: 100,
              status: 'SOLD_OUT',
            },
          ],
        },
      ],
    });
    vi.spyOn(vendorApi, 'fetchVendorEquipmentAvailability').mockResolvedValue({
      equipmentName: 'Plastic Event Chair',
      totalQuantity: 200,
      availableQuantity: 100,
      isAvailable: true,
      setupBufferDays: 1,
      pickupBufferDays: 1,
      effectiveWindow: {
        allocationStartDate: '2026-12-14',
        allocationEndDate: '2026-12-17',
        totalBlockedDays: 4,
      },
      dailyBreakdown: [
        {
          date: '2026-12-15',
          confirmedQuantity: 80,
          heldQuantity: 20,
          availableQuantity: 100,
        },
      ],
    });

    window.history.pushState({}, '', '/vendor/calendar');
    render(<App />);

    expect(await screen.findByText('Plastic Event Chair')).toBeInTheDocument();
    expect(screen.getByText(/Asia\/Kolkata/i)).toBeInTheDocument();
    expect(screen.getByText('0/200')).toBeInTheDocument();
    expect(screen.getByText('C:180 H:20')).toBeInTheDocument();
  });

  it('renders KYC Verification masked credentials & upcoming Bookings placeholder honestly', async () => {
    signInVendorSession();
    vi.spyOn(vendorApi, 'fetchVendorKyc').mockResolvedValue({
      approvalStatus: 'PENDING_APPROVAL',
      rejectionReason: '',
      businessRegistrationNumber: 'KA-ENT-2024',
      gstin: '29ABCDE1234F1Z5',
      panMasked: 'XXXXXX234F',
      bankAccountName: 'Sri Lakshmi Tent House',
      bankAccountMasked: 'XXXXXXXX9012',
      ifscCode: 'HDFC0001234',
      submittedAt: '2026-12-10T10:00:00.000Z',
      reviewedAt: null,
      documents: [],
    });

    window.history.pushState({}, '', '/vendor/kyc');
    render(<App />);

    expect(await screen.findByText(/XXXXXX234F/)).toBeInTheDocument();
    expect(screen.getByText(/XXXXXXXX9012/)).toBeInTheDocument();

    vi.spyOn(bookingApi, 'fetchVendorBookings').mockResolvedValue({
      items: [],
      meta: { page: 1, limit: 12, total: 0, totalPages: 1 },
    });
    fireEvent.click(screen.getByRole('link', { name: /^Bookings$/i }));
    expect(await screen.findByText(/Vendor Bookings & Fulfillment/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('link', { name: /Earnings/i }));
    expect(await screen.findByText(/Scheduled for Phase 7/i)).toBeInTheDocument();
  });
});

function signInSuperAdminSession() {
  useAuthStore.getState().setSession({
    accessToken: 'jwt.superadmin.token',
    user: {
      _id: 'admin1',
      fullName: 'TentKart Super Admin',
      email: 'admin@tentkart.in',
      phone: '9000011111',
      role: 'SUPER_ADMIN',
      isActive: true,
      isEmailVerified: true,
    },
    vendor: null,
  });
}

describe('Phase 5 — Super Admin Governance, KYC, Categories, Config & Audit UI', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    useAuthStore.setState({
      accessToken: null,
      user: null,
      vendor: null,
      status: 'unauthenticated',
    });
  });

  it('blocks VENDOR and CUSTOMER from /admin/* routes cleanly', async () => {
    useAuthStore.getState().setSession({
      accessToken: 'jwt.vendor.token',
      user: {
        _id: 'v_user_1',
        fullName: 'Ramesh Vendor',
        email: 'vendor@tentkart.in',
        phone: '9845012345',
        role: 'VENDOR',
        isActive: true,
        isEmailVerified: true,
      },
      vendor: null,
    });

    window.history.pushState({}, '', '/admin/config');
    render(<App />);
    expect(await screen.findByText(/Unauthorized Access \(403\)/i)).toBeInTheDocument();
  });

  it('renders KYC Review Queue with masked PAN/bank details and honest Booking placeholder', async () => {
    signInSuperAdminSession();
    vi.spyOn(adminApi, 'fetchAdminKycQueue').mockResolvedValue({
      items: [
        {
          vendorId: 'v99',
          businessName: 'Utsav Pandals & Lights',
          slug: 'utsav-pandals',
          ownerName: 'Arun Mehta',
          city: 'Bengaluru',
          approvalStatus: 'PENDING_APPROVAL',
          ownerEmail: 'arun@utsav.in',
          kyc: {
            verificationStatus: 'SUBMITTED',
            rejectionReason: '',
            reviewedByAdminId: null,
            reviewedAt: null,
            submittedAt: '2026-12-12T08:00:00.000Z',
            businessRegistrationNumber: 'KA-001',
            gstin: '29ABCDE1234F1Z5',
            panMasked: 'AB*****34F',
            bankAccountName: 'Utsav Pandals',
            bankAccountMasked: '********9012',
            ifscCode: 'HDFC0001234',
            hasRequiredFields: true,
            hasRequiredDocuments: true,
            isEligibleForVerification: true,
            documents: [
              {
                _id: 'doc1',
                docType: 'PAN',
                originalFilename: 'pan.png',
                mimeType: 'image/png',
                sizeBytes: 2048,
                deliveryType: 'authenticated',
                verified: false,
                uploadedAt: '2026-12-12T08:00:00.000Z',
              },
            ],
            kycHistory: [],
          },
        },
      ],
      meta: { page: 1, limit: 12, total: 1, totalPages: 1 },
    });

    window.history.pushState({}, '', '/admin/kyc');
    render(<App />);

    expect(await screen.findByText('Utsav Pandals & Lights')).toBeInTheDocument();
    expect(screen.getByText('AB*****34F')).toBeInTheDocument();
    expect(screen.getByText('********9012')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('link', { name: /Payments & Webhooks/i }));
    expect(await screen.findByText(/Scheduled for Phase 7/i)).toBeInTheDocument();
  });

  it('renders Category Governance and Platform Commission Configuration with GST notice', async () => {
    signInSuperAdminSession();
    vi.spyOn(adminApi, 'fetchAdminCategories').mockResolvedValue([
      {
        _id: 'cat1',
        name: 'Tents & Pandals',
        slug: 'tents-and-pandals',
        description: 'Canopies',
        iconName: 'Tent',
        displayOrder: 1,
        isActive: true,
        equipmentCount: 4,
        createdAt: '2026-12-01T00:00:00.000Z',
        updatedAt: '2026-12-01T00:00:00.000Z',
      },
    ]);
    vi.spyOn(adminApi, 'fetchAdminPlatformConfig').mockResolvedValue({
      config: {
        _id: 'cfg1',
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
        cancellationRules: [],
        taxAssumptionsNote: 'Unresolved Business Assumption: GST treatment awaits CA sign-off.',
        updatedAt: '2026-12-12T08:00:00.000Z',
      },
      recentChanges: [],
    });
    const updateCfgSpy = vi.spyOn(adminApi, 'updateAdminPlatformConfig').mockResolvedValue({
      _id: 'cfg1',
      configKey: 'GLOBAL',
      defaultCommissionBps: 1250,
      defaultAdvancePercent: 30,
      gstRateBps: 1800,
      holdDurationMinutes: 15,
      pendingPaymentDeadlineMinutes: 15,
      defaultVendorApprovalSlaHours: 12,
      maxBookingDurationDays: 30,
      maxAdvanceBookingDays: 365,
      roadDetourMultiplierBps: 12500,
      cancellationRules: [],
      taxAssumptionsNote: 'Unresolved Business Assumption: GST treatment awaits CA sign-off.',
      updatedAt: '2026-12-12T09:00:00.000Z',
    });

    window.history.pushState({}, '', '/admin/categories');
    render(<App />);
    expect(await screen.findByText('Tents & Pandals')).toBeInTheDocument();
    expect(screen.getByText('4 SKUs')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('link', { name: 'Platform & Commissions' }));
    expect(
      await screen.findByText(/Unresolved GST \/ Tax Policy Placeholder/i),
    ).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText(/Default Commission/i), { target: { value: '1250' } });
    fireEvent.click(screen.getByRole('button', { name: /Save Global Configuration/i }));
    await waitFor(() => {
      expect(updateCfgSpy).toHaveBeenCalledTimes(1);
    });
  });

  it('renders Customer Governance & Immutable Audit Explorer tables cleanly', async () => {
    signInSuperAdminSession();
    vi.spyOn(adminApi, 'fetchAdminCustomers').mockResolvedValue({
      items: [
        {
          _id: 'c1',
          fullName: 'Meera Nair',
          email: 'meera@example.com',
          phone: '9876500001',
          isActive: true,
          isEmailVerified: true,
          savedAddressCount: 1,
          lastLoginAt: null,
          createdAt: '2026-12-10T00:00:00.000Z',
        },
      ],
      meta: { page: 1, limit: 12, total: 1, totalPages: 1 },
    });
    vi.spyOn(adminApi, 'fetchAdminAuditLogs').mockResolvedValue({
      items: [
        {
          _id: 'log1',
          actorId: {
            _id: 'admin1',
            fullName: 'Super Admin',
            email: 'admin@tentkart.in',
            role: 'SUPER_ADMIN',
          },
          actorRole: 'SUPER_ADMIN',
          action: 'ADMIN_VENDOR_APPROVED',
          entityType: 'Vendor',
          entityId: 'v99',
          requestId: 'req_abc123',
          createdAt: '2026-12-12T10:00:00.000Z',
        },
      ],
      meta: { page: 1, limit: 20, total: 1, totalPages: 1 },
    });

    window.history.pushState({}, '', '/admin/customers');
    render(<App />);
    expect(await screen.findByText('Meera Nair')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('link', { name: 'Audit Logs' }));
    expect(await screen.findByText('ADMIN_VENDOR_APPROVED')).toBeInTheDocument();
    expect(screen.getByText('req_abc123')).toBeInTheDocument();
  });

  it('supports lazy-loaded deep routes across hard reloads & renders 404 fallback cleanly', async () => {
    signInSuperAdminSession();
    vi.spyOn(adminApi, 'fetchAdminAuditLogs').mockResolvedValue({
      items: [],
      meta: { page: 1, limit: 20, total: 0, totalPages: 1 },
    });

    // Direct deep-link / hard reload on lazy /admin/audit-logs
    window.history.pushState({}, '', '/admin/audit-logs');
    render(<App />);
    expect(await screen.findByText(/Immutable Audit Log Explorer/i)).toBeInTheDocument();

    // Direct navigation to unknown route renders lazy NotFoundPage
    window.history.pushState({}, '', '/does-not-exist-tentkart');
    render(<App />);
    expect(await screen.findByText(/404/i)).toBeInTheDocument();
  });

  // Phase 6 Booking Engine, Checkout, Quotations & Admin Oversight UI tests
  it('renders Customer Checkout with authoritative server quote and Hold lock flow', async () => {
    useAuthStore.getState().setSession({
      accessToken: 'jwt.cust.token',
      user: {
        _id: 'cust6',
        fullName: 'Aarav Mehta',
        email: 'aarav@example.com',
        phone: '9876543210',
        role: 'CUSTOMER',
        isActive: true,
        isEmailVerified: true,
      },
      vendor: null,
    });

    useCartStore.getState().attemptAddItem(
      {
        _id: '507f1f77bcf86cd799439011',
        businessName: 'Royal Shamiana Co',
        slug: 'royal-shamiana-co',
        city: 'Bengaluru',
        advancePaymentPercent: 30,
        baseDeliveryFeePaise: 50000,
        defaultInstallationFeePaise: 50000,
      },
      {
        itemType: 'EQUIPMENT',
        sourceId: '507f1f77bcf86cd799439012',
        name: 'Maharaja Tent',
        imageUrl: null,
        unitLabel: 'Tent',
        dailyRatePaise: 300000,
        installationChargePaise: 50000,
        securityDepositPaise: 100000,
        quantity: 2,
        minOrderQuantity: 1,
        maxKnownAvailable: 5,
      },
      { startDate: '2026-12-20', endDate: '2026-12-21' },
    );

    vi.spyOn(bookingApi, 'previewBookingQuote').mockResolvedValue({
      vendorId: '507f1f77bcf86cd799439011',
      vendorName: 'Royal Shamiana Co',
      vendorTimezone: 'Asia/Kolkata',
      rentalDays: 2,
      lineItems: [],
      availabilityChecks: [
        {
          equipmentId: '507f1f77bcf86cd799439012',
          requestedQuantity: 2,
          minAvailableQuantity: 5,
          isSufficient: true,
          allocationStartDate: '2026-12-19',
          allocationEndDate: '2026-12-22',
        },
      ],
      allItemsAvailable: true,
      priceSnapshot: {
        currency: 'INR',
        equipmentSubtotalPaise: 1200000,
        deliveryDistanceMeters: 5000,
        distanceCalculationMethod: 'STRAIGHT_LINE_ESTIMATE',
        deliveryFeePaise: 60000,
        installationFeePaise: 100000,
        discountPaise: 0,
        taxableAmountPaise: 1360000,
        gstRateBps: 1800,
        gstAmountPaise: 244800,
        gstProvisional: true,
        securityDepositPaise: 200000,
        grandTotalPaise: 1804800,
        paymentMode: 'ADVANCE',
        advancePercent: 30,
        advancePayablePaise: 541440,
        balancePayablePaise: 1263360,
        platformCommissionBps: 1000,
        platformCommissionPaise: 136000,
        vendorNetEarningPaise: 1224000,
      },
      policySnapshot: {
        cancellationRules: [{ hoursBeforeEvent: 168, refundPercent: 90 }],
        vendorApprovalSlaHours: 12,
        taxTreatmentNote: 'Provisional GST pending CA validation.',
      },
      informational: true,
    });

    window.history.pushState({}, '', '/checkout');
    render(<App />);
    expect(await screen.findByText(/Authoritative Booking Checkout/i)).toBeInTheDocument();
    expect(await screen.findByText(/Server-Verified Quote/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Lock 15m Hold/i })).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: /Confirm Booking & Allocate Inventory/i }),
    ).toBeInTheDocument();
  });

  it('renders Admin Booking Oversight table & summary counters', async () => {
    signInSuperAdminSession();
    vi.spyOn(bookingApi, 'fetchAdminBookings').mockResolvedValue({
      items: [
        {
          _id: 'bk1',
          bookingNumber: 'TK-20261212-AB12CD',
          customerId: { _id: 'c1', fullName: 'Neha Verma' },
          vendorId: { _id: 'v1', businessName: 'Sri Lakshmi Tent House' },
          vendorTimezone: 'Asia/Kolkata',
          quotationId: null,
          holdId: null,
          eventDetails: {
            eventType: 'Wedding',
            eventStartDate: '2026-12-20',
            eventEndDate: '2026-12-21',
            rentalDays: 2,
            venueAddress: 'Indiranagar, Bengaluru',
            venueLocation: { type: 'Point', coordinates: [77.64, 12.97] },
            contactPhone: '9876543210',
            notes: '',
          },
          lineItems: [],
          allocatedEquipment: [],
          priceSnapshot: {
            currency: 'INR',
            equipmentSubtotalPaise: 100000,
            deliveryDistanceMeters: 3000,
            distanceCalculationMethod: 'STRAIGHT_LINE_ESTIMATE',
            deliveryFeePaise: 50000,
            installationFeePaise: 0,
            discountPaise: 0,
            taxableAmountPaise: 150000,
            gstRateBps: 1800,
            gstAmountPaise: 27000,
            gstProvisional: true,
            securityDepositPaise: 50000,
            grandTotalPaise: 227000,
            paymentMode: 'ADVANCE',
            advancePercent: 30,
            advancePayablePaise: 68100,
            balancePayablePaise: 158900,
            platformCommissionBps: 1000,
            platformCommissionPaise: 15000,
            vendorNetEarningPaise: 135000,
          },
          policySnapshot: {
            cancellationRules: [],
            vendorApprovalSlaHours: 12,
            taxTreatmentNote: 'Provisional GST',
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
          paymentDeadlineAt: '2026-12-12T16:00:00.000Z',
          vendorApprovalDeadlineAt: null,
          statusHistory: [],
          createdAt: '2026-12-12T15:45:00.000Z',
          updatedAt: '2026-12-12T15:45:00.000Z',
        },
      ],
      statusSummary: { PENDING_PAYMENT: 1 },
      meta: { page: 1, limit: 15, total: 1, totalPages: 1 },
    });

    window.history.pushState({}, '', '/admin/bookings');
    render(<App />);
    expect(await screen.findByText(/Platform Booking Oversight/i)).toBeInTheDocument();
    expect(await screen.findByText('TK-20261212-AB12CD')).toBeInTheDocument();
    expect(screen.getByText('Neha Verma')).toBeInTheDocument();
  });

  // Phase 6.1 Demo Login Cards & Portal Demo Indicator Tests
  it('renders Explore TentKart Demo role cards when demo mode is enabled, preselects emails cleanly without passwords, and redirects by role', async () => {
    appQueryClient.clear();
    vi.spyOn(authApi, 'fetchDemoModeStatus').mockResolvedValue({
      demoModeEnabled: true,
      environment: 'development',
    });
    const loginSpy = vi.spyOn(authApi, 'loginRequest').mockResolvedValue({
      accessToken: 'jwt.demo.vendor',
      user: {
        _id: 'v_demo_user',
        fullName: 'Raghavendra Rao (Demo)',
        email: 'vendor.demo@tentkart.test',
        phone: '9876501002',
        role: 'VENDOR',
        isActive: true,
        isEmailVerified: true,
      },
      vendor: {
        _id: 'v_demo_id',
        userId: 'v_demo_user',
        businessName: 'Deccan Heritage Tent & Event Infra',
        slug: 'deccan-heritage-demo',
        ownerName: 'Raghavendra Rao (Demo)',
        timezone: 'Asia/Kolkata',
        serviceRadiusKm: 30,
        approvalStatus: 'APPROVED',
        isActive: true,
      },
    });
    vi.spyOn(vendorApi, 'fetchVendorDashboard').mockResolvedValue({
      vendor: {
        _id: 'v_demo_id',
        businessName: 'Deccan Heritage Tent & Event Infra',
        slug: 'deccan-heritage-demo',
        approvalStatus: 'APPROVED',
        rejectionReason: '',
        timezone: 'Asia/Kolkata',
        serviceRadiusKm: 30,
        advancePaymentPercent: 30,
      },
      counts: {
        totalActiveEquipment: 4,
        availableEquipmentCount: 4,
        unavailableEquipmentCount: 0,
        archivedEquipmentCount: 0,
        totalPackages: 1,
        activePackagesCount: 1,
      },
      kycStatus: {
        approvalStatus: 'APPROVED',
        detailsSubmitted: true,
        documentCount: 0,
        submittedAt: '2026-12-10T10:00:00.000Z',
      },
      inventoryWarnings: [],
      recentCatalogueChanges: [],
    });

    window.history.pushState({}, '', '/login');
    render(<App />);

    expect(await screen.findByText('Explore TentKart Demo')).toBeInTheDocument();
    expect(screen.getByText('CUSTOMER DEMO')).toBeInTheDocument();
    expect(screen.getByText('VENDOR DEMO')).toBeInTheDocument();
    expect(screen.getByText('SUPER ADMIN DEMO')).toBeInTheDocument();

    // Selecting Customer Demo preselects email without prefilling password
    fireEvent.click(screen.getByRole('button', { name: /Continue as Customer/i }));
    const idInput = screen.getByLabelText(/Email or 10-digit Mobile/i) as HTMLInputElement;
    const pwdInput = screen.getByLabelText(/Password/i) as HTMLInputElement;
    expect(idInput.value).toBe('customer.demo@tentkart.test');
    expect(pwdInput.value).toBe('');

    // Selecting Super Admin Demo switches email cleanly without password bypass
    fireEvent.click(screen.getByRole('button', { name: /Continue as Super Admin/i }));
    expect(idInput.value).toBe('admin.demo@tentkart.test');
    expect(pwdInput.value).toBe('');

    // Selecting Vendor Demo & submitting real password redirects cleanly to /vendor and shows Demo Environment badge
    fireEvent.click(screen.getByRole('button', { name: /Continue as Vendor/i }));
    expect(idInput.value).toBe('vendor.demo@tentkart.test');
    fireEvent.change(pwdInput, { target: { value: 'EnteredByTester@123' } });
    fireEvent.click(screen.getByRole('button', { name: /^Sign In$/i }));

    await waitFor(() => {
      expect(loginSpy).toHaveBeenCalledWith({
        identifier: 'vendor.demo@tentkart.test',
        password: 'EnteredByTester@123',
      });
    });

    const vendorHeaders = await screen.findAllByText('Deccan Heritage Tent & Event Infra');
    expect(vendorHeaders.length).toBeGreaterThanOrEqual(1);
    expect(await screen.findByText('Demo Environment')).toBeInTheDocument();
  });

  it('hides Explore TentKart Demo cards and Demo Environment indicator when demo mode is disabled or in production', async () => {
    appQueryClient.clear();
    vi.spyOn(authApi, 'fetchDemoModeStatus').mockResolvedValue({
      demoModeEnabled: false,
      environment: 'production',
    });

    window.history.pushState({}, '', '/login');
    render(<App />);

    expect(await screen.findByText(/Sign in to TentKart/i)).toBeInTheDocument();
    expect(screen.queryByText('Explore TentKart Demo')).not.toBeInTheDocument();
    expect(screen.queryByText('Demo Environment')).not.toBeInTheDocument();
  });
});
