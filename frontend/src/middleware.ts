import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { jwtVerify } from 'jose';

// Edge-safe Base64 decoder
function base64ToUint8Array(base64: string) {
  const binaryString = atob(base64);
  const bytes = new Uint8Array(binaryString.length);
  for (let i = 0; i < binaryString.length; i++) {
    bytes[i] = binaryString.charCodeAt(i);
  }
  return bytes;
}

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
      const secretStr = process.env.JWT_SECRET || '';
      const JWT_SECRET = base64ToUint8Array(secretStr);
      
      const { payload } = await jwtVerify(token, JWT_SECRET, {
        algorithms: ['HS256'] // Explicitly match backend algorithm
      });
      const role = payload.role as string;
      
      // Enforce exact backend role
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