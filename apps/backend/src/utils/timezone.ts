import { DateTime } from 'luxon';
import { BadRequestError } from './errors';

export const DEFAULT_HOSPITAL_TIMEZONE = 'Asia/Kolkata';

export function assertValidTimeZone(tz: string): string {
  const dt = DateTime.now().setZone(tz);
  if (!dt.isValid) {
    throw new BadRequestError(`Invalid IANA time zone: ${tz}`, 'INVALID_TIMEZONE');
  }
  return tz;
}

export function parseTimeString(hhmm: string): { hour: number; minute: number } {
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(hhmm.trim());
  if (!match) {
    throw new BadRequestError(`Invalid HH:MM time format: ${hhmm}`);
  }
  return { hour: Number(match[1]), minute: Number(match[2]) };
}

/**
 * Converts a YYYY-MM-DD date + HH:MM local time in an IANA zone to a UTC JS Date.
 */
export function localDateAndTimeToUtc(dateIso: string, hhmm: string, zone: string): Date {
  assertValidTimeZone(zone);
  const { hour, minute } = parseTimeString(hhmm);
  const dt = DateTime.fromISO(dateIso, { zone }).set({
    hour,
    minute,
    second: 0,
    millisecond: 0
  });
  if (!dt.isValid) {
    throw new BadRequestError(`Invalid local date/time in zone ${zone}`);
  }
  return dt.toUTC().toJSDate();
}

/**
 * Checks whether a UTC [startAt, endAt) interval fits within a provider's local availability window.
 */
export function isIntervalWithinAvailability(
  startAtUtc: Date,
  endAtUtc: Date,
  availabilities: Array<{ dayOfWeek: number; startTime: string; endTime: string; timezone: string; isActive: boolean }>
): boolean {
  for (const avail of availabilities) {
    if (!avail.isActive) continue;
    const zone = avail.timezone || DEFAULT_HOSPITAL_TIMEZONE;
    const localStart = DateTime.fromJSDate(startAtUtc, { zone: 'utc' }).setZone(zone);
    const localEnd = DateTime.fromJSDate(endAtUtc, { zone: 'utc' }).setZone(zone);

    if (!localStart.isValid || !localEnd.isValid) continue;
    // Luxon weekday: 1=Mon..7=Sun -> JS/Schema dayOfWeek: 0=Sun..6=Sat
    const localDayOfWeek = localStart.weekday % 7;
    if (localDayOfWeek !== avail.dayOfWeek) continue;
    if (!localStart.hasSame(localEnd, 'day')) continue;

    const { hour: sh, minute: sm } = parseTimeString(avail.startTime);
    const { hour: eh, minute: em } = parseTimeString(avail.endTime);

    const windowStart = localStart.set({ hour: sh, minute: sm, second: 0, millisecond: 0 });
    const windowEnd = localStart.set({ hour: eh, minute: em, second: 0, millisecond: 0 });

    if (localStart >= windowStart && localEnd <= windowEnd) {
      return true;
    }
  }
  return false;
}
