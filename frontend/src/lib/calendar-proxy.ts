import { NextRequest, NextResponse } from 'next/server';
import { AUTH_COOKIE_NAME, verifyToken } from '@/lib/auth';
import { BACKEND_URL, PRIVATE_HEADERS } from '@/lib/session';

export function calendarErrorResponse(status: number, message?: string, details?: string[]) {
  const defaults: Record<number, [string, string]> = {
    400: ['Bad Request', 'Invalid calendar or slot-matcher request'],
    401: ['Unauthorized', 'Please sign in again'],
    403: ['Forbidden', 'You are not allowed to perform this calendar operation'],
    404: ['Not Found', 'The requested calendar resource was not found'],
    409: ['Conflict', 'A data conflict occurred'],
    415: ['Unsupported Media Type', 'Use an application/json request body'],
  };
  const [error, fallback] = defaults[status] || ['Service Error', 'Calendar service unavailable'];
  return NextResponse.json(
    {
      status,
      error,
      message: message || fallback,
      ...(details?.length ? { details } : {}),
    },
    { status, headers: PRIVATE_HEADERS }
  );
}

export async function authorizeProxyRequest(request: NextRequest, requireSameOrigin: boolean) {
  if (requireSameOrigin) {
    let destinationOrigin: string;
    try {
      destinationOrigin = new URL(
        `${request.nextUrl.protocol}//${request.headers.get('host') ?? request.nextUrl.host}`
      ).origin;
    } catch {
      return { error: calendarErrorResponse(403, 'A same-origin request is required') };
    }
    if (
      request.headers.get('origin') !== destinationOrigin ||
      request.headers.get('sec-fetch-site') === 'cross-site'
    ) {
      return { error: calendarErrorResponse(403, 'A same-origin request is required') };
    }
  }

  const token = request.cookies.get(AUTH_COOKIE_NAME)?.value;
  if (!token || !(await verifyToken(token))) {
    return { error: calendarErrorResponse(401) };
  }

  return { token };
}

export async function forwardBackend(
  pathWithQuery: string,
  method: 'GET' | 'POST' | 'PUT' | 'DELETE',
  token: string,
  body?: string
) {
  try {
    const backend = await fetch(`${BACKEND_URL.replace(/\/$/, '')}${pathWithQuery}`, {
      method,
      cache: 'no-store',
      redirect: 'manual',
      signal: AbortSignal.timeout(15000),
      headers: {
        Accept: 'application/json',
        Authorization: `Bearer ${token}`,
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      },
      ...(body !== undefined ? { body } : {}),
    });

    if (backend.status >= 300 && backend.status < 400) {
      return calendarErrorResponse(502);
    }

    if (backend.status === 204) {
      return new NextResponse(null, { status: 204, headers: PRIVATE_HEADERS });
    }

    const data: unknown = await backend.json().catch(() => null);
    if (!backend.ok) {
      const msg =
        data && typeof data === 'object' && typeof (data as Record<string, unknown>).message === 'string'
          ? ((data as Record<string, unknown>).message as string)
          : undefined;
      const details =
        data && typeof data === 'object' && Array.isArray((data as Record<string, unknown>).details)
          ? ((data as Record<string, unknown>).details as unknown[]).filter(
              (d): d is string => typeof d === 'string'
            )
          : undefined;
      return calendarErrorResponse(backend.status, msg, details);
    }

    return NextResponse.json(data, { status: backend.status, headers: PRIVATE_HEADERS });
  } catch {
    return calendarErrorResponse(503);
  }
}