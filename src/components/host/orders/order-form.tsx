'use client';

import { useState } from 'react';
import { TickOption } from '@/components/host/event-form/options';
import { SubmitButton } from '@/components/ui/submit-button';
import type { BuyerStrings } from '@/i18n/buyer';
import type { Consent } from '@/lib/orders';

interface OrderFormProps {
  action: (formData: FormData) => Promise<void>;
  /** Says that this costs money, as the law asks of the button that makes an order. */
  buttonLabel: string;
  disabled: boolean;
  consents: BuyerStrings['consents'];
  readTerms: string;
  pendingLabel: string;
}

/** The two boxes and the button. Nothing is ticked for the buyer. */
export function OrderForm({ action, buttonLabel, disabled, consents, readTerms, pendingLabel }: OrderFormProps) {
  const [ticked, setTicked] = useState<Record<Consent, boolean>>({ terms: false, start: false });
  const box = (name: Consent) => (
    <TickOption
      type="checkbox"
      name={name}
      required
      checked={ticked[name]}
      onChange={(checked) => setTicked((current) => ({ ...current, [name]: checked }))}
      label={<span className="font-normal">{consents[name]}</span>}
    />
  );
  return (
    <form action={action} className="mt-8">
      {box('terms')}
      {box('start')}
      <p className="mt-2">
        <a href="/terms" target="_blank" rel="noreferrer" className="font-semibold text-blue underline underline-offset-2">
          {readTerms}
        </a>
      </p>
      <SubmitButton size="lg" className="mt-6 w-full sm:w-auto" pendingLabel={pendingLabel} disabled={disabled}>
        {buttonLabel}
      </SubmitButton>
    </form>
  );
}
