import { NextRequest, NextResponse } from 'next/server';
import { BACKEND_URL, PRIVATE_HEADERS } from '@/lib/session';
import {
  jsonError,
  requireAllowedRole,
  requireSameOrigin,
  requireVerifiedSession,
} from '@/lib/proxy-auth';

export const dynamic = 'force-dynamic';

const ALLOWED_ROLES = ['SYSTEM_ADMIN', 'FACULTY_ADMIN', 'MAIN_REP'] as const;
const EMAIL_PATTERN = /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9-]+(\.[a-z0-9-]+)+$/i;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export async function POST(request: NextRequest) {
  const originError = requireSameOrigin(request, 'Invitation action failed');
  if (originError) return originError;

  const auth = await requireVerifiedSession(request, 'Invitation action failed');
  if ('error' in auth) return auth.error;

  const roleError = requireAllowedRole(
    auth.session,
    ALLOWED_ROLES,
    'Invitation action failed',
    'You do not have permission to manage pending invitations'
  );
  if (roleError) return roleError;

  if (request.headers.get('content-type')?.split(';')[0].trim().toLowerCase() !== 'application/json') {
    return jsonError(415, 'Unsupported Media Type', 'Use an application/json request body');
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return jsonError(400, 'Bad Request', 'Invalid JSON request body');
  }

  if (!isRecord(body) || Object.keys(body).some((key) => !['action', 'email'].includes(key))) {
    return jsonError(400, 'Bad Request', 'Provide a valid invitation action and email');
  }

  if (
    (body.action !== 'resend' && body.action !== 'cancel') ||
    typeof body.email !== 'string' ||
    body.email.length > 255 ||
    !EMAIL_PATTERN.test(body.email.trim())
  ) {
    return jsonError(400, 'Bad Request', 'Provide a valid invitation action and email');
  }

  const action = body.action;
  const email = body.email.trim();
  try {
    const backend = await fetch(
      `${BACKEND_URL.replace(/\/$/, '')}/api/v1/admin/invitations/${action}`,
      {
        method: 'POST',
        cache: 'no-store',
        redirect: 'manual',
        signal: AbortSignal.timeout(15000),
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/json',
          Authorization: `Bearer ${auth.token}`,
        },
        body: JSON.stringify({ email }),
      }
    );

    if (backend.status >= 300 && backend.status < 400) {
      return jsonError(502, 'Bad Gateway', 'Invalid invitation service response');
    }

    const data: unknown = await backend.json().catch(() => null);
    if (!backend.ok) {
      const messages: Record<number, string> = {
        400: 'Invalid invitation request',
        401: 'Please sign in again',
        403: 'You cannot manage invitations outside your assigned scope',
        404: 'No active pending invitation was found',
      };
      const status = backend.status >= 500 ? 502 : backend.status;
      const response = data && typeof data === 'object' ? (data as Record<string, unknown>) : {};
      return jsonError(
        status,
        'Invitation action failed',
        typeof response.message === 'string'
          ? response.message
          : messages[backend.status] || 'Unable to update pending invitation'
      );
    }

    if (
      backend.status !== 200 ||
      !isRecord(data) ||
      data.status !== 'success' ||
      typeof data.message !== 'string'
    ) {
      return jsonError(502, 'Bad Gateway', 'Invalid invitation service response');
    }

    return NextResponse.json({ status: data.status, message: data.message }, { headers: PRIVATE_HEADERS });
  } catch {
    return jsonError(503, 'Service Unavailable', 'Invitation service unavailable. Please retry.');
  }
}
