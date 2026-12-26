import { NextRequest } from 'next/server';
import { authorizeProxyRequest, calendarErrorResponse, forwardBackend } from '@/lib/calendar-proxy';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const auth = await authorizeProxyRequest(request, false);
  if ('error' in auth) return auth.error;

  return forwardBackend('/api/v1/slot-matcher/consent', 'GET', auth.token);
}

export async function PUT(request: NextRequest) {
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
    typeof rawBody !== 'object' ||
    rawBody === null ||
    typeof (rawBody as Record<string, unknown>).consented !== 'boolean'
  ) {
    return calendarErrorResponse(400, 'Consent payload must include a boolean consented field.');
  }

  return forwardBackend(
    '/api/v1/slot-matcher/consent',
    'PUT',
    auth.token,
    JSON.stringify({ consented: (rawBody as { consented: boolean }).consented })
  );
}
