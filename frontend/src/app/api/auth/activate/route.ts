import { NextResponse } from 'next/server';

const BACKEND_URL = process.env.BACKEND_URL || 'http://localhost:8080';

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const { token, password, firstName, lastName } = body;

    // Step 9: Improve validation error handling
    if (!token || !password || !firstName || !lastName) {
      return NextResponse.json({ error: 'All fields are required' }, { status: 400 });
    }

    // Step 3 & 6: Call the correct magic-link redeem endpoint with all required data
    const backendRes = await fetch(`${BACKEND_URL}/api/v1/auth/magic-link/redeem`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token, password, firstName, lastName }),
    });

    if (!backendRes.ok) {
      // Step 9: Distinguish invalid token vs server error
      const status = backendRes.status === 400 || backendRes.status === 401 ? 400 : 500;
      return NextResponse.json(
        { error: 'Invalid, expired, or previously used invitation' },
        { status }
      );
    }

    return NextResponse.json({ success: true });

  } catch {
    return NextResponse.json({ error: 'Activation service unavailable' }, { status: 500 });
  }
}