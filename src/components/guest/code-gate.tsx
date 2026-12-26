'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { call, RefusedError } from '@/client/guest/api';
import { CameraFront } from '@/components/brand/camera-front';
import { Button } from '@/components/ui/button';
import { Field, inputClass } from '@/components/ui/field';
import { GUEST_STRINGS } from '@/i18n/guest';
import { directionOf, type Locale } from '@/i18n/locales';
import { normalizeCode } from '@/lib/ids';

/** For people who typed the link by hand, or whose code was replaced. The service worker knows it by `data-code-gate`. The event's name stays hidden until the code is right. */
export function CodeGate({ slug, locale, path = `/e/${slug}` }: { slug: string; locale: Locale; path?: string }) {
  const router = useRouter();
  const t = GUEST_STRINGS[locale];
  const [error, setError] = useState<string>();
  const [pending, setPending] = useState(false);

  async function open(formData: FormData) {
    const code = normalizeCode(String(formData.get('code') ?? ''));
    setPending(true);
    setError(undefined);
    try {
      await call(`/api/e/${slug}/check-code`, { method: 'POST', body: JSON.stringify({ code }) }, {}, 10_000);
      router.replace(`${path}?k=${code}`);
    } catch (problem) {
      const refused = problem instanceof RefusedError ? problem.code : null;
      setError(refused === 'too_many_requests' ? t.tooManyTries : refused ? t.codeWrong : t.noSignal);
      setPending(false);
    }
  }

  return (
    <main data-code-gate dir={directionOf(locale)} lang={locale} className="mx-auto flex min-h-dvh max-w-md flex-col justify-center px-5 py-10">
      <CameraFront title="" sleeve="#f0a428" counter="?" className="mx-auto max-w-64" />
      <h1 className="mt-8 font-display text-3xl">{t.codeTitle}</h1>
      <p className="mt-3 text-lg">{t.codeText}</p>
      <form action={open} className="mt-6">
        <Field label={t.codeLabel} htmlFor="code" error={error}>
          <input
            id="code"
            name="code"
            required
            autoComplete="off"
            autoCapitalize="characters"
            autoCorrect="off"
            spellCheck={false}
            maxLength={12}
            dir="ltr"
            className={`${inputClass} text-center font-display text-2xl tracking-[0.2em] uppercase`}
            aria-describedby="code-note"
            aria-invalid={error ? true : undefined}
          />
        </Field>
        <Button type="submit" size="lg" className="mt-5 w-full" disabled={pending}>
          {t.codeSubmit}
        </Button>
      </form>
    </main>
  );
}
