import type { Order, Piece } from './orders';
import type { Reply, Request, Urgency } from './serve';
import SoundWorker from './worker?worker&inline';

/** Has something made, and hands over each piece as soon as it is finished. What it returns calls the order off again. */
export type Make = (order: Order, urgency: Urgency, use: (piece: Piece) => void) => () => void;

export interface Workshop {
  make: Make;
  /** Whatever is still being made is forgotten. */
  close(): void;
}
export type Open = (thread: () => Worker) => Workshop;

/** The thread that has the sounds of the game and the voices of the places that are always here. */
export const sounds = () => new SoundWorker({ name: 'diufang sound' });

/** A thread that makes sounds, so that no frame ever has to wait for one. */
export const openWorkshop: Open = (start) => {
  const thread = start();
  const post = (m: Request<Order>) => thread.postMessage(m);
  const open = new Map<number, (piece: Piece) => void>();
  let count = 0;
  thread.onmessage = ({ data: { id, piece } }: { data: Reply }) => {
    // A piece can already have been on its way when it was called off.
    if (piece) open.get(id)?.(piece);
    else open.delete(id);
  };
  return {
    make(order, urgency, use) {
      const id = ++count;
      open.set(id, use);
      post({ id, job: { urgency, order } });
      return () => void (open.delete(id) && post({ id }));
    },
    close() {
      thread.terminate();
      open.clear();
    },
  };
};
