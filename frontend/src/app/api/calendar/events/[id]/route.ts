import { NextRequest } from 'next/server';
import { authorizeProxyRequest, calendarErrorResponse, forwardBackend } from '@/lib/calendar-proxy';

export const dynamic = 'force-dynamic';

const UUID_RE = /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;

export async function PUT(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await authorizeProxyRequest(request, true);
  if ('error' in auth) return auth.error;

  const { id } = await context.params;
  if (!UUID_RE.test(id)) {
    return calendarErrorResponse(400, 'Invalid event ID');
  }

  if (request.headers.get('content-type')?.split(';')[0].trim().toLowerCase() !== 'application/json') {
    return calendarErrorResponse(415);
  }

  let body: string;
  try {
    body = JSON.stringify(await request.json());
  } catch {
    return calendarErrorResponse(400, 'Invalid JSON request body');
  }

  return forwardBackend(`/api/v1/calendar/events/${id}`, 'PUT', auth.token, body);
}

export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await authorizeProxyRequest(request, true);
  if ('error' in auth) return auth.error;

  const { id } = await context.params;
  if (!UUID_RE.test(id)) {
    return calendarErrorResponse(400, 'Invalid event ID');
  }

  return forwardBackend(`/api/v1/calendar/events/${id}`, 'DELETE', auth.token);
}