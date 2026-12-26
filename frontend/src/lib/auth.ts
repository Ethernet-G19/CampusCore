import { jwtVerify } from 'jose/jwt/verify';

export const AUTH_COOKIE_NAME = 'campuscore_token';
export const INVITATION_COOKIE_NAME = 'campuscore_invitation';
const roles = ['SYSTEM_ADMIN', 'FACULTY_ADMIN', 'MAIN_REP', 'SUB_REP', 'STUDENT'];

export function getJwtSecretKey() {
  const secret = process.env.JWT_SECRET || process.env.JWT_SECRET_KEY;
  if (!secret) throw new Error('JWT_SECRET must contain the backend Base64 signing key');
  const key = Uint8Array.from(atob(secret), (character) => character.charCodeAt(0));
  if (key.length < 32) throw new Error('JWT signing key must contain at least 32 bytes');
  return key;
}

export async function verifyToken(token: string) {
  try {
    const { payload } = await jwtVerify(token, getJwtSecretKey(), {
      algorithms: ['HS256', 'HS384', 'HS512'],
      requiredClaims: ['exp', 'sub', 'role'],
    });
    if (typeof payload.sub !== 'string' || !payload.sub.trim() || typeof payload.role !== 'string') return null;
    const role = payload.role.replace(/^ROLE_/, '');
    if (!roles.includes(role)) return null;
    return { ...payload, role, exp: payload.exp as number };
  } catch {
    return null;
  }
}
