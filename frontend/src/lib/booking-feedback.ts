import { ApiError } from '@/services/api';

export interface BookingFailure { message: string; status: number }
export function bookingFailureFeedback(error: unknown, mutation = false): BookingFailure {
  const status = error instanceof ApiError ? error.status : 0;
  if (mutation && status === 0) return { status,
    message: 'Connection interrupted. Refresh bookings to check whether the change was saved.' };
  return { status, message: error instanceof ApiError ? error.message : 'Unable to load bookings. Please retry.' };
}
export function canRetryBookingFailure(failure: BookingFailure): boolean {
  return failure.status === 0 || failure.status === 429 || failure.status >= 500;
}
