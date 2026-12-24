import { fill, type Order, type Piece } from './orders';

/** To be heard now, to be kept ready, or part of the surroundings. */
export type Urgency = 'now' | 'soon' | 'later';

export interface Request {
  id: number;
  urgency: Urgency;
  order: Order;
}
/** Without a piece, that was all of it. */
export interface Reply {
  id: number;
  piece?: Piece;
}

const RANK: Record<Urgency, number> = { now: 0, soon: 1, later: 2 };

const port = self as unknown as { postMessage(m: Reply, transfer: Transferable[]): void; onmessage: ((e: { data: Request }) => void) | null };
const jobs: { id: number; rank: number; work: ReturnType<typeof fill> }[] = [];

/** Lets waiting messages in between two pieces of work. Timers would do it too, but browsers hold them back for 4 ms. */
const bell = new MessageChannel();
const next = () => bell.port2.postMessage(0);

bell.port1.onmessage = () => {
  const job = jobs.reduce((a, b) => (b.rank < a.rank ? b : a));
  const { value: piece, done } = job.work.next();
  if (piece) port.postMessage({ id: job.id, piece }, piece.channels.map((c) => c.buffer));
  if (done) {
    port.postMessage({ id: job.id }, []);
    jobs.splice(jobs.indexOf(job), 1);
  }
  if (jobs.length) next();
};

port.onmessage = ({ data: { id, urgency, order } }) => {
  jobs.push({ id, rank: RANK[urgency], work: fill(order) });
  if (jobs.length === 1) next();
};
