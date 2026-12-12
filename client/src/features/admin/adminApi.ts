import { apiClient } from '@/lib/axios';

export type VendorApprovalStatus = 'PENDING_APPROVAL' | 'APPROVED' | 'REJECTED' | 'SUSPENDED';
export type KycVerificationStatus = 'NOT_SUBMITTED' | 'SUBMITTED' | 'VERIFIED' | 'REJECTED';

export interface AdminAuditActor {
  _id: string;
  fullName: string;
  email: string;
  role: string;
}

export interface AdminAuditLogEntry {
  _id: string;
  actorId: AdminAuditActor | string | null;
  actorRole: string;
  action: string;
  entityType: string;
  entityId?: string;
  beforeState?: Record<string, unknown> | null;
  afterState?: Record<string, unknown> | null;
  metadata?: Record<string, unknown> | null;
  requestId?: string;
  createdAt: string;
}

export interface AdminAnalyticsPayload {
  range: {
    startDate: string;
    endDate: string;
  };
  metrics: {
    totalCustomers: number;
    activeCustomers: number;
    suspendedCustomers: number;
    totalVendors: number;
    approvedVendors: number;
    pendingApprovalVendors: number;
    rejectedVendors: number;
    suspendedVendors: number;
    rejectedOrSuspendedVendors: number;
    pendingKycSubmissions: number;
    verifiedKycCount: number;
    rejectedKycCount: number;
    totalActiveEquipment: number;
    totalActivePackages: number;
  };
  registrationTrends: Array<{
    date: string;
    customers: number;
    vendors: number;
  }>;
  recentAuditLogs: AdminAuditLogEntry[];
  defaultCommissionBps: number;
  deferredModules: {
    bookings: string;
    paymentsAndGmv: string;
    settlementsAndRefunds: string;
  };
}

export interface AdminKycDocItem {
  _id: string;
  docType: 'PAN' | 'GST' | 'BANK_PROOF' | 'SHOP_LICENSE';
  originalFilename: string;
  mimeType: string;
  sizeBytes: number;
  deliveryType: 'authenticated';
  verified: boolean;
  uploadedAt: string;
}

export interface AdminKycSafeSummary {
  verificationStatus: KycVerificationStatus;
  rejectionReason: string;
  reviewedByAdminId: string | null;
  reviewedAt: string | null;
  submittedAt: string | null;
  businessRegistrationNumber: string;
  gstin: string;
  panMasked: string;
  bankAccountName: string;
  bankAccountMasked: string;
  ifscCode: string;
  hasRequiredFields: boolean;
  hasRequiredDocuments: boolean;
  isEligibleForVerification: boolean;
  documents: AdminKycDocItem[];
  kycHistory: Array<{
    decision: 'VERIFIED' | 'REJECTED';
    reason: string;
    adminId: string;
    decidedAt: string;
  }>;
}

export interface AdminVendorSummary {
  _id: string;
  businessName: string;
  slug: string;
  ownerName: string;
  ownerUser: {
    _id: string;
    fullName: string;
    email: string;
    phone: string;
    isActive: boolean;
  } | null;
  city: string;
  state: string;
  pincode: string;
  serviceRadiusKm: number;
  approvalStatus: VendorApprovalStatus;
  rejectionReason: string;
  isActive: boolean;
  commissionRateBps: number | null;
  kycVerificationStatus: KycVerificationStatus;
  kycDocumentCount: number;
  isEligibleForApproval: boolean;
  equipmentCount: number;
  packageCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface AdminVendorDetail {
  _id: string;
  businessName: string;
  slug: string;
  ownerName: string;
  description: string;
  contactEmail: string;
  contactPhone: string;
  timezone: string;
  address: {
    line1: string;
    landmark?: string;
    city: string;
    state: string;
    pincode: string;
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
    commissionRateBps: number | null;
    approvalSlaHours: number;
    gstRegistered: boolean;
  };
  ratingSummary: {
    average: number;
    count: number;
  };
  approvalStatus: VendorApprovalStatus;
  rejectionReason: string;
  isActive: boolean;
  lastDecisionByAdminId: string | null;
  lastDecisionAt: string | null;
  approvalHistory: Array<{
    fromStatus: VendorApprovalStatus;
    toStatus: VendorApprovalStatus;
    reason: string;
    adminId: string;
    decidedAt: string;
  }>;
  ownerUser: {
    _id: string;
    fullName: string;
    email: string;
    phone: string;
    isActive: boolean;
    isEmailVerified: boolean;
    createdAt: string | null;
    lastLoginAt: string | null;
  } | null;
  catalogueStats: {
    equipmentCount: number;
    activeEquipmentCount: number;
    packageCount: number;
  };
  kyc: AdminKycSafeSummary;
  recentAuditLogs: AdminAuditLogEntry[];
  createdAt: string;
  updatedAt: string;
}

export interface AdminKycSubmissionItem {
  vendorId: string;
  businessName: string;
  slug: string;
  ownerName: string;
  city: string;
  approvalStatus: VendorApprovalStatus;
  ownerEmail: string;
  kyc: AdminKycSafeSummary;
}

export interface AdminCustomerSummary {
  _id: string;
  fullName: string;
  email: string;
  phone: string;
  isActive: boolean;
  isEmailVerified: boolean;
  savedAddressCount: number;
  lastLoginAt: string | null;
  createdAt: string;
}

export interface AdminCustomerDetailPayload {
  customer: {
    _id: string;
    fullName: string;
    email: string;
    phone: string;
    isActive: boolean;
    isEmailVerified: boolean;
    addresses: Array<{
      _id: string;
      label: string;
      city: string;
      state: string;
      pincode: string;
      isDefault: boolean;
    }>;
    lastLoginAt: string | null;
    createdAt: string;
  };
  auditLogs: AdminAuditLogEntry[];
}

export interface AdminCategoryItem {
  _id: string;
  name: string;
  slug: string;
  description: string;
  iconName: string;
  image?: { publicId: string; url: string } | null;
  displayOrder: number;
  isActive: boolean;
  equipmentCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface PlatformConfigData {
  _id: string;
  configKey: string;
  defaultCommissionBps: number;
  defaultAdvancePercent: number;
  gstRateBps: number;
  holdDurationMinutes: number;
  pendingPaymentDeadlineMinutes: number;
  defaultVendorApprovalSlaHours: number;
  maxBookingDurationDays: number;
  maxAdvanceBookingDays: number;
  roadDetourMultiplierBps: number;
  cancellationRules: Array<{ hoursBeforeEvent: number; refundPercent: number }>;
  taxAssumptionsNote: string;
  updatedByAdminId?: { _id: string; fullName: string; email: string } | string | null;
  updatedAt: string;
}

export interface PaginationMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export async function fetchAdminAnalytics(params?: {
  startDate?: string;
  endDate?: string;
}): Promise<AdminAnalyticsPayload> {
  const res = await apiClient.get<{ data: AdminAnalyticsPayload }>('/admin/analytics', {
    params,
  });
  return res.data.data;
}

export async function fetchAdminVendors(params: {
  q?: string;
  approvalStatus?: string;
  kycStatus?: string;
  sort?: string;
  page?: number;
  limit?: number;
}): Promise<{ items: AdminVendorSummary[]; meta: PaginationMeta }> {
  const res = await apiClient.get<{ data: AdminVendorSummary[]; meta: PaginationMeta }>(
    '/admin/vendors',
    { params },
  );
  return { items: res.data.data, meta: res.data.meta };
}

export async function fetchAdminVendorDetail(vendorId: string): Promise<AdminVendorDetail> {
  const res = await apiClient.get<{ data: { vendor: AdminVendorDetail } }>(
    `/admin/vendors/${vendorId}`,
  );
  return res.data.data.vendor;
}

export async function decideAdminVendorApproval(
  vendorId: string,
  payload: {
    status: VendorApprovalStatus;
    expectedCurrentStatus?: VendorApprovalStatus;
    reason?: string;
  },
) {
  const res = await apiClient.patch<{ data: { vendor: AdminVendorDetail } }>(
    `/admin/vendors/${vendorId}/approval`,
    payload,
  );
  return res.data.data.vendor;
}

export async function updateAdminVendorCommission(
  vendorId: string,
  payload: { commissionRateBps: number | null; reason?: string },
) {
  const res = await apiClient.patch<{
    data: { vendorId: string; businessName: string; commissionRateBps: number | null };
  }>(`/admin/vendors/${vendorId}/commission`, payload);
  return res.data.data;
}

export async function fetchAdminKycQueue(params: {
  q?: string;
  verificationStatus?: string;
  page?: number;
  limit?: number;
}): Promise<{ items: AdminKycSubmissionItem[]; meta: PaginationMeta }> {
  const res = await apiClient.get<{ data: AdminKycSubmissionItem[]; meta: PaginationMeta }>(
    '/admin/kyc/submissions',
    { params },
  );
  return { items: res.data.data, meta: res.data.meta };
}

export async function fetchAdminKycSignedUrl(vendorId: string, docId: string) {
  const res = await apiClient.get<{
    data: { signedUrl: string; expiresAtUtc: string; ttlSeconds: number; docType: string };
  }>(`/admin/vendors/${vendorId}/kyc/${docId}/signed-url`);
  return res.data.data;
}

export async function decideAdminVendorKyc(
  vendorId: string,
  payload: { decision: 'VERIFIED' | 'REJECTED'; reason?: string },
) {
  const res = await apiClient.patch<{
    data: { vendorId: string; approvalStatus: VendorApprovalStatus; kyc: AdminKycSafeSummary };
  }>(`/admin/vendors/${vendorId}/kyc/decision`, payload);
  return res.data.data;
}

export async function fetchAdminCustomers(params: {
  q?: string;
  status?: string;
  sort?: string;
  page?: number;
  limit?: number;
}): Promise<{ items: AdminCustomerSummary[]; meta: PaginationMeta }> {
  const res = await apiClient.get<{ data: AdminCustomerSummary[]; meta: PaginationMeta }>(
    '/admin/customers',
    { params },
  );
  return { items: res.data.data, meta: res.data.meta };
}

export async function fetchAdminCustomerDetail(
  customerId: string,
): Promise<AdminCustomerDetailPayload> {
  const res = await apiClient.get<{ data: AdminCustomerDetailPayload }>(
    `/admin/customers/${customerId}`,
  );
  return res.data.data;
}

export async function updateAdminCustomerStatus(
  customerId: string,
  payload: { isActive: boolean; reason: string },
) {
  const res = await apiClient.patch<{
    data: { customer: { _id: string; fullName: string; email: string; isActive: boolean } };
  }>(`/admin/customers/${customerId}/status`, payload);
  return res.data.data.customer;
}

export async function fetchAdminCategories(): Promise<AdminCategoryItem[]> {
  const res = await apiClient.get<{ data: AdminCategoryItem[] }>('/admin/categories');
  return res.data.data;
}

export async function createAdminCategory(payload: {
  name: string;
  slug: string;
  description: string;
  iconName: string;
  displayOrder: number;
  isActive: boolean;
}): Promise<AdminCategoryItem> {
  const res = await apiClient.post<{ data: { category: AdminCategoryItem } }>(
    '/admin/categories',
    payload,
  );
  return res.data.data.category;
}

export async function updateAdminCategory(
  categoryId: string,
  payload: Partial<{
    name: string;
    slug: string;
    description: string;
    iconName: string;
    displayOrder: number;
    isActive: boolean;
  }>,
): Promise<AdminCategoryItem> {
  const res = await apiClient.patch<{ data: { category: AdminCategoryItem } }>(
    `/admin/categories/${categoryId}`,
    payload,
  );
  return res.data.data.category;
}

export async function deleteAdminCategory(categoryId: string) {
  const res = await apiClient.delete<{ data: { deletedId: string } }>(
    `/admin/categories/${categoryId}`,
  );
  return res.data.data;
}

export async function fetchAdminPlatformConfig(): Promise<{
  config: PlatformConfigData;
  recentChanges: AdminAuditLogEntry[];
}> {
  const res = await apiClient.get<{
    data: { config: PlatformConfigData; recentChanges: AdminAuditLogEntry[] };
  }>('/admin/config');
  return res.data.data;
}

export async function updateAdminPlatformConfig(payload: Record<string, unknown>) {
  const res = await apiClient.patch<{ data: { config: PlatformConfigData } }>(
    '/admin/config',
    payload,
  );
  return res.data.data.config;
}

export async function fetchAdminAuditLogs(params: {
  page?: number;
  limit?: number;
  action?: string;
  entityType?: string;
  q?: string;
  startDate?: string;
  endDate?: string;
}): Promise<{ items: AdminAuditLogEntry[]; meta: PaginationMeta }> {
  const res = await apiClient.get<{ data: AdminAuditLogEntry[]; meta: PaginationMeta }>(
    '/admin/audit-logs',
    { params },
  );
  return { items: res.data.data, meta: res.data.meta };
}
