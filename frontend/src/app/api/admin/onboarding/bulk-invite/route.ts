import { NextRequest, NextResponse } from 'next/server';
import { BACKEND_URL, PRIVATE_HEADERS } from '@/lib/session';
import {
  jsonError,
  requireAllowedRole,
  requireSameOrigin,
  requireVerifiedSession,
} from '@/lib/proxy-auth';
import { parseBulkInvitePayload, parseBulkInviteResponse } from '@/lib/onboarding-contract';

export const dynamic = 'force-dynamic';
export const maxDuration = 120;

const ALLOWED_ROLES = ['SYSTEM_ADMIN', 'FACULTY_ADMIN', 'MAIN_REP'] as const;

export async function POST(request: NextRequest) {
  const originError = requireSameOrigin(request, 'Bulk invitation failed');
  if (originError) return originError;

  const auth = await requireVerifiedSession(request, 'Bulk invitation failed');
  if ('error' in auth) return auth.error;

  const roleError = requireAllowedRole(
    auth.session,
    ALLOWED_ROLES,
    'Bulk invitation failed',
    'You do not have permission to send bulk student invitations'
  );
  if (roleError) return roleError;

  if (request.headers.get('content-type')?.split(';')[0].trim().toLowerCase() !== 'application/json') {
    return jsonError(415, 'Unsupported Media Type', 'Use an application/json request body');
  }

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return jsonError(400, 'Bad Request', 'Invalid JSON request body');
  }

  const payload = parseBulkInvitePayload(rawBody);
  if (!payload) {
    return jsonError(
      400,
      'Bad Request',
      'Provide a valid faculty, batch, and between 1 and 50 student email entries'
    );
  }

  try {
    const backend = await fetch(
      `${BACKEND_URL.replace(/\/$/, '')}/api/v1/admin/invite-students/bulk`,
      {
        method: 'POST',
        cache: 'no-store',
        redirect: 'manual',
        signal: AbortSignal.timeout(110000),
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/json',
          Authorization: `Bearer ${auth.token}`,
        },
        body: JSON.stringify(payload),
      }
    );

    if (backend.status >= 300 && backend.status < 400) {
      return jsonError(502, 'Bad Gateway', 'Invalid bulk invitation service response');
    }

    const data: unknown = await backend.json().catch(() => null);
    if (!backend.ok) {
      const messages: Record<number, string> = {
        400: 'Invalid bulk invitation request',
        401: 'Please sign in again',
        403: 'You cannot bulk-invite students outside your assigned scope',
        404: 'Selected faculty or batch was not found',
        409: 'Bulk invitation request could not be processed due to a state conflict',
        429: 'Invitation rate limit exceeded. Please wait before sending more invitations.',
      };
      const status = backend.status >= 500 ? 502 : backend.status;
      return jsonError(status, 'Bulk invitation failed', messages[backend.status] || 'Bulk invitation failed');
    }

    if (backend.status !== 200) {
      return jsonError(502, 'Bad Gateway', 'Invalid bulk invitation service response');
    }

    const parsed = parseBulkInviteResponse(data);
    if (!parsed) {
      return jsonError(502, 'Bad Gateway', 'Invalid bulk invitation service response');
    }

    return NextResponse.json(parsed, { headers: PRIVATE_HEADERS });
  } catch {
    return jsonError(503, 'Service Unavailable', 'Bulk invitation service unavailable. Please retry.');
  }
}
