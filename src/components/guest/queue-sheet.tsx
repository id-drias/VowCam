'use client';

import { useEffect, useRef, useState } from 'react';
import { getFiles, removeFromQueue, type QueuedItem } from '@/client/queue/db';
import { announce } from '@/client/queue/channel';
import { isOnHold, syncQueue } from '@/client/queue/sync';
import { saveFile } from '@/client/gallery/save';
import { Button } from '@/components/ui/button';
import { extensionFor } from '@/lib/media-rules';
import { useGuestContext } from './context';

/** Everything still on the phone, with a way out for anything the server will not take. */
export function QueueSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { guest, t } = useGuestContext();
  const dialog = useRef<HTMLDialogElement>(null);
  const items = [...guest.refused, ...guest.waiting];

  useEffect(() => {
    const element = dialog.current;
    if (open && element && !element.open) element.showModal();
    if (!open && element?.open) element.close();
  }, [open]);

  return (
    <dialog
      ref={dialog}
      onClose={onClose}
      onClick={(event) => event.target === dialog.current && onClose()}
      className="mx-auto mt-auto mb-0 max-h-[85dvh] w-full max-w-lg border-t-2 border-ink bg-white text-ink backdrop:bg-ink/70 sm:mb-auto sm:border-2"
    >
      <div className="px-5 pt-6 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
        <h2 className="font-display text-xl">{t.queueTitle}</h2>
        <p className="mt-2">{items.length > 0 ? t.queueText : t.queueEmpty}</p>
        {items.length > 0 && (
          <ul className="mt-5 divide-y-2 divide-tint-2 border-y-2 border-tint-2">
            {items.map((item) => (
              <QueueRow key={item.clientId} item={item} sending={guest.sending.has(item.clientId)} />
            ))}
          </ul>
        )}
        <div className="mt-6 flex gap-3">
          {(guest.waiting.length > 0 || guest.refused.some(isOnHold)) && <Button onClick={() => void syncQueue({ force: true })}>{t.tryNow}</Button>}
          <Button variant="outline" onClick={onClose}>
            {t.close}
          </Button>
        </div>
      </div>
    </dialog>
  );
}

function QueueRow({ item, sending }: { item: QueuedItem; sending: boolean }) {
  const { guest, t } = useGuestContext();
  const label = { PHOTO: t.kindPhoto, VIDEO: t.kindVideo, AUDIO: t.kindAudio }[item.kind];
  const refused = item.state === 'rejected' || isOnHold(item);
  // Hidden pictures stay hidden here too, or the surprise would leak out of the waiting list.
  const secret = guest.event.mode === 'disposable' && !refused;

  async function discard() {
    await removeFromQueue(item.clientId);
    announce({ type: 'changed' });
  }

  return (
    <li className="flex items-center gap-4 py-3.5">
      {secret || item.kind === 'AUDIO' ? (
        <span className="h-16 w-12 flex-none rounded-print bg-amber" aria-hidden="true" />
      ) : (
        <QueueThumbnail clientId={item.clientId} />
      )}
      <div className="min-w-0 grow">
        <p className="font-bold">{label}</p>
        <p className={refused && !sending ? 'text-red' : 'text-ink-soft'}>
          {sending ? t.statusSending : refused ? (t.reasons[item.reason ?? 'other'] ?? t.reasons.other) : t.statusWaiting}
        </p>
        {refused && (
          <div className="mt-1 flex gap-5">
            <Button variant="quiet" onClick={() => void saveToPhone(item)}>
              {t.savePhone}
            </Button>
            <Button variant="quiet" className="text-red!" onClick={() => void discard()}>
              {t.discard}
            </Button>
          </div>
        )}
      </div>
    </li>
  );
}

function QueueThumbnail({ clientId }: { clientId: string }) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    let created: string | null = null;
    let gone = false;
    void getFiles(clientId).then((files) => {
      if (gone || !files?.thumbnail) return;
      created = URL.createObjectURL(new Blob([files.thumbnail], { type: 'image/jpeg' }));
      setUrl(created);
    });
    return () => {
      gone = true;
      if (created) URL.revokeObjectURL(created);
    };
  }, [clientId]);
  return url ? (
    <img src={url} alt="" className="h-16 w-12 flex-none rounded-print object-cover" />
  ) : (
    <span className="h-16 w-12 flex-none rounded-print bg-tint-2" />
  );
}

async function saveToPhone(item: QueuedItem): Promise<void> {
  const files = await getFiles(item.clientId);
  if (!files) return;
  const extension = extensionFor(item.kind, item.mimeType) ?? 'bin';
  const file = new File([files.original], item.filename ?? `${item.kind.toLowerCase()}-${item.capturedAt.slice(0, 10)}.${extension}`, {
    type: item.mimeType,
  });
  await saveFile(file);
}
