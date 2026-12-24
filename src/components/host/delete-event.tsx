'use client';

import { useState } from 'react';
import { Field, inputClass } from '@/components/ui/field';
import { SubmitButton } from '@/components/ui/submit-button';
import { deleteEventAction } from '@/server/events/actions';

/** Typing the name is deliberate friction: these are somebody's wedding photos. */
export function DeleteEvent({ eventId, title }: { eventId: string; title: string }) {
  const [typed, setTyped] = useState('');
  return (
    <section className="mt-20 max-w-2xl border-2 border-red px-6 py-7 sm:px-8">
      <h2 className="font-display text-xl text-red">Delete this event</h2>
      <p className="mt-2">
        This deletes every photo, clip and voice note for good, and the QR code stops working. Download your ZIP first.
      </p>
      <form action={deleteEventAction.bind(null, eventId)} className="mt-5 space-y-4">
        <Field label={`Type "${title}" to confirm`} htmlFor="confirmTitle">
          <input
            id="confirmTitle"
            name="confirmTitle"
            value={typed}
            onChange={(event) => setTyped(event.target.value)}
            autoComplete="off"
            className={inputClass}
            dir="auto"
          />
        </Field>
        <SubmitButton variant="danger" pendingLabel="Deleting" disabled={typed.trim() !== title}>
          Delete event and photos
        </SubmitButton>
      </form>
    </section>
  );
}
