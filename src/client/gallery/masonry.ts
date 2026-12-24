export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

const GAP = 6;
/** Panoramas and screenshots are cropped to these in the grid; the viewer shows them whole. */
const TALLEST = 0.5;
const WIDEST = 2;

export function columnCount(width: number): number {
  if (width >= 1200) return 5;
  if (width >= 860) return 4;
  return width >= 560 ? 3 : 2;
}

/**
 * Places each picture under the shortest column. The list stays in order for
 * screen readers and the keyboard, and adding a page at the end never moves
 * what is already on screen.
 */
export function layoutMasonry(ratios: number[], width: number, gap = GAP): { boxes: Box[]; height: number } {
  const columns = Array<number>(columnCount(width)).fill(0);
  const columnWidth = (width - gap * (columns.length - 1)) / columns.length;
  const boxes = ratios.map((ratio) => {
    const column = columns.indexOf(Math.min(...columns));
    const height = Math.round(columnWidth / Math.min(WIDEST, Math.max(TALLEST, ratio)));
    const box = { x: column * (columnWidth + gap), y: columns[column]!, width: columnWidth, height };
    columns[column]! += height + gap;
    return box;
  });
  return { boxes, height: Math.max(0, Math.max(...columns) - gap) };
}
