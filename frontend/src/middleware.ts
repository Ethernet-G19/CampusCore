import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';

export function middleware(request: NextRequest) {
  const token = request.cookies.get('campuscore_token')?.value;
  const isDashboardRoute = request.nextUrl.pathname.startsWith('/dashboard');

  if (isDashboardRoute) {
    if (!token) {
      return NextResponse.redirect(new URL('/auth/login', request.url));
    }

    try {
      // Base64 decode the JWT payload
      const payloadBase64 = token.split('.')[1];
      const decodedJson = Buffer.from(payloadBase64, 'base64').toString();
      const payload = JSON.parse(decodedJson);

      // Verify expiration and Admin role
      if (payload.exp && Date.now() >= payload.exp * 1000) {
        return NextResponse.redirect(new URL('/auth/login', request.url));
      }
      if (payload.role !== 'ADMIN') {
        return NextResponse.redirect(new URL('/auth/login?error=unauthorized', request.url));
      }
    } catch (error) {
      // Reject malformed tokens
      return NextResponse.redirect(new URL('/auth/login', request.url));
    }
  }

  return NextResponse.next();
}

export const config = {
  matcher: ['/dashboard', '/dashboard/:path*'],
};