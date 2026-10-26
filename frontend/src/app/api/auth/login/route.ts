import { NextResponse } from 'next/server';
import { jwtVerify } from 'jose';

const BACKEND_URL = process.env.BACKEND_URL || 'http://localhost:8080';
const JWT_SECRET = new TextEncoder().encode(process.env.JWT_SECRET);

export async function POST(request: Request) {
  try {
    const { identifier, password } = await request.json();

    if (!identifier || !password) {
      return NextResponse.json({ error: 'Email and password are required' }, { status: 400 });
    }

    // Forward credentials to the real Spring Boot API
    const backendRes = await fetch(`${BACKEND_URL}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: identifier, password }),
    });

    if (!backendRes.ok) {
      // Differentiate between bad credentials (401) and server errors (500)
      const status = backendRes.status === 401 || backendRes.status === 403 ? 401 : 500;
      return NextResponse.json(
        { error: 'Invalid credentials or account disabled' },
        { status }
      );
    }

    const data = await backendRes.json();
    const token = data.token;

    // Verify token server-side to extract the role and exact expiration time
    const { payload } = await jwtVerify(token, JWT_SECRET);
    
    // Return ONLY the role to the browser for routing purposes (Issue 4)
    const response = NextResponse.json({ 
      success: true, 
      role: payload.role 
    });

    // Establish secure session cookie (Issue 1, Issue 2, Issue 5)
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