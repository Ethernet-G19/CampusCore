import { NextRequest, NextResponse } from 'next/server';
import { refreshSession } from '@/lib/refresh';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  // A redirected prefetch must never consume a refresh token here.
  if (request.headers.get('next-router-prefetch') === '1'
      || /prefetch/i.test(request.headers.get('purpose') || '')
      || /prefetch/i.test(request.headers.get('sec-purpose') || '')) {
    return NextResponse.json({ error: 'Authentication required' }, {
      status: 401, headers: { 'Cache-Control': 'no-store', Vary: 'Cookie' },
    });
  }
  const next = request.nextUrl.searchParams.get('next') || '/dashboard';
  const safe = next === '/dashboard' || next.startsWith('/dashboard/') || next.startsWith('/admin/');
  return refreshSession(request, new URL(safe && !next.includes('\\') ? next : '/dashboard', request.url));
}
