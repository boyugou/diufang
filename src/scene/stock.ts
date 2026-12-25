/**
 * Things of which some are at hand from the start, and each of the others is a file that is fetched when somebody asks
 * for it. One that did not come can be asked for again.
 */
export class Stock<K extends string, V> {
  private on = new Map<K, Promise<boolean>>();
  private there: Map<K, V>;

  constructor(
    own: Partial<Record<K, V>>,
    private away: Partial<Record<K, () => Promise<V>>>,
  ) {
    this.there = new Map(Object.entries(own) as [K, V][]);
  }

  has(id: K): boolean {
    return this.there.has(id);
  }

  /** One that is there. */
  get(id: K): V {
    const one = this.there.get(id);
    if (!one) throw new Error(`${id} has not been fetched`);
    return one;
  }

  /** Fetches it, unless it is there. Says no if it did not come. */
  bring(id: K): Promise<boolean> {
    if (this.there.has(id)) return Promise.resolve(true);
    let way = this.on.get(id);
    if (!way) {
      way = this.away[id]!().then(
        (one) => !!this.there.set(id, one),
        () => false,
      );
      this.on.set(id, way);
      void way.then(() => this.on.delete(id));
    }
    return way;
  }
}
