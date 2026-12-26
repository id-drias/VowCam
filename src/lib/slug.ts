export const SLUG_MIN = 3;
export const SLUG_MAX = 60;
export const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

const RESERVED = new Set(['admin', 'api', 'app', 'dashboard', 'demo-event', 'live', 'new', 'sign-in', 'www']);

/** "Sarah & Léo's Wedding" becomes "sarah-and-leos-wedding". */
export function slugify(title: string): string {
  return title
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/['’`]/g, '')
    .replace(/ß/g, 'ss')
    .replace(/æ/g, 'ae')
    .replace(/œ/g, 'oe')
    .replace(/ø/g, 'o')
    .replace(/[^a-z0-9]+/g, '-')
    .slice(0, SLUG_MAX)
    .replace(/^-+|-+$/g, '');
}

/** The link offered for a title. Names in Arabic, Hebrew or Cyrillic leave nothing but the "and" between them. */
export function linkFor(title: string): string {
  const slug = slugify(title);
  return title.trim() && (slug === '' || slug === 'and') ? 'our-wedding' : slug;
}

export function slugProblem(slug: string): string | null {
  if (slug.length < SLUG_MIN) return `Use at least ${SLUG_MIN} characters.`;
  if (slug.length > SLUG_MAX) return `Keep it under ${SLUG_MAX} characters.`;
  if (!SLUG_PATTERN.test(slug)) return 'Use lowercase letters, numbers and single hyphens.';
  if (RESERVED.has(slug)) return 'That link is reserved. Try adding your names.';
  return null;
}
