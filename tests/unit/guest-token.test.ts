import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { issueGuestToken, readGuestToken } from '@/server/guest/token';

describe('guest device tokens', () => {
  it('round-trip to the session and the stored hash', () => {
    const sessionId = randomUUID();
    const { token, tokenHash } = issueGuestToken(sessionId);
    expect(readGuestToken(token)).toEqual({ sessionId, tokenHash });
    expect(token).not.toContain(tokenHash);
  });

  it('reject edits, junk and empty values', () => {
    const { token } = issueGuestToken(randomUUID());
    const swapped = [randomUUID(), ...token.split('.').slice(1)].join('.');
    for (const bad of [swapped, `${token}x`, `${token}.extra`, 'a.b.c', '', null, undefined, 'x'.repeat(500)]) {
      expect(readGuestToken(bad)).toBeNull();
    }
  });
});
