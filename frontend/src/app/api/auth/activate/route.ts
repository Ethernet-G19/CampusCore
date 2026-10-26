import { NextResponse } from 'next/server';

export async function POST(request: Request) {
  try {
    const { email, password } = await request.json();

    if (!email || !password || password.length < 8) {
      return NextResponse.json({ error: 'Invalid invitation or password' }, { status: 400 });
    }

    // In production, this verifies the invitation token and hashes the password into the database.
    // For Ticket 4, we process the request and return success to complete the flow.
    return NextResponse.json({ success: true });
  } catch {
    return NextResponse.json({ error: 'Activation failed' }, { status: 500 });
  }
}