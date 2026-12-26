'use client';

import { useState } from 'react';
import { RefusedError } from '@/client/guest/api';
import { openFilmLab } from '@/client/film/film-lab';
import { CameraFront } from '@/components/brand/camera-front';
import { Button } from '@/components/ui/button';
import { Field, inputClass } from '@/components/ui/field';
import type { GuestStrings } from '@/i18n/guest';
import type { Locale } from '@/i18n/locales';
import { formatReveal } from '@/lib/time';
import { useGuestContext } from './context';
import { LanguagePicker } from './language-picker';

interface WelcomeProps {
  onEnter: () => void;
  onLook: () => void;
  onLocale: (locale: Locale) => void;
}

/** The first screen after the scan: whose camera it is, what the rules are, one button. */
export function Welcome({ onEnter, onLook, onLocale }: WelcomeProps) {
  const { guest, t, locale, formatTag } = useGuestContext();
  const { event } = guest;
  const [pending, setPending] = useState(false);
  const [refusal, setRefusal] = useState<string | null>(null);

  async function enter(formData: FormData) {
    setPending(true);
    setRefusal(null);
    void openFilmLab();
    try {
      await guest.enter(String(formData.get('name') ?? ''));
      onEnter();
    } catch (error) {
      setRefusal(error instanceof RefusedError ? error.code : 'other');
      setPending(false);
    }
  }

  const problem = !event.isActive ? 'closed' : guest.isBlocked ? 'blocked' : refusal;
  const message = problem ? messageFor(problem, t) : null;
  const canJoin = problem !== 'closed' && problem !== 'blocked';
  const shots = event.shotLimit === null ? t.shotsUnlimited : t.shotsEach(event.shotLimit);

  return (
    <main className="mx-auto flex min-h-dvh max-w-lg flex-col px-5 pt-[max(1rem,env(safe-area-inset-top))] pb-[max(1.25rem,env(safe-area-inset-bottom))]">
      <div className="flex justify-end">
        <LanguagePicker label={t.language} value={locale} onChange={onLocale} />
      </div>

      <div className="relative mt-3">
        {event.coverUrl && (
          <div className="mx-auto -mb-[14%] w-[78%] rotate-2 rounded-print bg-white p-2.5 shadow-print">
            <img src={event.coverUrl} alt="" className="block aspect-[4/3] w-full object-cover object-[50%_18%]" />
          </div>
        )}
        <CameraFront
          title={event.title}
          note={event.shotLimit === null ? undefined : shots}
          sleeve={event.accentColor}
          counter={event.shotLimit === null ? '∞' : String(event.shotLimit)}
        />
      </div>

      <div className="mt-7 grow">
        <h1 className="sr-only">{event.title}</h1>
        {event.welcomeMessage && (
          <p className="mb-4 text-xl leading-snug font-semibold text-balance" dir="auto">
            {event.welcomeMessage}
          </p>
        )}
        <p className="text-lg">
          {shots} {event.revealAt ? t.developsAt(formatReveal(event.revealAt, event.timezone, formatTag)) : t.visibleNow}
        </p>

        {message ? (
          <div role="alert" className="on-amber mt-7 bg-amber px-5 py-4">
            <p className="font-bold">{message.title}</p>
            {message.text && <p className="mt-1">{message.text}</p>}
          </div>
        ) : null}

        {canJoin && (
          <form action={enter} className="mt-7">
            <Field label={t.nameLabel} htmlFor="name" hint={t.nameHint}>
              <input id="name" name="name" maxLength={40} autoComplete="given-name" enterKeyHint="go" className={inputClass} dir="auto" aria-describedby="name-note" />
            </Field>
            <Button type="submit" size="lg" className="mt-5 w-full" disabled={pending}>
              {pending ? t.opening : t.openCamera}
            </Button>
          </form>
        )}
        <Button variant="quiet" className="mt-3 w-full" onClick={onLook}>
          {t.justLook}
        </Button>
      </div>

      <p className="mt-8 text-sm text-ink-soft">
        {t.privacyNote}{' '}
        <a href="/privacy" target="_blank" rel="noreferrer" className="underline underline-offset-2">
          {t.privacyLink}
        </a>
      </p>
    </main>
  );
}

/** Why the camera will not open, and what that means for the guest. Anything unexpected is most often the venue's Wi-Fi. */
function messageFor(problem: string, t: GuestStrings): { title: string; text: string | null } {
  if (problem === 'closed' || problem === 'paused') return { title: t.closedTitle, text: t.closedText };
  if (problem === 'blocked') return { title: t.blockedTitle, text: t.blockedText };
  if (problem === 'event_full') return { title: t.fullTitle, text: t.fullText };
  if (problem === 'code_required') return { title: t.codeTitle, text: t.codeText };
  return { title: t.noSignal, text: null };
}
