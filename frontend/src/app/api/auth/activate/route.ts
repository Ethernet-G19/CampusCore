import { NextResponse } from 'next/server';

const BACKEND_URL = process.env.BACKEND_URL || 'http://localhost:8080';

export async function POST(request: Request) {
  try {
    const { token, password } = await request.json();

    if (!token || !password || password.length < 8) {
      return NextResponse.json({ error: 'Invalid input' }, { status: 400 });
    }

    // Forward the activation request to the real CampusCore Spring Boot API
    const backendRes = await fetch(`${BACKEND_URL}/api/auth/activate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token, password }),
    });

    if (!backendRes.ok) {
      const errorData = await backendRes.json().catch(() => ({}));
      return NextResponse.json(
        { error: errorData.message || 'Invalid or expired invitation' },
        { status: backendRes.status === 400 ? 400 : 500 }
      );
    }

    // Backend confirmed activation and hashed the password
    return NextResponse.json({ success: true });
  } catch {
    return NextResponse.json({ error: 'Activation service unavailable' }, { status: 500 });
  }
}