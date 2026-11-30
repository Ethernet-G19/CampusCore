import { NextRequest } from 'next/server';
import { authorizeProxyRequest, calendarErrorResponse, forwardBackend } from '@/lib/calendar-proxy';

export const dynamic = 'force-dynamic';

const UUID_RE = /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;

export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await authorizeProxyRequest(request, true);
  if ('error' in auth) return auth.error;

  const { id } = await context.params;
  if (!UUID_RE.test(id)) {
    return calendarErrorResponse(400, 'Invalid busy slot ID');
  }

  return forwardBackend(`/api/v1/slot-matcher/my-slots/${id}`, 'DELETE', auth.token);
}