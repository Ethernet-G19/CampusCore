import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';

export function middleware(request: NextRequest) {
  // Check if the user has a stored auth token cookie
  const token = request.cookies.get('campuscore_token')?.value;
  const isDashboardRoute = request.nextUrl.pathname.startsWith('/dashboard');

  // If trying to access the dashboard without a token, redirect to login
  if (isDashboardRoute && !token) {
    return NextResponse.redirect(new URL('/auth/login', request.url));
  }

  return NextResponse.next();
}

// Only run this middleware on dashboard routes
export const config = {
  matcher: ['/dashboard', '/dashboard/:path*'],
};