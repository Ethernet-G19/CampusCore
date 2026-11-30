import { NextResponse } from 'next/server';
import { BACKEND_URL, PRIVATE_HEADERS, sessionResponse } from '@/lib/session';

export async function POST(request: Request) {
  let body;
  try { body = await request.json(); } catch {
    return NextResponse.json({ error: 'Invalid request' }, { status: 400, headers: PRIVATE_HEADERS });
  }
  const { identifier, password } = body || {};
  if (typeof identifier !== 'string' || !identifier.trim() || typeof password !== 'string' || !password) {
    return NextResponse.json({ error: 'Email and password are required' }, { status: 400, headers: PRIVATE_HEADERS });
  }
  try {
    let backend: Response;
    try {
      backend = await fetch(`${BACKEND_URL}/api/v1/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        cache: 'no-store',
        body: JSON.stringify({ email: identifier.trim(), password }),
      });
    } catch (fetchErr) {
      if (BACKEND_URL.includes('localhost')) {
        backend = await fetch(`${BACKEND_URL.replace('localhost', '127.0.0.1')}/api/v1/auth/login`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          cache: 'no-store',
          body: JSON.stringify({ email: identifier.trim(), password }),
        });
      } else if (BACKEND_URL.includes('127.0.0.1')) {
        backend = await fetch(`${BACKEND_URL.replace('127.0.0.1', 'localhost')}/api/v1/auth/login`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          cache: 'no-store',
          body: JSON.stringify({ email: identifier.trim(), password }),
        });
      } else {
        throw fetchErr;
      }
    }
    if (!backend.ok) {
      const credentialError = [400, 401, 403, 404].includes(backend.status);
      return NextResponse.json(
        { error: credentialError ? 'Invalid email or password' : 'Authentication service unavailable' },
        { status: credentialError ? 401 : 502, headers: PRIVATE_HEADERS }
      );
    }
    let data;
    try {
      data = await backend.json();
    } catch {
      return NextResponse.json({ error: 'Invalid authentication response' }, { status: 502, headers: PRIVATE_HEADERS });
    }
    return (
      (await sessionResponse(data)) ||
      NextResponse.json({ error: 'Invalid authentication response' }, { status: 502, headers: PRIVATE_HEADERS })
    );
  } catch {
    return NextResponse.json({ error: 'Authentication service unavailable' }, { status: 503, headers: PRIVATE_HEADERS });
  }
}
