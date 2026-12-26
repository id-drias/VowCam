'use client';

import { useState } from 'react';
import { Field, inputClass } from '@/components/ui/field';
import { SubmitButton } from '@/components/ui/submit-button';
import { deleteAccountAction } from '@/server/auth/actions';

interface DeleteAccountProps {
  email: string;
  label: string;
  confirm: string;
  deleting: string;
  error?: string;
}

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/** Typing the address is deliberate friction, as for an event. */
export function DeleteAccount({ email, label, confirm, deleting, error }: DeleteAccountProps) {
  const [typed, setTyped] = useState('');
  return (
    <form action={deleteAccountAction} className="mt-5 space-y-4">
      <Field label={label} htmlFor="confirmEmail" error={error}>
        <input
          id="confirmEmail"
          name="confirmEmail"
          type="email"
          value={typed}
          onChange={(event) => setTyped(event.target.value)}
          autoComplete="off"
          className={inputClass}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? 'confirmEmail-note' : undefined}
        />
      </Field>
      <SubmitButton variant="danger" pendingLabel={deleting} disabled={!same(typed, email)}>
        {confirm}
      </SubmitButton>
    </form>
  );
}
