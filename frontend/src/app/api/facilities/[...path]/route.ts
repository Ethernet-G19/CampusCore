import { NextRequest } from 'next/server';
import { bookingFailure, proxyBooking } from '@/lib/booking-proxy';
export const dynamic = 'force-dynamic';
type Context = { params: { path: string[] } };
export function GET(request: NextRequest, { params }: Context) {
  return params.path.length === 2 && params.path[1] === 'availability'
    ? proxyBooking(request, 'availability', { id: params.path[0] }) : bookingFailure(404);
}
export function PATCH(request: NextRequest, { params }: Context) {
  return params.path.length === 1 ? proxyBooking(request, 'updateFacility', { id: params.path[0] }) : bookingFailure(404);
}
