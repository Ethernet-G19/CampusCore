import { NextRequest, NextResponse } from 'next/server';
import { AUTH_COOKIE_NAME, verifyToken } from '@/lib/auth';
import { BACKEND_URL, PRIVATE_HEADERS } from '@/lib/session';
import { parsePollResults } from '@/lib/poll-contract';

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const safeMessages = new Set([
  'Poll not found',
  'That option does not belong to this poll',
  'This poll is closed',
  'You have already voted in this poll',
  'This poll is already closed',
  'System administrators cannot vote',
  'You are not allowed to close this poll',
  'Validation failed for one or more fields',
  'Malformed JSON request body',
]);

function errorResponse(status: number, message?: string) {
  const defaults: Record<number, [string, string]> = {
    400: ['Bad Request', 'Invalid poll request'],
    401: ['Unauthorized', 'Please sign in again'],
    403: ['Forbidden', 'You are not allowed to do this'],
    404: ['Not Found', 'Poll not found'],
    409: ['Conflict', 'This action conflicts with the poll state'],
    415: ['Unsupported Media Type', 'Use an application/json request body'],
  };
  const [error, fallback] = defaults[status] || ['Service Error', 'Poll service unavailable'];
  return NextResponse.json({ status, error, message: message || fallback }, { status, headers: PRIVATE_HEADERS });
}

export async function pollProxy(request: NextRequest, pollId: string, action: 'votes' | 'close' | 'results') {
  const method = action === 'votes' ? 'POST' : action === 'close' ? 'PATCH' : 'GET';
  if (!uuid.test(pollId)) return errorResponse(404);
  if (method !== 'GET') {
    let destination: string;
    try {
      destination = new URL(`${request.nextUrl.protocol}//${request.headers.get('host') ?? request.nextUrl.host}`).origin;
    } catch { return errorResponse(403, 'A same-origin request is required'); }
    if (request.headers.get('origin') !== destination || request.headers.get('sec-fetch-site') === 'cross-site') {
      return errorResponse(403, 'A same-origin request is required');
    }
  }
  const token = request.cookies.get(AUTH_COOKIE_NAME)?.value;
  if (!token || !await verifyToken(token)) return errorResponse(401);

  let body: string | undefined;
  if (action === 'votes') {
    if (request.headers.get('content-type')?.split(';')[0].trim().toLowerCase() !== 'application/json') {
      return errorResponse(415);
    }
    let input: unknown;
    try { input = await request.json(); } catch { return errorResponse(400, 'Malformed JSON request body'); }
    const keys = input && typeof input === 'object' && !Array.isArray(input) ? Object.keys(input) : [];
    const optionId = (input as Record<string, unknown> | null)?.optionId;
    if (keys.length !== 1 || typeof optionId !== 'string' || !uuid.test(optionId)) return errorResponse(400);
    body = JSON.stringify({ optionId });
  }

  const url = `${BACKEND_URL.replace(/\/$/, '')}/api/v1/polls/${pollId}/${action}`;
  try {
    const backend = await fetch(url, {
      method, cache: 'no-store', redirect: 'manual', signal: AbortSignal.timeout(15000),
      headers: { Accept: 'application/json', Authorization: `Bearer ${token}`,
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}) },
      ...(body !== undefined ? { body } : {}),
    });
    if (backend.status >= 300 && backend.status < 400) return errorResponse(502);
    const data: unknown = await backend.json().catch(() => null);
    if (!backend.ok) {
      if (backend.status >= 500 || !data || typeof data !== 'object') return errorResponse(backend.status);
      const message = (data as Record<string, unknown>).message;
      return errorResponse(backend.status, typeof message === 'string' && safeMessages.has(message) ? message : undefined);
    }
    if (backend.status !== 200) return errorResponse(502);
    const results = parsePollResults(data);
    if (!results) return errorResponse(502, 'Invalid poll response');
    return NextResponse.json(results, { status: 200, headers: PRIVATE_HEADERS });
  } catch {
    return errorResponse(503);
  }
}