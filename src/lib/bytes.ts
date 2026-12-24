/** "840 KB", "12 MB", "4.6 GB": one decimal only where it helps. */
export function formatBytes(bytes: number): string {
  const units = ['KB', 'MB', 'GB', 'TB'];
  let value = bytes / 1024;
  let unit = 0;
  while (value >= 1000 && unit < units.length - 1) {
    value /= 1024;
    unit++;
  }
  const digits = unit >= 2 && value < 100 ? 1 : 0;
  return `${Math.max(value, bytes > 0 ? 1 : 0).toFixed(digits)} ${units[unit]}`;
}
