import { NextRequest, NextResponse } from 'next/server';
import { AUTH_COOKIE_NAME, verifyToken } from './auth';
import { BACKEND_URL, PRIVATE_HEADERS } from './session';
import { isBookingDate, isBookingId, isBookingZone, parseAvailability, parseBooking, parseBookingInput,
  parseBookingSession, parseFacility, parseFacilityInput, parseFacilityUpdate, parseList } from './booking-contract';

type Operation = 'catalogue' | 'createFacility' | 'updateFacility' | 'availability' | 'request' | 'mine' | 'pending' | 'action' | 'context';
const safeMessages = new Set(['The facility already has an approved booking in this time range', 'Booking status transition is not allowed',
  'Bookings cannot be cancelled once they have started', 'This facility is not accepting bookings',
  'Only the requester can cancel this booking', 'Your account is not assigned to a faculty',
  'You cannot access facilities or bookings outside your faculty', 'Only administrators may manage facilities', 'Your academic assignment does not permit booking review', 'You cannot review your own booking',
  'Start time must be in the future', 'End time must be after start time', 'Selected date has no valid time in this zone']);
export function bookingFailure(status: number, message?: string) {
  const defaults: Record<number, string> = { 400: 'Check the booking details before submitting.', 401: 'Please sign in again.',
    403: 'You are not allowed to perform this operation.', 404: 'The requested facility or booking was not found.',
    409: 'This booking or its availability has changed. Refresh to review the latest details.', 415: 'Use an application/json request body.',
    429: 'Too many requests. Please try again later.', 502: 'The booking service returned an invalid response.', 503: 'Booking service unavailable. Please retry.' };
  return NextResponse.json({ status, error: 'Booking request failed', message: message || defaults[status] || defaults[503] }, { status, headers: PRIVATE_HEADERS });
}
export async function proxyBooking(request: NextRequest, operation: Operation, params: { id?: string; action?: string } = {}) {
  const mutating = ['createFacility', 'updateFacility', 'request', 'action'].includes(operation);
  if (mutating || request.headers.has('origin') || request.headers.get('sec-fetch-site') === 'cross-site') {
    let origin: string;
    try { origin = new URL(`${request.nextUrl.protocol}//${request.headers.get('host') ?? request.nextUrl.host}`).origin; }
    catch { return bookingFailure(403); }
    if (request.headers.get('origin') !== origin || request.headers.get('sec-fetch-site') === 'cross-site') return bookingFailure(403);
  }
  const token = request.cookies.get(AUTH_COOKIE_NAME)?.value;
  if (!token || !await verifyToken(token)) return bookingFailure(401);
  if (['updateFacility', 'availability', 'action'].includes(operation) && !isBookingId(params.id)) return bookingFailure(400);
  if (operation === 'action' && !['cancel', 'approve', 'reject'].includes(params.action || '')) return bookingFailure(404);
  const paths: Record<Operation, string> = { catalogue: 'facilities', createFacility: 'facilities', updateFacility: `facilities/${params.id}`,
    availability: `facilities/${params.id}/availability`, request: 'bookings', mine: 'bookings/me', pending: 'bookings/pending',
    action: `bookings/${params.id}/${params.action}`, context: 'session' };
  const url = new URL(`${BACKEND_URL.replace(/\/$/, '')}/api/v1/${paths[operation]}`);
  if (operation === 'availability') {
    const dates = request.nextUrl.searchParams.getAll('date'); const zones = request.nextUrl.searchParams.getAll('zone');
    if (dates.length !== 1 || !isBookingDate(dates[0]) || zones.length > 1 || zones.length === 1 && !isBookingZone(zones[0])) return bookingFailure(400);
    url.searchParams.set('date', dates[0]); if (zones.length) url.searchParams.set('zone', zones[0]);
  }
  let body: string | undefined;
  if (['createFacility', 'updateFacility', 'request'].includes(operation)) {
    if (request.headers.get('content-type')?.split(';')[0].trim().toLowerCase() !== 'application/json') return bookingFailure(415);
    let value: unknown;
    try { value = await request.json(); } catch { return bookingFailure(400); }
    const input = operation === 'request' ? parseBookingInput(value) : operation === 'createFacility' ? parseFacilityInput(value) : parseFacilityUpdate(value);
    if (!input) return bookingFailure(400); body = JSON.stringify(input);
  }
  const method = operation === 'updateFacility' || operation === 'action' ? 'PATCH' : mutating ? 'POST' : 'GET';
  try {
    const response = await fetch(url.toString(), { method, cache: 'no-store', redirect: 'manual', signal: AbortSignal.timeout(15000),
      headers: { Accept: 'application/json', Authorization: `Bearer ${token}`, ...(body ? { 'Content-Type': 'application/json' } : {}) }, ...(body ? { body } : {}) });
    if (response.status >= 300 && response.status < 400) return bookingFailure(502);
    const value: unknown = await response.json().catch(() => null);
    if (!response.ok) {
      const status = [400, 401, 403, 404, 409, 415, 429].includes(response.status) ? response.status : 503;
      const message = value && typeof value === 'object' ? (value as Record<string, unknown>).message : null;
      return bookingFailure(status, typeof message === 'string' && safeMessages.has(message) ? message : undefined);
    }
    const expected = operation === 'request' || operation === 'createFacility' ? 201 : 200;
    if (response.status !== expected) return bookingFailure(502);
    const result = operation === 'context' ? parseBookingSession(value) : operation === 'catalogue' ? parseList(value, parseFacility)
      : operation === 'mine' || operation === 'pending' ? parseList(value, parseBooking)
      : operation === 'availability' ? parseAvailability(value) : operation === 'createFacility' || operation === 'updateFacility' ? parseFacility(value) : parseBooking(value);
    if (result === null) return bookingFailure(502);
    if (operation === 'availability') {
      const a = parseAvailability(result)!;
      if (a.facilityId !== params.id || a.date !== url.searchParams.get('date') || a.zone !== (url.searchParams.get('zone') || 'UTC')) return bookingFailure(502);
    }
    if (operation !== 'pending') {
      const rows = Array.isArray(result) ? result : [result];
      for (const row of rows) if (row && typeof row === 'object' && 'requesterName' in row) delete row.requesterName;
    }
    if (operation === 'action' && parseBooking(result)?.id !== params.id) return bookingFailure(502);
    return NextResponse.json(result, { status: expected, headers: PRIVATE_HEADERS });
  } catch { return bookingFailure(503); }
}
