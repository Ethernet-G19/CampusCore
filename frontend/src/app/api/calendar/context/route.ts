import { NextRequest } from 'next/server';
import { authorizeProxyRequest, forwardBackend } from '@/lib/calendar-proxy';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const auth = await authorizeProxyRequest(request, false);
  if ('error' in auth) return auth.error;

  return forwardBackend('/api/v1/calendar/context', 'GET', auth.token);
}
