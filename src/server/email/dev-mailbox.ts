import 'server-only';
import { config } from '@/server/env';

/**
 * Without an email provider, the newest sign-in link per address is kept in
 * memory so the sign-in page can offer it. Does nothing once email is set up.
 */
const links = ((globalThis as unknown as { __devMailbox?: Map<string, string> }).__devMailbox ??= new Map());

export function devMailboxEnabled(): boolean {
  const { localServices, email } = config();
  return localServices && email.kind === 'console';
}

export function rememberSignInLink(address: string, url: string): void {
  if (devMailboxEnabled()) links.set(address.toLowerCase(), url);
}

export function latestSignInLink(address: string): string | null {
  return devMailboxEnabled() ? (links.get(address.toLowerCase()) ?? null) : null;
}
