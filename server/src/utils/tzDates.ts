import { BadRequestError } from './AppError';

const CALENDAR_DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;
const MS_PER_DAY = 86_400_000;

/**
 * Parses a strict YYYY-MM-DD calendar date into UTC noon epoch ms to eliminate DST/offset drift.
 */
function parseCalendarDateToUtcNoonMs(dateStr: string): number {
  if (!CALENDAR_DATE_REGEX.test(dateStr)) {
    throw new BadRequestError(`Invalid calendar date format "${dateStr}". Expected YYYY-MM-DD.`);
  }
  const [yearStr, monthStr, dayStr] = dateStr.split('-');
  const year = Number(yearStr);
  const month = Number(monthStr);
  const day = Number(dayStr);

  const utcDate = new Date(Date.UTC(year, month - 1, day, 12, 0, 0, 0));
  if (
    utcDate.getUTCFullYear() !== year ||
    utcDate.getUTCMonth() + 1 !== month ||
    utcDate.getUTCDate() !== day
  ) {
    throw new BadRequestError(`Invalid calendar date "${dateStr}".`);
  }
  return utcDate.getTime();
}

function formatUtcNoonMsToCalendarDate(utcNoonMs: number): string {
  return new Date(utcNoonMs).toISOString().slice(0, 10);
}

export function assertValidCalendarDate(dateStr: string): string {
  parseCalendarDateToUtcNoonMs(dateStr);
  return dateStr;
}

/**
 * Computes today's YYYY-MM-DD calendar date in the given IANA timezone (default Asia/Kolkata).
 */
export function getTodayInTimezone(timeZone = 'Asia/Kolkata', now: Date = new Date()): string {
  try {
    const formatter = new Intl.DateTimeFormat('en-CA', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    });
    const parts = formatter.formatToParts(now);
    const year = parts.find((p) => p.type === 'year')?.value;
    const month = parts.find((p) => p.type === 'month')?.value;
    const day = parts.find((p) => p.type === 'day')?.value;
    if (!year || !month || !day) {
      throw new Error('Missing date parts');
    }
    return `${year}-${month}-${day}`;
  } catch {
    throw new BadRequestError(`Unsupported business timezone "${timeZone}"`);
  }
}

export function addCalendarDays(dateStr: string, offsetDays: number): string {
  const baseMs = parseCalendarDateToUtcNoonMs(dateStr);
  return formatUtcNoonMsToCalendarDate(baseMs + offsetDays * MS_PER_DAY);
}

export function diffCalendarDays(startDateStr: string, endDateStr: string): number {
  const startMs = parseCalendarDateToUtcNoonMs(startDateStr);
  const endMs = parseCalendarDateToUtcNoonMs(endDateStr);
  return Math.round((endMs - startMs) / MS_PER_DAY);
}

export function enumerateCalendarDates(startDateStr: string, endDateStr: string): string[] {
  const diff = diffCalendarDays(startDateStr, endDateStr);
  if (diff < 0) {
    throw new BadRequestError(
      `End date (${endDateStr}) cannot precede start date (${startDateStr}).`,
    );
  }
  const dates: string[] = [];
  for (let i = 0; i <= diff; i += 1) {
    dates.push(addCalendarDays(startDateStr, i));
  }
  return dates;
}

export function validateBookingDateWindow(params: {
  eventStartDate: string;
  eventEndDate: string;
  vendorTimezone?: string;
  maxBookingDurationDays?: number;
  maxAdvanceBookingDays?: number;
  now?: Date;
}): { rentalDays: number; todayVendorTz: string } {
  const {
    eventStartDate,
    eventEndDate,
    vendorTimezone = 'Asia/Kolkata',
    maxBookingDurationDays = 30,
    maxAdvanceBookingDays = 365,
    now = new Date(),
  } = params;

  assertValidCalendarDate(eventStartDate);
  assertValidCalendarDate(eventEndDate);
  const todayVendorTz = getTodayInTimezone(vendorTimezone, now);

  if (diffCalendarDays(todayVendorTz, eventStartDate) < 0) {
    throw new BadRequestError(
      `Event start date (${eventStartDate}) cannot be in the past (${vendorTimezone} today: ${todayVendorTz}).`,
    );
  }

  if (diffCalendarDays(todayVendorTz, eventStartDate) > maxAdvanceBookingDays) {
    throw new BadRequestError(
      `Bookings can be made at most ${maxAdvanceBookingDays} days in advance.`,
    );
  }

  const diff = diffCalendarDays(eventStartDate, eventEndDate);
  if (diff < 0) {
    throw new BadRequestError('Event end date must be on or after start date.');
  }

  const rentalDays = diff + 1;
  if (rentalDays > maxBookingDurationDays) {
    throw new BadRequestError(
      `Maximum booking duration is ${maxBookingDurationDays} days (requested ${rentalDays}).`,
    );
  }

  return { rentalDays, todayVendorTz };
}

export function expandBufferRange(params: {
  eventStartDate: string;
  eventEndDate: string;
  setupBufferDays: number;
  pickupBufferDays: number;
}): {
  allocationStartDate: string;
  allocationEndDate: string;
  allocationDates: string[];
} {
  const allocationStartDate = addCalendarDays(params.eventStartDate, -params.setupBufferDays);
  const allocationEndDate = addCalendarDays(params.eventEndDate, params.pickupBufferDays);
  const allocationDates = enumerateCalendarDates(allocationStartDate, allocationEndDate);
  return { allocationStartDate, allocationEndDate, allocationDates };
}
