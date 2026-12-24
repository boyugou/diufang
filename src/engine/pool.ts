import { Clock } from './clock';
import { loadNet } from './nets';
import type { RuleSpec } from './rules';
import type { Query, Reply, Request } from './worker';
import EngineWorker from './worker?worker&inline';

/** The part of a Worker that the pool relies on. */
export interface Thread {
  postMessage(m: Request): void;
  onmessage: ((e: { data: Reply }) => void) | null;
  onerror: ((e: { message: string }) => void) | null;
  terminate(): void;
}

/** What the pool needs from its surroundings. */
export interface Kit {
  thread(): Thread;
  module: WebAssembly.Module;
  /** the network for a rule set, or null if there is none or it cannot be had now */
  net(r: RuleSpec): Promise<Uint8Array | null>;
}

export const browser = (module: WebAssembly.Module): Kit => ({
  // The worker's code is inlined, so this also holds when the whole game is one HTML file.
  thread: () => new EngineWorker({ name: 'diufang' }) as Thread,
  module,
  net: loadNet,
});

/** The workers, on loan to one task. Whatever is still open when the task ends is dropped. */
export interface Crew {
  readonly size: number;
  /** Puts a question to one worker. The returned function takes it back. */
  ask(worker: number, q: Query, then: (r: Reply) => void): () => void;
  /** What a task has to time itself by: it stands still when the workers do. */
  readonly clock: Clock;
}

interface Loaded {
  rule: RuleSpec;
  net: Uint8Array | null;
}

/** How long a game waits for its network on a slow line, in ms. Until that is there, rules of thumb have to do. */
const PATIENCE = 3000;

export const aborted = () => new DOMException('The request was aborted.', 'AbortError');

/** Settles with `p`, or rejects the moment the signal fires, whichever comes first. */
export function abortable<T>(p: Promise<T>, signal?: AbortSignal): Promise<T> {
  if (!signal) return p;
  return new Promise((resolve, reject) => {
    const quit = () => reject(aborted());
    if (signal.aborted) quit();
    signal.addEventListener('abort', quit, { once: true });
    p.then(resolve, reject).finally(() => signal.removeEventListener('abort', quit));
  });
}

/**
 * Engine threads that serve one task at a time.
 *
 * Aborting never waits for a worker: the caller hears at once, the questions are dropped, and the
 * next task may ask right away. A worker works in short slices and turns to the new question at
 * the end of the current one; answers to dropped questions are ignored.
 */
export class Pool {
  readonly clock = new Clock();
  private threads: ({ port: Thread; has: Loaded | null } | undefined)[] = [];
  private loaded: Loaded | null = null;
  private line: Promise<unknown> = Promise.resolve();
  private open = new Map<number, { worker: number; then: (r: Reply) => void }>();
  private fail: (e: Error) => void = () => {};
  private count = 0;
  private size = 1;
  private held = false;
  private closed = false;

  constructor(
    private bits: number,
    private kit: Kit,
  ) {}

  /** Loads a rule set and its network once the tasks before it are through. Workers get them before their next question. */
  setRule(rule: RuleSpec): Promise<void> {
    const net = this.kit.net(rule);
    const soon = Promise.race([net, new Promise<null>((r) => setTimeout(r, PATIENCE, null))]);
    return this.enqueue(async () => {
      const now = (this.loaded = { rule, net: await soon });
      this.thread(0);
      if (!now.net)
        void net.then((late) =>
          this.enqueue(async () => {
            if (late && this.loaded === now) this.loaded = { rule, net: late };
          }),
        );
    });
  }

  /** Lends the workers to a task as soon as they are free. */
  run<T>(task: (crew: Crew) => Promise<T>, signal?: AbortSignal): Promise<T> {
    const turn = this.enqueue(async () => {
      if (signal?.aborted) throw aborted();
      const broken = new Promise<never>((_, reject) => (this.fail = reject));
      let over = false;
      const crew: Crew = { size: this.size, ask: (worker, q, then) => (over ? () => {} : this.ask(worker, q, then)), clock: this.clock };
      try {
        return await abortable(Promise.race([task(crew), broken]), signal);
      } finally {
        over = true;
        for (const id of this.open.keys()) this.drop(id);
      }
    });
    return abortable(turn, signal);
  }

  /** Changes the number of workers once the tasks before it are through. Those not needed any more are let go. */
  resize(size: number) {
    void this.enqueue(async () => {
      this.size = size;
      for (const t of this.threads.splice(size)) t?.port.terminate();
    });
  }

  /** Stops all work where it is, to go on from there when released. */
  hold(on: boolean) {
    this.held = on;
    if (on) this.clock.stop();
    else this.clock.start();
    for (const t of this.threads) t?.port.postMessage({ t: 'hold', on });
  }

  dispose() {
    this.closed = true;
    this.fail(aborted());
    for (const t of this.threads) t?.port.terminate();
    this.threads = [];
    this.open.clear();
  }

  private enqueue<T>(job: () => Promise<T>): Promise<T> {
    const turn = this.line.then(() => {
      if (this.closed) throw aborted();
      return job();
    });
    this.line = turn.catch(() => {});
    return turn;
  }

  private ask(worker: number, q: Query, then: (r: Reply) => void) {
    const id = ++this.count;
    this.open.set(id, { worker, then });
    this.thread(worker).postMessage({ ...q, id });
    return () => this.drop(id);
  }

  private drop(id: number) {
    const o = this.open.get(id);
    if (!o) return;
    this.open.delete(id);
    this.threads[o.worker]?.port.postMessage({ t: 'drop', id });
  }

  /** A worker that knows the current rules, started now if need be. */
  private thread(i: number): Thread {
    if (!this.loaded) throw new Error('No rule set has been loaded.');
    let t = this.threads[i];
    if (!t) {
      const port = this.kit.thread();
      t = this.threads[i] = { port, has: null };
      port.onmessage = ({ data }) => this.receive(i, data);
      port.onerror = (e) => this.lose(i, e.message);
      port.postMessage({ t: 'init', module: this.kit.module, bits: this.bits });
      port.postMessage({ t: 'hold', on: this.held });
    }
    if (t.has !== this.loaded) {
      t.has = this.loaded;
      t.port.postMessage({ t: 'rule', ...this.loaded });
    }
    return t.port;
  }

  private receive(worker: number, r: Reply) {
    if (r.error) return this.lose(worker, r.error);
    const o = this.open.get(r.id);
    this.open.delete(r.id);
    o?.then(r);
  }

  /** A worker that broke down is replaced the next time it is needed; the task it was on fails. */
  private lose(worker: number, why: string) {
    this.threads[worker]?.port.terminate();
    this.threads[worker] = undefined;
    this.fail(new Error(`Engine thread stopped: ${why}`));
  }
}
