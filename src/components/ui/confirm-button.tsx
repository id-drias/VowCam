'use client';

import { useRef, useTransition, type ComponentProps, type ReactNode } from 'react';
import { Button } from './button';

interface ConfirmButtonProps extends Omit<ComponentProps<typeof Button>, 'action' | 'onClick'> {
  action: () => Promise<void>;
  question: string;
  detail: ReactNode;
  confirmLabel: string;
}

/** Asks once, in a native dialog that traps focus and closes on Escape. */
export function ConfirmButton({ action, question, detail, confirmLabel, children, ...props }: ConfirmButtonProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [pending, startTransition] = useTransition();

  return (
    <>
      <Button {...props} onClick={() => dialog.current?.showModal()}>
        {children}
      </Button>
      <dialog
        ref={dialog}
        className="m-auto w-[min(28rem,calc(100vw-2.5rem))] border-2 border-ink bg-white p-7 text-ink backdrop:bg-ink/70"
        onClick={(event) => event.target === dialog.current && dialog.current.close()}
      >
        <h2 className="font-display text-xl">{question}</h2>
        <div className="mt-3">{detail}</div>
        <div className="mt-7 flex flex-wrap gap-3">
          <Button
            variant={props.variant === 'danger' ? 'danger' : 'primary'}
            disabled={pending}
            onClick={() =>
              startTransition(async () => {
                await action();
                dialog.current?.close();
              })
            }
          >
            {confirmLabel}
          </Button>
          <Button variant="outline" disabled={pending} onClick={() => dialog.current?.close()}>
            Cancel
          </Button>
        </div>
      </dialog>
    </>
  );
}
