'use client';

import { useEffect, useState } from 'react';
import { useGuestContext } from './context';
import { QueueSheet } from './queue-sheet';

/** One line under the shutter: what is safe, what is on its way, what needs a look. */
export function QueueStatus() {
  const { guest, t } = useGuestContext();
  const [open, setOpen] = useState(false);
  const [justFinished, setJustFinished] = useState(0);
  const waiting = guest.waiting.length;
  const rejected = guest.rejected.length;
  const sending = guest.sending.size > 0;

  useEffect(() => {
    if (guest.sentCount === 0) return;
    const show = setTimeout(() => setJustFinished(guest.sentCount), 0);
    const hide = setTimeout(() => setJustFinished(0), 3000);
    return () => {
      clearTimeout(show);
      clearTimeout(hide);
    };
  }, [guest.sentCount]);

  const label =
    rejected > 0 ? t.notSent(rejected) : waiting > 0 ? (sending ? t.sending(waiting) : t.waiting(waiting)) : justFinished > 0 ? t.allSent : null;

  return (
    <>
      <div role="status" className="contents">
        {label && (
          <button type="button" onClick={() => setOpen(true)} className="flex min-h-9 items-center gap-2 rounded-card px-2 text-sm font-semibold">
            <span
              aria-hidden="true"
              className={`h-3 w-3 flex-none rounded-full border-2 border-ink ${rejected > 0 ? 'bg-red' : waiting > 0 ? 'bg-amber' : 'bg-blue'}`}
            />
            <span className={waiting > 0 || rejected > 0 ? 'underline underline-offset-2' : undefined}>{label}</span>
          </button>
        )}
      </div>
      <QueueSheet open={open} onClose={() => setOpen(false)} />
    </>
  );
}
