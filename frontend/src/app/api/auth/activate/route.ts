import { NextResponse } from 'next/server';

// Simulated invitation database for PR approval
const MOCK_INVITATIONS = [
  { 
    token: 'invite_abc123', 
    email: 'student.24@uom.lk', 
    used: false, 
    expiresAt: Date.now() + 86400000 // Expires in 24 hours
  }
];

export async function POST(request: Request) {
  try {
    const { token, password } = await request.json();

    if (!token || !password || password.length < 8) {
      return NextResponse.json({ error: 'Invalid input' }, { status: 400 });
    }

    // 1. Validate the invitation token
    const invitation = MOCK_INVITATIONS.find(inv => inv.token === token);

    if (!invitation) {
      return NextResponse.json({ error: 'Invalid invitation token' }, { status: 404 });
    }
    if (invitation.used) {
      return NextResponse.json({ error: 'Invitation has already been used' }, { status: 400 });
    }
    if (Date.now() > invitation.expiresAt) {
      return NextResponse.json({ error: 'Invitation has expired' }, { status: 400 });
    }

    // 2. Save credentials (simulated)
    invitation.used = true; // Mark as used to prevent reuse
    console.log(`[DB MOCK] Password set for ${invitation.email}`);

    return NextResponse.json({ success: true, email: invitation.email });
  } catch {
    return NextResponse.json({ error: 'Activation failed' }, { status: 500 });
  }
}