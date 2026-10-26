import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { jwtVerify } from 'jose';

// This secret must match your local .env.local file and the backend
const JWT_SECRET = new TextEncoder().encode(process.env.JWT_SECRET);

export async function middleware(request: NextRequest) {
  // Assuming your login API stores the token in a cookie named 'token'
  const token = request.cookies.get('token')?.value; 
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
      
      // 2. Enforce System Admin role for the academic dashboard
      if (isAdminRoute && payload.role !== 'ADMIN' && payload.role !== 'SYSTEM_ADMIN') {
        return NextResponse.redirect(new URL('/dashboard', request.url));
      }

      return NextResponse.next();
    } catch  {
      // Token is invalid, forged, or expired
      const response = NextResponse.redirect(new URL('/auth/login', request.url));
      response.cookies.delete('token'); // Clear the bad cookie
      return response;
    }
  }

  return NextResponse.next();
}

export const config = {
  // Apply middleware to both route trees
  matcher: ['/dashboard/:path*', '/admin/academic/:path*'],
};