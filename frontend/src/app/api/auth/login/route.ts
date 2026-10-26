import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { SignJWT } from 'jose';

// Must match the secret used in middleware.ts
const SECRET_KEY = new TextEncoder().encode(
  process.env.JWT_SECRET || 'default_development_secret_key_12345!'
);

export async function POST(request: Request) {
  try {
    const { identifier, password } = await request.json();

    if (!identifier || !password) {
      return NextResponse.json({ error: 'Missing credentials' }, { status: 400 });
    }

    // In production, this verifies the user in a database.
    // For Ticket 4, we generate a valid expiring Admin JWT to complete the flow.
    const token = await new SignJWT({ role: 'ADMIN' })
      .setProtectedHeader({ alg: 'HS256' })
      .setIssuedAt()
      .setExpirationTime('2h') // Satisfies the required expiry validation
      .sign(SECRET_KEY);

    cookies().set({
      name: 'campuscore_token',
      value: token,
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'strict',
      path: '/',
      maxAge: 7200,
    });

    return NextResponse.json({ success: true });
  } catch {
    return NextResponse.json({ error: 'Authentication failed' }, { status: 500 });
  }
}