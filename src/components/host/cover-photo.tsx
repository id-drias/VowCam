'use client';

import { useRef, useState } from 'react';
import { Button } from '@/components/ui/button';

const LONG_EDGE = 1600;

/** Draws the photo again at a sensible size, so a 12-megapixel original does not travel over hotel Wi-Fi. */
async function shrinkPhoto(file: File): Promise<Blob> {
  const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  const scale = Math.min(1, LONG_EDGE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return new Promise((resolve, reject) =>
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('The photo could not be encoded'))), 'image/jpeg', 0.86),
  );
}

/** The photo guests see behind the camera when they arrive. */
export function CoverPhoto({ eventId, initialUrl }: { eventId: string; initialUrl: string | null }) {
  const picker = useRef<HTMLInputElement>(null);
  const [url, setUrl] = useState(initialUrl);
  const [pending, setPending] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const endpoint = `/api/host/events/${eventId}/cover`;

  async function send(request: () => Promise<Response>) {
    setPending(true);
    setProblem(null);
    try {
      const response = await request();
      if (!response.ok) throw new Error(String(response.status));
      setUrl(((await response.json()) as { url: string | null }).url);
    } catch {
      setProblem('The photo was not saved. Check your connection and try again.');
    }
    setPending(false);
  }

  async function choose(file: File | undefined) {
    if (!file) return;
    setPending(true);
    const photo = await shrinkPhoto(file).catch(() => null);
    if (!photo) {
      setPending(false);
      setProblem('This browser cannot open that photo. Try a JPEG or PNG.');
      return;
    }
    await send(() => fetch(endpoint, { method: 'PUT', body: photo, headers: { 'Content-Type': 'image/jpeg' } }));
  }

  return (
    <section className="mb-10 flex flex-wrap items-center gap-x-8 gap-y-5 bg-tint px-6 py-6 sm:px-8">
      <div className="w-44 flex-none rotate-2 rounded-print bg-white p-2 shadow-print">
        {url ? (
          <img src={url} alt="Your cover photo" className="block aspect-[4/3] w-full object-cover object-[50%_18%]" />
        ) : (
          <div className="grid aspect-[4/3] place-items-center bg-tint-2 px-3 text-center text-sm leading-snug text-ink-soft">No photo yet</div>
        )}
      </div>
      <div className="min-w-0 flex-1 basis-64">
        <h2 className="font-display text-xl">Cover photo</h2>
        <p className="mt-1.5 max-w-md">Guests see it behind the camera when they scan the code. A photo of the two of you works well.</p>
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <Button variant="outline" disabled={pending} onClick={() => picker.current?.click()}>
            {pending ? 'Saving' : url ? 'Choose another' : 'Choose a photo'}
          </Button>
          {url && (
            <Button variant="quiet" disabled={pending} onClick={() => void send(() => fetch(endpoint, { method: 'DELETE' }))}>
              Remove
            </Button>
          )}
        </div>
        {problem && (
          <p role="alert" className="mt-3 font-semibold text-red">
            {problem}
          </p>
        )}
      </div>
      <input
        ref={picker}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        aria-label="Cover photo file"
        className="hidden"
        onChange={(event) => {
          void choose(event.target.files?.[0]);
          event.target.value = '';
        }}
      />
    </section>
  );
}
