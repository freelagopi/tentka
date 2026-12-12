import { apiClient } from '@/lib/axios';

export interface VendorDashboardData {
  vendor: {
    _id: string;
    businessName: string;
    slug: string;
    approvalStatus: 'PENDING_APPROVAL' | 'APPROVED' | 'REJECTED' | 'SUSPENDED';
    rejectionReason: string;
    timezone: string;
    serviceRadiusKm: number;
    advancePaymentPercent: number;
  };
  counts: {
    totalActiveEquipment: number;
    availableEquipmentCount: number;
    unavailableEquipmentCount: number;
    archivedEquipmentCount: number;
    totalPackages: number;
    activePackagesCount: number;
  };
  kycStatus: {
    approvalStatus: 'PENDING_APPROVAL' | 'APPROVED' | 'REJECTED' | 'SUSPENDED';
    detailsSubmitted: boolean;
    documentCount: number;
    submittedAt: string | null;
  };
  inventoryWarnings: Array<{
    equipmentId: string;
    equipmentName: string;
    severity: 'warning' | 'critical';
    message: string;
  }>;
  recentCatalogueChanges: Array<{
    action: string;
    entityType: string;
    entityId: string;
    label?: string;
    createdAt: string;
  }>;
}

export interface VendorFullProfile {
  _id: string;
  businessName: string;
  slug: string;
  ownerName: string;
  description: string;
  contactEmail?: string;
  contactPhone?: string;
  timezone: string;
  logo?: { publicId: string; url: string };
  bannerImages: Array<{ publicId: string; url: string }>;
  address: {
    line1: string;
    landmark?: string;
    city: string;
    state: string;
    pincode: string;
  };
  location: {
    type: 'Point';
    coordinates: [number, number];
  };
  serviceRadiusKm: number;
  operatingHours: {
    openTime: string;
    closeTime: string;
    daysOpen: string[];
  };
  policies: {
    setupPolicyNote: string;
    pickupPolicyNote: string;
  };
  pricingConfig: {
    baseDeliveryFeePaise: number;
    perKmDeliveryFeePaise: number;
    defaultInstallationFeePaise: number;
    advancePaymentPercent: number;
    gstRegistered: boolean;
  };
  approvalStatus: 'PENDING_APPROVAL' | 'APPROVED' | 'REJECTED' | 'SUSPENDED';
  rejectionReason?: string;
}

export interface VendorEquipmentItem {
  _id: string;
  vendorId: string;
  categoryId: { _id: string; name: string; slug: string } | string;
  name: string;
  slug: string;
  description: string;
  specifications: Array<{ key: string; value: string }>;
  images: Array<{ publicId: string; url: string; isPrimary: boolean }>;
  totalQuantity: number;
  stockGuardRevision: number;
  dailyRatePaise: number;
  securityDepositPaise: number;
  installationChargePaise: number;
  setupBufferDays: number;
  pickupBufferDays: number;
  minOrderQuantity: number;
  unitLabel: string;
  isAvailable: boolean;
  isDeleted: boolean;
  archivedAt?: string | null;
  updatedAt: string;
}

export interface VendorPackageItem {
  _id: string;
  vendorId: string;
  name: string;
  description: string;
  eventType: string;
  guestCapacity: number;
  images: Array<{ publicId: string; url: string }>;
  items: Array<{
    equipmentId:
      | {
          _id: string;
          name: string;
          totalQuantity: number;
          dailyRatePaise: number;
          unitLabel: string;
          isAvailable: boolean;
          isDeleted: boolean;
        }
      | string;
    quantity: number;
  }>;
  packageDailyRatePaise: number;
  installationChargePaise: number;
  securityDepositPaise: number;
  setupBufferDays: number;
  pickupBufferDays: number;
  isActive: boolean;
  isDeleted: boolean;
  updatedAt: string;
}

export interface VendorCalendarPayload {
  vendorTimezone: string;
  startDate: string;
  endDate: string;
  dates: string[];
  manualBlockedDatesDeferred: boolean;
  items: Array<{
    equipmentId: string;
    name: string;
    unitLabel: string;
    totalQuantity: number;
    minOrderQuantity: number;
    setupBufferDays: number;
    pickupBufferDays: number;
    isAvailable: boolean;
    hasConflicts: boolean;
    days: Array<{
      date: string;
      totalQuantity: number;
      confirmedQuantity: number;
      heldQuantity: number;
      availableQuantity: number;
      utilizationPercent: number;
      status: 'OK' | 'LOW_STOCK' | 'SOLD_OUT';
    }>;
  }>;
}

export interface VendorKycSummary {
  approvalStatus: 'PENDING_APPROVAL' | 'APPROVED' | 'REJECTED' | 'SUSPENDED';
  rejectionReason: string;
  businessRegistrationNumber: string;
  gstin: string;
  panMasked: string;
  bankAccountName: string;
  bankAccountMasked: string;
  ifscCode: string;
  submittedAt: string | null;
  reviewedAt: string | null;
  documents: Array<{
    _id: string;
    docType: 'PAN' | 'GST' | 'BANK_PROOF' | 'SHOP_LICENSE';
    originalFilename: string;
    mimeType: string;
    sizeBytes: number;
    deliveryType: 'authenticated';
    verified: boolean;
    uploadedAt: string;
  }>;
}

export async function fetchVendorDashboard(): Promise<VendorDashboardData> {
  const res = await apiClient.get<{ data: VendorDashboardData }>('/vendor/dashboard');
  return res.data.data;
}

export async function fetchVendorProfile(): Promise<VendorFullProfile> {
  const res = await apiClient.get<{ data: { vendor: VendorFullProfile } }>('/vendor/profile');
  return res.data.data.vendor;
}

export async function updateVendorProfile(
  payload: Record<string, unknown>,
): Promise<VendorFullProfile> {
  const res = await apiClient.patch<{ data: { vendor: VendorFullProfile } }>(
    '/vendor/profile',
    payload,
  );
  return res.data.data.vendor;
}

export async function fetchVendorEquipmentList(params: {
  q?: string;
  categoryId?: string;
  status?: string;
  sort?: string;
  page?: number;
  limit?: number;
}): Promise<{
  items: VendorEquipmentItem[];
  meta: { page: number; limit: number; total: number; totalPages: number };
}> {
  const res = await apiClient.get<{
    data: VendorEquipmentItem[];
    meta: { page: number; limit: number; total: number; totalPages: number };
  }>('/vendor/equipment', { params });
  return { items: res.data.data, meta: res.data.meta };
}

export async function createVendorEquipment(
  payload: Record<string, unknown>,
): Promise<VendorEquipmentItem> {
  const res = await apiClient.post<{ data: { equipment: VendorEquipmentItem } }>(
    '/vendor/equipment',
    payload,
  );
  return res.data.data.equipment;
}

export async function updateVendorEquipment(
  id: string,
  payload: Record<string, unknown>,
): Promise<VendorEquipmentItem> {
  const res = await apiClient.patch<{ data: { equipment: VendorEquipmentItem } }>(
    `/vendor/equipment/${id}`,
    payload,
  );
  return res.data.data.equipment;
}

export async function archiveVendorEquipment(id: string): Promise<VendorEquipmentItem> {
  const res = await apiClient.delete<{ data: { equipment: VendorEquipmentItem } }>(
    `/vendor/equipment/${id}`,
  );
  return res.data.data.equipment;
}

export async function fetchVendorEquipmentAvailability(
  id: string,
  params: { startDate: string; endDate: string; quantity?: number },
) {
  const res = await apiClient.get<{
    data: {
      equipmentName: string;
      totalQuantity: number;
      availableQuantity: number;
      isAvailable: boolean;
      setupBufferDays: number;
      pickupBufferDays: number;
      effectiveWindow: {
        allocationStartDate: string;
        allocationEndDate: string;
        totalBlockedDays: number;
      };
      dailyBreakdown: Array<{
        date: string;
        confirmedQuantity: number;
        heldQuantity: number;
        availableQuantity: number;
      }>;
    };
  }>(`/vendor/equipment/${id}/availability`, { params });
  return res.data.data;
}

export async function fetchVendorPackages(params: {
  q?: string;
  status?: string;
  page?: number;
  limit?: number;
}): Promise<{
  items: VendorPackageItem[];
  meta: { page: number; limit: number; total: number; totalPages: number };
}> {
  const res = await apiClient.get<{
    data: VendorPackageItem[];
    meta: { page: number; limit: number; total: number; totalPages: number };
  }>('/vendor/packages', { params });
  return { items: res.data.data, meta: res.data.meta };
}

export async function createVendorPackage(
  payload: Record<string, unknown>,
): Promise<VendorPackageItem> {
  const res = await apiClient.post<{ data: { package: VendorPackageItem } }>(
    '/vendor/packages',
    payload,
  );
  return res.data.data.package;
}

export async function updateVendorPackage(
  id: string,
  payload: Record<string, unknown>,
): Promise<VendorPackageItem> {
  const res = await apiClient.patch<{ data: { package: VendorPackageItem } }>(
    `/vendor/packages/${id}`,
    payload,
  );
  return res.data.data.package;
}

export async function archiveVendorPackage(id: string): Promise<VendorPackageItem> {
  const res = await apiClient.delete<{ data: { package: VendorPackageItem } }>(
    `/vendor/packages/${id}`,
  );
  return res.data.data.package;
}

export async function fetchVendorPackageAvailability(
  id: string,
  params: { startDate: string; endDate: string; quantity?: number },
) {
  const res = await apiClient.get<{
    data: {
      packageName: string;
      rentalDays: number;
      availablePackageQuantity: number;
      isAvailable: boolean;
      bottleneckItem: {
        equipmentId: string;
        name: string;
        availableUnits: number;
        requiredPerPackage: number;
      } | null;
      itemBreakdown: Array<{
        equipmentId: string;
        name: string;
        requiredPerPackage: number;
        availableUnits: number;
        possiblePackages: number;
        allocationStartDate: string;
        allocationEndDate: string;
      }>;
    };
  }>(`/vendor/packages/${id}/availability`, { params });
  return res.data.data;
}

export async function fetchVendorCalendar(params: {
  month?: string;
  startDate?: string;
  endDate?: string;
  equipmentId?: string;
}): Promise<VendorCalendarPayload> {
  const res = await apiClient.get<{ data: VendorCalendarPayload }>('/vendor/calendar', { params });
  return res.data.data;
}

export async function uploadVendorPublicImage(
  file: File,
): Promise<{ publicId: string; url: string }> {
  const form = new FormData();
  form.append('file', file);
  const res = await apiClient.post<{ data: { publicId: string; url: string } }>(
    '/vendor/media/upload',
    form,
    { headers: { 'Content-Type': 'multipart/form-data' } },
  );
  return res.data.data;
}

export async function fetchVendorKyc(): Promise<VendorKycSummary> {
  const res = await apiClient.get<{ data: VendorKycSummary }>('/vendor/kyc');
  return res.data.data;
}

export async function submitVendorKycDetails(payload: {
  panNumber: string;
  gstin?: string;
  businessRegistrationNumber?: string;
  bankAccountName: string;
  bankAccountNumber: string;
  ifscCode: string;
}): Promise<VendorKycSummary> {
  const res = await apiClient.put<{ data: VendorKycSummary }>('/vendor/kyc/details', payload);
  return res.data.data;
}

export async function uploadVendorKycDocument(
  docType: 'PAN' | 'GST' | 'BANK_PROOF' | 'SHOP_LICENSE',
  file: File,
): Promise<VendorKycSummary> {
  const form = new FormData();
  form.append('docType', docType);
  form.append('file', file);
  const res = await apiClient.post<{ data: VendorKycSummary }>('/vendor/kyc/documents', form, {
    headers: { 'Content-Type': 'multipart/form-data' },
  });
  return res.data.data;
}

export async function fetchKycDocSignedUrl(
  docId: string,
): Promise<{ signedUrl: string; expiresAtUtc: string }> {
  const res = await apiClient.get<{ data: { signedUrl: string; expiresAtUtc: string } }>(
    `/vendor/kyc/documents/${docId}/signed-url`,
  );
  return res.data.data;
}
