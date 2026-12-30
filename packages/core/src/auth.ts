import argon2 from 'argon2';
import { SignJWT, jwtVerify } from 'jose';
import type { SessionClaims } from '@pip/shared';

export async function hashPassword(password: string): Promise<string> {
  return argon2.hash(password, { type: argon2.argon2id });
}

export async function verifyPassword(
  password: string,
  passwordHash: string,
): Promise<boolean> {
  return argon2.verify(passwordHash, password);
}

export async function signSession(
  claims: SessionClaims,
  secret: string,
): Promise<string> {
  return new SignJWT(claims)
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt()
    .setExpirationTime('7d')
    .sign(new TextEncoder().encode(secret));
}

export async function verifySession(
  token: string,
  secret: string,
): Promise<SessionClaims> {
  const result = await jwtVerify(token, new TextEncoder().encode(secret));
  if (typeof result.payload.userId !== 'string')
    throw new Error('Invalid session');
  return { userId: result.payload.userId };
}
