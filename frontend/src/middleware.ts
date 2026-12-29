import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { AUTH_COOKIE_NAME, verifyToken } from '@/lib/auth';

export async function middleware(request: NextRequest) {
  const token = request.cookies.get(AUTH_COOKIE_NAME)?.value;
  const payload = token ? await verifyToken(token) : null;
  if (!payload) {
    // Background prefetch must not rotate a single-use refresh token or clear a
    // session being renewed by an active page. It receives no protected content.
    const prefetch = request.headers.get('next-router-prefetch') === '1'
      || /prefetch/i.test(request.headers.get('purpose') || '')
      || /prefetch/i.test(request.headers.get('sec-purpose') || '');
    if (prefetch) return NextResponse.json({ error: 'Authentication required' }, {
      status: 401, headers: { 'Cache-Control': 'no-store', Vary: 'Cookie' },
    });
    if (request.cookies.get('campuscore_refresh')?.value) {
      const refresh = new URL('/auth/refresh', request.url);
      refresh.searchParams.set('next', request.nextUrl.pathname + request.nextUrl.search);
      return NextResponse.redirect(refresh);
    }
    const response = NextResponse.redirect(new URL('/auth/login', request.url));
    response.cookies.delete(AUTH_COOKIE_NAME);
    return response;
  }
  if (request.nextUrl.pathname.startsWith('/admin/')) {
    if (request.nextUrl.pathname === '/admin/users') {
      if (!['SYSTEM_ADMIN', 'FACULTY_ADMIN', 'MAIN_REP'].includes(payload.role)) {
        return NextResponse.redirect(new URL('/dashboard', request.url));
      }
    } else if (payload.role !== 'SYSTEM_ADMIN') {
      return NextResponse.redirect(new URL('/dashboard', request.url));
    }
  }
  return NextResponse.next();
}

export const config = {
  matcher: ['/dashboard/:path*', '/admin/:path*'],
};