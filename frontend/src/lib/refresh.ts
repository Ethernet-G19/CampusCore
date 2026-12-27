import { NextRequest, NextResponse } from 'next/server';
import { BACKEND_URL, PRIVATE_HEADERS, REFRESH_COOKIE_NAME, clearSession, sessionResponse } from './session';

type RenewalResult = { ok: true; data: unknown } | { ok: false; status: number };
type RenewalEntry = { expiresAt: number; promise: Promise<RenewalResult> };
type RenewalState = { renewals: Map<string, RenewalEntry> };
const renewalKey = Symbol.for('campuscore.server-refresh.v1');
const RENEWAL_REUSE_MS = 25_000;
const MAX_RENEWALS = 100;

// This only coalesces within one runtime; cross-instance safety must be guaranteed by the refresh endpoint.
function renewalState(): RenewalState {
  const host = globalThis as unknown as Record<symbol, RenewalState | undefined>;
  return host[renewalKey] ??= { renewals: new Map() };
}

export async function refreshSession(request: NextRequest, destination?: URL) {
  const fail = (status: number) => {
    const response = destination ? NextResponse.redirect(new URL('/auth/login', request.url))
      : NextResponse.json({ error: 'Please sign in again' }, { status, headers: PRIVATE_HEADERS });
    return clearSession(response);
  };
  const refreshToken = request.cookies.get(REFRESH_COOKIE_NAME)?.value;
  if (!refreshToken) return fail(401);
  const state = renewalState();
  const now = Date.now();
  state.renewals.forEach((entry, token) => {
    if (entry.expiresAt <= now) state.renewals.delete(token);
  });
  let entry = state.renewals.get(refreshToken);
  if (!entry) {
    const created: RenewalEntry = { expiresAt: Number.POSITIVE_INFINITY, promise: Promise.resolve({ ok: false, status: 503 }) };
    created.promise = (async (): Promise<RenewalResult> => {
      try {
        const backend = await fetch(`${BACKEND_URL}/api/v1/auth/refresh`, {
          method: 'POST', headers: { 'Content-Type': 'application/json' }, cache: 'no-store',
          body: JSON.stringify({ refreshToken }),
        });
        if (!backend.ok) return { ok: false, status: backend.status >= 500 ? 503 : 401 };
        return { ok: true, data: await backend.json() };
      } catch {
        return { ok: false, status: 503 };
      }
    })().then((result) => {
      if (result.ok) created.expiresAt = Date.now() + RENEWAL_REUSE_MS;
      else if (state.renewals.get(refreshToken) === created) state.renewals.delete(refreshToken);
      return result;
    });
    entry = created;
    state.renewals.set(refreshToken, created);
    if (state.renewals.size > MAX_RENEWALS) {
      state.renewals.forEach((candidate, token) => {
        if (state.renewals.size > MAX_RENEWALS && candidate !== created && candidate.expiresAt !== Number.POSITIVE_INFINITY) {
          state.renewals.delete(token);
        }
      });
    }
  }
  const result = await entry.promise;
  if (!result.ok) return fail(result.status);
  const response = await sessionResponse(result.data, destination);
  if (!response) {
    if (state.renewals.get(refreshToken) === entry) state.renewals.delete(refreshToken);
    return fail(401);
  }
  return response;
}
