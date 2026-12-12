import { BadgeTone } from '@/components/ui/Badge';
import { apiClient } from '@/lib/axios';

export type BookingStatus =
  | 'PENDING_PAYMENT'
  | 'AWAITING_VENDOR_APPROVAL'
  | 'CONFIRMED'
  | 'PREPARING'
  | 'DISPATCHED'
  | 'SETUP_COMPLETED'
  | 'EVENT_ACTIVE'
  | 'PICKUP_SCHEDULED'
  | 'COMPLETED'
  | 'CANCELLED'
  | 'REJECTED'
  | 'AUTO_REJECTED'
  | 'EXPIRED';

export type BookingInventoryState = 'NONE' | 'ALLOCATED' | 'RELEASED';

export type QuotationStatus =
  | 'REQUESTED'
  | 'QUOTED'
  | 'ACCEPTED'
  | 'DECLINED_BY_VENDOR'
  | 'REJECTED_BY_CUSTOMER'
  | 'EXPIRED'
  | 'CONVERTED';

export interface BookingOrderItemInput {
  itemType: 'EQUIPMENT' | 'PACKAGE';
  sourceId: string;
  quantity: number;
}

export interface BookingPriceSnapshot {
  currency: 'INR';
  equipmentSubtotalPaise: number;
  deliveryDistanceMeters: number;
  distanceCalculationMethod: 'ROAD_DISTANCE' | 'STRAIGHT_LINE_ESTIMATE';
  deliveryFeePaise: number;
  installationFeePaise: number;
  discountPaise: number;
  taxableAmountPaise: number;
  gstRateBps: number;
  gstAmountPaise: number;
  gstProvisional: boolean;
  securityDepositPaise: number;
  grandTotalPaise: number;
  paymentMode: 'ADVANCE' | 'FULL';
  advancePercent: number;
  advancePayablePaise: number;
  balancePayablePaise: number;
  platformCommissionBps: number;
  platformCommissionPaise: number;
  vendorNetEarningPaise: number;
}

export interface BookingLineItemSnapshot {
  itemType: 'EQUIPMENT' | 'PACKAGE';
  sourceId: string;
  nameSnapshot: string;
  quantity: number;
  unitDailyRatePaise: number;
  lineRentalPaise: number;
  installationChargePaise: number;
  securityDepositPaise: number;
}

export interface BookingRecord {
  _id: string;
  bookingNumber: string;
  customerId:
    | string
    | {
        _id: string;
        fullName?: string;
        email?: string;
        phone?: string;
      };
  vendorId:
    | string
    | {
        _id: string;
        businessName?: string;
        slug?: string;
        contactPhone?: string;
        timezone?: string;
        address?: { city?: string; state?: string };
      };
  vendorTimezone: string;
  quotationId: string | null;
  holdId: string | null;
  eventDetails: {
    eventType: string;
    eventStartDate: string;
    eventEndDate: string;
    rentalDays: number;
    venueAddress: string;
    venueLocation: { type: 'Point'; coordinates: [number, number] };
    contactPhone: string;
    notes: string;
  };
  lineItems: BookingLineItemSnapshot[];
  allocatedEquipment: Array<{
    equipmentId: string;
    aggregatedQuantity: number;
    setupBufferDays: number;
    pickupBufferDays: number;
    allocationStartDate: string;
    allocationEndDate: string;
    allocationDates: string[];
  }>;
  priceSnapshot: BookingPriceSnapshot;
  policySnapshot: {
    cancellationRules: Array<{ hoursBeforeEvent: number; refundPercent: number }>;
    vendorApprovalSlaHours: number;
    taxTreatmentNote: string;
  };
  depositAccounting: {
    collectedPaise: number;
    deductedPaise: number;
    refundedPaise: number;
    status: string;
  };
  paidAmountPaise: number;
  refundedAmountPaise: number;
  paymentStatus: string;
  status: BookingStatus;
  inventoryState: BookingInventoryState;
  paymentDeadlineAt: string | null;
  vendorApprovalDeadlineAt: string | null;
  statusHistory: Array<{
    status: BookingStatus;
    changedByRole: string;
    reason: string;
    timestamp: string;
  }>;
  createdAt: string;
  updatedAt: string;
}

export interface QuotePreviewPayload {
  vendorId: string;
  vendorName: string;
  vendorTimezone: string;
  rentalDays: number;
  lineItems: BookingLineItemSnapshot[];
  availabilityChecks: Array<{
    equipmentId: string;
    requestedQuantity: number;
    minAvailableQuantity: number;
    isSufficient: boolean;
    allocationStartDate: string;
    allocationEndDate: string;
  }>;
  allItemsAvailable: boolean;
  priceSnapshot: BookingPriceSnapshot;
  policySnapshot: {
    cancellationRules: Array<{ hoursBeforeEvent: number; refundPercent: number }>;
    vendorApprovalSlaHours: number;
    taxTreatmentNote: string;
  };
  informational: boolean;
}

export interface InventoryHoldSummary {
  holdId: string;
  vendorId: string;
  vendorTimezone: string;
  eventStartDate: string;
  eventEndDate: string;
  status: 'ACTIVE' | 'CONVERTED' | 'RELEASED' | 'EXPIRED';
  expiresAt: string;
  holdDurationMinutes: number;
}

export interface QuotationRecord {
  _id: string;
  quotationNumber: string;
  customerId: string | { _id: string; fullName?: string; email?: string; phone?: string };
  vendorId:
    | string
    | {
        _id: string;
        businessName?: string;
        slug?: string;
        contactPhone?: string;
        address?: { city?: string };
      };
  vendorTimezone: string;
  eventDetails: {
    eventType: string;
    eventStartDate: string;
    eventEndDate: string;
    rentalDays: number;
    venueAddress: string;
    venueLocation: { type: 'Point'; coordinates: [number, number] };
    contactPhone: string;
    customerNotes: string;
  };
  items: BookingLineItemSnapshot[];
  priceSnapshot: BookingPriceSnapshot | null;
  vendorResponseNotes: string;
  validUntil: string | null;
  status: QuotationStatus;
  convertedBookingId: string | null;
  revisionHistory: Array<{
    revisionNumber: number;
    status: QuotationStatus;
    actorRole: string;
    priceSnapshot: BookingPriceSnapshot | null;
    validUntil: string | null;
    note: string;
    createdAt: string;
  }>;
  createdAt: string;
  updatedAt: string;
}

export interface PaginationMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export function getBookingStatusTone(status: BookingStatus): BadgeTone {
  switch (status) {
    case 'CONFIRMED':
    case 'COMPLETED':
      return 'success';
    case 'PREPARING':
    case 'DISPATCHED':
    case 'SETUP_COMPLETED':
    case 'EVENT_ACTIVE':
    case 'PICKUP_SCHEDULED':
      return 'teal';
    case 'PENDING_PAYMENT':
    case 'AWAITING_VENDOR_APPROVAL':
      return 'warning';
    case 'CANCELLED':
    case 'REJECTED':
    case 'AUTO_REJECTED':
    case 'EXPIRED':
      return 'danger';
    default:
      return 'neutral';
  }
}

export function getQuotationStatusTone(status: QuotationStatus): BadgeTone {
  switch (status) {
    case 'QUOTED':
      return 'teal';
    case 'CONVERTED':
    case 'ACCEPTED':
      return 'success';
    case 'REQUESTED':
      return 'warning';
    case 'DECLINED_BY_VENDOR':
    case 'REJECTED_BY_CUSTOMER':
    case 'EXPIRED':
      return 'danger';
    default:
      return 'neutral';
  }
}

// Customer Inventory Hold APIs
export async function createInventoryHold(payload: {
  vendorId: string;
  eventStartDate: string;
  eventEndDate: string;
  items: BookingOrderItemInput[];
}): Promise<InventoryHoldSummary> {
  const res = await apiClient.post<{ data: { hold: InventoryHoldSummary } }>('/holds', payload);
  return res.data.data.hold;
}

export async function releaseInventoryHold(holdId: string): Promise<void> {
  await apiClient.delete(`/holds/${holdId}`);
}

// Customer Booking APIs
export async function previewBookingQuote(payload: {
  vendorId: string;
  eventStartDate: string;
  eventEndDate: string;
  items: BookingOrderItemInput[];
  venueCoordinates: [number, number];
  paymentMode: 'ADVANCE' | 'FULL';
}): Promise<QuotePreviewPayload> {
  const res = await apiClient.post<{ data: { quote: QuotePreviewPayload } }>(
    '/bookings/quote-preview',
    payload,
  );
  return res.data.data.quote;
}

export async function createBookingRequest(
  payload: {
    vendorId: string;
    eventType: string;
    eventStartDate: string;
    eventEndDate: string;
    venueAddress: string;
    venueCoordinates: [number, number];
    contactPhone: string;
    notes?: string;
    paymentMode: 'ADVANCE' | 'FULL';
    items: BookingOrderItemInput[];
    holdId?: string;
  },
  idempotencyKey: string,
): Promise<{ booking: BookingRecord; replayed: boolean }> {
  const res = await apiClient.post<{ data: { booking: BookingRecord; replayed: boolean } }>(
    '/bookings',
    payload,
    {
      headers: {
        'Idempotency-Key': idempotencyKey,
      },
    },
  );
  return res.data.data;
}

export async function fetchMyBookings(params: {
  status?: string;
  page?: number;
  limit?: number;
}): Promise<{ items: BookingRecord[]; meta: PaginationMeta }> {
  const res = await apiClient.get<{ data: BookingRecord[]; meta: PaginationMeta }>('/bookings/my', {
    params,
  });
  return { items: res.data.data, meta: res.data.meta };
}

export async function fetchBookingDetail(bookingId: string): Promise<BookingRecord> {
  const res = await apiClient.get<{ data: { booking: BookingRecord } }>(`/bookings/${bookingId}`);
  return res.data.data.booking;
}

export async function cancelMyBooking(bookingId: string, reason: string): Promise<BookingRecord> {
  const res = await apiClient.post<{ data: { booking: BookingRecord } }>(
    `/bookings/${bookingId}/cancel`,
    { reason },
  );
  return res.data.data.booking;
}

// Customer Quotation APIs
export async function createQuotationRequest(payload: {
  vendorId: string;
  eventType: string;
  eventStartDate: string;
  eventEndDate: string;
  venueAddress: string;
  venueCoordinates: [number, number];
  contactPhone: string;
  customerNotes?: string;
  items: BookingOrderItemInput[];
}): Promise<QuotationRecord> {
  const res = await apiClient.post<{ data: { quotation: QuotationRecord } }>(
    '/quotations',
    payload,
  );
  return res.data.data.quotation;
}

export async function fetchMyQuotations(params: {
  status?: string;
  page?: number;
  limit?: number;
}): Promise<{ items: QuotationRecord[]; meta: PaginationMeta }> {
  const res = await apiClient.get<{ data: QuotationRecord[]; meta: PaginationMeta }>(
    '/quotations/my',
    { params },
  );
  return { items: res.data.data, meta: res.data.meta };
}

export async function rejectQuotationRequest(
  quotationId: string,
  reason?: string,
): Promise<QuotationRecord> {
  const res = await apiClient.post<{ data: { quotation: QuotationRecord } }>(
    `/quotations/${quotationId}/reject`,
    reason ? { reason } : {},
  );
  return res.data.data.quotation;
}

export async function acceptQuotationRequest(
  quotationId: string,
  paymentMode: 'ADVANCE' | 'FULL',
  idempotencyKey: string,
): Promise<{ quotation: QuotationRecord; booking: BookingRecord; replayed: boolean }> {
  const res = await apiClient.post<{
    data: { quotation: QuotationRecord; booking: BookingRecord; replayed: boolean };
  }>(
    `/quotations/${quotationId}/accept`,
    { paymentMode },
    { headers: { 'Idempotency-Key': idempotencyKey } },
  );
  return res.data.data;
}

// Vendor Booking & Quotation APIs
export async function fetchVendorBookings(params: {
  status?: string;
  page?: number;
  limit?: number;
}): Promise<{ items: BookingRecord[]; meta: PaginationMeta }> {
  const res = await apiClient.get<{ data: BookingRecord[]; meta: PaginationMeta }>(
    '/vendor/bookings',
    { params },
  );
  return { items: res.data.data, meta: res.data.meta };
}

export async function decideVendorBookingRequest(
  bookingId: string,
  payload: { decision: 'CONFIRMED' | 'REJECTED'; reason?: string },
): Promise<BookingRecord> {
  const res = await apiClient.post<{ data: { booking: BookingRecord } }>(
    `/vendor/bookings/${bookingId}/decision`,
    payload,
  );
  return res.data.data.booking;
}

export async function updateVendorBookingFulfillmentStatus(
  bookingId: string,
  payload: { nextStatus: BookingStatus; note?: string },
): Promise<BookingRecord> {
  const res = await apiClient.patch<{ data: { booking: BookingRecord } }>(
    `/vendor/bookings/${bookingId}/status`,
    payload,
  );
  return res.data.data.booking;
}

export async function fetchVendorQuotations(params: {
  status?: string;
  page?: number;
  limit?: number;
}): Promise<{ items: QuotationRecord[]; meta: PaginationMeta }> {
  const res = await apiClient.get<{ data: QuotationRecord[]; meta: PaginationMeta }>(
    '/vendor/quotations',
    { params },
  );
  return { items: res.data.data, meta: res.data.meta };
}

export async function respondVendorQuotationRequest(
  quotationId: string,
  payload: {
    action: 'QUOTE' | 'DECLINE';
    items?: Array<{
      itemType: 'EQUIPMENT' | 'PACKAGE';
      sourceId: string;
      quantity: number;
      customUnitDailyRatePaise?: number;
      customInstallationChargePaise?: number;
      customSecurityDepositPaise?: number;
    }>;
    discountPaise?: number;
    validHours?: number;
    vendorResponseNotes?: string;
  },
): Promise<QuotationRecord> {
  const res = await apiClient.post<{ data: { quotation: QuotationRecord } }>(
    `/vendor/quotations/${quotationId}/respond`,
    payload,
  );
  return res.data.data.quotation;
}

// Super Admin Booking Oversight APIs
export async function fetchAdminBookings(params: {
  q?: string;
  status?: string;
  inventoryState?: string;
  page?: number;
  limit?: number;
}): Promise<{
  items: BookingRecord[];
  statusSummary: Record<string, number>;
  meta: PaginationMeta;
}> {
  const res = await apiClient.get<{
    data: BookingRecord[];
    statusSummary: Record<string, number>;
    meta: PaginationMeta;
  }>('/admin/bookings', { params });
  return {
    items: res.data.data,
    statusSummary: res.data.statusSummary || {},
    meta: res.data.meta,
  };
}
