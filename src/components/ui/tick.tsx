import clsx from 'clsx';

/**
 * Sits right after a visually hidden checkbox or radio; CSS draws the stroke when
 * it is checked. Round means "pick one", square means "tick any".
 */
export function Tick({ round = false }: { round?: boolean }) {
  return (
    <span className={clsx('tick', round && 'rounded-full!')} aria-hidden="true">
      <svg viewBox="0 0 24 24">
        <path d="M4 13.5 9.2 19 21 4" />
      </svg>
    </span>
  );
}
