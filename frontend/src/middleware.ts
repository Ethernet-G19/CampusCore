import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { jwtVerify } from 'jose';

// Issue 8: Centralize JWT security without fallback secrets
const secret = process.env.JWT_SECRET;
if (!secret) {
  throw new Error('JWT_SECRET environment variable is missing');
}
const JWT_SECRET = new TextEncoder().encode(secret);

export async function middleware(request: NextRequest) {
  // Issue 2: Use the consistent authentication cookie name
  const token = request.cookies.get('campuscore_token')?.value; 
  const { pathname } = request.nextUrl;

  const isDashboard = pathname.startsWith('/dashboard');
  const isAdminRoute = pathname.startsWith('/admin/academic');

  if (isDashboard || isAdminRoute) {
    if (!token) {
      return NextResponse.redirect(new URL('/auth/login', request.url));
    }

    try {
      // 1. Verify token signature and expiration
      const { payload } = await jwtVerify(token, JWT_SECRET);
      
      // 2. Issue 3: Enforce strict role authorization for the academic dashboard
      const role = payload.role as string;
      if (isAdminRoute && role !== 'ADMIN' && role !== 'SYSTEM_ADMIN') {
        return NextResponse.redirect(new URL('/dashboard', request.url));
      }

      return NextResponse.next();
    } catch {
      // Token is invalid, forged, or expired
      const response = NextResponse.redirect(new URL('/auth/login', request.url));
      response.cookies.delete('campuscore_token'); // Clear the consistent cookie name
      return response;
    }
  }

  return NextResponse.next();
}

export const config = {
  matcher: ['/dashboard/:path*', '/admin/academic/:path*'],
};