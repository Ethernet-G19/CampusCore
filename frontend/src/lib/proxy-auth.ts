import { NextRequest, NextResponse } from 'next/server';
import { AUTH_COOKIE_NAME, verifyToken } from '@/lib/auth';
import { PRIVATE_HEADERS } from '@/lib/session';

export type VerifiedSession = NonNullable<Awaited<ReturnType<typeof verifyToken>>>;

export function jsonError(status: number, error: string, message: string, details?: string[]) {
  return NextResponse.json(
    { status, error, message, ...(details?.length ? { details } : {}) },
    { status, headers: PRIVATE_HEADERS }
  );
}

export function requireSameOrigin(request: NextRequest, errorTitle = 'Forbidden'): NextResponse | null {
  let destinationOrigin: string;
  try {
    destinationOrigin = new URL(
      `${request.nextUrl.protocol}//${request.headers.get('host') || request.nextUrl.host}`
    ).origin;
  } catch {
    return jsonError(403, errorTitle, 'A same-origin request is required');
  }
  if (
    request.headers.get('origin') !== destinationOrigin ||
    request.headers.get('sec-fetch-site') === 'cross-site'
  ) {
    return jsonError(403, errorTitle, 'A same-origin request is required');
  }
  return null;
}

export async function requireVerifiedSession(
  request: NextRequest,
  errorTitle = 'Unauthorized'
): Promise<{ token: string; session: VerifiedSession } | { error: NextResponse }> {
  const token = request.cookies.get(AUTH_COOKIE_NAME)?.value;
  const session = token ? await verifyToken(token) : null;
  if (!token || !session) {
    return { error: jsonError(401, errorTitle, 'Please sign in again') };
  }
  return { token, session };
}

export function requireAllowedRole(
  session: VerifiedSession,
  allowedRoles: readonly string[],
  errorTitle = 'Forbidden',
  message = 'You do not have permission for this operation'
): NextResponse | null {
  if (!allowedRoles.includes(session.role)) {
    return jsonError(403, errorTitle, message);
  }
  return null;
}
