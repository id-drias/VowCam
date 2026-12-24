import 'server-only';
import { headers } from 'next/headers';
import { config } from '@/server/env';

/**
 * The public address of this site. In development it follows the address in the
 * browser, so a QR code made over a tunnel or on the LAN points back there.
 */
export async function getAppUrl(): Promise<string> {
  const { appUrl } = config();
  if (appUrl) return appUrl;
  const requestHeaders = await headers();
  const host = requestHeaders.get('x-forwarded-host') ?? requestHeaders.get('host') ?? 'localhost:3000';
  const protocol = requestHeaders.get('x-forwarded-proto')?.split(',')[0] ?? 'http';
  return `${protocol}://${host}`;
}
