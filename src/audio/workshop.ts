import type { Order, Piece } from './orders';
import type { Reply, Request, Urgency } from './worker';
import SoundWorker from './worker?worker&inline';

/** Has something made, and hands over each piece as soon as it is finished. What it returns calls the order off again. */
export type Make = (order: Order, urgency: Urgency, use: (piece: Piece) => void) => () => void;

/** A thread that makes all sounds, so that no frame ever has to wait for one. */
export function openWorkshop(): Make {
  const thread = new SoundWorker({ name: 'diufang sound' });
  const post = (m: Request) => thread.postMessage(m);
  const open = new Map<number, (piece: Piece) => void>();
  let count = 0;
  thread.onmessage = ({ data: { id, piece } }: { data: Reply }) => {
    // A piece can already have been on its way when it was called off.
    if (piece) open.get(id)?.(piece);
    else open.delete(id);
  };
  return (order, urgency, use) => {
    const id = ++count;
    open.set(id, use);
    post({ id, urgency, order });
    return () => void (open.delete(id) && post({ id }));
  };
}
