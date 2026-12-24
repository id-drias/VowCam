'use client';

import { useRef, useState } from 'react';
import type { ExportPlan } from '@/app/api/host/events/[id]/export/route';
import { Button, buttonClass } from '@/components/ui/button';
import { formatBytes } from '@/lib/bytes';

const files = (count: number) => `${count.toLocaleString('en')} ${count === 1 ? 'file' : 'files'}`;

/** Says what is in the ZIP and how big it is before anyone starts a four-gigabyte download. */
export function DownloadAll({ eventId }: { eventId: string }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [plan, setPlan] = useState<ExportPlan | 'loading' | 'failed'>('loading');
  const url = `/api/host/events/${eventId}/export`;

  async function open() {
    setPlan('loading');
    dialog.current?.showModal();
    try {
      const response = await fetch(url, { cache: 'no-store' });
      setPlan(response.ok ? ((await response.json()) as ExportPlan) : 'failed');
    } catch {
      setPlan('failed');
    }
  }

  return (
    <>
      <Button variant="primary" onClick={() => void open()}>
        Download all originals
      </Button>
      <dialog
        ref={dialog}
        aria-labelledby="download-title"
        onClick={(event) => event.target === dialog.current && dialog.current.close()}
        className="m-auto w-[min(32rem,calc(100vw-2.5rem))] border-2 border-ink bg-white p-7 text-ink backdrop:bg-ink/70"
      >
        <h2 id="download-title" className="font-display text-xl">
          Download all originals
        </h2>
        <div className="mt-3" aria-live="polite">
          {plan === 'loading' ? (
            <p>Adding up the files.</p>
          ) : plan === 'failed' ? (
            <p className="font-semibold text-red">The album did not answer. Close this and try again.</p>
          ) : plan.files === 0 ? (
            <p>There is nothing to download yet.</p>
          ) : (
            <>
              <p>
                {files(plan.files)}, {formatBytes(plan.bytes)}. Photos, videos and voice notes are in separate folders, named by time and
                guest. Hidden files are left out.
              </p>
              {plan.parts.length === 1 ? (
                <a href={`${url}?part=1`} className={buttonClass('primary', 'lg', 'mt-6')}>
                  Download the ZIP
                </a>
              ) : (
                <>
                  <p className="mt-3">It comes in {plan.parts.length} ZIP files. Unpack them in the same place and they form one album.</p>
                  <ol className="mt-5 max-h-72 divide-y-2 divide-tint-2 overflow-y-auto border-y-2 border-tint-2">
                    {plan.parts.map((part, index) => (
                      <li key={index} className="flex items-center justify-between gap-4 py-2.5">
                        <span>
                          <strong>Part {index + 1}</strong>
                          <span className="block text-sm text-ink-soft">
                            {files(part.files)}, {formatBytes(part.bytes)}
                          </span>
                        </span>
                        <a href={`${url}?part=${index + 1}`} className={buttonClass('outline')} aria-label={`Download part ${index + 1}`}>
                          Download
                        </a>
                      </li>
                    ))}
                  </ol>
                </>
              )}
            </>
          )}
        </div>
        <Button variant="outline" className="mt-6" onClick={() => dialog.current?.close()}>
          Close
        </Button>
      </dialog>
    </>
  );
}
