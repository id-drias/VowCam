/** Keeps every open tab and the service worker in step about the queue. */
export type QueueMessage =
  | { type: 'changed' }
  | { type: 'sending'; clientId: string }
  | { type: 'idle'; clientId: string }
  | { type: 'sent'; clientId: string; eventId: string };

type Listener = (message: QueueMessage) => void;

const listeners = new Set<Listener>();
let channel: BroadcastChannel | null | undefined;

function open(): BroadcastChannel | null {
  if (channel === undefined) {
    channel = typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel('upload-queue');
    if (channel) channel.onmessage = (event: MessageEvent<QueueMessage>) => listeners.forEach((listener) => listener(event.data));
  }
  return channel;
}

export function announce(message: QueueMessage): void {
  listeners.forEach((listener) => listener(message));
  open()?.postMessage(message);
}

export function onQueueMessage(listener: Listener): () => void {
  open();
  listeners.add(listener);
  return () => listeners.delete(listener);
}
