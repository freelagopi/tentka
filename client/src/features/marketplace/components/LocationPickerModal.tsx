import { LocateFixed, MapPin } from 'lucide-react';
import { useState } from 'react';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Modal } from '@/components/ui/Modal';
import { INDIA_CITY_PRESETS, useLocationStore } from '@/stores/useLocationStore';
import { useToastStore } from '@/stores/useToastStore';

export function LocationPickerModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { city, locality, lat, lng, setLocation } = useLocationStore();
  const pushToast = useToastStore((s) => s.pushToast);

  const [cityDraft, setCityDraft] = useState(city);
  const [localityDraft, setLocalityDraft] = useState(locality);
  const [latDraft, setLatDraft] = useState(lat !== null ? String(lat) : '12.9784');
  const [lngDraft, setLngDraft] = useState(lng !== null ? String(lng) : '77.6412');
  const [detecting, setDetecting] = useState(false);

  const handleUseBrowserGeo = () => {
    if (!navigator.geolocation) {
      pushToast({
        variant: 'warning',
        title: 'Geolocation unavailable',
        description: 'Select a city preset or enter locality manually.',
      });
      return;
    }

    setDetecting(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const nextLat = Number(pos.coords.latitude.toFixed(5));
        const nextLng = Number(pos.coords.longitude.toFixed(5));
        setLatDraft(String(nextLat));
        setLngDraft(String(nextLng));
        setLocation({
          city: cityDraft || 'Detected Area',
          locality: 'Current Location',
          lat: nextLat,
          lng: nextLng,
        });
        setDetecting(false);
        pushToast({
          variant: 'success',
          title: 'GPS coordinates captured',
          description: `Lat ${nextLat}, Lng ${nextLng}`,
        });
        onClose();
      },
      () => {
        setDetecting(false);
        pushToast({
          variant: 'warning',
          title: 'Location permission denied',
          description: 'Choose a preset city or enter locality manually.',
        });
      },
      { timeout: 6000 },
    );
  };

  const handleSaveManual = (e: React.FormEvent) => {
    e.preventDefault();
    const parsedLat = latDraft.trim() ? Number(latDraft) : null;
    const parsedLng = lngDraft.trim() ? Number(lngDraft) : null;
    setLocation({
      city: cityDraft.trim() || 'Bengaluru',
      locality: localityDraft.trim() || 'Central',
      lat: Number.isFinite(parsedLat) ? parsedLat : null,
      lng: Number.isFinite(parsedLng) ? parsedLng : null,
    });
    pushToast({
      variant: 'success',
      title: 'Event location updated',
      description: `${localityDraft}, ${cityDraft}`,
    });
    onClose();
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Select Event Venue Location"
      description="TentKart matches verified tent houses whose delivery radius covers your event venue."
      maxWidthClass="max-w-xl"
    >
      <div className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border-subtle bg-surface-canvas p-3.5">
          <div className="flex items-center gap-2 text-xs text-zinc-600">
            <MapPin className="h-4 w-4 text-brand-primary" />
            <span>Detect precise coordinates via browser GPS</span>
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            isLoading={detecting}
            onClick={handleUseBrowserGeo}
          >
            <LocateFixed className="h-3.5 w-3.5" />
            Detect My Location
          </Button>
        </div>

        <div className="space-y-2">
          <p className="text-xs font-semibold uppercase tracking-wider text-zinc-500">
            Popular Event Hubs
          </p>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {INDIA_CITY_PRESETS.map((preset) => (
              <button
                key={`${preset.city}-${preset.locality}`}
                type="button"
                onClick={() => {
                  setLocation(preset);
                  setCityDraft(preset.city);
                  setLocalityDraft(preset.locality);
                  setLatDraft(String(preset.lat));
                  setLngDraft(String(preset.lng));
                  pushToast({
                    variant: 'info',
                    title: 'Location set',
                    description: `${preset.locality}, ${preset.city}`,
                  });
                  onClose();
                }}
                className="rounded-xl border border-border-subtle bg-surface-card px-3 py-2 text-left text-xs transition-colors hover:border-brand-primary hover:bg-brand-primary-soft cursor-pointer"
              >
                <p className="font-semibold text-brand-ink">{preset.locality}</p>
                <p className="text-zinc-500">{preset.city}</p>
              </button>
            ))}
          </div>
        </div>

        <form onSubmit={handleSaveManual} className="space-y-3 border-t border-border-subtle pt-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <Input
              label="City"
              value={cityDraft}
              onChange={(e) => setCityDraft(e.target.value)}
              required
            />
            <Input
              label="Locality / Venue Area"
              value={localityDraft}
              onChange={(e) => setLocalityDraft(e.target.value)}
              required
            />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <Input
              label="Latitude (Optional)"
              type="number"
              step="any"
              value={latDraft}
              onChange={(e) => setLatDraft(e.target.value)}
            />
            <Input
              label="Longitude (Optional)"
              type="number"
              step="any"
              value={lngDraft}
              onChange={(e) => setLngDraft(e.target.value)}
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit">Apply Location</Button>
          </div>
        </form>
      </div>
    </Modal>
  );
}
