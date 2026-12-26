'use client';

import clsx from 'clsx';
import { Flag } from 'lucide-react';
import { useId, useRef, useState } from 'react';
import { call, RefusedError } from '@/client/guest/api';
import { Button } from '@/components/ui/button';
import { Field, inputClass } from '@/components/ui/field';
import { REPORT_REASONS, type ReportReason } from '@/lib/reports';
import { useGuestContext } from '../context';

/** For whoever thinks a photo should not be there. No account and no name needed. */
export function ReportButton({ mediaId, onReported, className }: { mediaId: string; onReported: (hidden: boolean) => void; className?: string }) {
  const { guest, t, locale } = useGuestContext();
  const { event, session, accessKey } = guest;
  const dialog = useRef<HTMLDialogElement>(null);
  const id = useId();
  const [reason, setReason] = useState<ReportReason | null>(null);
  const [state, setState] = useState<'idle' | 'sending' | 'sent' | 'gone'>('idle');
  const [isHidden, setIsHidden] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  async function send(form: FormData) {
    if (!reason) return;
    setState('sending');
    setProblem(null);
    try {
      const body = JSON.stringify({ reason, message: form.get('message'), email: form.get('email'), locale });
      const { hidden } = await call<{ hidden: boolean }>(`/api/e/${event.slug}/media/${mediaId}/report`, { method: 'POST', body }, { token: session?.token, key: accessKey });
      setIsHidden(hidden);
      setState('sent');
    } catch (error) {
      if (error instanceof RefusedError && error.code === 'not_found') {
        // Somebody was faster.
        setIsHidden(true);
        setState('gone');
        return;
      }
      setState('idle');
      setProblem(error instanceof RefusedError && error.code === 'too_many_requests' ? t.reportTooMany : t.reportFailed);
    }
  }

  function close() {
    dialog.current?.close();
    if (state === 'sent' || state === 'gone') onReported(isHidden);
  }

  return (
    <>
      <button type="button" onClick={() => dialog.current?.showModal()} className={className ?? 'inline-flex min-h-11 items-center gap-2 rounded-card px-3 font-semibold hover:bg-white/15'}>
        <Flag size={18} aria-hidden="true" />
        <span className={clsx(className && 'sr-only')}>{t.report}</span>
      </button>
      <dialog
        ref={dialog}
        aria-labelledby={`${id}-title`}
        onCancel={(event) => {
          // The viewer underneath has a dialog of its own, which stays.
          event.stopPropagation();
          event.preventDefault();
          close();
        }}
        className="m-auto max-h-[calc(100dvh-2rem)] w-[min(30rem,calc(100vw-2rem))] overflow-y-auto border-2 border-ink bg-white p-6 text-start text-ink backdrop:bg-ink/70 sm:p-7"
      >
        {state === 'sent' || state === 'gone' ? (
          <div role="status">
            <p id={`${id}-title`} className="text-lg font-semibold">
              {state === 'gone' ? t.reportGone : t.reportSent}
            </p>
            <Button className="mt-5" onClick={close}>
              {t.close}
            </Button>
          </div>
        ) : (
          <form
            onSubmit={(event) => {
              event.preventDefault();
              void send(new FormData(event.currentTarget));
            }}
          >
            <h2 id={`${id}-title`} className="font-display text-xl">
              {t.reportTitle}
            </h2>
            <fieldset className="mt-4">
              <legend className="font-semibold">{t.reportWhy}</legend>
              {REPORT_REASONS.map((option) => (
                <label key={option} className="flex min-h-11 cursor-pointer items-center gap-3">
                  <input type="radio" name="reason" value={option} required checked={reason === option} onChange={() => setReason(option)} className="h-5 w-5 flex-none accent-blue" />
                  {t.reportReasons[option]}
                </label>
              ))}
            </fieldset>
            <Field label={t.reportMessage} htmlFor={`${id}-message`} className="mt-4">
              <textarea id={`${id}-message`} name="message" rows={2} maxLength={1000} className={clsx(inputClass, 'py-2')} dir="auto" />
            </Field>
            <Field label={t.reportEmail} htmlFor={`${id}-email`} className="mt-4">
              <input id={`${id}-email`} name="email" type="email" maxLength={200} autoComplete="email" className={inputClass} dir="ltr" />
            </Field>
            <p className="mt-4 text-sm text-ink-soft">{t.reportGoes}</p>
            {problem && (
              <p role="alert" className="mt-4 font-semibold text-red">
                {problem}
              </p>
            )}
            <div className="mt-5 flex flex-wrap gap-3">
              <Button type="submit" disabled={state === 'sending'}>
                {t.reportSend}
              </Button>
              <Button variant="outline" onClick={close} disabled={state === 'sending'}>
                {t.close}
              </Button>
            </div>
          </form>
        )}
      </dialog>
    </>
  );
}
