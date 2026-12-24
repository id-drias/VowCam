'use client';

import { Download } from 'lucide-react';
import { useState } from 'react';
import { downloadFile, isAppleTouch, shareFile } from '@/client/gallery/save';
import type { MediaView } from '@/lib/media-view';

interface SaveButtonProps {
  item: Pick<MediaView, 'url' | 'downloadUrl' | 'fileName' | 'mimeType'>;
  label: string;
  readyLabel: string;
}

/** Saves the original. One tap, except on an iPhone with a slow connection, which wants a second one. */
export function SaveButton({ item, label, readyLabel }: SaveButtonProps) {
  const [state, setState] = useState<'idle' | 'fetching' | 'ready'>('idle');
  const [file, setFile] = useState<File | null>(null);

  async function share(ready: File) {
    const result = await shareFile(ready);
    if (result === 'unavailable') downloadFile(ready);
    setState(result === 'needs_tap' ? 'ready' : 'idle');
  }

  async function save() {
    if (!isAppleTouch()) {
      window.location.assign(item.downloadUrl);
      return;
    }
    if (file) return share(file);
    setState('fetching');
    try {
      const response = await fetch(item.url);
      if (!response.ok) throw new Error(String(response.status));
      const ready = new File([await response.blob()], item.fileName, { type: item.mimeType });
      setFile(ready);
      await share(ready);
    } catch {
      // Storage may refuse scripts. The plain download still works.
      setState('idle');
      window.location.assign(item.downloadUrl);
    }
  }

  return (
    <button
      type="button"
      onClick={() => void save()}
      disabled={state === 'fetching'}
      className="inline-flex min-h-11 flex-none items-center gap-2 rounded-card bg-white px-4 font-semibold text-ink hover:bg-tint disabled:opacity-60"
    >
      <Download size={18} aria-hidden="true" />
      <span aria-live="polite">{state === 'ready' ? readyLabel : label}</span>
    </button>
  );
}
