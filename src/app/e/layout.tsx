import { preload } from 'react-dom';

/** Guests hold a disposable camera, not the hosts' stationery: their pages have their own colours and lettering. */
export default function GuestLayout({ children }: LayoutProps<'/e'>) {
  for (const font of ['special-gothic-latin', 'special-gothic-expanded-latin']) {
    preload(`/fonts/${font}.woff2`, { as: 'font', type: 'font/woff2', crossOrigin: 'anonymous' });
  }
  return <div className="film-theme min-h-dvh bg-white">{children}</div>;
}
