import type { WorkerReply, WorkerRequest } from './film.worker';
import { processShot, type Print, type RawShot, type ShotJob } from './process-shot';

export const pageCanvas = (width: number, height: number) => Object.assign(document.createElement('canvas'), { width, height });

interface Lab {
  develop(job: ShotJob, onRaw: (raw: RawShot) => void): Promise<Print>;
}

let lab: Promise<Lab | null> | undefined;

/** Starts the background worker and proves it can draw. Call early, while there is signal to load it. */
export function openFilmLab(): Promise<Lab | null> {
  lab ??= startWorker().catch(() => null);
  return lab;
}

async function startWorker(): Promise<Lab | null> {
  if (typeof Worker === 'undefined' || typeof OffscreenCanvas === 'undefined') return null;
  const worker = new Worker(new URL('./film.worker.ts', import.meta.url), { type: 'module' });
  const listeners = new Map<number, (reply: WorkerReply) => void>();
  let nextId = 1;

  worker.onmessage = ({ data }: MessageEvent<WorkerReply>) => listeners.get(data.id)?.(data);
  worker.onerror = () => {
    for (const [id, listen] of listeners) listen({ id, error: 'the film worker stopped' });
    lab = Promise.resolve(null);
  };

  const ready = await new Promise<boolean>((resolve) => {
    const id = nextId++;
    listeners.set(id, (reply) => resolve('ready' in reply));
    worker.postMessage({ id, check: true } satisfies WorkerRequest);
    setTimeout(resolve, 8000, false);
  });
  if (!ready) {
    worker.terminate();
    return null;
  }

  return {
    develop: (job, onRaw) =>
      new Promise((resolve, reject) => {
        const id = nextId++;
        listeners.set(id, (reply) => {
          if ('raw' in reply) {
            onRaw(reply.raw);
            return;
          }
          listeners.delete(id);
          if ('print' in reply) resolve(reply.print);
          else reject(new Error('error' in reply ? reply.error : 'unexpected reply'));
        });
        worker.postMessage({ id, job } satisfies WorkerRequest, job.source instanceof ImageBitmap ? [job.source] : []);
      }),
  };
}

/** Develops one shot in the worker when there is one, on the page when there is not. */
export async function developShot(job: ShotJob, onRaw: (raw: RawShot) => void): Promise<Print> {
  const worker = await openFilmLab();
  return worker && job.source instanceof ImageBitmap ? worker.develop(job, onRaw) : processShot(job, pageCanvas, onRaw);
}
