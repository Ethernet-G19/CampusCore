import { NextRequest } from 'next/server';
import { authorizeProxyRequest, calendarErrorResponse, forwardBackend } from '@/lib/calendar-proxy';

export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest) {
  const auth = await authorizeProxyRequest(request, true);
  if ('error' in auth) return auth.error;

  if (request.headers.get('content-type')?.split(';')[0].trim().toLowerCase() !== 'application/json') {
    return calendarErrorResponse(415);
  }

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return calendarErrorResponse(400, 'Invalid JSON request body');
  }

  if (
    rawBody &&
    typeof rawBody === 'object' &&
    !Array.isArray(rawBody) &&
    Object.prototype.hasOwnProperty.call(rawBody, 'minDurationMinutes')
  ) {
    const mins = (rawBody as Record<string, unknown>).minDurationMinutes;
    if (mins !== undefined && mins !== null) {
      if (typeof mins !== 'number' || !Number.isInteger(mins) || mins < 15 || mins > 1440) {
        return calendarErrorResponse(
          400,
          'Minimum meeting duration must be a whole number between 15 and 1440 minutes.'
        );
      }
    }
  }

  return forwardBackend('/api/v1/slot-matcher/search', 'POST', auth.token, JSON.stringify(rawBody));
}