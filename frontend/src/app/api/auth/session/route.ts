import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';

export async function POST(request: Request) {
  const { token } = await request.json();
  
  if (!token) {
    return NextResponse.json({ error: 'Token missing' }, { status: 400 });
  }

  // Set the token securely on the server
  cookies().set({
    name: 'campuscore_token',
    value: token,
    httpOnly: true, // Prevents JavaScript access (fixes XSS vulnerability)
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'strict',
    path: '/',
    maxAge: 86400,
  });

  return NextResponse.json({ success: true });
}