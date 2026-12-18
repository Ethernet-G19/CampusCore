import type { Availability, Booking, BookingInput, BookingSession, BookingStatus, Facility, FacilityInput, FacilityUpdate } from '@/types/booking';
import { parseNoticeSession } from './notice-context';

const object = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
export const isBookingId = (v: unknown): v is string => typeof v === 'string'
  && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
const text = (v: unknown, max: number): v is string => typeof v === 'string' && !!v.trim() && v.length <= max;
const capacity = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v) && v > 0 && v <= 2147483647;
export const isBookingDate = (v: unknown): v is string => typeof v === 'string' && /^[1-9]\d{3}-\d{2}-\d{2}$/.test(v)
  && Number.isFinite(Date.parse(`${v}T00:00:00Z`)) && new Date(`${v}T00:00:00Z`).toISOString().slice(0, 10) === v;
export function isBookingZone(v: unknown): v is string {
  if (typeof v !== 'string' || !v || v.length > 100) return false;
  try { new Intl.DateTimeFormat('en', { timeZone: v }); return true; } catch { return false; }
}
// Compare the microseconds returned by PostgreSQL without losing them to JS Date rounding.
function instant(v: unknown): bigint | null {
  if (typeof v !== 'string') return null;
  const match = v.match(/^([1-9]\d{3}-\d{2}-\d{2})T([01]\d|2[0-3]):([0-5]\d):([0-5]\d)(?:\.(\d{1,9}))?(Z|[+-](?:0\d|1[0-7]):[0-5]\d)$/);
  if (!match || !isBookingDate(match[1]) || !Number.isFinite(Date.parse(v))) return null;
  return BigInt(Date.parse(v)) * BigInt(1000000) + BigInt((match[5] || '').padEnd(9, '0').slice(3));
}
function positiveRange(start: unknown, end: unknown): start is string {
  const a = instant(start); const b = instant(end);
  return a !== null && b !== null && a < b;
}
export function parseBookingSession(v: unknown): BookingSession | null { return parseNoticeSession(v); }
export function canReviewBookings(v: BookingSession | null): boolean {
  return !!v && (v.role === 'SYSTEM_ADMIN' || (v.role === 'FACULTY_ADMIN' || v.role === 'MAIN_REP') && v.facultyId !== null);
}
export function canRequestBookings(v: BookingSession | null): boolean { return !!v && (v.role === 'SYSTEM_ADMIN' || v.facultyId !== null); }
export function isExpiredPendingBooking(v: Booking, now = Date.now()): boolean {
  return v.status === 'PENDING' && Date.parse(v.startTime) <= now;
}
export function canCancelBooking(v: Booking, now = Date.now()): boolean {
  return (v.status === 'PENDING' || v.status === 'APPROVED') && Date.parse(v.startTime) > now;
}
export function parseFacility(v: unknown): Facility | null {
  if (!object(v) || !isBookingId(v.id) || !text(v.name, 150) || !text(v.location, 255)
      || !(v.description === null || typeof v.description === 'string' && v.description.length <= 2000)
      || !capacity(v.capacity) || !isBookingId(v.facultyId) || !text(v.facultyName, 150) || typeof v.active !== 'boolean') return null;
  return { id: v.id, name: v.name, location: v.location, description: v.description, capacity: v.capacity,
    facultyId: v.facultyId, facultyName: v.facultyName, active: v.active };
}
export function parseFacilityInput(v: unknown): FacilityInput | null {
  if (!object(v) || !text(v.name, 150) || !text(v.location, 255) || !capacity(v.capacity) || !isBookingId(v.facultyId)
      || !(v.description == null || typeof v.description === 'string' && v.description.length <= 2000)) return null;
  return { name: v.name.trim(), location: v.location.trim(), description: typeof v.description === 'string' ? v.description.trim() : null,
    capacity: v.capacity, facultyId: v.facultyId };
}
export function parseFacilityUpdate(v: unknown): FacilityUpdate | null {
  if (!object(v)) return null;
  const result: FacilityUpdate = {};
  if (v.name != null) { if (!text(v.name, 150)) return null; result.name = v.name.trim(); }
  if (v.location != null) { if (!text(v.location, 255)) return null; result.location = v.location.trim(); }
  if (v.description != null) { if (typeof v.description !== 'string' || v.description.length > 2000) return null; result.description = v.description.trim(); }
  if (v.capacity != null) { if (!capacity(v.capacity)) return null; result.capacity = v.capacity; }
  if (v.active != null) { if (typeof v.active !== 'boolean') return null; result.active = v.active; }
  return Object.keys(result).length ? result : null;
}
export function parseBookingInput(v: unknown, now = Date.now()): BookingInput | null {
  if (!object(v) || !isBookingId(v.facilityId) || !text(v.purpose, 2000) || !positiveRange(v.startTime, v.endTime)) return null;
  if (instant(v.startTime)! <= BigInt(now) * BigInt(1000000)) return null;
  return { facilityId: v.facilityId, startTime: v.startTime, endTime: v.endTime as string, purpose: v.purpose.trim() };
}
export function parseBooking(v: unknown): Booking | null {
  if (!object(v) || !isBookingId(v.id) || !isBookingId(v.facilityId) || !text(v.facilityName, 150)
      || !isBookingId(v.facultyId) || !isBookingId(v.requesterId) || !text(v.purpose, 2000)
      || !(v.requesterName == null || text(v.requesterName, 511))
      || !positiveRange(v.startTime, v.endTime) || instant(v.createdAt) === null
      || typeof v.status !== 'string' || !['PENDING', 'APPROVED', 'REJECTED', 'CANCELLED'].includes(v.status)
      || !(v.reviewerId === null || isBookingId(v.reviewerId)) || !(v.reviewedAt === null || instant(v.reviewedAt) !== null)
      || (v.reviewerId === null) !== (v.reviewedAt === null)
      || (['APPROVED', 'REJECTED'].includes(v.status) && v.reviewerId === null)
      || (v.status === 'PENDING' && v.reviewerId !== null)) return null;
  return { id: v.id, facilityId: v.facilityId, facilityName: v.facilityName, facultyId: v.facultyId,
    requesterId: v.requesterId, reviewerId: v.reviewerId as string | null, purpose: v.purpose,
    startTime: v.startTime, endTime: v.endTime as string, status: v.status as BookingStatus,
    createdAt: v.createdAt as string, reviewedAt: v.reviewedAt as string | null,
    ...(typeof v.requesterName === 'string' ? { requesterName: v.requesterName } : {}) };
}
export function parseList<T>(value: unknown, parser: (item: unknown) => T | null): T[] | null {
  if (!Array.isArray(value)) return null;
  const items: T[] = [];
  for (const item of value) { const parsed = parser(item); if (parsed === null) return null; items.push(parsed); }
  return items;
}
export function parseAvailability(v: unknown): Availability | null {
  if (!object(v) || !isBookingId(v.facilityId) || !isBookingDate(v.date) || !isBookingZone(v.zone) || !Array.isArray(v.busyRanges)) return null;
  const busyRanges: Availability['busyRanges'] = [];
  for (const item of v.busyRanges) {
    if (!object(item) || !positiveRange(item.startTime, item.endTime)) return null;
    busyRanges.push({ startTime: item.startTime, endTime: item.endTime as string });
  }
  return { facilityId: v.facilityId, date: v.date, zone: v.zone, busyRanges };
}
export function localDateInput(date = new Date()): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}
export function localDateTimeInput(date: Date): string {
  return `${localDateInput(date)}T${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
}
export function localBookingInput(facilityId: string, start: string, end: string, purpose: string): BookingInput | null {
  if (![start, end].every((v) => /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(v))) return null;
  const a = new Date(start); const b = new Date(end);
  if (!Number.isFinite(a.getTime()) || !Number.isFinite(b.getTime()) || localDateTimeInput(a) !== start || localDateTimeInput(b) !== end) return null;
  return parseBookingInput({ facilityId, startTime: a.toISOString(), endTime: b.toISOString(), purpose });
}
