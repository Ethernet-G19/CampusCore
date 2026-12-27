import { NextRequest, NextResponse } from 'next/server';
import { BACKEND_URL, PRIVATE_HEADERS } from '@/lib/session';
import { jsonError, requireAllowedRole, requireVerifiedSession } from '@/lib/proxy-auth';
import {
  isActivationStatus,
  isRosterFilterRole,
  isUuid,
  parseRosterPage,
} from '@/lib/onboarding-contract';
import { ROSTER_DEFAULT_PAGE_SIZE, ROSTER_MAX_PAGE_SIZE, ROSTER_SEARCH_MAX_LENGTH } from '@/types/onboarding';

export const dynamic = 'force-dynamic';

const ALLOWED_ROLES = ['SYSTEM_ADMIN', 'FACULTY_ADMIN', 'MAIN_REP'] as const;
const ALLOWED_PARAMS = new Set(['facultyId', 'degreeId', 'batchId', 'status', 'role', 'page', 'size', 'search']);

export async function GET(request: NextRequest) {
  const auth = await requireVerifiedSession(request, 'Roster request failed');
  if ('error' in auth) return auth.error;

  const roleError = requireAllowedRole(
    auth.session,
    ALLOWED_ROLES,
    'Roster request failed',
    'You do not have permission to view student rosters'
  );
  if (roleError) return roleError;

  const upstreamUrl = new URL(`${BACKEND_URL.replace(/\/$/, '')}/api/v1/admin/roster`);
  for (const key of Array.from(new Set(request.nextUrl.searchParams.keys()))) {
    if (!ALLOWED_PARAMS.has(key)) {
      return jsonError(400, 'Bad Request', 'Unsupported roster filter parameter');
    }
    const values = request.nextUrl.searchParams.getAll(key);
    if (values.length !== 1) {
      return jsonError(400, 'Bad Request', 'Duplicate roster filter parameter');
    }
    const value = values[0];
    if ((key === 'facultyId' || key === 'degreeId' || key === 'batchId') && !isUuid(value)) {
      return jsonError(400, 'Bad Request', `Invalid ${key} filter`);
    }
    if (key === 'status' && !isActivationStatus(value)) {
      return jsonError(400, 'Bad Request', 'Invalid status filter');
    }
    if (key === 'role' && !isRosterFilterRole(value)) {
      return jsonError(400, 'Bad Request', 'Invalid role filter');
    }
    if (key === 'page' && (!/^(0|[1-9]\d*)$/.test(value) || !Number.isSafeInteger(Number(value)))) {
      return jsonError(400, 'Bad Request', 'Invalid roster page');
    }
    if (key === 'size' && (!/^[1-9]\d*$/.test(value) || !Number.isSafeInteger(Number(value))
      || Number(value) > ROSTER_MAX_PAGE_SIZE)) {
      return jsonError(400, 'Bad Request', 'Invalid roster page size');
    }
    if (key === 'search' && value.trim().length > ROSTER_SEARCH_MAX_LENGTH) {
      return jsonError(400, 'Bad Request', 'Roster search is too long');
    }
    upstreamUrl.searchParams.set(key, key === 'search' ? value.trim() : value);
  }
  if (!upstreamUrl.searchParams.has('page')) upstreamUrl.searchParams.set('page', '0');
  if (!upstreamUrl.searchParams.has('size')) upstreamUrl.searchParams.set('size', String(ROSTER_DEFAULT_PAGE_SIZE));
  if (!upstreamUrl.searchParams.has('search')) upstreamUrl.searchParams.set('search', '');

  try {
    const backend = await fetch(upstreamUrl.toString(), {
      method: 'GET',
      cache: 'no-store',
      redirect: 'manual',
      signal: AbortSignal.timeout(15000),
      headers: {
        Accept: 'application/json',
        Authorization: `Bearer ${auth.token}`,
      },
    });

    if (backend.status >= 300 && backend.status < 400) {
      return jsonError(502, 'Bad Gateway', 'Invalid roster service response');
    }

    const data: unknown = await backend.json().catch(() => null);
    if (!backend.ok) {
      const messages: Record<number, string> = {
        400: 'Invalid roster filter',
        401: 'Please sign in again',
        403: 'You cannot view roster records outside your assigned scope',
        404: 'Requested faculty, degree, or batch was not found',
      };
      const status = backend.status >= 500 ? 502 : backend.status;
      return jsonError(status, 'Roster request failed', messages[backend.status] || 'Unable to load roster');
    }

    if (backend.status !== 200) {
      return jsonError(502, 'Bad Gateway', 'Invalid roster service response');
    }

    const parsed = parseRosterPage(data);
    if (!parsed) {
      return jsonError(502, 'Bad Gateway', 'Invalid roster service response');
    }

    return NextResponse.json(parsed, { headers: PRIVATE_HEADERS });
  } catch {
    return jsonError(503, 'Service Unavailable', 'Roster service unavailable. Please retry.');
  }
}
