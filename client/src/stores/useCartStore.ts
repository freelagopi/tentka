import { create } from 'zustand';
import { persist } from 'zustand/middleware';

export interface CartVendorInfo {
  _id: string;
  businessName: string;
  slug: string;
  city: string;
  advancePaymentPercent: number;
  baseDeliveryFeePaise: number;
  defaultInstallationFeePaise: number;
}

export interface CartItem {
  itemType: 'EQUIPMENT' | 'PACKAGE';
  sourceId: string;
  name: string;
  imageUrl: string | null;
  unitLabel: string;
  dailyRatePaise: number;
  installationChargePaise: number;
  securityDepositPaise: number;
  quantity: number;
  minOrderQuantity: number;
  maxKnownAvailable: number | null;
}

export type AddCartOutcome =
  | { status: 'ADDED'; message: string }
  | { status: 'VENDOR_CONFLICT'; existingVendorName: string; newVendorName: string }
  | { status: 'VALIDATION_ERROR'; message: string };

interface CartState {
  vendor: CartVendorInfo | null;
  eventStartDate: string;
  eventEndDate: string;
  items: CartItem[];
  attemptAddItem: (
    vendor: CartVendorInfo,
    item: CartItem,
    dates: { startDate: string; endDate: string },
  ) => AddCartOutcome;
  replaceCartWithItem: (
    vendor: CartVendorInfo,
    item: CartItem,
    dates: { startDate: string; endDate: string },
  ) => void;
  updateItemQuantity: (
    sourceId: string,
    itemType: CartItem['itemType'],
    quantity: number,
  ) => { ok: boolean; error?: string };
  removeItem: (sourceId: string, itemType: CartItem['itemType']) => void;
  setCartDates: (startDate: string, endDate: string) => void;
  clearCart: () => void;
}

function getDefaultDate(offsetDays: number): string {
  return new Date(Date.now() + offsetDays * 86_400_000).toISOString().slice(0, 10);
}

export function calculateCartRentalDays(startDate: string, endDate: string): number {
  if (!startDate || !endDate) return 1;
  const start = Date.parse(`${startDate}T12:00:00Z`);
  const end = Date.parse(`${endDate}T12:00:00Z`);
  if (!Number.isFinite(start) || !Number.isFinite(end) || end < start) return 1;
  return Math.max(1, Math.round((end - start) / 86_400_000) + 1);
}

export function computeCartEstimate(
  state: Pick<CartState, 'vendor' | 'eventStartDate' | 'eventEndDate' | 'items'>,
) {
  const rentalDays = calculateCartRentalDays(state.eventStartDate, state.eventEndDate);

  let estimatedRentalPaise = 0;
  let estimatedInstallationPaise = 0;
  let estimatedDepositPaise = 0;

  for (const item of state.items) {
    estimatedRentalPaise += item.dailyRatePaise * item.quantity * rentalDays;
    estimatedInstallationPaise += item.installationChargePaise * item.quantity;
    estimatedDepositPaise += item.securityDepositPaise * item.quantity;
  }

  const baseDeliveryEstimatePaise =
    state.items.length > 0 && state.vendor ? state.vendor.baseDeliveryFeePaise : 0;

  const estimatedTaxablePaise =
    estimatedRentalPaise + estimatedInstallationPaise + baseDeliveryEstimatePaise;

  // Indicative 18% GST estimate for display only; authoritative GST & road distance are computed server-side at checkout
  const estimatedGstPaise = Math.round((estimatedTaxablePaise * 1800) / 10000);
  const estimatedGrandTotalPaise =
    estimatedTaxablePaise + estimatedGstPaise + estimatedDepositPaise;

  const advancePercent = state.vendor?.advancePaymentPercent ?? 30;
  const estimatedAdvancePaise = Math.round((estimatedGrandTotalPaise * advancePercent) / 100);

  return {
    rentalDays,
    estimatedRentalPaise,
    estimatedInstallationPaise,
    baseDeliveryEstimatePaise,
    estimatedGstPaise,
    estimatedDepositPaise,
    estimatedGrandTotalPaise,
    estimatedAdvancePaise,
    advancePercent,
  };
}

export const useCartStore = create<CartState>()(
  persist(
    (set, get) => ({
      vendor: null,
      eventStartDate: getDefaultDate(7),
      eventEndDate: getDefaultDate(8),
      items: [],

      attemptAddItem: (incomingVendor, item, dates) => {
        const current = get();
        if (
          current.vendor &&
          current.items.length > 0 &&
          current.vendor._id !== incomingVendor._id
        ) {
          return {
            status: 'VENDOR_CONFLICT',
            existingVendorName: current.vendor.businessName,
            newVendorName: incomingVendor.businessName,
          };
        }

        if (item.quantity < item.minOrderQuantity) {
          return {
            status: 'VALIDATION_ERROR',
            message: `Minimum order quantity is ${item.minOrderQuantity} ${item.unitLabel}(s).`,
          };
        }

        const existingIndex = current.items.findIndex(
          (i) => i.sourceId === item.sourceId && i.itemType === item.itemType,
        );

        const nextItems = [...current.items];
        if (existingIndex >= 0) {
          const updatedQty = nextItems[existingIndex].quantity + item.quantity;
          if (item.maxKnownAvailable !== null && updatedQty > item.maxKnownAvailable) {
            return {
              status: 'VALIDATION_ERROR',
              message: `Only ${item.maxKnownAvailable} unit(s) appear available for the selected dates.`,
            };
          }
          nextItems[existingIndex] = {
            ...nextItems[existingIndex],
            quantity: updatedQty,
            maxKnownAvailable: item.maxKnownAvailable,
          };
        } else {
          if (item.maxKnownAvailable !== null && item.quantity > item.maxKnownAvailable) {
            return {
              status: 'VALIDATION_ERROR',
              message: `Only ${item.maxKnownAvailable} unit(s) appear available for the selected dates.`,
            };
          }
          nextItems.push(item);
        }

        set({
          vendor: incomingVendor,
          eventStartDate: dates.startDate,
          eventEndDate: dates.endDate,
          items: nextItems,
        });

        return {
          status: 'ADDED',
          message: `Added ${item.quantity} × ${item.name} to cart.`,
        };
      },

      replaceCartWithItem: (incomingVendor, item, dates) => {
        const validQty = Math.max(item.minOrderQuantity, item.quantity);
        set({
          vendor: incomingVendor,
          eventStartDate: dates.startDate,
          eventEndDate: dates.endDate,
          items: [{ ...item, quantity: validQty }],
        });
      },

      updateItemQuantity: (sourceId, itemType, nextQty) => {
        const current = get();
        const target = current.items.find(
          (i) => i.sourceId === sourceId && i.itemType === itemType,
        );
        if (!target) return { ok: false, error: 'Item not found in cart' };

        if (nextQty < target.minOrderQuantity) {
          return {
            ok: false,
            error: `Minimum quantity is ${target.minOrderQuantity}. Use Remove to delete item.`,
          };
        }

        if (target.maxKnownAvailable !== null && nextQty > target.maxKnownAvailable) {
          return {
            ok: false,
            error: `Only ${target.maxKnownAvailable} unit(s) appear available for selected dates.`,
          };
        }

        set({
          items: current.items.map((i) =>
            i.sourceId === sourceId && i.itemType === itemType ? { ...i, quantity: nextQty } : i,
          ),
        });
        return { ok: true };
      },

      removeItem: (sourceId, itemType) => {
        const nextItems = get().items.filter(
          (i) => !(i.sourceId === sourceId && i.itemType === itemType),
        );
        set({
          items: nextItems,
          vendor: nextItems.length === 0 ? null : get().vendor,
        });
      },

      setCartDates: (eventStartDate, eventEndDate) => set({ eventStartDate, eventEndDate }),

      clearCart: () => set({ vendor: null, items: [] }),
    }),
    {
      name: 'tentkart-cart-v1',
    },
  ),
);
