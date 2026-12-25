import type { Gradual, Samples } from './dsp';
import type { Piece, Voice } from './orders';

// The work of a thread that makes sounds.

/** To be heard now, to be kept ready, or part of the surroundings. */
export type Urgency = 'now' | 'soon' | 'later';

/** Without a job, the one that has this number is called off. */
export interface Request<O> {
  id: number;
  job?: { urgency: Urgency; order: O };
}
/** Without a piece, that was all of it. */
export interface Reply {
  id: number;
  piece?: Piece;
}
type Work = Generator<Piece | undefined, void>;

const RANK: Record<Urgency, number> = { now: 0, soon: 1, later: 2 };

/** Makes what is ordered, the most urgent first. Whenever the work pauses, something more urgent may go first. */
export function serve<O>(fill: (order: O) => Work) {
  const port = self as unknown as { postMessage(m: Reply, transfer: Transferable[]): void; onmessage: ((e: { data: Request<O> }) => void) | null };
  const jobs: { id: number; rank: number; work: Work }[] = [];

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

  port.onmessage = ({ data: { id, job } }) => {
    // What is called off keeps its place, but there is nothing left to do.
    if (!job) return void jobs.find((j) => j.id === id)?.work.return();
    jobs.push({ id, rank: RANK[job.urgency], work: fill(job.order) });
    if (jobs.length === 1) next();
  };
}

/** What a place can be heard by. A sound for both ears is two. */
export type Voices = Record<string, (rate: number, ...o: number[]) => Samples | Samples[] | Gradual>;

/** One of the voices of a place. */
export function* sing(voices: Voices, { nature, rate, with: o = [] }: Voice): Work {
  const made = voices[nature](rate, ...o);
  const sound = 'next' in made ? yield* made : made;
  yield { at: 0, pan: 0, rate, channels: Array.isArray(sound) ? sound : [sound] };
}
