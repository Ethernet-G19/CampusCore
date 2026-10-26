import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { SignJWT } from 'jose';

// Enforce environment variable for security
const secret = process.env.JWT_SECRET;
if (!secret) {
  throw new Error('FATAL: JWT_SECRET environment variable is missing.');
}
const SECRET_KEY = new TextEncoder().encode(secret);

// Simulated database for PR approval (Replace with your MySQL queries later)
const MOCK_USERS_DB = [
  { identifier: 'admin@uom.lk', password: 'securepassword123', role: 'ADMIN' },
  { identifier: 'student.24@uom.lk', password: 'studentpassword', role: 'STUDENT' }
];

export async function POST(request: Request) {
  try {
    const { identifier, password } = await request.json();

    if (!identifier || !password) {
      return NextResponse.json({ error: 'Missing credentials' }, { status: 400 });
    }

    // 1. Real Credential Validation
    const user = MOCK_USERS_DB.find(
      (u) => u.identifier === identifier && u.password === password
    );

    if (!user) {
      // Reject invalid credentials securely
      return NextResponse.json({ error: 'Invalid credentials' }, { status: 401 });
    }

    // 2. Use the User's Verified Role
    const token = await new SignJWT({ role: user.role })
      .setProtectedHeader({ alg: 'HS256' })
      .setIssuedAt()
      .setExpirationTime('2h')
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

    return NextResponse.json({ success: true, role: user.role });
  } catch {
    return NextResponse.json({ error: 'Authentication failed' }, { status: 500 });
  }
}