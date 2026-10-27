import { NextRequest, NextResponse } from 'next/server';

// Support onboarding URLs currently emitted by the backend mail service.
export function GET(request: NextRequest) {
  const destination = new URL('/auth/activate', request.url);
  const token = request.nextUrl.searchParams.get('token');
  if (token) destination.searchParams.set('token', token);
  return NextResponse.redirect(destination);
}
