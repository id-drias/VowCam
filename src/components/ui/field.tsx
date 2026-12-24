import clsx from 'clsx';
import type { ReactNode } from 'react';

export const inputClass =
  'block w-full min-h-12 rounded-card border-2 border-ink bg-white px-3.5 text-base text-ink placeholder:text-ink-soft/70 aria-invalid:border-red';

interface FieldProps {
  label: string;
  htmlFor: string;
  hint?: ReactNode;
  error?: string;
  className?: string;
  children: ReactNode;
}

export function Field({ label, htmlFor, hint, error, className, children }: FieldProps) {
  return (
    <div className={className}>
      <label htmlFor={htmlFor} className="mb-1.5 block font-semibold">
        {label}
      </label>
      {children}
      <FieldNote id={`${htmlFor}-note`} hint={hint} error={error} />
    </div>
  );
}

export function FieldNote({ id, hint, error }: { id: string; hint?: ReactNode; error?: string }) {
  if (!hint && !error) return null;
  return (
    <p id={id} className={clsx('mt-1.5 text-sm', error ? 'font-semibold text-red' : 'text-ink-soft')}>
      {error ?? hint}
    </p>
  );
}
