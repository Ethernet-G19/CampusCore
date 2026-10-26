import { NextResponse } from 'next/server';
import { jwtVerify } from 'jose';

const BACKEND_URL = process.env.BACKEND_URL || 'http://localhost:8080';
// Step 5: Base64 decode the secret to match Spring Boot
const JWT_SECRET = Buffer.from(process.env.JWT_SECRET || '', 'base64');

export async function POST(request: Request) {
  try {
    const { identifier, password } = await request.json();

    if (!identifier || !password) {
      return NextResponse.json({ error: 'Email and password are required' }, { status: 400 });
    }

    // Step 2: Use the exact versioned backend endpoint
    const backendRes = await fetch(`${BACKEND_URL}/api/v1/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: identifier, password }),
    });

    if (!backendRes.ok) {
      const status = backendRes.status === 401 || backendRes.status === 403 ? 401 : 500;
      return NextResponse.json(
        { error: 'Invalid credentials or account disabled' },
        { status }
      );
    }

    const data = await backendRes.json();
    // Step 4: Expect accessToken per the backend contract
    const token = data.accessToken; 

    // Verify token server-side (Base64 key matches backend)
    const { payload } = await jwtVerify(token, JWT_SECRET);
    
    const response = NextResponse.json({ 
      success: true, 
      role: payload.role 
    });

    response.cookies.set({
      name: 'campuscore_token',
      value: token,
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      expires: new Date((payload.exp as number) * 1000),
      path: '/',
    });

    return response;

  } catch {
    return NextResponse.json({ error: 'Authentication service unavailable' }, { status: 500 });
  }
}