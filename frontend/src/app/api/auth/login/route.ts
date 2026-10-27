import { NextResponse } from 'next/server';
import { jwtVerify } from 'jose';

const BACKEND_URL = process.env.BACKEND_URL || 'http://localhost:8080';

// Edge-safe Base64 decoder (replaces Node.js Buffer)
function base64ToUint8Array(base64: string) {
  const binaryString = atob(base64);
  const bytes = new Uint8Array(binaryString.length);
  for (let i = 0; i < binaryString.length; i++) {
    bytes[i] = binaryString.charCodeAt(i);
  }
  return bytes;
}

export async function POST(request: Request) {
  try {
    const { identifier, password } = await request.json();

    if (!identifier || !password) {
      return NextResponse.json({ error: 'Email and password are required' }, { status: 400 });
    }

    const backendRes = await fetch(`${BACKEND_URL}/api/v1/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: identifier, password }),
    });

    // Improved HTTP error handling
    if (!backendRes.ok) {
      const status = backendRes.status;
      if (status === 401 || status === 403) {
        return NextResponse.json({ error: 'Invalid credentials or disabled account' }, { status: 401 });
      }
      if (status === 404) {
        return NextResponse.json({ error: 'Account not found' }, { status: 404 });
      }
      return NextResponse.json({ error: 'Authentication failed' }, { status: status >= 500 ? 502 : 400 });
    }

    const data = await backendRes.json();
    const { accessToken, refreshToken } = data;

    if (!accessToken) {
      return NextResponse.json({ error: 'Invalid token response from server' }, { status: 502 });
    }

    // Verify token using Edge-safe key
    const secretStr = process.env.JWT_SECRET || '';
    const JWT_SECRET = base64ToUint8Array(secretStr);

    const { payload } = await jwtVerify(accessToken, JWT_SECRET, {
      algorithms: ['HS256'] // Explicitly match backend algorithm
    });
    
    const response = NextResponse.json({ success: true, role: payload.role });

    // Set Access Token Cookie
    response.cookies.set({
      name: 'campuscore_token',
      value: accessToken,
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      expires: new Date((payload.exp as number) * 1000),
      path: '/',
    });

    // Handle refresh token lifecycle
    if (refreshToken) {
      response.cookies.set({
        name: 'campuscore_refresh',
        value: refreshToken,
        httpOnly: true,
        secure: process.env.NODE_ENV === 'production',
        sameSite: 'lax',
        maxAge: 60 * 60 * 24 * 7, // 7 days
        path: '/',
      });
    }

    return response;

  } catch {
    return NextResponse.json({ error: 'Authentication service unavailable' }, { status: 503 });
  }
}