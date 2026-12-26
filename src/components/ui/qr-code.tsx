import { qrMatrix } from '@/lib/qr';

const QUIET_ZONE = 4;

export function QrCode({ text, label, className }: { text: string; label: string; className?: string }) {
  const { size, path } = qrMatrix(text);
  const full = size + QUIET_ZONE * 2;
  return (
    <svg viewBox={`0 0 ${full} ${full}`} role="img" aria-label={label} className={className} shapeRendering="crispEdges">
      <rect width={full} height={full} fill="#ffffff" />
      <path d={path} transform={`translate(${QUIET_ZONE} ${QUIET_ZONE})`} className="fill-ink" />
    </svg>
  );
}
