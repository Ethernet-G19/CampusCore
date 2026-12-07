import type { Availability, Booking, BookingInput, BookingSession, Facility } from '@/types/booking';
import { parseAvailability, parseBooking, parseBookingInput, parseBookingSession, parseFacility, parseList, isBookingDate, isBookingId, isBookingZone } from '@/lib/booking-contract';
import { ApiError } from './api';

let refreshInFlight: Promise<void> | null = null;
let sessionGeneration = 0;
async function send(url: string, options: RequestInit): Promise<Response> {
  try { return await fetch(url, { ...options, credentials: 'same-origin', cache: 'no-store' }); }
  catch { throw new ApiError(0, 'Connection failed', 'Unable to reach the booking service. Please retry.'); }
}
async function bookingRequest(url: string, options: RequestInit): Promise<unknown> {
  const generation = sessionGeneration;
  let response = await send(url, options);
  if (response.status === 401) {
    // A late 401 from before a completed renewal should reuse the new cookie, not rotate again.
    if (generation === sessionGeneration) {
      if (!refreshInFlight) refreshInFlight = (async () => {
        const renewal = await send('/api/auth/refresh', { method: 'POST' });
        if (!renewal.ok) throw new ApiError(renewal.status, 'Session error', renewal.status === 401 ? 'Please sign in again.' : 'Session renewal unavailable. Please retry.');
        sessionGeneration += 1;
      })().finally(() => { refreshInFlight = null; });
      await refreshInFlight;
    }
    response = await send(url, options);
  }
  const value: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const message = value && typeof value === 'object' ? (value as Record<string, unknown>).message : null;
    throw new ApiError(response.status, 'Booking request failed', typeof message === 'string' ? message : response.status === 400 ? 'Check the booking details before submitting.'
      : response.status === 403 ? 'You are not allowed to perform this operation.'
      : response.status === 404 ? 'The requested booking or facility is no longer available.'
      : response.status === 409 ? 'This booking or its availability has changed. Refresh to review the latest details.'
      : 'Booking service unavailable. Please try again later.');
  }
  return value;
}
function valid<T>(value: T | null): T {
  if (value === null) throw new ApiError(502, 'Invalid response', 'The booking service returned an invalid response.');
  return value;
}
export async function getBookingSession(): Promise<BookingSession> { return valid(parseBookingSession(await bookingRequest('/api/bookings/context', { method: 'GET' }))); }
export async function getFacilities(): Promise<Facility[]> { return valid(parseList(await bookingRequest('/api/facilities', { method: 'GET' }), parseFacility)); }
export async function getMyBookings(): Promise<Booking[]> { return valid(parseList(await bookingRequest('/api/bookings/me', { method: 'GET' }), parseBooking)); }
export async function getPendingBookings(): Promise<Booking[]> { return valid(parseList(await bookingRequest('/api/bookings/pending', { method: 'GET' }), parseBooking)); }
export async function getAvailability(id: string, date: string, zone: string): Promise<Availability> {
  if (!isBookingId(id) || !isBookingDate(date) || !isBookingZone(zone)) throw new ApiError(400, 'Invalid availability', 'Choose a valid facility and date.');
  return valid(parseAvailability(await bookingRequest(`/api/facilities/${id}/availability?date=${encodeURIComponent(date)}&zone=${encodeURIComponent(zone)}`, { method: 'GET' })));
}
export async function requestBooking(input: BookingInput): Promise<Booking> {
  const body = parseBookingInput(input);
  if (!body) throw new ApiError(400, 'Invalid booking', 'Choose a future start, a later end and a purpose.');
  return valid(parseBooking(await bookingRequest('/api/bookings', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })));
}
export async function changeBooking(id: string, action: 'cancel' | 'approve' | 'reject'): Promise<Booking> {
  if (!isBookingId(id) || !['cancel', 'approve', 'reject'].includes(action)) throw new ApiError(400, 'Invalid booking', 'Choose a valid booking action.');
  return valid(parseBooking(await bookingRequest(`/api/bookings/${id}/${action}`, { method: 'PATCH' })));
}
