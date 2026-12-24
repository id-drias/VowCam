import { extensionFor } from '@/lib/media-rules';
import type { MediaItemRow } from '@/server/db/schema';

/** Keeps letters of any alphabet and drops what Windows, macOS or ZIP tools choke on. */
export function safeFileName(text: string, fallback: string): string {
  const cleaned = text
    .normalize('NFC')
    .replace(/[\p{Cc}\p{Cf}\\/:*?"<>|#%&{}$!'@+`=]+/gu, ' ')
    .replace(/(^|\s)\.+(?=\s|$)/g, ' ')
    .replace(/\s+/g, ' ')
    .slice(0, 60)
    .replace(/^[\s.]+|[\s.]+$/g, '');
  // Windows still refuses files named after 1980s hardware.
  return /^(con|prn|aux|nul|com\d|lpt\d)$/i.test(cleaned) ? `${cleaned}_` : cleaned || fallback;
}

type Named = Pick<MediaItemRow, 'type' | 'mimeType' | 'capturedAt' | 'id'>;

/** "2027-06-12 21.04.33 Nora.jpg": sorts by time and says who took it. */
export function downloadName(item: Named, by: string | null, timeZone = 'UTC'): string {
  const stamp = new Intl.DateTimeFormat('sv-SE', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  })
    .format(item.capturedAt)
    .replaceAll(':', '.');
  const extension = extensionFor(item.type, item.mimeType) ?? 'bin';
  return `${stamp} ${safeFileName(by ?? '', 'Guest')}.${extension}`;
}
