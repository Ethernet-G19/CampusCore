import { NextRequest, NextResponse } from 'next/server';
import { BACKEND_URL, PRIVATE_HEADERS } from '@/lib/session';
import { jsonError, requireVerifiedSession } from '@/lib/proxy-auth';
import { isRole, isUuid, parseBatches, parseDegrees, parseFaculties } from '@/lib/onboarding-contract';

export const dynamic = 'force-dynamic';

const MANAGER_ROLES = new Set(['SYSTEM_ADMIN', 'FACULTY_ADMIN', 'MAIN_REP']);

function parseLiveSession(value: unknown) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const record = value as Record<string, unknown>;
  if (typeof record.displayName !== 'string' || !isRole(record.role)) return null;
  const facultyId = record.facultyId === null ? null : isUuid(record.facultyId) ? record.facultyId : undefined;
  const facultyName =
    record.facultyName === null ? null : typeof record.facultyName === 'string' ? record.facultyName : undefined;
  const batchId = record.batchId === null ? null : isUuid(record.batchId) ? record.batchId : undefined;
  if (facultyId === undefined || facultyName === undefined || batchId === undefined) return null;
  return {
    displayName: record.displayName,
    role: record.role,
    facultyId,
    facultyName,
    batchId,
  };
}

export async function GET(request: NextRequest) {
  const auth = await requireVerifiedSession(request, 'Onboarding context unavailable');
  if ('error' in auth) return auth.error;

  const baseUrl = BACKEND_URL.replace(/\/$/, '');
  const fetchOptions: RequestInit = {
    cache: 'no-store',
    redirect: 'manual',
    signal: AbortSignal.timeout(15000),
    headers: {
      Accept: 'application/json',
      Authorization: `Bearer ${auth.token}`,
    },
  };

  try {
    const sessionRes = await fetch(`${baseUrl}/api/v1/session`, fetchOptions);
    if (sessionRes.status !== 200) {
      return jsonError(
        [401, 403].includes(sessionRes.status) ? sessionRes.status : 502,
        'Onboarding context unavailable',
        sessionRes.status === 401 ? 'Please sign in again' : 'Unable to load your onboarding permissions.'
      );
    }

    const session = parseLiveSession(await sessionRes.json().catch(() => null));
    if (!session) {
      return jsonError(502, 'Onboarding context unavailable', 'Invalid session response.');
    }

    const canManageOnboarding = MANAGER_ROLES.has(session.role);
    const publicSession = {
      displayName: session.displayName,
      role: session.role,
      facultyId: session.facultyId,
      facultyName: session.facultyName,
    };
    if (!canManageOnboarding) {
      return NextResponse.json(
        {
          ...publicSession,
          canManageOnboarding: false,
          faculties: [],
          degrees: [],
          batches: [],
        },
        { headers: PRIVATE_HEADERS }
      );
    }

    if (
      session.role !== 'SYSTEM_ADMIN' &&
      (!session.facultyId || (session.role === 'MAIN_REP' && !session.batchId))
    ) {
      return NextResponse.json(
        {
          ...publicSession,
          canManageOnboarding: false,
          faculties: [],
          degrees: [],
          batches: [],
        },
        { headers: PRIVATE_HEADERS }
      );
    }

    const degreeQuery =
      session.role !== 'SYSTEM_ADMIN' && session.facultyId
        ? `?facultyId=${encodeURIComponent(session.facultyId)}`
        : '';

    const [facultiesRes, degreesRes, batchesRes] = await Promise.all([
      fetch(`${baseUrl}/api/v1/faculties`, fetchOptions),
      fetch(`${baseUrl}/api/v1/degrees${degreeQuery}`, fetchOptions),
      fetch(`${baseUrl}/api/v1/batches`, fetchOptions),
    ]);

    if (facultiesRes.status !== 200 || degreesRes.status !== 200 || batchesRes.status !== 200) {
      const failedStatus = [facultiesRes.status, degreesRes.status, batchesRes.status].find((s) => s !== 200) || 502;
      if (failedStatus === 403 && session.role === 'MAIN_REP') {
        return NextResponse.json(
          {
            ...publicSession,
            canManageOnboarding: false,
            faculties: [],
            degrees: [],
            batches: [],
          },
          { headers: PRIVATE_HEADERS }
        );
      }
      return jsonError(
        [401, 403].includes(failedStatus) ? failedStatus : 502,
        'Onboarding context unavailable',
        'Unable to load academic scope options.'
      );
    }

    const parsedFaculties = parseFaculties(await facultiesRes.json().catch(() => null));
    const parsedDegrees = parseDegrees(await degreesRes.json().catch(() => null));
    const parsedBatches = parseBatches(await batchesRes.json().catch(() => null));

    if (!parsedFaculties || !parsedDegrees || !parsedBatches) {
      return jsonError(502, 'Onboarding context unavailable', 'Invalid academic scope response.');
    }

    const scopedFaculties =
      session.role === 'SYSTEM_ADMIN'
        ? parsedFaculties
        : parsedFaculties.filter((faculty) => faculty.id === session.facultyId);

    const facultyScopedDegrees =
      session.role === 'SYSTEM_ADMIN'
        ? parsedDegrees
        : parsedDegrees.filter((degree) => degree.facultyId === session.facultyId);
    const allowedDegreeIds = new Set(facultyScopedDegrees.map((degree) => degree.id));
    const scopedBatches =
      session.role === 'SYSTEM_ADMIN'
        ? parsedBatches
        : session.role === 'MAIN_REP'
          ? parsedBatches.filter(
              (batch) => batch.id === session.batchId && allowedDegreeIds.has(batch.degreeId)
            )
          : parsedBatches.filter((batch) => allowedDegreeIds.has(batch.degreeId));
    const scopedBatchDegreeIds = new Set(scopedBatches.map((batch) => batch.degreeId));
    const scopedDegrees = session.role === 'MAIN_REP'
      ? facultyScopedDegrees.filter((degree) => scopedBatchDegreeIds.has(degree.id))
      : facultyScopedDegrees;

    if (session.role === 'MAIN_REP' && scopedBatches.length !== 1) {
      return NextResponse.json(
        {
          ...publicSession,
          canManageOnboarding: false,
          faculties: [],
          degrees: [],
          batches: [],
        },
        { headers: PRIVATE_HEADERS }
      );
    }

    return NextResponse.json(
      {
        ...publicSession,
        canManageOnboarding: true,
        faculties: scopedFaculties,
        degrees: scopedDegrees,
        batches: scopedBatches,
      },
      { headers: PRIVATE_HEADERS }
    );
  } catch {
    return jsonError(503, 'Onboarding context unavailable', 'Unable to reach the onboarding service.');
  }
}
