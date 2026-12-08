import { NextRequest, NextResponse } from 'next/server';
import { BACKEND_URL, PRIVATE_HEADERS } from '@/lib/session';
import {
  jsonError,
  requireAllowedRole,
  requireSameOrigin,
  requireVerifiedSession,
} from '@/lib/proxy-auth';
import { isUuid, parseSubRepStatusResponse } from '@/lib/onboarding-contract';

export const dynamic = 'force-dynamic';

const ALLOWED_ROLES = ['SYSTEM_ADMIN', 'FACULTY_ADMIN', 'MAIN_REP'] as const;

type RouteContext = {
  params: {
    userId: string;
    action: string;
  };
};

export async function POST(request: NextRequest, context: RouteContext) {
  const originError = requireSameOrigin(request, 'Representative update failed');
  if (originError) return originError;

  const { userId, action } = context.params || {};
  if (!isUuid(userId) || (action !== 'promote' && action !== 'demote')) {
    return jsonError(404, 'Not Found', 'Unknown representative management endpoint');
  }

  const auth = await requireVerifiedSession(request, 'Representative update failed');
  if ('error' in auth) return auth.error;

  const roleError = requireAllowedRole(
    auth.session,
    ALLOWED_ROLES,
    'Representative update failed',
    'You do not have permission to manage Sub Reps'
  );
  if (roleError) return roleError;

  const backendAction = action === 'promote' ? 'promote-sub-rep' : 'demote-sub-rep';
  try {
    const backend = await fetch(
      `${BACKEND_URL.replace(/\/$/, '')}/api/v1/admin/users/${userId}/${backendAction}`,
      {
        method: 'POST',
        cache: 'no-store',
        redirect: 'manual',
        signal: AbortSignal.timeout(15000),
        headers: {
          Accept: 'application/json',
          Authorization: `Bearer ${auth.token}`,
        },
      }
    );

    if (backend.status >= 300 && backend.status < 400) {
      return jsonError(502, 'Bad Gateway', 'Invalid representative management response');
    }

    const data: unknown = await backend.json().catch(() => null);
    if (!backend.ok) {
      const messages: Record<number, string> = {
        401: 'Please sign in again',
        403: 'You cannot modify representative status for this user',
        404: 'Target student account was not found',
        409: 'This account is not eligible for the requested role change',
      };
      const status = backend.status >= 500 ? 502 : backend.status;
      return jsonError(
        status,
        'Representative update failed',
        messages[backend.status] || 'Unable to update Sub Rep status'
      );
    }

    if (backend.status !== 200) {
      return jsonError(502, 'Bad Gateway', 'Invalid representative management response');
    }

    const parsed = parseSubRepStatusResponse(data);
    if (!parsed) {
      return jsonError(502, 'Bad Gateway', 'Invalid representative management response');
    }

    return NextResponse.json(parsed, { headers: PRIVATE_HEADERS });
  } catch {
    return jsonError(503, 'Service Unavailable', 'Representative service unavailable. Please retry.');
  }
}
