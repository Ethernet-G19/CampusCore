import { NextRequest } from 'next/server';
import { authorizeProxyRequest, calendarErrorResponse, forwardBackend } from '@/lib/calendar-proxy';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const auth = await authorizeProxyRequest(request, false);
  if ('error' in auth) return auth.error;

  const from = request.nextUrl.searchParams.get('from');
  const to = request.nextUrl.searchParams.get('to');
  if (!from || !to) {
    return calendarErrorResponse(400, "Both 'from' and 'to' query parameters are required");
  }

  const query = `?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`;
  return forwardBackend(`/api/v1/calendar/events${query}`, 'GET', auth.token);
}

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

  return forwardBackend('/api/v1/calendar/events', 'POST', auth.token, JSON.stringify(rawBody));
}