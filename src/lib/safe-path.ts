/** Only ever send people to a page on this site, whatever the query string says. */
export function safePath(value: string | null | undefined, fallback = '/dashboard'): string {
  if (!value || !value.startsWith('/') || value.startsWith('//') || value.includes('\\')) return fallback;
  return staysHere(value) ? value : fallback;
}

/** Browsers drop tabs and line breaks from addresses, so "/<tab>/evil.example" leads to another site. Ask the parser itself. */
function staysHere(path: string): boolean {
  try {
    return new URL(path, 'https://here.invalid').origin === 'https://here.invalid';
  } catch {
    return false;
  }
}
