interface Timer {
  due: number;
  go: () => void;
  id?: ReturnType<typeof setTimeout>;
}

/** Time that can be stopped, and all timers with it. */
export class Clock {
  /** ms it has stood still so far */
  private lost = 0;
  private stopped: number | null = null;
  private timers = new Set<Timer>();

  now() {
    return (this.stopped ?? performance.now()) - this.lost;
  }

  /** Calls back after so many ms. The returned function calls it off. */
  after(ms: number, go: () => void): () => void {
    const t: Timer = { due: this.now() + ms, go };
    this.timers.add(t);
    if (this.stopped === null) this.arm(t);
    return () => {
      clearTimeout(t.id);
      this.timers.delete(t);
    };
  }

  stop() {
    if (this.stopped !== null) return;
    this.stopped = performance.now();
    for (const t of this.timers) clearTimeout(t.id);
  }

  start() {
    if (this.stopped === null) return;
    this.lost += performance.now() - this.stopped;
    this.stopped = null;
    for (const t of this.timers) this.arm(t);
  }

  private arm(t: Timer) {
    t.id = setTimeout(() => {
      this.timers.delete(t);
      t.go();
    }, t.due - this.now());
  }
}
