import { useQuery } from '@tanstack/react-query';
import { AlertTriangle, Calendar, Info } from 'lucide-react';
import { useState } from 'react';
import { Badge } from '@/components/ui/Badge';
import { Card } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorState } from '@/components/ui/ErrorState';
import { Select } from '@/components/ui/Select';
import { Skeleton } from '@/components/ui/Skeleton';
import {
  fetchVendorCalendar,
  fetchVendorEquipmentAvailability,
  fetchVendorEquipmentList,
} from './vendorApi';

function defaultDateOffset(days: number): string {
  return new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);
}

export function VendorCalendarPage() {
  const [selectedEquipmentId, setSelectedEquipmentId] = useState('');
  const [startDate, setStartDate] = useState(defaultDateOffset(0));
  const [endDate, setEndDate] = useState(defaultDateOffset(13));
  const [checkStart, setCheckStart] = useState(defaultDateOffset(5));
  const [checkEnd, setCheckEnd] = useState(defaultDateOffset(6));

  const equipmentQuery = useQuery({
    queryKey: ['vendor-equipment-calendar-dropdown'],
    queryFn: () => fetchVendorEquipmentList({ status: 'all', limit: 50 }),
  });

  const calendarQuery = useQuery({
    queryKey: ['vendor-calendar', startDate, endDate, selectedEquipmentId],
    queryFn: () =>
      fetchVendorCalendar({
        startDate,
        endDate,
        equipmentId: selectedEquipmentId || undefined,
      }),
  });

  const bufferProbeQuery = useQuery({
    queryKey: ['vendor-buffer-probe', selectedEquipmentId, checkStart, checkEnd],
    queryFn: () =>
      fetchVendorEquipmentAvailability(selectedEquipmentId, {
        startDate: checkStart,
        endDate: checkEnd,
        quantity: 1,
      }),
    enabled: Boolean(selectedEquipmentId && checkStart && checkEnd),
  });

  return (
    <div className="space-y-6 pb-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-2xl font-extrabold text-brand-ink">
            Inventory Calendar &amp; Buffers
          </h2>
          <p className="text-xs text-zinc-500">
            Timezone: <strong>{calendarQuery.data?.vendorTimezone || 'Asia/Kolkata'}</strong> • View
            available, partially reserved, fully reserved, and setup/pickup buffer windows per SKU.
          </p>
        </div>
        <Badge tone="teal">Read-Only Availability Monitor</Badge>
      </div>

      {/* Controls */}
      <Card className="grid gap-4 p-4 sm:grid-cols-3">
        <Select
          id="cal-eq"
          label="Select Equipment"
          value={selectedEquipmentId}
          onChange={(e) => setSelectedEquipmentId(e.target.value)}
        >
          <option value="">All Active Equipment</option>
          {equipmentQuery.data?.items
            .filter((e) => !e.isDeleted)
            .map((eq) => (
              <option key={eq._id} value={eq._id}>
                {eq.name} (Stock: {eq.totalQuantity})
              </option>
            ))}
        </Select>

        <div className="space-y-1.5">
          <label htmlFor="cal-start" className="block text-sm font-medium text-brand-ink">
            Calendar Window Start
          </label>
          <input
            id="cal-start"
            type="date"
            value={startDate}
            onChange={(e) => {
              const next = e.target.value;
              setStartDate(next);
              if (endDate < next) setEndDate(next);
            }}
            className="h-10 w-full rounded-xl border border-border-subtle bg-surface-card px-3 text-sm"
          />
        </div>

        <div className="space-y-1.5">
          <label htmlFor="cal-end" className="block text-sm font-medium text-brand-ink">
            Calendar Window End
          </label>
          <input
            id="cal-end"
            type="date"
            min={startDate}
            value={endDate}
            onChange={(e) => setEndDate(e.target.value)}
            className="h-10 w-full rounded-xl border border-border-subtle bg-surface-card px-3 text-sm"
          />
        </div>
      </Card>

      {/* Setup & Pickup Buffer Checker when an SKU is picked */}
      {selectedEquipmentId && (
        <Card className="space-y-3 border-teal-200 bg-teal-50/35 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="flex items-center gap-2 text-sm font-bold text-brand-ink">
              <Calendar className="h-4 w-4 text-brand-secondary" />
              Event Date + Setup &amp; Pickup Buffer Simulator
            </h3>
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <input
                type="date"
                aria-label="Buffer check start"
                value={checkStart}
                onChange={(e) => {
                  const next = e.target.value;
                  setCheckStart(next);
                  if (checkEnd < next) setCheckEnd(next);
                }}
                className="rounded-lg border border-border-subtle bg-white px-2 py-1"
              />
              <span>to</span>
              <input
                type="date"
                aria-label="Buffer check end"
                min={checkStart}
                value={checkEnd}
                onChange={(e) => setCheckEnd(e.target.value)}
                className="rounded-lg border border-border-subtle bg-white px-2 py-1"
              />
            </div>
          </div>

          {bufferProbeQuery.data && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-teal-200 bg-surface-card p-3.5 text-xs">
              <div className="space-y-1">
                <p className="font-semibold text-brand-ink">
                  {bufferProbeQuery.data.equipmentName} — Effective Blocked Dates:{' '}
                  <span className="font-mono text-brand-secondary">
                    {bufferProbeQuery.data.effectiveWindow.allocationStartDate} →{' '}
                    {bufferProbeQuery.data.effectiveWindow.allocationEndDate}
                  </span>
                </p>
                <div className="flex flex-wrap items-center gap-2 text-zinc-600">
                  <Badge tone="teal">
                    Setup Buffer: {bufferProbeQuery.data.setupBufferDays}d before
                  </Badge>
                  <Badge tone="neutral">
                    Event Window: {checkStart} → {checkEnd}
                  </Badge>
                  <Badge tone="teal">
                    Pickup Buffer: {bufferProbeQuery.data.pickupBufferDays}d after
                  </Badge>
                  <span>
                    ({bufferProbeQuery.data.effectiveWindow.totalBlockedDays} total blocked days)
                  </span>
                </div>
              </div>
              <Badge tone={bufferProbeQuery.data.availableQuantity > 0 ? 'success' : 'danger'}>
                {bufferProbeQuery.data.availableQuantity} / {bufferProbeQuery.data.totalQuantity}{' '}
                available
              </Badge>
            </div>
          )}
        </Card>
      )}

      {/* Color-Coded Status Legend */}
      <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-border-subtle bg-surface-card px-4 py-3 text-xs">
        <span className="font-semibold text-brand-ink">Calendar Status Key:</span>
        <span className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-50 px-2.5 py-1 font-medium text-emerald-900">
          <span className="h-2.5 w-2.5 rounded-full bg-emerald-600" />
          Available Inventory
        </span>
        <span className="inline-flex items-center gap-1.5 rounded-lg bg-amber-100 px-2.5 py-1 font-medium text-amber-900">
          <span className="h-2.5 w-2.5 rounded-full bg-amber-600" />
          Partially Reserved / Low Stock (C / H)
        </span>
        <span className="inline-flex items-center gap-1.5 rounded-lg bg-red-100 px-2.5 py-1 font-medium text-red-900">
          <span className="h-2.5 w-2.5 rounded-full bg-red-600" />
          Fully Reserved (Sold Out)
        </span>
        <span className="inline-flex items-center gap-1.5 rounded-lg bg-teal-50 px-2.5 py-1 font-medium text-brand-secondary">
          <span className="h-2.5 w-2.5 rounded-full bg-brand-secondary" />
          Setup / Pickup Buffer Configured
        </span>
      </div>

      {/* Calendar Table / Responsive Grid */}
      {calendarQuery.isLoading ? (
        <Skeleton className="h-64 w-full" />
      ) : calendarQuery.isError ? (
        <ErrorState
          title="Could not load inventory calendar"
          onRetry={() => void calendarQuery.refetch()}
        />
      ) : calendarQuery.data && calendarQuery.data.items.length > 0 ? (
        <div className="space-y-4">
          <div className="overflow-x-auto rounded-2xl border border-border-subtle bg-surface-card">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-border-subtle bg-surface-canvas">
                  <th className="sticky left-0 z-10 min-w-52 bg-surface-canvas px-4 py-3 font-bold text-brand-ink">
                    Equipment (Buffers)
                  </th>
                  {calendarQuery.data.dates.map((d) => (
                    <th
                      key={d}
                      className="min-w-20 px-2 py-3 text-center font-mono text-[11px] text-zinc-600"
                    >
                      {d.slice(5)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-border-subtle">
                {calendarQuery.data.items.map((row) => (
                  <tr key={row.equipmentId}>
                    <td className="sticky left-0 z-10 bg-surface-card px-4 py-3">
                      <div className="flex items-center gap-1.5 font-semibold text-brand-ink">
                        <span>{row.name}</span>
                        {row.hasConflicts && (
                          <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-red-600" />
                        )}
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px] text-zinc-500">
                        <span>Total {row.totalQuantity}</span>
                        {(row.setupBufferDays > 0 || row.pickupBufferDays > 0) && (
                          <span className="rounded bg-teal-50 px-1.5 py-0.5 font-medium text-brand-secondary">
                            {row.setupBufferDays}d setup / {row.pickupBufferDays}d pickup
                          </span>
                        )}
                      </div>
                    </td>

                    {row.days.map((cell) => {
                      const isPartiallyReserved =
                        cell.status !== 'SOLD_OUT' &&
                        (cell.status === 'LOW_STOCK' ||
                          cell.confirmedQuantity > 0 ||
                          cell.heldQuantity > 0);
                      return (
                        <td key={cell.date} className="px-1.5 py-2 text-center">
                          <div
                            title={`Date: ${cell.date} | Confirmed: ${cell.confirmedQuantity} | Held: ${cell.heldQuantity} | Available: ${cell.availableQuantity}`}
                            className={`rounded-lg px-1.5 py-1.5 font-mono text-[11px] ${
                              cell.status === 'SOLD_OUT'
                                ? 'bg-red-100 font-bold text-red-900'
                                : isPartiallyReserved
                                  ? 'bg-amber-100 font-semibold text-amber-900'
                                  : 'bg-emerald-50 text-emerald-900'
                            }`}
                          >
                            <div>
                              {cell.availableQuantity}/{cell.totalQuantity}
                            </div>
                            {(cell.confirmedQuantity > 0 || cell.heldQuantity > 0) && (
                              <div className="text-[10px] opacity-85">
                                C:{cell.confirmedQuantity} H:{cell.heldQuantity}
                              </div>
                            )}
                          </div>
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="flex items-start gap-2 rounded-xl border border-border-subtle bg-surface-card p-3.5 text-xs text-zinc-600">
            <Info className="mt-0.5 h-4 w-4 shrink-0 text-brand-primary" />
            <span>
              <strong>Legend:</strong> <code>C</code> = Confirmed booking allocations,{' '}
              <code>H</code> = Active unexpired holds. Select any equipment above to simulate its
              exact setup and pickup buffer window.
            </span>
          </div>
        </div>
      ) : (
        <EmptyState
          title="No active equipment to display on calendar"
          description="Add rental equipment first to track daily allocations and availability."
        />
      )}
    </div>
  );
}
