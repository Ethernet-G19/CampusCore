import { NextRequest } from 'next/server';
import { bookingFailure, proxyBooking } from '@/lib/booking-proxy';
export const dynamic = 'force-dynamic';
type Context = { params: { path: string[] } };
export function GET(request: NextRequest, { params }: Context) {
  const name = params.path[0];
  return params.path.length === 1 && ['me', 'pending', 'context'].includes(name)
    ? proxyBooking(request, name === 'me' ? 'mine' : name === 'pending' ? 'pending' : 'context') : bookingFailure(404);
}
export function PATCH(request: NextRequest, { params }: Context) {
  return params.path.length === 2 ? proxyBooking(request, 'action', { id: params.path[0], action: params.path[1] }) : bookingFailure(404);
}
