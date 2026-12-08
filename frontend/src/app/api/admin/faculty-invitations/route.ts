import { NextRequest, NextResponse } from 'next/server';
import { AUTH_COOKIE_NAME, verifyToken } from '@/lib/auth';
import { BACKEND_URL, PRIVATE_HEADERS } from '@/lib/session';

export async function POST(request: NextRequest) {
  const fail = (status: number, message: string) => NextResponse.json({ error: 'Invitation failed', message }, { status, headers: PRIVATE_HEADERS });
  let origin;
  try { origin = new URL(`${request.nextUrl.protocol}//${request.headers.get('host') || request.nextUrl.host}`).origin; }
  catch { return fail(403, 'A same-origin request is required'); }
  if (request.headers.get('origin') !== origin || request.headers.get('sec-fetch-site') === 'cross-site') return fail(403, 'A same-origin request is required');
  const token = request.cookies.get(AUTH_COOKIE_NAME)?.value;
  const session = token ? await verifyToken(token) : null;
  if (!session) return fail(401, 'Please sign in again');
  if (session.role !== 'SYSTEM_ADMIN') return fail(403, 'Only System Admins can invite Faculty Admins');
  let input;
  try { input = await request.json(); } catch { return fail(400, 'Invalid invitation request'); }
  if (!input || typeof input !== 'object' || Array.isArray(input) || Object.keys(input).some(key => !['facultyId', 'email'].includes(key))
      || typeof input.facultyId !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(input.facultyId)
      || typeof input.email !== 'string' || input.email.length > 255 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input.email.trim())) return fail(400, 'Choose a faculty and enter a valid email');
  try {
    const backend = await fetch(`${BACKEND_URL.replace(/\/$/, '')}/api/v1/admin/appoint-faculty-admin`, {
      method: 'POST', cache: 'no-store', redirect: 'manual', signal: AbortSignal.timeout(30000),
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ facultyId: input.facultyId, email: input.email.trim().toLowerCase(), role: 'FACULTY_ADMIN' }),
    });
    if (!backend.ok) {
      const messages: Record<number, string> = { 400: 'Invalid invitation details', 401: 'Please sign in again', 403: 'You cannot send this invitation', 404: 'The selected faculty no longer exists', 409: 'The invitation conflicts with an existing account' };
      return fail(backend.status >= 500 ? 502 : backend.status, messages[backend.status] || 'Email dispatch failed. Check the backend mail configuration.');
    }
    const data = await backend.json().catch(() => null);
    if (backend.status !== 200 || data?.status !== 'success') return fail(502, 'Email dispatch could not be confirmed');
    return NextResponse.json({ success: true }, { headers: PRIVATE_HEADERS });
  } catch { return fail(503, 'Email dispatch could not be confirmed. Check the recipient and backend before retrying.'); }
}
