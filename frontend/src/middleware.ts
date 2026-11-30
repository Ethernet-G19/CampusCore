import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { AUTH_COOKIE_NAME, verifyToken } from '@/lib/auth';

export async function middleware(request: NextRequest) {
  // TEMPORARY LOCAL DEV BYPASS: remove before committing
  if (
    request.nextUrl.pathname === '/dashboard/calendar' ||
    request.nextUrl.pathname === '/dashboard/slot-matcher'
  ) {
    return NextResponse.next();
  }

  const token = request.cookies.get(AUTH_COOKIE_NAME)?.value;
  const payload = token ? await verifyToken(token) : null;
  if (!payload) {
    if (request.cookies.get('campuscore_refresh')?.value) {
      const refresh = new URL('/auth/refresh', request.url);
      refresh.searchParams.set('next', request.nextUrl.pathname + request.nextUrl.search);
      return NextResponse.redirect(refresh);
    }
    const response = NextResponse.redirect(new URL('/auth/login', request.url));
    response.cookies.delete(AUTH_COOKIE_NAME);
    return response;
  }
  if (request.nextUrl.pathname.startsWith('/admin/') && payload.role !== 'SYSTEM_ADMIN') {
    return NextResponse.redirect(new URL('/dashboard', request.url));
  }
  return NextResponse.next();
}

export const config = {
  matcher: ['/dashboard/:path*', '/admin/:path*'],
};