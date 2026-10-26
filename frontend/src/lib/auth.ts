import { jwtVerify } from 'jose';

// Issue 2: Consistent cookie name
export const AUTH_COOKIE_NAME = 'campuscore_token';

export function getJwtSecretKey() {
  const secret = process.env.JWT_SECRET;
  if (!secret) {
    throw new Error('JWT_SECRET environment variable is not set');
  }
  return new TextEncoder().encode(secret);
}

export async function verifyToken(token: string) {
  try {
    const { payload } = await jwtVerify(token, getJwtSecretKey());
    return payload;
  } catch {
    return null; // Token is invalid, forged, or expired
  }
}