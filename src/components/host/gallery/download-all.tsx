'use client';

import { useRef, useState } from 'react';
import type { ExportPlan } from '@/app/api/host/events/[id]/export/route';
import { Button, buttonClass } from '@/components/ui/button';
import { formatBytes } from '@/lib/bytes';

const files = (count: number) => `${count.toLocaleString('en')} ${count === 1 ? 'file' : 'files'}`;

const LOOK_AGAIN_MS = 3000;

/** An album in one ZIP keeps its single button. */
const withClicked = (plan: ExportPlan, clicked: ReadonlySet<number>): ExportPlan =>
  plan.parts.length === 1 ? plan : { ...plan, parts: plan.parts.map((part) => ({ ...part, given: part.given || clicked.has(part.number) })) };

/** Says what is in the ZIP and how big it is before anyone starts a four-gigabyte download. */
export function DownloadAll({ eventId }: { eventId: string }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [plan, setPlan] = useState<ExportPlan | 'loading' | 'failed'>('loading');
  /** Handed out since the dialog opened. Large albums take the server a while to note it. */
  const clicked = useRef(new Set<number>());
  const url = `/api/host/events/${eventId}/export`;

  async function open() {
    clicked.current.clear();
    setPlan('loading');
    dialog.current?.showModal();
    setPlan((await load()) ?? 'failed');
  }

  async function load(): Promise<ExportPlan | null> {
    try {
      const response = await fetch(url, { cache: 'no-store' });
      return response.ok ? ((await response.json()) as ExportPlan) : null;
    } catch {
      return null;
    }
  }

  /** Shows what changed since the dialog opened: the album may need more parts by now. If that fails, the links on screen still work. */
  function lookAgain(number: number) {
    clicked.current.add(number);
    setTimeout(async () => {
      const latest = await load();
      if (latest) setPlan(withClicked(latest, clicked.current));
    }, LOOK_AGAIN_MS);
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
              {plan.parts.length === 1 && !plan.parts[0]!.given ? (
                <a
                  href={`${url}?part=${plan.parts[0]!.number}`}
                  className={buttonClass('primary', 'lg', 'mt-6')}
                  onClick={() => lookAgain(plan.parts[0]!.number)}
                >
                  Download the ZIP
                </a>
              ) : (
                <>
                  <p className="mt-3">
                    It comes in several ZIP files. You need all of them, even if you once downloaded the album as a single ZIP. Unpack
                    them in the same place and they form one album. Photos that arrive after you download a part come in an extra one.
                  </p>
                  <ol className="mt-5 max-h-72 divide-y-2 divide-tint-2 overflow-y-auto border-y-2 border-tint-2">
                    {plan.parts.map((part) => (
                      <li key={part.number} className="flex items-center justify-between gap-4 py-2.5">
                        <span>
                          <strong>Part {part.number}</strong>
                          <span className="block text-sm text-ink-soft">
                            {files(part.files)}, {formatBytes(part.bytes)}
                          </span>
                        </span>
                        <a
                          href={`${url}?part=${part.number}`}
                          className={buttonClass('outline')}
                          aria-label={`Download part ${part.number}${part.given ? ' again' : ''}`}
                          onClick={() => lookAgain(part.number)}
                        >
                          {part.given ? 'Download again' : 'Download'}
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
