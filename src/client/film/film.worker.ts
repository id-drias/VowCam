import { processShot, type Print, type RawShot, type ShotJob } from './process-shot';

/** Develops pictures off the main thread, so the viewfinder never stutters. */
const makeCanvas = (width: number, height: number) => new OffscreenCanvas(width, height);

export type WorkerRequest = { id: number; job: ShotJob } | { id: number; check: true };
export type WorkerReply = { id: number } & ({ raw: RawShot } | { print: Print } | { ready: true } | { error: string });

const scope = self as unknown as {
  onmessage: ((event: MessageEvent<WorkerRequest>) => void) | null;
  postMessage(message: WorkerReply, transfer?: Transferable[]): void;
};

scope.onmessage = async ({ data }) => {
  const { id } = data;
  try {
    if ('check' in data) {
      // Older Safari has workers but no 2D OffscreenCanvas; find out before trusting it with a photo.
      const canvas = makeCanvas(2, 2);
      canvas.getContext('2d')!.fillRect(0, 0, 2, 2);
      await canvas.convertToBlob({ type: 'image/jpeg' });
      scope.postMessage({ id, ready: true });
      return;
    }
    const print = await processShot(data.job, makeCanvas, (raw) => scope.postMessage({ id, raw }, [raw.bytes]));
    if ('close' in data.job.source) data.job.source.close();
    scope.postMessage({ id, print }, [print.image, print.thumbnail]);
  } catch (error) {
    scope.postMessage({ id, error: String(error) });
  }
};
