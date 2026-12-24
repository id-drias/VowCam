'use client';

import type { CameraProblem } from '@/client/camera/use-camera';
import { useNow } from '@/client/use-now';
import { Button, buttonClass } from '@/components/ui/button';
import { isRevealed } from '@/lib/event-rules';
import { formatReveal } from '@/lib/time';
import { useGuestContext } from '../context';

interface CameraTroubleProps {
  problem: CameraProblem;
  onRetry: () => void;
  onPhoneCamera: () => void;
}

/** Tells people what is wrong, how to fix it, and gives them another way to take the picture. */
export function CameraTrouble({ problem, onRetry, onPhoneCamera }: CameraTroubleProps) {
  const { t } = useGuestContext();
  const message = {
    denied: { title: t.deniedTitle, text: t.deniedText },
    unsupported: { title: t.unsupportedTitle, text: t.unsupportedText },
    busy: { title: t.busyTitle, text: t.busyText },
  }[problem];
  return (
    <div role="alert" className="absolute inset-0 flex touch-pan-y flex-col justify-center gap-4 overflow-y-auto bg-ink px-7 py-6">
      <p className="font-display text-xl leading-tight text-balance">{message.title}</p>
      <p>{message.text}</p>
      <div className="mt-2 flex flex-col gap-3">
        <Button variant="amber" onClick={onPhoneCamera}>
          {t.usePhoneCamera}
        </Button>
        <Button variant="outline" onClick={onRetry}>
          {t.tryAgain}
        </Button>
      </div>
    </div>
  );
}

export function RollFinished({ onPhotos }: { onPhotos: () => void }) {
  const { guest, t, formatTag, serverTime } = useGuestContext();
  const { event } = guest;
  const now = useNow(guest.clockOffset, serverTime);
  const locked = event.revealAt !== null && !isRevealed(event, new Date(now));
  return (
    <div className="finder flex flex-col justify-center gap-4 bg-ink px-7 py-6">
      <p className="font-display text-2xl leading-tight text-balance">{t.lastShotTitle}</p>
      <p className="text-lg">
        {t.lastShotText} {locked && t.developsAt(formatReveal(event.revealAt!, event.timezone, formatTag))}
      </p>
      <div className="mt-2 flex flex-col gap-3">
        {locked && (
          <a href={calendarHref(event.slug, guest.accessKey)} className={buttonClass('amber')}>
            {t.remindMe}
          </a>
        )}
        <Button variant="outline" onClick={onPhotos}>
          {t.photos}
        </Button>
      </div>
    </div>
  );
}

export function calendarHref(slug: string, key: string | null): string {
  return `/api/e/${slug}/calendar${key ? `?k=${encodeURIComponent(key)}` : ''}`;
}
