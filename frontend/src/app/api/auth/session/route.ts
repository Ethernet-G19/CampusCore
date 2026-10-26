import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { jwtVerify } from 'jose';

// 1. Remove the fallback secret and fail securely
const secret = process.env.JWT_SECRET;
if (!secret) {
  throw new Error('FATAL: JWT_SECRET environment variable is missing.');
}
const SECRET_KEY = new TextEncoder().encode(secret);

export async function POST(request: Request) {
  try {
    const { token } = await request.json();

    if (!token) {
      return NextResponse.json({ error: 'Token is missing' }, { status: 400 });
    }

    // Verify cryptographic signature
    const { payload } = await jwtVerify(token, SECRET_KEY);

    // 2. Validate required claims before creating sessions
    if (!payload.exp || payload.role !== 'ADMIN') {
      return NextResponse.json({ 
        error: 'Unauthorized: Missing expiry or insufficient privileges' 
      }, { status: 403 });
    }

    cookies().set({
      name: 'campuscore_token',
      value: token,
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'strict',
      path: '/',
      maxAge: 86400,
    });

    return NextResponse.json({ success: true });
  } catch {
    // Reject forged, malformed, or expired tokens
    return NextResponse.json({ error: 'Invalid or expired token' }, { status: 401 });
  }
}