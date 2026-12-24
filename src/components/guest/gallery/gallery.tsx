'use client';

import { useCallback, useEffect, useState } from 'react';
import { useNow } from '@/client/use-now';
import { useGuestContext } from '../context';
import { Album } from './album';
import { Developing } from './developing';

const seenKey = (eventId: string) => `developed-${eventId}`;

function hasSeen(eventId: string): boolean {
  try {
    return localStorage.getItem(seenKey(eventId)) !== null;
  } catch {
    return true;
  }
}

/** A countdown until the photos develop, then the shared album. */
export function Gallery({ onCamera, joined }: { onCamera: () => void; joined: boolean }) {
  const { guest, serverTime } = useGuestContext();
  const { event, refresh } = guest;
  const now = useNow(guest.clockOffset, serverTime);
  // The clock opens the album on this phone, but the server decides whether there is anything in it.
  const [isOpen, setIsOpen] = useState(() => event.revealAt === null || new Date(event.revealAt).getTime() <= now);
  // The photos turn from negative to positive once per phone, the first time it sees them.
  const [developing] = useState(() => event.revealAt !== null && !hasSeen(event.id));

  useEffect(() => {
    if (!isOpen) return;
    try {
      localStorage.setItem(seenKey(event.id), '1');
    } catch {
      // Private browsing. They get the show every time, which is fine too.
    }
  }, [event.id, isOpen]);

  const develop = useCallback(() => {
    setIsOpen(true);
    navigator.vibrate?.([30, 60, 30]);
  }, []);

  const lock = useCallback(() => {
    setIsOpen(false);
    void refresh();
  }, [refresh]);

  if (!isOpen && event.revealAt) {
    return <Developing revealAt={event.revealAt} joined={joined} onCamera={onCamera} onDeveloped={develop} />;
  }
  return <Album joined={joined} onCamera={onCamera} onLocked={lock} developing={developing} />;
}
