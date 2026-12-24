import type { ReactNode } from 'react';

/** The punched edge of a strip of film. The holes show the colour of the page behind it. */
export function Sprockets({ hole }: { hole: string }) {
  return (
    <div
      aria-hidden="true"
      className="h-7"
      style={{
        background: `repeating-linear-gradient(90deg, transparent 0 9px, ${hole} 9px 23px, transparent 23px 32px) center / 32px 14px repeat-x`,
      }}
    />
  );
}

/** A dark strip with holes along both edges, running off both sides of the screen. */
export function FilmBand({ hole, children }: { hole: string; children: ReactNode }) {
  return (
    <div className="bg-ink text-white">
      <Sprockets hole={hole} />
      {children}
      <Sprockets hole={hole} />
    </div>
  );
}
