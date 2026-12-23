import { NextRequest, NextResponse } from 'next/server';
import { AUTH_COOKIE_NAME, verifyToken } from '@/lib/auth';
import { BACKEND_URL, PRIVATE_HEADERS } from '@/lib/session';
import { parseLedgerContext } from '@/lib/ledger-context';

export const dynamic = 'force-dynamic';
const roles = ['FACULTY_ADMIN', 'MAIN_REP', 'SUB_REP', 'STUDENT'];
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const object = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const failure = (status: number, message: string) => NextResponse.json(
  { status, error: 'Ledger context unavailable', message }, { status, headers: PRIVATE_HEADERS });

export async function GET(request: NextRequest) {
  const token = request.cookies.get(AUTH_COOKIE_NAME)?.value;
  if (!token || !await verifyToken(token)) return failure(401, 'Please sign in again.');
  const options: RequestInit = { cache: 'no-store', redirect: 'manual', signal: AbortSignal.timeout(15000),
    headers: { Accept: 'application/json', Authorization: `Bearer ${token}` } };
  try {
    const base = BACKEND_URL.replace(/\/$/, '');
    const sessionResponse = await fetch(`${base}/api/v1/session`, options);
    if (sessionResponse.status !== 200) return failure([401, 403].includes(sessionResponse.status) ? sessionResponse.status : 502,
      sessionResponse.status === 401 ? 'Please sign in again.' : 'Unable to load your authorized ledger context.');
    const session: unknown = await sessionResponse.json();
    if (!object(session) || typeof session.displayName !== 'string' || typeof session.role !== 'string'
        || !roles.includes(session.role) || typeof session.facultyId !== 'string' || !uuid.test(session.facultyId)
        || typeof session.facultyName !== 'string' || !session.facultyName.trim()) {
      return failure(403, 'Your account does not have an authorized ledger assignment.');
    }
    const batchResponse = await fetch(`${base}/api/v1/batches`, options);
    if (batchResponse.status !== 200) return failure([401, 403].includes(batchResponse.status) ? batchResponse.status : 502,
      'Unable to load your authorized batches.');
    const rawBatches: unknown = await batchResponse.json();
    if (!Array.isArray(rawBatches)) return failure(502, 'The academic service returned an invalid batch list.');
    const batches = rawBatches.map((batch: unknown) => {
      if (!object(batch) || typeof batch.id !== 'string' || !uuid.test(batch.id)
          || typeof batch.name !== 'string' || !batch.name.trim() || typeof batch.year !== 'string'
          || typeof batch.degreeName !== 'string' || !batch.degreeName.trim()) return null;
      return { id: batch.id, name: batch.name, year: batch.year, degreeName: batch.degreeName };
    });
    if (batches.some(batch => batch === null)) return failure(502, 'The academic service returned an invalid batch list.');
    if (session.role !== 'FACULTY_ADMIN'
        && (typeof session.batchId !== 'string' || !uuid.test(session.batchId)
          || !batches.some(batch => batch?.id === session.batchId))) {
      return failure(403, 'Your account does not have an authorized batch assignment.');
    }
    const context = parseLedgerContext({ displayName: session.displayName, role: session.role,
      facultyId: session.facultyId, facultyName: session.facultyName, batches });
    if (!context) return failure(502, 'The academic service returned an invalid ledger context.');
    return NextResponse.json(context, { headers: PRIVATE_HEADERS });
  } catch {
    return failure(503, 'The ledger context service is unavailable. Please retry.');
  }
}
