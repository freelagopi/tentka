import { create } from 'zustand';
import { persist } from 'zustand/middleware';

export interface PresetLocation {
  city: string;
  locality: string;
  lat: number;
  lng: number;
}

export const INDIA_CITY_PRESETS: PresetLocation[] = [
  { city: 'Bengaluru', locality: 'Indiranagar', lat: 12.9784, lng: 77.6412 },
  { city: 'Bengaluru', locality: 'Whitefield', lat: 12.9698, lng: 77.7499 },
  { city: 'Bengaluru', locality: 'Koramangala', lat: 12.9352, lng: 77.6245 },
  { city: 'Mumbai', locality: 'Bandra West', lat: 19.0596, lng: 72.8295 },
  { city: 'New Delhi', locality: 'South Extension', lat: 28.5689, lng: 77.2233 },
  { city: 'Hyderabad', locality: 'Jubilee Hills', lat: 17.4326, lng: 78.4071 },
];

interface LocationState {
  city: string;
  locality: string;
  lat: number | null;
  lng: number | null;
  eventStartDate: string;
  eventEndDate: string;
  searchQuery: string;
  setLocation: (location: {
    city: string;
    locality: string;
    lat?: number | null;
    lng?: number | null;
  }) => void;
  setDates: (startDate: string, endDate: string) => void;
  setSearchQuery: (query: string) => void;
}

function getDefaultFutureDate(daysFromToday: number): string {
  const d = new Date(Date.now() + daysFromToday * 86_400_000);
  return d.toISOString().slice(0, 10);
}

export const useLocationStore = create<LocationState>()(
  persist(
    (set) => ({
      city: 'Bengaluru',
      locality: 'Indiranagar',
      lat: 12.9784,
      lng: 77.6412,
      eventStartDate: getDefaultFutureDate(7),
      eventEndDate: getDefaultFutureDate(8),
      searchQuery: '',
      setLocation: ({ city, locality, lat = null, lng = null }) =>
        set({ city, locality, lat, lng }),
      setDates: (eventStartDate, eventEndDate) => set({ eventStartDate, eventEndDate }),
      setSearchQuery: (searchQuery) => set({ searchQuery }),
    }),
    {
      name: 'tentkart-location-v2',
    },
  ),
);
