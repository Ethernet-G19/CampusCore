import { NextResponse } from 'next/server';

// Point to the Spring Boot backend defined in Ticket 3
const BACKEND_URL = process.env.BACKEND_URL || 'http://localhost:8080';

export async function POST(request: Request) {
  try {
    const { identifier, password } = await request.json();

    if (!identifier || !password) {
      return NextResponse.json({ error: 'Email and password are required' }, { status: 400 });
    }

    // 1. Forward credentials to the real CampusCore Spring Boot API
    const backendRes = await fetch(`${BACKEND_URL}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: identifier, password }),
    });

    if (!backendRes.ok) {
      return NextResponse.json(
        { error: 'Invalid credentials or account disabled' },
        { status: backendRes.status === 401 ? 401 : 500 }
      );
    }

    // 2. Extract the actual JWT and role issued by the backend
    const data = await backendRes.json();

    return NextResponse.json({ 
      success: true, 
      token: data.token, 
      role: data.role 
    });

  } catch  {
    return NextResponse.json({ error: 'Authentication service unavailable' }, { status: 500 });
  }
}