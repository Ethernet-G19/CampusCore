import { NextRequest, NextResponse } from 'next/server';
import { refreshSession } from '@/lib/refresh';
import { PRIVATE_HEADERS } from '@/lib/session';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  // Next 14 hides Flight headers from middleware, then restores them for route
  // handlers. A redirected prefetch must never consume a refresh token here.
  if (request.headers.get('next-router-prefetch') === '1'
      || /prefetch/i.test(request.headers.get('purpose') || '')
      || /prefetch/i.test(request.headers.get('sec-purpose') || '')) {
    return NextResponse.json({ error: 'Authentication required' }, { status: 401, headers: PRIVATE_HEADERS });
  }
  const next = request.nextUrl.searchParams.get('next') || '/dashboard';
  const safe = next === '/dashboard' || next.startsWith('/dashboard/') || next.startsWith('/admin/');
  return refreshSession(request, new URL(safe && !next.includes('\\') ? next : '/dashboard', request.url));
}
