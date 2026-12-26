'use client';

import clsx from 'clsx';
import { useActionState, useEffect, useRef, useState } from 'react';
import { useBrowserFact } from '@/client/use-browser-fact';
import { CameraFront } from '@/components/brand/camera-front';
import { SceneImage } from '@/components/brand/scene';
import { Button } from '@/components/ui/button';
import { Field, FieldNote, inputClass } from '@/components/ui/field';
import { SubmitButton } from '@/components/ui/submit-button';
import { SLEEVE_COLORS } from '@/lib/color';
import { SHOT_LIMITS, type EventMode, type FilmLook } from '@/lib/event-rules';
import { FILM_STOCKS, SHOT_IDEAS } from '@/lib/film';
import { PLANS, type Tier } from '@/lib/plans';
import { sceneById } from '@/lib/scenes';
import { linkFor } from '@/lib/slug';
import { addDays, formatReveal, zonedToInstant } from '@/lib/time';
import type { EventFormState } from '@/server/events/input';
import { FormSection, Legend, TickOption } from './options';
import { TimeZoneField } from './time-zone-field';

export interface EventFormValues {
  title: string;
  eventDate: string;
  slug: string;
  timezone: string | null;
  welcomeMessage: string;
  accentColor: string;
  mode: EventMode;
  filmLook: FilmLook;
  dateStamp: boolean;
  keepOriginals: boolean;
  requireModeration: boolean;
  requireJoinCode: boolean;
  shotLimit: string;
  reveal: 'instant' | 'delayed';
  revealLocal: string;
  prompts: string;
}

interface EventFormProps {
  action: (state: EventFormState, data: FormData) => Promise<EventFormState>;
  initial: EventFormValues;
  tier: Tier;
  submitLabel: string;
  pendingLabel: string;
  /** The pass picked before there was an event, bought right after it is made. */
  pass?: Tier | null;
  /** The language of the website they came from, remembered for the pages where they pay. */
  locale?: string | null;
  /** Existing events keep their link, and changing it breaks printed signs. */
  existing?: boolean;
}

export function EventForm({ action, initial, tier, submitLabel, pendingLabel, pass = null, locale = null, existing = false }: EventFormProps) {
  const [state, submit] = useActionState(action, { errors: {} });
  const [values, setValues] = useState(initial);
  const [slugEdited, setSlugEdited] = useState(existing);
  const [revealEdited, setRevealEdited] = useState(existing);
  const form = useRef<HTMLFormElement>(null);

  const browserZone = useBrowserFact(() => Intl.DateTimeFormat().resolvedOptions().timeZone, 'UTC');
  const siteHost = useBrowserFact(() => window.location.host, '');
  const timezone = values.timezone ?? browserZone;

  // Take people to the first thing that needs fixing.
  useEffect(() => {
    if (Object.keys(state.errors).length === 0) return;
    form.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
  }, [state]);

  // A correction clears its own message; the rest stay until the next submit.
  const [corrected, setCorrected] = useState<{ submit?: number; fields: string[] }>({ fields: [] });
  const markCorrected = (...fields: string[]) =>
    setCorrected((current) => ({
      submit: state.submittedAt,
      fields: current.submit === state.submittedAt ? [...current.fields, ...fields] : fields,
    }));
  const errors = Object.fromEntries(
    Object.entries(state.errors).filter(
      ([name]) => corrected.submit !== state.submittedAt || !corrected.fields.includes(name),
    ),
  );

  const set = <Key extends keyof EventFormValues>(key: Key, value: EventFormValues[Key]) => {
    markCorrected(key);
    setValues((current) => ({ ...current, [key]: value }));
  };

  function changeTitle(title: string) {
    markCorrected('title', ...(slugEdited ? [] : ['slug']));
    setValues((current) => ({ ...current, title, slug: slugEdited ? current.slug : linkFor(title) }));
  }

  function changeDate(eventDate: string) {
    markCorrected('eventDate', 'revealLocal');
    setValues((current) => ({
      ...current,
      eventDate,
      revealLocal: revealEdited || !eventDate ? current.revealLocal : `${addDays(eventDate, 1)}T10:00`,
    }));
  }

  function pickReveal(revealLocal: string) {
    markCorrected('revealLocal');
    setRevealEdited(true);
    setValues((current) => ({ ...current, reveal: 'delayed', revealLocal }));
  }

  const revealInstant = values.reveal === 'delayed' ? zonedToInstant(values.revealLocal, timezone) : null;
  const shotsNote = values.shotLimit === 'unlimited' ? 'Unlimited shots' : `${values.shotLimit} shots each`;
  const errorProps = (name: string) => ({
    'aria-invalid': errors[name] ? (true as const) : undefined,
    'aria-describedby': `${name}-note`,
  });

  return (
    <form ref={form} action={submit} noValidate className="grid gap-x-14 gap-y-8 lg:grid-cols-[minmax(0,1fr)_23rem]">
      {pass && <input type="hidden" name="pass" value={pass} />}
      {locale && <input type="hidden" name="lang" value={locale} />}

      <aside className="lg:order-2">
        <div className="max-w-sm lg:sticky lg:top-8 lg:max-w-none">
          <CameraFront
            title={values.title || 'Your names'}
            note={shotsNote}
            sleeve={values.accentColor}
            counter={values.shotLimit === 'unlimited' ? '∞' : values.shotLimit}
          />
          <p className="mt-4 text-ink-soft" aria-live="polite">
            {revealInstant
              ? `Photos develop ${formatReveal(revealInstant, timezone)}.`
              : values.reveal === 'instant'
                ? 'Photos show as they are taken.'
                : 'Pick a date to set when photos develop.'}
          </p>
        </div>
      </aside>

      <div className="min-w-0">
        <FormSection title="The day">
          <Field label="Names or event title" htmlFor="title" error={errors.title}>
            <input
              id="title"
              name="title"
              value={values.title}
              onChange={(event) => changeTitle(event.target.value)}
              placeholder="Sarah & Leo"
              maxLength={80}
              autoComplete="off"
              className={inputClass}
              dir="auto"
              {...errorProps('title')}
            />
          </Field>
          <Field label="Date" htmlFor="eventDate" error={errors.eventDate} className="max-w-xs">
            <input
              id="eventDate"
              name="eventDate"
              type="date"
              value={values.eventDate}
              onChange={(event) => changeDate(event.target.value)}
              className={inputClass}
              {...errorProps('eventDate')}
            />
          </Field>
          <TimeZoneField value={timezone} onChange={(zone) => set('timezone', zone)} error={errors.timezone} />
          <Field
            label="Guest link"
            htmlFor="slug"
            error={errors.slug}
            hint={existing ? 'Changing this breaks QR codes you have already printed.' : 'This is where the QR code goes.'}
          >
            <div className="flex items-stretch">
              <span className="hidden items-center rounded-s-card border-2 border-e-0 border-ink bg-tint px-3 text-ink-soft sm:flex">
                {siteHost}/e/
              </span>
              <input
                id="slug"
                name="slug"
                value={values.slug}
                onChange={(event) => {
                  setSlugEdited(true);
                  set('slug', event.target.value.toLowerCase());
                }}
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                className={clsx(inputClass, 'sm:rounded-s-none')}
                {...errorProps('slug')}
              />
            </div>
          </Field>
          <Field label="Welcome message (optional)" htmlFor="welcomeMessage" error={errors.welcomeMessage}>
            <textarea
              id="welcomeMessage"
              name="welcomeMessage"
              rows={2}
              maxLength={200}
              value={values.welcomeMessage}
              onChange={(event) => set('welcomeMessage', event.target.value)}
              placeholder="Be our photographer tonight. The worse the photo, the better."
              className={clsx(inputClass, 'py-2.5')}
              dir="auto"
              {...errorProps('welcomeMessage')}
            />
          </Field>
        </FormSection>

        <FormSection title="The camera">
          <fieldset>
            <Legend>What guests can do</Legend>
            <TickOption
              type="radio"
              name="mode"
              value="disposable"
              checked={values.mode === 'disposable'}
              onChange={() => setValues((current) => ({ ...current, mode: 'disposable', reveal: 'delayed' }))}
              label="Disposable Mode"
              description="Live camera only, with a film look. Nobody sees the results until they develop."
            />
            <TickOption
              type="radio"
              name="mode"
              value="hybrid"
              checked={values.mode === 'hybrid'}
              onChange={() => setValues((current) => ({ ...current, mode: 'hybrid', reveal: revealEdited ? current.reveal : 'instant' }))}
              label="Open Hub Mode"
              description={
                tier === 'free'
                  ? 'The camera plus uploads from the camera roll. Video and voice notes come with a paid pass.'
                  : tier === 'standard'
                    ? `The camera plus camera roll uploads and video clips. Voice notes come with ${PLANS.pro.name}.`
                    : 'The camera plus camera roll uploads, video clips and voice notes.'
              }
            />
          </fieldset>

          <fieldset aria-describedby="shotLimit-note">
            <Legend>Shots per guest</Legend>
            <div className="flex flex-wrap gap-2.5">
              {[...SHOT_LIMITS.map(String), 'unlimited'].map((limit) => (
                <label key={limit} className="cursor-pointer">
                  <input
                    type="radio"
                    name="shotLimit"
                    value={limit}
                    checked={values.shotLimit === limit}
                    onChange={() => set('shotLimit', limit)}
                    className="peer sr-only"
                  />
                  <span className="flex min-h-12 min-w-14 items-center justify-center rounded-card border-2 border-ink px-3 font-display text-lg peer-checked:bg-ink peer-checked:text-white peer-focus-visible:outline-3 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-amber">
                    {limit === 'unlimited' ? 'Unlimited' : limit}
                  </span>
                </label>
              ))}
            </div>
            <FieldNote
              id="shotLimit-note"
              error={errors.shotLimit}
              hint="25 feels like a real disposable: enough to play, few enough to think."
            />
          </fieldset>
        </FormSection>

        <FormSection title="When photos develop">
          <fieldset>
            <Legend className="sr-only">When guests can see the photos</Legend>
            <TickOption
              type="radio"
              name="reveal"
              value="delayed"
              checked={values.reveal === 'delayed'}
              onChange={() => set('reveal', 'delayed')}
              label="All at once, at a set time"
              description="Guests see a countdown until then. You can always develop early."
            />
            {values.reveal === 'delayed' && (
              <div className="ms-[2.125rem] mt-2 mb-3">
                {values.eventDate && (
                  <div className="mb-3 flex flex-wrap gap-x-5 gap-y-1">
                    {[
                      ['Midnight that night', `${addDays(values.eventDate, 1)}T00:00`],
                      ['Next morning at 10', `${addDays(values.eventDate, 1)}T10:00`],
                      ['A week later', `${addDays(values.eventDate, 7)}T18:00`],
                    ].map(([label, local]) => (
                      <button
                        key={label}
                        type="button"
                        onClick={() => pickReveal(local!)}
                        aria-pressed={values.revealLocal === local}
                        className={clsx(
                          'min-h-11 font-semibold',
                          values.revealLocal === local
                            ? 'rounded-card bg-ink px-3.5 text-white'
                            : 'text-blue underline decoration-2 underline-offset-4 hover:text-blue-dark',
                        )}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                )}
                <label htmlFor="revealLocal" className="sr-only">
                  Date and time the photos develop
                </label>
                <input
                  id="revealLocal"
                  name="revealLocal"
                  type="datetime-local"
                  value={values.revealLocal}
                  onChange={(event) => pickReveal(event.target.value)}
                  className={clsx(inputClass, 'max-w-xs')}
                  {...errorProps('revealLocal')}
                />
                <FieldNote
                  id="revealLocal-note"
                  error={errors.revealLocal}
                  hint={`${timezone.replaceAll('_', ' ')} time`}
                />
              </div>
            )}
            <TickOption
              type="radio"
              name="reveal"
              value="instant"
              checked={values.reveal === 'instant'}
              onChange={() => set('reveal', 'instant')}
              label="Straight away"
              description="Every photo joins the shared gallery as soon as it arrives."
            />
          </fieldset>
        </FormSection>

        <FormSection title="The look">
          <fieldset>
            <Legend>Camera colour</Legend>
            <div className="flex flex-wrap items-center gap-3">
              {SLEEVE_COLORS.map((color) => (
                <label key={color.value} className="cursor-pointer">
                  <input
                    type="radio"
                    name="accentColor"
                    value={color.value}
                    checked={values.accentColor === color.value}
                    onChange={() => set('accentColor', color.value)}
                    className="peer sr-only"
                  />
                  <span
                    className="block h-11 w-11 rounded-full border-2 border-ink peer-checked:shadow-[inset_0_0_0_4px_#fff] peer-focus-visible:outline-3 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-amber"
                    style={{ background: color.value }}
                  />
                  <span className="sr-only">{color.name}</span>
                </label>
              ))}
              <label className="flex min-h-11 cursor-pointer items-center gap-2.5 font-semibold">
                <input
                  type="color"
                  aria-label="Pick your own colour"
                  value={values.accentColor}
                  onChange={(event) => set('accentColor', event.target.value)}
                  className="h-11 w-11 cursor-pointer rounded-card border-2 border-ink bg-white p-1"
                />
                Your own
              </label>
              {!SLEEVE_COLORS.some((color) => color.value === values.accentColor) && (
                <input type="hidden" name="accentColor" value={values.accentColor} />
              )}
            </div>
            <FieldNote id="accentColor-note" error={errors.accentColor} />
          </fieldset>

          <fieldset>
            <Legend>Film</Legend>
            <div className="grid grid-cols-2 gap-x-5 gap-y-6 sm:grid-cols-4">
              {FILM_STOCKS.map((stock) => (
                <label key={stock.look} className="cursor-pointer">
                  <input
                    type="radio"
                    name="filmLook"
                    value={stock.look}
                    checked={values.filmLook === stock.look}
                    onChange={() => set('filmLook', stock.look)}
                    className="peer sr-only"
                  />
                  <span className="block rounded-print border-2 border-transparent p-1 outline-2 outline-tint-2 peer-checked:border-white peer-checked:outline-4 peer-checked:outline-blue peer-focus-visible:outline-4 peer-focus-visible:outline-amber">
                    <SceneImage scene={sceneById('dance')} style={{ filter: stock.cssFilter }} />
                  </span>
                  <span className="mt-2.5 block font-semibold">{stock.name}</span>
                  <span className="block text-sm text-ink-soft">{stock.description}</span>
                </label>
              ))}
            </div>
          </fieldset>

          <TickOption
            type="checkbox"
            name="dateStamp"
            checked={values.dateStamp}
            onChange={(checked) => set('dateStamp', checked)}
            label="Print the date in the corner"
            description="Orange digits, like a camera from 1998."
          />
          {PLANS[tier].keepOriginals && (
            <TickOption
              type="checkbox"
              name="keepOriginals"
              checked={values.keepOriginals}
              onChange={(checked) => set('keepOriginals', checked)}
              label="Keep an unfiltered copy of every shot"
              description="Both versions end up in your ZIP. Uses about twice the guest’s data."
            />
          )}
        </FormSection>

        <FormSection title="Ideas and privacy">
          <Field
            label="Shot ideas (optional)"
            htmlFor="prompts"
            hint="One per line, up to 12. The camera shows them one at a time."
          >
            <textarea
              id="prompts"
              name="prompts"
              rows={5}
              value={values.prompts}
              onChange={(event) => set('prompts', event.target.value)}
              className={clsx(inputClass, 'py-2.5')}
              dir="auto"
              {...errorProps('prompts')}
            />
          </Field>
          {!values.prompts.trim() && (
            <Button variant="quiet" className="-mt-5!" onClick={() => set('prompts', SHOT_IDEAS.join('\n'))}>
              Fill in our favourites
            </Button>
          )}
          <div>
            <TickOption
              type="checkbox"
              name="requireModeration"
              checked={values.requireModeration}
              onChange={(checked) => set('requireModeration', checked)}
              label="I approve photos before guests see them"
              description="Applies to the gallery and the live screen."
            />
            <TickOption
              type="checkbox"
              name="requireJoinCode"
              checked={values.requireJoinCode}
              onChange={(checked) => set('requireJoinCode', checked)}
              label="Keep out people who guess the link"
              description="Scanning the QR code works as usual. Anyone typing the link by hand needs the code printed on the sign."
            />
          </div>
        </FormSection>

        <div className="sticky bottom-0 z-10 -mx-5 flex flex-wrap items-center gap-x-5 gap-y-2 border-t-2 border-ink bg-cream px-5 py-4 sm:mx-0 sm:px-0">
          <SubmitButton size="lg" pendingLabel={pendingLabel}>
            {submitLabel}
          </SubmitButton>
          {state.message && (Object.keys(errors).length > 0 || Object.keys(state.errors).length === 0) && (
            <p
              key={state.submittedAt}
              role="status"
              className={clsx('font-semibold', Object.keys(errors).length > 0 ? 'text-red' : 'text-green')}
            >
              {state.message}
            </p>
          )}
        </div>
      </div>
    </form>
  );
}
