/** iPhones and iPads, including the ones that claim to be a Mac. */
export function isAppleTouch(): boolean {
  if (typeof navigator === 'undefined') return false;
  return /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.userAgent.includes('Mac') && navigator.maxTouchPoints > 1);
}

export function downloadFile(file: File): void {
  const url = URL.createObjectURL(file);
  const link = Object.assign(document.createElement('a'), { href: url, download: file.name });
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

type ShareResult = 'shared' | 'cancelled' | 'needs_tap' | 'unavailable';

/** The share sheet is the only way into the photo library on an iPhone. */
export async function shareFile(file: File): Promise<ShareResult> {
  if (!navigator.canShare?.({ files: [file] })) return 'unavailable';
  try {
    await navigator.share({ files: [file] });
    return 'shared';
  } catch (error) {
    if (!(error instanceof DOMException)) return 'unavailable';
    if (error.name === 'AbortError') return 'cancelled';
    // The download took too long for the browser to still count it as the same tap.
    return error.name === 'NotAllowedError' ? 'needs_tap' : 'unavailable';
  }
}

/** Saves a file this phone already holds. */
export async function saveFile(file: File): Promise<void> {
  if (isAppleTouch() && (await shareFile(file)) !== 'unavailable') return;
  downloadFile(file);
}
