import 'server-only';
import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { config } from '@/server/env';

/**
 * Device tokens look like `<sessionId>.<random>.<signature>`. The signature lets
 * the server reject made-up tokens without a database lookup; the database only
 * ever sees a hash of the whole token.
 */
export function issueGuestToken(sessionId: string): { token: string; tokenHash: string } {
  const payload = `${sessionId}.${randomBytes(24).toString('base64url')}`;
  const token = `${payload}.${sign(payload)}`;
  return { token, tokenHash: hashToken(token) };
}

export function readGuestToken(token: string | null | undefined): { sessionId: string; tokenHash: string } | null {
  if (!token || token.length > 200) return null;
  const [sessionId, random, signature, ...rest] = token.split('.');
  if (!sessionId || !random || !signature || rest.length > 0) return null;

  const given = Buffer.from(signature);
  const expected = Buffer.from(sign(`${sessionId}.${random}`));
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
  return { sessionId, tokenHash: hashToken(token) };
}

function sign(payload: string): string {
  return createHmac('sha256', config().authSecret).update(`guest:${payload}`).digest('base64url');
}

function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}
