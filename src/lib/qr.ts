import { encode } from 'uqr';

export interface QrMatrix {
  size: number;
  /** One path covering every dark module, in module units, with no quiet zone. */
  path: string;
}

/**
 * A QR code as a single vector path. Level M survives a wine stain or a fold
 * while keeping modules large enough to scan from across a table.
 */
export function qrMatrix(text: string): QrMatrix {
  const { data, size } = encode(text, { ecc: 'M', border: 0 });
  let path = '';
  data.forEach((row, y) => {
    let x = 0;
    while (x < size) {
      if (!row[x]) {
        x++;
        continue;
      }
      let end = x;
      while (end < size && row[end]) end++;
      path += `M${x} ${y}h${end - x}v1h-${end - x}z`;
      x = end;
    }
  });
  return { size, path };
}
