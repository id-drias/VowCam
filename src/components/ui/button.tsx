import clsx from 'clsx';
import Link from 'next/link';
import type { ComponentProps, ReactNode } from 'react';

type Variant = 'primary' | 'amber' | 'outline' | 'quiet' | 'danger';
type Size = 'md' | 'lg' | 'sm';

const VARIANTS: Record<Variant, string> = {
  primary: 'bg-blue text-white hover:bg-blue-dark',
  amber: 'bg-amber text-ink hover:bg-amber-dark on-amber',
  outline: 'border-2 border-ink bg-white text-ink hover:bg-tint',
  quiet: 'text-blue underline decoration-2 underline-offset-4 hover:text-blue-dark',
  danger: 'border-2 border-red bg-white text-red hover:bg-red-tint',
};

const SIZES: Record<Size, string> = {
  sm: 'min-h-10 px-3.5 text-sm',
  md: 'min-h-11 px-5 text-base',
  lg: 'min-h-14 px-7 text-lg',
};

export function buttonClass(variant: Variant = 'primary', size: Size = 'md', className?: string): string {
  return clsx(
    'inline-flex items-center justify-center gap-2 rounded-card font-semibold transition-colors duration-100 active:translate-y-px',
    'disabled:pointer-events-none disabled:opacity-50 aria-disabled:pointer-events-none aria-disabled:opacity-50',
    VARIANTS[variant],
    variant === 'quiet' ? 'min-h-11 px-1' : SIZES[size],
    className,
  );
}

interface StyleProps {
  variant?: Variant;
  size?: Size;
  children: ReactNode;
}

export function Button({ variant, size, className, type = 'button', ...props }: StyleProps & ComponentProps<'button'>) {
  return <button type={type} className={buttonClass(variant, size, className)} {...props} />;
}

export function ButtonLink({ variant, size, className, ...props }: StyleProps & ComponentProps<typeof Link>) {
  return <Link className={buttonClass(variant, size, className)} {...props} />;
}
