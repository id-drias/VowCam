'use client';

import { useCallback, useMemo, useState } from 'react';

export interface Selection {
  ids: ReadonlySet<string>;
  /** `range` also takes everything between this one and the last one touched, like Shift in a file manager. */
  toggle: (id: string, options?: { range?: boolean }) => void;
  clear: () => void;
  selectAll: () => void;
}

/** Ticked pictures. Anything that leaves the list also leaves the selection. */
export function useSelection(order: string[]): Selection {
  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set());
  const [last, setLast] = useState<string | null>(null);

  const ids = useMemo(() => new Set(order.filter((id) => picked.has(id))), [order, picked]);

  const toggle = useCallback(
    (id: string, { range = false } = {}) => {
      const next = new Set(ids);
      const from = range && last ? order.indexOf(last) : -1;
      const to = order.indexOf(id);
      if (from >= 0 && to >= 0) {
        for (const between of order.slice(Math.min(from, to), Math.max(from, to) + 1)) next.add(between);
      } else if (!next.delete(id)) next.add(id);
      setPicked(next);
      setLast(id);
    },
    [ids, last, order],
  );
  const clear = useCallback(() => setPicked(new Set()), []);
  const selectAll = useCallback(() => setPicked(new Set(order)), [order]);

  return { ids, toggle, clear, selectAll };
}
