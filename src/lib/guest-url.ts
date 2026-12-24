interface EventAddress {
  slug: string;
  joinCode: string;
}

export const guestPath = ({ slug, joinCode }: EventAddress): string => `/e/${slug}?k=${joinCode}`;

/** What the QR code says: the event link with its join code attached. */
export const guestUrl = (appUrl: string, event: EventAddress): string => appUrl + guestPath(event);

/** What people read on the sign: no scheme, no code. */
export function displayUrl(appUrl: string, slug: string): string {
  return `${appUrl.replace(/^https?:\/\//, '')}/e/${slug}`;
}

/** True for addresses a guest's phone can never reach, so nobody prints a hundred signs for localhost. */
export function isLocalAddress(appUrl: string): boolean {
  const { hostname } = new URL(appUrl);
  return hostname === 'localhost' || hostname === '[::1]' || hostname.startsWith('127.') || hostname.endsWith('.localhost');
}
