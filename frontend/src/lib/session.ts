import { NextResponse } from 'next/server';
import { AUTH_COOKIE_NAME, verifyToken } from './auth';

export const REFRESH_COOKIE_NAME = 'campuscore_refresh';

export function normalizeBackendOrigin(rawUrl: string): string {
  return rawUrl.trim().replace(/\/+$/, '').replace(/\/api\/v1$/i, '');
}

export const BACKEND_URL = normalizeBackendOrigin(
  process.env.BACKEND_URL ||
    process.env.BACKEND_API_URL ||
    process.env.NEXT_PUBLIC_API_URL ||
    'http://localhost:8080'
);
export const PRIVATE_HEADERS = { 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' };

export function clearSession(response: NextResponse) {
  response.cookies.delete(AUTH_COOKIE_NAME);
  response.cookies.delete(REFRESH_COOKIE_NAME);
  return response;
}

export async function sessionResponse(data: unknown, destination?: URL) {
  if (!data || typeof data !== 'object') return null;
  const { accessToken, refreshToken, refreshTokenExpiresAt } = data as Record<string, unknown>;
  if (typeof accessToken !== 'string' || typeof refreshToken !== 'string' || !refreshToken) return null;
  const payload = await verifyToken(accessToken);
  if (!payload || typeof refreshTokenExpiresAt !== 'number' || refreshTokenExpiresAt <= Date.now() / 1000) return null;
  const response = destination ? NextResponse.redirect(destination) : NextResponse.json({ success: true, role: payload.role });
  Object.entries(PRIVATE_HEADERS).forEach(([key, value]) => response.headers.set(key, value));
  const options = { httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'lax' as const, path: '/' };
  response.cookies.set(AUTH_COOKIE_NAME, accessToken, { ...options, expires: new Date(payload.exp * 1000) });
  response.cookies.set(REFRESH_COOKIE_NAME, refreshToken, { ...options, expires: new Date(refreshTokenExpiresAt * 1000) });
  return response;
}
