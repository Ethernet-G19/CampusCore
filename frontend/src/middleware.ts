import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { jwtVerify } from 'jose';

const secret = process.env.JWT_SECRET;
if (!secret) {
  throw new Error('JWT_SECRET environment variable is missing');
}
// Step 5: Base64 decode the secret to match Spring Boot
const JWT_SECRET = Buffer.from(secret, 'base64');

export async function middleware(request: NextRequest) {
  const token = request.cookies.get('campuscore_token')?.value; 
  const { pathname } = request.nextUrl;

  const isDashboard = pathname.startsWith('/dashboard');
  const isAdminRoute = pathname.startsWith('/admin/academic');

  if (isDashboard || isAdminRoute) {
    if (!token) {
      return NextResponse.redirect(new URL('/auth/login', request.url));
    }

    try {
      const { payload } = await jwtVerify(token, JWT_SECRET);
      const role = payload.role as string;
      
      // Step 7: Enforce exact backend role
      if (isAdminRoute && role !== 'SYSTEM_ADMIN') {
        return NextResponse.redirect(new URL('/dashboard', request.url));
      }

      return NextResponse.next();
    } catch {
      const response = NextResponse.redirect(new URL('/auth/login', request.url));
      response.cookies.delete('campuscore_token'); 
      return response;
    }
  }

  return NextResponse.next();
}

export const config = {
  matcher: ['/dashboard/:path*', '/admin/academic/:path*'],
};