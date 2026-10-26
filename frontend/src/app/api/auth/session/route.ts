import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { jwtVerify } from 'jose';

// Must match the secret used in middleware.ts
const SECRET_KEY = new TextEncoder().encode(
  process.env.JWT_SECRET || 'default_development_secret_key_12345!'
);

export async function POST(request: Request) {
  const { token } = await request.json();
  
  if (!token) {
    return NextResponse.json({ error: 'Token missing' }, { status: 400 });
  }

  try {
    // Verify the token cryptographically BEFORE creating the session cookie
    await jwtVerify(token, SECRET_KEY);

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
    // Reject forged or expired tokens
    return NextResponse.json({ error: 'Invalid or expired token' }, { status: 401 });
  }
}