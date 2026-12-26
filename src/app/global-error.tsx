'use client';

import type { ErrorPageProps } from '@/components/site/page-problem';

/** Last resort, when even the page frame failed. Plain styles, because the stylesheet may be what is missing. */
export default function GlobalError({ retry }: ErrorPageProps) {
  return (
    <html lang="en">
      <body style={{ margin: 0, minHeight: '100vh', display: 'grid', placeItems: 'center', background: '#faf9f5', color: '#223632', font: '18px/1.5 system-ui, sans-serif' }}>
        <main style={{ maxWidth: '24rem', padding: '2rem' }}>
          <h1 style={{ fontSize: '1.75rem', lineHeight: 1.2, margin: '0 0 .75rem' }}>This page did not load</h1>
          <p style={{ margin: '0 0 1.5rem' }}>Photos on your phone are safe. Try again in a moment.</p>
          <button
            type="button"
            onClick={retry}
            style={{ font: 'inherit', fontWeight: 700, padding: '.8rem 1.4rem', border: 0, borderRadius: 10, background: '#223632', color: '#fff', cursor: 'pointer' }}
          >
            Try again
          </button>
        </main>
      </body>
    </html>
  );
}
