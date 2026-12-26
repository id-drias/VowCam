'use client';

import clsx from 'clsx';
import type { ReactNode } from 'react';
import { Tick } from '@/components/ui/tick';

interface SectionProps {
  title: string;
  hint?: ReactNode;
  children: ReactNode;
}

export function FormSection({ title, hint, children }: SectionProps) {
  return (
    <section className="border-t-2 border-ink pt-7 pb-10">
      <h2 className="font-display text-xl sm:text-2xl">{title}</h2>
      {hint && <p className="mt-2 text-ink-soft">{hint}</p>}
      <div className="mt-6 space-y-7">{children}</div>
    </section>
  );
}

interface TickOptionProps {
  type: 'radio' | 'checkbox';
  name: string;
  value?: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: ReactNode;
  description?: ReactNode;
  disabled?: boolean;
  required?: boolean;
  className?: string;
}

/** A printed box to tick, with the whole line as the target. */
export function TickOption({ type, name, value, checked, onChange, label, description, disabled, required, className }: TickOptionProps) {
  return (
    <label className={clsx('flex min-h-11 cursor-pointer gap-3 py-2', disabled && 'cursor-not-allowed opacity-55', className)}>
      <input
        type={type}
        name={name}
        value={value}
        checked={checked}
        disabled={disabled}
        required={required}
        onChange={(event) => onChange(event.target.checked)}
        className="peer sr-only"
      />
      <Tick round={type === 'radio'} />
      <span className="-mt-px">
        <span className="font-semibold">{label}</span>
        {description && <span className="mt-0.5 block text-ink-soft">{description}</span>}
      </span>
    </label>
  );
}

export function Legend({ children, className }: { children: ReactNode; className?: string }) {
  return <legend className={clsx('mb-1.5 font-semibold', className)}>{children}</legend>;
}
