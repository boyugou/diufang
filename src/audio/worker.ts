import { fill, type Order, type Piece } from './orders';

/** To be heard now, to be kept ready, or part of the surroundings. */
export type Urgency = 'now' | 'soon' | 'later';

/** Without an order, the one with this number is called off. */
export type Request = { id: number; urgency: Urgency; order: Order } | { id: number; order?: undefined };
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

port.onmessage = ({ data }) => {
  // It stays in its place, but there is nothing left to do.
  if (!data.order) return void jobs.find((job) => job.id === data.id)?.work.return();
  jobs.push({ id: data.id, rank: RANK[data.urgency], work: fill(data.order) });
  if (jobs.length === 1) next();
};
