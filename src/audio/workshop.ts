import type { Order, Piece } from './orders';
import type { Reply, Request, Urgency } from './worker';
import SoundWorker from './worker?worker&inline';

/** Has something made, and hands over each piece as soon as it is finished. */
export type Make = (order: Order, urgency: Urgency, use: (piece: Piece) => void) => void;

/** A thread that makes all sounds, so that no frame ever has to wait for one. */
export function openWorkshop(): Make {
  const thread = new SoundWorker({ name: 'diufang sound' });
  const open = new Map<number, (piece: Piece) => void>();
  let count = 0;
  thread.onmessage = ({ data: { id, piece } }: { data: Reply }) => {
    if (piece) open.get(id)!(piece);
    else open.delete(id);
  };
  return (order, urgency, use) => {
    open.set(++count, use);
    thread.postMessage({ id: count, urgency, order } satisfies Request);
  };
}
