import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { jwtVerify } from 'jose';

// In production, this must match the secret used by your backend to sign the JWTs
const secret = process.env.JWT_SECRET;
if (!secret) {
  throw new Error('FATAL: JWT_SECRET environment variable is missing.');
}
const SECRET_KEY = new TextEncoder().encode(secret);

export async function middleware(request: NextRequest) {
  const token = request.cookies.get('campuscore_token')?.value;
  const isDashboardRoute = request.nextUrl.pathname.startsWith('/dashboard');

  if (isDashboardRoute) {
    if (!token) {
      return NextResponse.redirect(new URL('/auth/login', request.url));
    }

    try {
      // Cryptographically verify the JWT signature
      const { payload } = await jwtVerify(token, SECRET_KEY);

      // Require an expiration claim (reject tokens that never expire)
      if (!payload.exp) {
        return NextResponse.redirect(new URL('/auth/login', request.url));
      }

      // Enforce the ADMIN role
      if (payload.role !== 'ADMIN') {
        return NextResponse.redirect(new URL('/auth/login?error=unauthorized', request.url));
      }
    } catch {
      // Reject forged, malformed, or expired tokens
      return NextResponse.redirect(new URL('/auth/login', request.url));
    }
  }

  return NextResponse.next();
}

export const config = {
  matcher: ['/dashboard', '/dashboard/:path*'],
};