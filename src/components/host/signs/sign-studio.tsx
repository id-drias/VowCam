'use client';

import clsx from 'clsx';
import { useState } from 'react';
import { TickOption } from '@/components/host/event-form/options';
import { Button, buttonClass } from '@/components/ui/button';
import { Field, inputClass } from '@/components/ui/field';
import { directionOf, LOCALE_NAMES, LOCALES, type Locale } from '@/i18n/locales';
import { PAPERS, SIGN_STYLES, SIGN_TEXT_LIMITS, type Paper, type SignStyle, type SignText } from '@/lib/signs';
import { usePreview } from './use-preview';

interface SignStudioProps {
  eventId: string;
  words: Record<Locale, SignText>;
  firstLocale: Locale;
  firstPaper: Paper;
}

type Background = 'color' | 'white';

export function SignStudio({ eventId, words, firstLocale, firstPaper }: SignStudioProps) {
  const [style, setStyle] = useState<SignStyle>('table');
  const [background, setBackground] = useState<Background>('color');
  const [paper, setPaper] = useState<Paper>(firstPaper);
  const [locale, setLocale] = useState<Locale>(firstLocale);
  // Each language keeps its own edits, so a bilingual party can print both.
  const [texts, setTexts] = useState(words);
  const text = texts[locale];
  const edit = (change: Partial<SignText>) => setTexts((current) => ({ ...current, [locale]: { ...current[locale], ...change } }));

  const fileUrl = (options: Record<string, string>) =>
    `/api/host/events/${eventId}/print?${new URLSearchParams({ style, background, paper, ...text, ...options })}`;
  const preview = usePreview(fileUrl({ format: 'svg' }));
  const chosen = SIGN_STYLES.find((option) => option.id === style)!;
  const prints = (word: 'date' | 'invite' | 'message' | 'steps') => (chosen.words as readonly string[]).includes(word);
  const backgrounds = 'backgrounds' in chosen ? chosen.backgrounds : null;
  const isEdited = (Object.keys(text) as (keyof SignText)[]).some((key) => text[key] !== words[locale][key]);
  const sheet = PAPERS[paper];

  return (
    <div className="gap-x-14 lg:grid lg:grid-cols-[minmax(0,1fr)_25rem] lg:grid-rows-[auto_1fr]">
      <fieldset className="min-w-0">
        <legend className="font-display text-xl sm:text-2xl">Design</legend>
        <div className="mt-5 grid grid-cols-3 gap-x-3 gap-y-6 sm:gap-x-5 sm:gap-y-8">
          {SIGN_STYLES.map((option) => (
            <label key={option.id} className="cursor-pointer">
              <input
                type="radio"
                name="style"
                value={option.id}
                checked={style === option.id}
                onChange={() => setStyle(option.id)}
                className="peer sr-only"
              />
              <span className="block bg-tint p-2.5 outline-2 -outline-offset-2 outline-transparent peer-checked:bg-tint-2 peer-checked:outline-blue peer-focus-visible:outline-4 peer-focus-visible:outline-amber sm:p-5">
                <img
                  src={`/api/host/events/${eventId}/print?${new URLSearchParams({ style: option.id, paper: firstPaper, ...words[firstLocale] })}`}
                  alt=""
                  width={PAPERS[firstPaper].width}
                  height={PAPERS[firstPaper].height}
                  className="block h-auto w-full bg-white shadow-print"
                />
              </span>
              <span className="mt-2.5 block leading-tight font-semibold">{option.name}</span>
              <span className="mt-1 hidden text-sm text-ink-soft sm:block">{option.description}</span>
            </label>
          ))}
        </div>
        {backgrounds && (
          <div role="radiogroup" aria-label="Ink and paper" className="mt-5 flex flex-wrap gap-x-8">
            <TickOption
              type="radio"
              name="background"
              checked={background === 'color'}
              onChange={() => setBackground('color')}
              label={backgrounds.color}
            />
            <TickOption
              type="radio"
              name="background"
              checked={background === 'white'}
              onChange={() => setBackground('white')}
              label={backgrounds.white}
            />
          </div>
        )}
      </fieldset>

      <div className="mt-8 lg:col-start-2 lg:row-span-2 lg:row-start-1 lg:mt-0">
        <div className="lg:sticky lg:top-8">
          <div className="bg-tint p-5 sm:p-8">
            <div
              className="relative mx-auto max-h-[38rem] max-w-full bg-white shadow-print"
              style={{ aspectRatio: `${sheet.width} / ${sheet.height}` }}
              aria-busy={preview.isStale}
            >
              {preview.src && <img src={preview.src} alt={`Preview: ${chosen.name}, ${sheet.name}`} className="absolute inset-0 h-full w-full" />}
              {preview.failed && (
                <div role="alert" className="absolute inset-x-0 bottom-0 border-t-2 border-red bg-white p-4">
                  <p className="font-semibold text-red">The preview did not load.</p>
                  <Button variant="quiet" onClick={preview.retry}>
                    Try again
                  </Button>
                </div>
              )}
            </div>
          </div>

          <fieldset className="mt-5 flex items-center gap-3">
            <legend className="sr-only">Paper size</legend>
            {(Object.keys(PAPERS) as Paper[]).map((size) => (
              <label key={size} className="cursor-pointer">
                <input
                  type="radio"
                  name="paper"
                  value={size}
                  checked={paper === size}
                  onChange={() => setPaper(size)}
                  className="peer sr-only"
                />
                <span className="flex min-h-11 items-center rounded-card border-2 border-ink px-4 font-semibold peer-checked:bg-ink peer-checked:text-white peer-focus-visible:outline-3 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-amber">
                  {PAPERS[size].name}
                </span>
              </label>
            ))}
          </fieldset>

          <div className="mt-4 flex flex-wrap gap-3">
            <a href={fileUrl({ format: 'pdf', download: '1' })} className={buttonClass('primary', 'lg')}>
              Download PDF
            </a>
            <a href={fileUrl({ format: 'png', download: '1' })} className={buttonClass('outline', 'lg')}>
              PNG
            </a>
          </div>
          <p className="mt-4">{chosen.tip}</p>
          <p className="mt-2 text-ink-soft">Print one, scan it with two phones, then print the rest.</p>
        </div>
      </div>

      <section className="mt-12 min-w-0 border-t-2 border-ink pt-7 lg:col-start-1">
        <h2 className="font-display text-xl sm:text-2xl">Words</h2>
        <div className="mt-6 space-y-6">
          <Field label="Language" htmlFor="sign-language" hint="Fills in our wording. Each language keeps your changes." className="max-w-xs">
            <select
              id="sign-language"
              value={locale}
              onChange={(event) => setLocale(event.target.value as Locale)}
              className={inputClass}
              aria-describedby="sign-language-note"
            >
              {LOCALES.map((option) => (
                <option key={option} value={option}>
                  {LOCALE_NAMES[option]}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Heading" htmlFor="sign-title">
            <input
              id="sign-title"
              value={text.title}
              maxLength={SIGN_TEXT_LIMITS.title}
              onChange={(event) => edit({ title: event.target.value })}
              className={inputClass}
              dir="auto"
              autoComplete="off"
            />
          </Field>
          {prints('date') && (
            <Field label="Date" htmlFor="sign-date" className="max-w-xs">
              <input
                id="sign-date"
                value={text.date}
                maxLength={SIGN_TEXT_LIMITS.date}
                onChange={(event) => edit({ date: event.target.value })}
                className={inputClass}
                dir={text.date ? 'auto' : directionOf(locale)}
                autoComplete="off"
              />
            </Field>
          )}
          {prints('invite') && (
            <Field label="Short text" htmlFor="sign-invite" hint="Three short lines fit best.">
              <textarea
                id="sign-invite"
                rows={3}
                value={text.invite}
                maxLength={SIGN_TEXT_LIMITS.invite}
                onChange={(event) => edit({ invite: event.target.value })}
                className={clsx(inputClass, 'py-2.5')}
                dir={text.invite ? 'auto' : directionOf(locale)}
                aria-describedby="sign-invite-note"
              />
            </Field>
          )}
          {prints('message') && (
            <Field label="Welcome line" htmlFor="sign-message">
              <input
                id="sign-message"
                value={text.message}
                maxLength={SIGN_TEXT_LIMITS.message}
                onChange={(event) => edit({ message: event.target.value })}
                className={inputClass}
                dir={text.message ? 'auto' : directionOf(locale)}
                autoComplete="off"
              />
            </Field>
          )}
          {prints('steps') && (
            <Field label="Instructions" htmlFor="sign-steps" hint="One per line, up to four.">
              <textarea
                id="sign-steps"
                rows={4}
                value={text.steps}
                maxLength={SIGN_TEXT_LIMITS.steps}
                onChange={(event) => edit({ steps: event.target.value })}
                className={clsx(inputClass, 'py-2.5')}
                dir={text.steps ? 'auto' : directionOf(locale)}
                aria-describedby="sign-steps-note"
              />
            </Field>
          )}
          {isEdited && (
            <Button variant="quiet" className="-mt-3!" onClick={() => edit(words[locale])}>
              Put our wording back
            </Button>
          )}
        </div>
      </section>
    </div>
  );
}
